import {
  API_ERROR_CODES,
  attendanceCorrectionValuesSchema,
  type AttendanceCorrectionCreateInput,
  type AttendanceCorrectionDecisionInput,
  type AttendanceCorrectionDetailData,
  type AttendanceCorrectionListData,
  type AttendanceCorrectionListQuery,
  type AttendanceCorrectionValues,
} from '@peoplecore/shared';
import type { Prisma, PrismaClient } from '../generated/prisma/client.js';
import { ApiError } from '../http/api-error.js';
import { conflict, isUniqueConstraintError, lockOrganization } from '../people/common.js';
import { AUDIT_ACTIONS, recordAuditEvent } from '../rbac/audit.js';
import type { OrganizationAccess } from '../rbac/authorization.js';
import {
  attendanceCorrectionInclude,
  attendanceRecordInclude,
  ensureAttendancePolicy,
  findAttendanceRecord,
  findHolidayForEmployeeDate,
  findScheduleForEmployeeDate,
  toAttendanceCorrection,
  toAttendanceRecord,
  toScheduleRule,
  type AttendanceCorrectionRow,
} from './common.js';
import { evaluateAttendanceValues, isNonWorkingStatus, resolveDayKind } from './rules.js';
import { formatIsoDateUtc, isoDateInTimeZone } from './time.js';

export interface AttendanceCorrectionService {
  list: (
    access: OrganizationAccess,
    query: AttendanceCorrectionListQuery,
  ) => Promise<AttendanceCorrectionListData>;
  selfList: (
    access: OrganizationAccess,
    query: AttendanceCorrectionListQuery,
  ) => Promise<AttendanceCorrectionListData>;
  get: (
    access: OrganizationAccess,
    correctionId: string,
  ) => Promise<AttendanceCorrectionDetailData>;
  create: (
    access: OrganizationAccess,
    recordId: string,
    input: AttendanceCorrectionCreateInput,
  ) => Promise<AttendanceCorrectionDetailData>;
  approve: (
    access: OrganizationAccess,
    correctionId: string,
    input: AttendanceCorrectionDecisionInput,
  ) => Promise<AttendanceCorrectionDetailData>;
  reject: (
    access: OrganizationAccess,
    correctionId: string,
    input: AttendanceCorrectionDecisionInput,
  ) => Promise<AttendanceCorrectionDetailData>;
}

export interface AttendanceCorrectionServiceOptions {
  client: PrismaClient;
  now?: (() => Date) | undefined;
}

function correctionValues(record: {
  checkInAt: Date | null;
  checkOutAt: Date | null;
  status: AttendanceCorrectionValues['status'];
  notes: string | null;
}): AttendanceCorrectionValues {
  return {
    checkInAt: record.checkInAt ? record.checkInAt.toISOString() : null,
    checkOutAt: record.checkOutAt ? record.checkOutAt.toISOString() : null,
    status: record.status,
    notes: record.notes,
  };
}

function sameValues(left: AttendanceCorrectionValues, right: AttendanceCorrectionValues): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

function canManage(access: OrganizationAccess): boolean {
  return access.permissions.has('attendance.manage');
}

function assertCanAccessCorrection(
  access: OrganizationAccess,
  correction: AttendanceCorrectionRow,
): void {
  if (canManage(access)) {
    return;
  }

  const ownsRecord = correction.attendanceRecord.employee.userId === access.userId;

  if (correction.requestedById !== access.userId && !ownsRecord) {
    throw new ApiError(
      403,
      API_ERROR_CODES.ATTENDANCE_SELF_ACCESS_DENIED,
      'You can only access attendance corrections for your own record.',
    );
  }
}

function assertNotSelfApproval(
  access: OrganizationAccess,
  correction: AttendanceCorrectionRow,
): void {
  if (
    correction.requestedById === access.userId ||
    correction.attendanceRecord.employee.userId === access.userId
  ) {
    throw new ApiError(
      403,
      API_ERROR_CODES.ATTENDANCE_SELF_APPROVAL,
      'You cannot review or approve your own attendance correction.',
    );
  }
}

function pagination(page: number, pageSize: number, total: number) {
  return {
    page,
    pageSize,
    total,
    totalPages: total === 0 ? 0 : Math.ceil(total / pageSize),
  };
}

export function createAttendanceCorrectionService({
  client,
  now = () => new Date(),
}: AttendanceCorrectionServiceOptions): AttendanceCorrectionService {
  async function loadCorrection(
    database: Prisma.TransactionClient | PrismaClient,
    access: OrganizationAccess,
    correctionId: string,
  ): Promise<AttendanceCorrectionRow> {
    const correction = await database.attendanceCorrection.findFirst({
      where: { id: correctionId, organizationId: access.organizationId },
      include: attendanceCorrectionInclude,
    });

    if (!correction) {
      throw new ApiError(404, API_ERROR_CODES.NOT_FOUND, 'Attendance correction was not found.');
    }

    return correction;
  }

  function assertProposedValues(
    record: { attendanceDate: Date },
    values: AttendanceCorrectionValues,
    timezone: string,
  ): void {
    if (values.checkOutAt && !values.checkInAt) {
      conflict(
        API_ERROR_CODES.ATTENDANCE_INVALID_TIME_RANGE,
        'A check-out time requires a check-in time.',
      );
    }

    if (
      values.checkInAt &&
      values.checkOutAt &&
      new Date(values.checkOutAt).getTime() <= new Date(values.checkInAt).getTime()
    ) {
      conflict(
        API_ERROR_CODES.ATTENDANCE_INVALID_TIME_RANGE,
        'The check-out time must be later than the check-in time.',
      );
    }

    if (
      values.checkInAt &&
      isoDateInTimeZone(new Date(values.checkInAt), timezone) !==
        formatIsoDateUtc(record.attendanceDate)
    ) {
      conflict(
        API_ERROR_CODES.ATTENDANCE_DATE_MISMATCH,
        'The check-in instant does not fall on the organization-local attendance date.',
      );
    }
  }

  async function detail(
    database: Prisma.TransactionClient | PrismaClient,
    access: OrganizationAccess,
    correctionId: string,
  ): Promise<AttendanceCorrectionDetailData> {
    const correction = await loadCorrection(database, access, correctionId);
    const record = await database.attendanceRecord.findUniqueOrThrow({
      where: { id: correction.attendanceRecordId },
      include: attendanceRecordInclude,
    });

    return {
      correction: toAttendanceCorrection(correction),
      record: toAttendanceRecord(record),
    };
  }

  return {
    async list(access, query) {
      const where: Prisma.AttendanceCorrectionWhereInput = {
        organizationId: access.organizationId,
      };

      if (query.status) {
        where.status = query.status;
      }

      if (query.employeeId) {
        where.attendanceRecord = { employeeId: query.employeeId };
      }

      const offset = (query.page - 1) * query.pageSize;
      const [total, corrections] = await Promise.all([
        client.attendanceCorrection.count({ where }),
        client.attendanceCorrection.findMany({
          where,
          include: attendanceCorrectionInclude,
          orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
          skip: offset,
          take: query.pageSize,
        }),
      ]);

      return {
        corrections: corrections.map(toAttendanceCorrection),
        pagination: pagination(query.page, query.pageSize, total),
      };
    },

    async selfList(access, query) {
      const where: Prisma.AttendanceCorrectionWhereInput = {
        organizationId: access.organizationId,
        OR: [
          { requestedById: access.userId },
          { attendanceRecord: { employee: { userId: access.userId } } },
        ],
      };

      if (query.status) {
        where.status = query.status;
      }

      const offset = (query.page - 1) * query.pageSize;
      const [total, corrections] = await Promise.all([
        client.attendanceCorrection.count({ where }),
        client.attendanceCorrection.findMany({
          where,
          include: attendanceCorrectionInclude,
          orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
          skip: offset,
          take: query.pageSize,
        }),
      ]);

      return {
        corrections: corrections.map(toAttendanceCorrection),
        pagination: pagination(query.page, query.pageSize, total),
      };
    },

    async get(access, correctionId) {
      const correction = await loadCorrection(client, access, correctionId);
      assertCanAccessCorrection(access, correction);
      return detail(client, access, correctionId);
    },

    async create(access, recordId, input) {
      const record = await findAttendanceRecord(client, access.organizationId, recordId);

      if (!canManage(access) && record.employee.userId !== access.userId) {
        throw new ApiError(
          403,
          API_ERROR_CODES.ATTENDANCE_SELF_ACCESS_DENIED,
          'You can only request corrections for your own attendance record.',
        );
      }

      const original = correctionValues(record);
      const proposed: AttendanceCorrectionValues = {
        checkInAt: input.checkInAt,
        checkOutAt: input.checkOutAt,
        status: input.status,
        notes: input.notes,
      };

      assertProposedValues(record, proposed, access.organization.timezone);

      if (sameValues(original, proposed)) {
        conflict(
          API_ERROR_CODES.ATTENDANCE_CORRECTION_UNCHANGED,
          'The requested values are identical to the current attendance record.',
        );
      }

      if ((proposed.checkInAt || proposed.checkOutAt) && isNonWorkingStatus(proposed.status)) {
        conflict(
          API_ERROR_CODES.ATTENDANCE_INVALID_TIME_RANGE,
          'An absent status cannot include check-in or check-out times.',
        );
      }

      try {
        return await client.$transaction(async (transaction) => {
          await lockOrganization(transaction, access.organizationId);

          const pending = await transaction.attendanceCorrection.findFirst({
            where: {
              organizationId: access.organizationId,
              attendanceRecordId: recordId,
              status: 'PENDING',
            },
            select: { id: true },
          });

          if (pending) {
            conflict(
              API_ERROR_CODES.ATTENDANCE_CORRECTION_PENDING_EXISTS,
              'A correction request is already pending for this attendance record.',
            );
          }

          const correction = await transaction.attendanceCorrection.create({
            data: {
              organizationId: access.organizationId,
              attendanceRecordId: recordId,
              requestedById: access.userId,
              status: 'PENDING',
              reason: input.reason,
              originalValues: original,
              proposedValues: proposed,
            },
            include: attendanceCorrectionInclude,
          });

          await recordAuditEvent(transaction, {
            organizationId: access.organizationId,
            actorUserId: access.userId,
            action: AUDIT_ACTIONS.ATTENDANCE_CORRECTION_REQUESTED,
            targetType: 'attendance_correction',
            targetId: correction.id,
            metadata: {
              attendanceRecordId: recordId,
              employeeId: record.employeeId,
              attendanceDate: formatIsoDateUtc(record.attendanceDate),
              reason: input.reason,
              originalValues: original,
              proposedValues: proposed,
            },
          });

          return detail(transaction, access, correction.id);
        });
      } catch (error) {
        if (isUniqueConstraintError(error, 'attendanceRecordId')) {
          conflict(
            API_ERROR_CODES.ATTENDANCE_CORRECTION_PENDING_EXISTS,
            'A correction request is already pending for this attendance record.',
          );
        }

        throw error;
      }
    },

    async approve(access, correctionId, input) {
      return client.$transaction(async (transaction) => {
        await lockOrganization(transaction, access.organizationId);
        const correction = await loadCorrection(transaction, access, correctionId);
        assertNotSelfApproval(access, correction);

        if (correction.status !== 'PENDING') {
          conflict(
            API_ERROR_CODES.ATTENDANCE_CORRECTION_NOT_PENDING,
            'Only pending corrections can be reviewed.',
          );
        }

        const record = correction.attendanceRecord;
        const attendanceDate = formatIsoDateUtc(record.attendanceDate);
        const proposed = attendanceCorrectionValuesSchema.parse(correction.proposedValues);
        assertProposedValues(record, proposed, access.organization.timezone);

        const [schedule, holiday, policyRow] = await Promise.all([
          record.scheduleId
            ? transaction.workSchedule.findFirst({
                where: { id: record.scheduleId, organizationId: access.organizationId },
                select: {
                  id: true,
                  name: true,
                  timezone: true,
                  workingDays: true,
                  startTime: true,
                  endTime: true,
                  breakMinutes: true,
                  graceMinutes: true,
                  isActive: true,
                },
              })
            : findScheduleForEmployeeDate(
                transaction,
                access.organizationId,
                record.employeeId,
                attendanceDate,
              ),
          findHolidayForEmployeeDate(
            transaction,
            access.organizationId,
            record.employee.department.id,
            attendanceDate,
          ),
          ensureAttendancePolicy(transaction, access.organizationId),
        ]);
        const scheduleRule = schedule ? toScheduleRule(schedule) : null;
        const dayKind = resolveDayKind({
          attendanceDate,
          schedule: scheduleRule,
          hasHoliday: holiday !== null,
        });
        const values = evaluateAttendanceValues({
          attendanceDate,
          checkInAt: proposed.checkInAt ? new Date(proposed.checkInAt) : null,
          checkOutAt: proposed.checkOutAt ? new Date(proposed.checkOutAt) : null,
          schedule: scheduleRule,
          policy: policyRow,
          dayKind,
          requestedStatus: proposed.status,
        });
        const reviewedAt = now();

        const updatedRecord = await transaction.attendanceRecord.update({
          where: { id: record.id },
          data: {
            checkInAt: proposed.checkInAt ? new Date(proposed.checkInAt) : null,
            checkOutAt: proposed.checkOutAt ? new Date(proposed.checkOutAt) : null,
            status: values.status,
            workedMinutes: values.workedMinutes,
            breakMinutes: values.breakMinutes,
            lateMinutes: values.lateMinutes,
            notes: proposed.notes,
          },
          include: attendanceRecordInclude,
        });

        const updatedCorrection = await transaction.attendanceCorrection.update({
          where: { id: correction.id },
          data: {
            status: 'APPROVED',
            reviewedById: access.userId,
            reviewedAt,
            reviewNote: input.reviewNote ?? null,
          },
          include: attendanceCorrectionInclude,
        });

        await recordAuditEvent(transaction, {
          organizationId: access.organizationId,
          actorUserId: access.userId,
          action: AUDIT_ACTIONS.ATTENDANCE_CORRECTION_APPROVED,
          targetType: 'attendance_correction',
          targetId: correction.id,
          metadata: {
            attendanceRecordId: record.id,
            employeeId: record.employeeId,
            attendanceDate,
            originalValues: correction.originalValues,
            proposedValues: correction.proposedValues,
            appliedValues: correctionValues(updatedRecord),
            reviewNote: input.reviewNote ?? null,
          },
        });

        return {
          correction: toAttendanceCorrection(updatedCorrection),
          record: toAttendanceRecord(updatedRecord),
        };
      });
    },

    async reject(access, correctionId, input) {
      return client.$transaction(async (transaction) => {
        await lockOrganization(transaction, access.organizationId);
        const correction = await loadCorrection(transaction, access, correctionId);
        assertNotSelfApproval(access, correction);

        if (correction.status !== 'PENDING') {
          conflict(
            API_ERROR_CODES.ATTENDANCE_CORRECTION_NOT_PENDING,
            'Only pending corrections can be reviewed.',
          );
        }

        const reviewedAt = now();
        const updatedCorrection = await transaction.attendanceCorrection.update({
          where: { id: correction.id },
          data: {
            status: 'REJECTED',
            reviewedById: access.userId,
            reviewedAt,
            reviewNote: input.reviewNote ?? null,
          },
          include: attendanceCorrectionInclude,
        });

        await recordAuditEvent(transaction, {
          organizationId: access.organizationId,
          actorUserId: access.userId,
          action: AUDIT_ACTIONS.ATTENDANCE_CORRECTION_REJECTED,
          targetType: 'attendance_correction',
          targetId: correction.id,
          metadata: {
            attendanceRecordId: correction.attendanceRecordId,
            employeeId: correction.attendanceRecord.employeeId,
            attendanceDate: formatIsoDateUtc(correction.attendanceRecord.attendanceDate),
            reason: correction.reason,
            reviewNote: input.reviewNote ?? null,
          },
        });

        return {
          correction: toAttendanceCorrection(updatedCorrection),
          record: toAttendanceRecord(correction.attendanceRecord),
        };
      });
    },
  };
}
