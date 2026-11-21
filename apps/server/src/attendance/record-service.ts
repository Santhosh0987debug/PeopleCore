import {
  API_ERROR_CODES,
  ATTENDANCE_STATUSES,
  type AttendanceDailyData,
  type AttendanceDailyQuery,
  type AttendanceListQuery,
  type AttendanceMissingCheckoutsData,
  type AttendanceMissingCheckoutsQuery,
  type AttendanceRecordCreateInput,
  type AttendanceRecordDetailData,
  type AttendanceRecordListData,
  type AttendanceSelfListQuery,
  type AttendanceStatus,
  type AttendanceStatusCounts,
  type AttendanceSummaryData,
  type AttendanceSummaryQuery,
  type AttendanceTodayData,
} from '@peoplecore/shared';
import type { Prisma, PrismaClient } from '../generated/prisma/client.js';
import { ApiError } from '../http/api-error.js';
import { conflict, isUniqueConstraintError, lockOrganization, notFound } from '../people/common.js';
import { AUDIT_ACTIONS, recordAuditEvent } from '../rbac/audit.js';
import type { OrganizationAccess, RbacDatabase } from '../rbac/authorization.js';
import {
  attendanceRecordInclude,
  dateRangeFilter,
  findAttendanceRecord,
  findHolidayForEmployeeDate,
  findScheduleForEmployeeDate,
  readAttendancePolicyRow,
  toAttendancePolicy,
  toAttendanceRecord,
  toHolidaySummary,
  toScheduleRule,
  toWorkScheduleSummary,
  type AttendancePolicyRow,
} from './common.js';
import { ensureAttendancePolicy } from './common.js';
import { policyRuleFromRow } from './policy-service.js';
import {
  evaluateAttendanceValues,
  resolveDayKind,
  selfCheckInBlockedReason,
  type AttendancePolicyRule,
  type DayKind,
  type ScheduleRule,
} from './rules.js';
import { formatIsoDateUtc, isoDateInTimeZone, parseIsoDateUtc } from './time.js';

interface EmployeeContext {
  id: string;
  departmentId: string;
  status: 'ACTIVE' | 'ON_LEAVE' | 'TERMINATED';
  joiningDate: Date;
  employmentEndDate: Date | null;
}

interface DayContext {
  schedule: Awaited<ReturnType<typeof findScheduleForEmployeeDate>>;
  scheduleRule: ScheduleRule | null;
  holiday: Awaited<ReturnType<typeof findHolidayForEmployeeDate>>;
  policyRow: AttendancePolicyRow | null;
  policyRule: AttendancePolicyRule;
  dayKind: DayKind;
}

export interface AttendanceRecordService {
  list: (
    access: OrganizationAccess,
    query: AttendanceListQuery,
  ) => Promise<AttendanceRecordListData>;
  get: (access: OrganizationAccess, recordId: string) => Promise<AttendanceRecordDetailData>;
  create: (
    access: OrganizationAccess,
    input: AttendanceRecordCreateInput,
  ) => Promise<AttendanceRecordDetailData>;
  selfHistory: (
    access: OrganizationAccess,
    query: AttendanceSelfListQuery,
  ) => Promise<AttendanceRecordListData>;
  selfToday: (access: OrganizationAccess) => Promise<AttendanceTodayData>;
  checkIn: (access: OrganizationAccess) => Promise<AttendanceRecordDetailData>;
  checkOut: (access: OrganizationAccess) => Promise<AttendanceRecordDetailData>;
  summary: (
    access: OrganizationAccess,
    query: AttendanceSummaryQuery,
  ) => Promise<AttendanceSummaryData>;
  daily: (access: OrganizationAccess, query: AttendanceDailyQuery) => Promise<AttendanceDailyData>;
  missingCheckouts: (
    access: OrganizationAccess,
    query: AttendanceMissingCheckoutsQuery,
  ) => Promise<AttendanceMissingCheckoutsData>;
}

export interface AttendanceRecordServiceOptions {
  client: PrismaClient;
  now?: (() => Date) | undefined;
}

function emptyStatusCounts(): AttendanceStatusCounts {
  return Object.fromEntries(
    ATTENDANCE_STATUSES.map((status) => [status, 0]),
  ) as AttendanceStatusCounts;
}

function pagination(page: number, pageSize: number, total: number) {
  return {
    page,
    pageSize,
    total,
    totalPages: total === 0 ? 0 : Math.ceil(total / pageSize),
  };
}

function recordOrderBy(
  query: AttendanceListQuery,
): Prisma.AttendanceRecordOrderByWithRelationInput[] {
  const direction = query.sortDirection;

  switch (query.sortBy) {
    case 'checkInAt':
      return [{ checkInAt: direction }, { attendanceDate: 'desc' }, { id: 'asc' }];
    case 'employeeName':
      return [
        { employee: { lastName: direction } },
        { employee: { firstName: direction } },
        { attendanceDate: 'desc' },
        { id: 'asc' },
      ];
    case 'status':
      return [
        { status: direction },
        { attendanceDate: 'desc' },
        { employee: { lastName: 'asc' } },
        { id: 'asc' },
      ];
    case 'attendanceDate':
    default:
      return [
        { attendanceDate: direction },
        { employee: { lastName: 'asc' } },
        { employee: { firstName: 'asc' } },
        { id: 'asc' },
      ];
  }
}

function listWhere(
  access: OrganizationAccess,
  filters: {
    from?: string | undefined;
    to?: string | undefined;
    employeeId?: string | undefined;
    departmentId?: string | undefined;
    status?: AttendanceStatus | undefined;
    search?: string | undefined;
  },
): Prisma.AttendanceRecordWhereInput {
  const where: Prisma.AttendanceRecordWhereInput = {
    organizationId: access.organizationId,
  };
  const date = dateRangeFilter(filters.from, filters.to);

  if (date) {
    where.attendanceDate = date;
  }

  if (filters.employeeId) {
    where.employeeId = filters.employeeId;
  }

  if (filters.departmentId) {
    where.employee = { departmentId: filters.departmentId };
  }

  if (filters.status) {
    where.status = filters.status;
  }

  if (filters.search) {
    where.OR = [
      { employee: { firstName: { contains: filters.search, mode: 'insensitive' } } },
      { employee: { lastName: { contains: filters.search, mode: 'insensitive' } } },
      { employee: { employeeNumber: { contains: filters.search, mode: 'insensitive' } } },
      { employee: { workEmail: { contains: filters.search, mode: 'insensitive' } } },
    ];
  }

  return where;
}

async function statusAggregates(
  database: RbacDatabase,
  where: Prisma.AttendanceRecordWhereInput,
): Promise<{
  counts: AttendanceStatusCounts;
  recordedDays: number;
  workedMinutes: number;
  lateMinutes: number;
}> {
  const [grouped, totals] = await Promise.all([
    database.attendanceRecord.groupBy({
      by: ['status'],
      where,
      _count: { _all: true },
    }),
    database.attendanceRecord.aggregate({
      where,
      _count: { _all: true },
      _sum: { workedMinutes: true, lateMinutes: true },
    }),
  ]);

  const counts = emptyStatusCounts();

  for (const row of grouped) {
    counts[row.status] = row._count._all;
  }

  return {
    counts,
    recordedDays: totals._count._all,
    workedMinutes: totals._sum.workedMinutes ?? 0,
    lateMinutes: totals._sum.lateMinutes ?? 0,
  };
}

export function createAttendanceRecordService({
  client,
  now = () => new Date(),
}: AttendanceRecordServiceOptions): AttendanceRecordService {
  async function loadEmployeeContext(
    database: RbacDatabase,
    access: OrganizationAccess,
    employeeId: string,
  ): Promise<EmployeeContext> {
    const employee = await database.employee.findFirst({
      where: { id: employeeId, organizationId: access.organizationId },
      select: {
        id: true,
        departmentId: true,
        status: true,
        joiningDate: true,
        employmentEndDate: true,
      },
    });

    if (!employee) {
      notFound('Employee');
    }

    return employee;
  }

  async function loadLinkedEmployee(
    database: RbacDatabase,
    access: OrganizationAccess,
  ): Promise<EmployeeContext> {
    const employee = await database.employee.findFirst({
      where: { organizationId: access.organizationId, userId: access.userId },
      select: {
        id: true,
        departmentId: true,
        status: true,
        joiningDate: true,
        employmentEndDate: true,
      },
    });

    if (!employee) {
      throw new ApiError(
        409,
        API_ERROR_CODES.ATTENDANCE_SELF_NOT_LINKED,
        'Your account is not linked to an employee record in this organization.',
      );
    }

    return employee;
  }

  async function loadDayContext(
    database: RbacDatabase,
    access: OrganizationAccess,
    employee: EmployeeContext,
    attendanceDate: string,
  ): Promise<DayContext> {
    const [schedule, holiday, policyRow] = await Promise.all([
      findScheduleForEmployeeDate(database, access.organizationId, employee.id, attendanceDate),
      findHolidayForEmployeeDate(
        database,
        access.organizationId,
        employee.departmentId,
        attendanceDate,
      ),
      readAttendancePolicyRow(database, access.organizationId),
    ]);
    const scheduleRule = schedule ? toScheduleRule(schedule) : null;
    const policyRule = policyRuleFromRow(policyRow);
    const dayKind = resolveDayKind({
      attendanceDate,
      schedule: scheduleRule,
      hasHoliday: holiday !== null,
    });

    return { schedule, scheduleRule, holiday, policyRow, policyRule, dayKind };
  }

  function assertEmployableDate(
    employee: EmployeeContext,
    attendanceDate: string,
    orgToday: string,
  ): void {
    if (employee.status === 'TERMINATED') {
      conflict(
        API_ERROR_CODES.ATTENDANCE_EMPLOYEE_TERMINATED,
        'Terminated employees cannot record attendance.',
      );
    }

    const joiningDate = formatIsoDateUtc(employee.joiningDate);

    if (attendanceDate < joiningDate) {
      conflict(
        API_ERROR_CODES.ATTENDANCE_BEFORE_JOINING_DATE,
        'Attendance cannot be recorded before the employee joining date.',
      );
    }

    if (employee.employmentEndDate) {
      const endDate = formatIsoDateUtc(employee.employmentEndDate);

      if (attendanceDate > endDate) {
        conflict(
          API_ERROR_CODES.ATTENDANCE_AFTER_EMPLOYMENT_END,
          'Attendance cannot be recorded after the employment end date.',
        );
      }
    }

    if (attendanceDate > orgToday) {
      conflict(
        API_ERROR_CODES.ATTENDANCE_DATE_MISMATCH,
        'Future attendance dates cannot be recorded through this endpoint.',
      );
    }
  }

  function assertCheckInDateMatches(
    checkInAt: Date | null,
    attendanceDate: string,
    organization: OrganizationAccess['organization'],
  ): void {
    if (!checkInAt) {
      return;
    }

    if (isoDateInTimeZone(checkInAt, organization.timezone) !== attendanceDate) {
      conflict(
        API_ERROR_CODES.ATTENDANCE_DATE_MISMATCH,
        'The check-in instant does not fall on the organization-local attendance date.',
      );
    }
  }

  async function loadRecordDetail(
    database: RbacDatabase,
    access: OrganizationAccess,
    recordId: string,
  ): Promise<AttendanceRecordDetailData> {
    return {
      record: toAttendanceRecord(
        await findAttendanceRecord(database, access.organizationId, recordId),
      ),
    };
  }

  return {
    async list(access, query) {
      const where = listWhere(access, query);
      const offset = (query.page - 1) * query.pageSize;
      const [total, records] = await Promise.all([
        client.attendanceRecord.count({ where }),
        client.attendanceRecord.findMany({
          where,
          include: attendanceRecordInclude,
          orderBy: recordOrderBy(query),
          skip: offset,
          take: query.pageSize,
        }),
      ]);

      return {
        records: records.map(toAttendanceRecord),
        pagination: pagination(query.page, query.pageSize, total),
      };
    },

    async get(access, recordId) {
      return loadRecordDetail(client, access, recordId);
    },

    async create(access, input) {
      const orgToday = isoDateInTimeZone(now(), access.organization.timezone);

      try {
        return await client.$transaction(async (transaction) => {
          await lockOrganization(transaction, access.organizationId);

          const employee = await loadEmployeeContext(transaction, access, input.employeeId);
          assertEmployableDate(employee, input.attendanceDate, orgToday);

          const checkInAt = input.checkInAt ? new Date(input.checkInAt) : null;
          const checkOutAt = input.checkOutAt ? new Date(input.checkOutAt) : null;

          assertCheckInDateMatches(checkInAt, input.attendanceDate, access.organization);

          if (checkInAt && checkOutAt && checkOutAt.getTime() <= checkInAt.getTime()) {
            conflict(
              API_ERROR_CODES.ATTENDANCE_INVALID_TIME_RANGE,
              'The check-out time must be later than the check-in time.',
            );
          }

          const day = await loadDayContext(transaction, access, employee, input.attendanceDate);
          const values = evaluateAttendanceValues({
            attendanceDate: input.attendanceDate,
            checkInAt,
            checkOutAt,
            schedule: day.scheduleRule,
            policy: day.policyRule,
            dayKind: day.dayKind,
            requestedStatus: input.status,
          });

          const record = await transaction.attendanceRecord.create({
            data: {
              organizationId: access.organizationId,
              employeeId: employee.id,
              scheduleId: day.schedule?.id ?? null,
              attendanceDate: parseIsoDateUtc(input.attendanceDate),
              checkInAt,
              checkOutAt,
              source: input.source,
              status: values.status,
              workedMinutes: values.workedMinutes,
              breakMinutes: values.breakMinutes,
              lateMinutes: values.lateMinutes,
              notes: input.notes ?? null,
            },
            include: attendanceRecordInclude,
          });

          await recordAuditEvent(transaction, {
            organizationId: access.organizationId,
            actorUserId: access.userId,
            action: AUDIT_ACTIONS.ATTENDANCE_RECORDED,
            targetType: 'attendance_record',
            targetId: record.id,
            metadata: {
              employeeId: employee.id,
              attendanceDate: input.attendanceDate,
              source: record.source,
              status: record.status,
              checkInAt: record.checkInAt?.toISOString() ?? null,
              checkOutAt: record.checkOutAt?.toISOString() ?? null,
              workedMinutes: record.workedMinutes,
              lateMinutes: record.lateMinutes,
            },
          });

          return { record: toAttendanceRecord(record) };
        });
      } catch (error) {
        if (isUniqueConstraintError(error, 'attendanceDate')) {
          conflict(
            API_ERROR_CODES.ATTENDANCE_ALREADY_RECORDED,
            'Attendance has already been recorded for this employee and date.',
          );
        }

        throw error;
      }
    },

    async selfHistory(access, query) {
      const employee = await loadLinkedEmployee(client, access);
      const where = listWhere(access, {
        from: query.from,
        to: query.to,
        employeeId: employee.id,
      });
      const offset = (query.page - 1) * query.pageSize;
      const [total, records] = await Promise.all([
        client.attendanceRecord.count({ where }),
        client.attendanceRecord.findMany({
          where,
          include: attendanceRecordInclude,
          orderBy: [{ attendanceDate: 'desc' }, { id: 'asc' }],
          skip: offset,
          take: query.pageSize,
        }),
      ]);

      return {
        records: records.map(toAttendanceRecord),
        pagination: pagination(query.page, query.pageSize, total),
      };
    },

    async selfToday(access) {
      const orgToday = isoDateInTimeZone(now(), access.organization.timezone);
      const employee = await loadLinkedEmployee(client, access);
      const day = await loadDayContext(client, access, employee, orgToday);
      const [todayRecord, previousOpen] = await Promise.all([
        client.attendanceRecord.findUnique({
          where: {
            organizationId_employeeId_attendanceDate: {
              organizationId: access.organizationId,
              employeeId: employee.id,
              attendanceDate: parseIsoDateUtc(orgToday),
            },
          },
          include: attendanceRecordInclude,
        }),
        client.attendanceRecord.findFirst({
          where: {
            organizationId: access.organizationId,
            employeeId: employee.id,
            checkInAt: { not: null },
            checkOutAt: null,
            attendanceDate: { lt: parseIsoDateUtc(orgToday) },
          },
          include: attendanceRecordInclude,
          orderBy: { attendanceDate: 'desc' },
        }),
      ]);
      const policyRow =
        day.policyRow ??
        (await client.$transaction((transaction) =>
          ensureAttendancePolicy(transaction, access.organizationId),
        ));

      const policy = toAttendancePolicy(policyRow);

      const isBeforeJoining = orgToday < formatIsoDateUtc(employee.joiningDate);
      const isAfterEmploymentEnd =
        employee.employmentEndDate !== null &&
        orgToday > formatIsoDateUtc(employee.employmentEndDate);
      const todayOpen = Boolean(todayRecord && todayRecord.checkInAt && !todayRecord.checkOutAt);
      const alreadyRecorded = Boolean(todayRecord && !todayOpen);

      let blockedReason: string | null = selfCheckInBlockedReason({
        employeeStatus: employee.status,
        isBeforeJoining,
        isAfterEmploymentEnd,
        hasSchedule: day.schedule !== null,
        dayKind: day.dayKind,
        policy: day.policyRule,
        hasPreviousOpenRecord: previousOpen !== null,
      });

      if (blockedReason === null && (todayOpen || alreadyRecorded)) {
        blockedReason = todayOpen
          ? 'You are already checked in. Check out when your workday ends.'
          : 'Attendance is already recorded for today.';
      }

      return {
        date: orgToday,
        timezone: access.organization.timezone,
        schedule: day.schedule ? toWorkScheduleSummary(day.schedule) : null,
        holiday: day.holiday ? toHolidaySummary(day.holiday) : null,
        isWeeklyOff: day.dayKind === 'WEEKLY_OFF',
        record: todayRecord ? toAttendanceRecord(todayRecord) : null,
        openRecord:
          todayOpen && todayRecord
            ? toAttendanceRecord(todayRecord)
            : previousOpen
              ? toAttendanceRecord(previousOpen)
              : null,
        policy,
        canCheckIn: blockedReason === null && !todayOpen && !alreadyRecorded,
        canCheckOut: todayOpen && employee.status !== 'TERMINATED' && !isAfterEmploymentEnd,
        blockedReason,
      };
    },

    async checkIn(access) {
      const orgToday = isoDateInTimeZone(now(), access.organization.timezone);

      try {
        return await client.$transaction(async (transaction) => {
          await lockOrganization(transaction, access.organizationId);

          const employee = await loadLinkedEmployee(transaction, access);
          assertEmployableDate(employee, orgToday, orgToday);
          const day = await loadDayContext(transaction, access, employee, orgToday);

          if (!day.schedule) {
            conflict(
              API_ERROR_CODES.ATTENDANCE_NO_SCHEDULE,
              'No work schedule is assigned for today. Ask an administrator to assign one.',
            );
          }

          if (day.dayKind !== 'WORKING' && !day.policyRule.allowSelfCheckInOnNonWorkingDays) {
            conflict(
              API_ERROR_CODES.ATTENDANCE_NON_WORKING_DAY,
              day.dayKind === 'HOLIDAY'
                ? 'Today is a holiday. Self check-in is disabled on non-working days.'
                : 'Today is a weekly off. Self check-in is disabled on non-working days.',
            );
          }

          const previousOpen = await transaction.attendanceRecord.findFirst({
            where: {
              organizationId: access.organizationId,
              employeeId: employee.id,
              checkInAt: { not: null },
              checkOutAt: null,
              attendanceDate: { lt: parseIsoDateUtc(orgToday) },
            },
            select: { id: true, attendanceDate: true },
          });

          if (previousOpen) {
            conflict(
              API_ERROR_CODES.ATTENDANCE_OPEN_RECORD,
              'A previous attendance record is still open. Ask an administrator to correct it first.',
            );
          }

          const existing = await transaction.attendanceRecord.findUnique({
            where: {
              organizationId_employeeId_attendanceDate: {
                organizationId: access.organizationId,
                employeeId: employee.id,
                attendanceDate: parseIsoDateUtc(orgToday),
              },
            },
          });

          if (existing) {
            if (existing.checkInAt && !existing.checkOutAt) {
              conflict(
                API_ERROR_CODES.ATTENDANCE_DUPLICATE_CHECK_IN,
                'You are already checked in for today.',
              );
            }

            conflict(
              API_ERROR_CODES.ATTENDANCE_ALREADY_RECORDED,
              'Attendance has already been recorded for today.',
            );
          }

          const checkInAt = now();
          const values = evaluateAttendanceValues({
            attendanceDate: orgToday,
            checkInAt,
            checkOutAt: null,
            schedule: day.scheduleRule,
            policy: day.policyRule,
            dayKind: day.dayKind,
          });

          const record = await transaction.attendanceRecord.create({
            data: {
              organizationId: access.organizationId,
              employeeId: employee.id,
              scheduleId: day.schedule.id,
              attendanceDate: parseIsoDateUtc(orgToday),
              checkInAt,
              checkOutAt: null,
              source: 'WEB',
              status: values.status,
              workedMinutes: 0,
              breakMinutes: 0,
              lateMinutes: values.lateMinutes,
            },
            include: attendanceRecordInclude,
          });

          await recordAuditEvent(transaction, {
            organizationId: access.organizationId,
            actorUserId: access.userId,
            action: AUDIT_ACTIONS.ATTENDANCE_CHECKED_IN,
            targetType: 'attendance_record',
            targetId: record.id,
            metadata: {
              employeeId: employee.id,
              attendanceDate: orgToday,
              checkInAt: record.checkInAt?.toISOString() ?? null,
              status: record.status,
              lateMinutes: record.lateMinutes,
            },
          });

          return { record: toAttendanceRecord(record) };
        });
      } catch (error) {
        if (isUniqueConstraintError(error, 'attendanceDate')) {
          conflict(
            API_ERROR_CODES.ATTENDANCE_DUPLICATE_CHECK_IN,
            'You are already checked in for today.',
          );
        }

        throw error;
      }
    },

    async checkOut(access) {
      const orgToday = isoDateInTimeZone(now(), access.organization.timezone);

      return client.$transaction(async (transaction) => {
        await lockOrganization(transaction, access.organizationId);

        const employee = await loadLinkedEmployee(transaction, access);
        assertEmployableDate(employee, orgToday, orgToday);

        const record = await transaction.attendanceRecord.findUnique({
          where: {
            organizationId_employeeId_attendanceDate: {
              organizationId: access.organizationId,
              employeeId: employee.id,
              attendanceDate: parseIsoDateUtc(orgToday),
            },
          },
          include: attendanceRecordInclude,
        });

        if (!record || !record.checkInAt) {
          conflict(API_ERROR_CODES.ATTENDANCE_NOT_CHECKED_IN, 'You are not checked in for today.');
        }

        if (record.checkOutAt) {
          conflict(
            API_ERROR_CODES.ATTENDANCE_ALREADY_CHECKED_OUT,
            'You have already checked out for today.',
          );
        }

        const day = await loadDayContext(transaction, access, employee, orgToday);
        const checkOutAt = now();

        if (checkOutAt.getTime() <= record.checkInAt.getTime()) {
          conflict(
            API_ERROR_CODES.ATTENDANCE_INVALID_TIME_RANGE,
            'The check-out time must be later than the check-in time.',
          );
        }

        const schedule = record.scheduleId
          ? await transaction.workSchedule.findFirst({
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
          : day.schedule;
        const scheduleRule = schedule ? toScheduleRule(schedule) : day.scheduleRule;

        const values = evaluateAttendanceValues({
          attendanceDate: orgToday,
          checkInAt: record.checkInAt,
          checkOutAt,
          schedule: scheduleRule,
          policy: day.policyRule,
          dayKind: day.dayKind,
        });

        const updated = await transaction.attendanceRecord.update({
          where: { id: record.id },
          data: {
            checkOutAt,
            status: values.status,
            workedMinutes: values.workedMinutes,
            breakMinutes: values.breakMinutes,
            lateMinutes: values.lateMinutes,
          },
          include: attendanceRecordInclude,
        });

        await recordAuditEvent(transaction, {
          organizationId: access.organizationId,
          actorUserId: access.userId,
          action: AUDIT_ACTIONS.ATTENDANCE_CHECKED_OUT,
          targetType: 'attendance_record',
          targetId: updated.id,
          metadata: {
            employeeId: employee.id,
            attendanceDate: orgToday,
            checkInAt: updated.checkInAt?.toISOString() ?? null,
            checkOutAt: updated.checkOutAt?.toISOString() ?? null,
            status: updated.status,
            workedMinutes: updated.workedMinutes,
            breakMinutes: updated.breakMinutes,
            lateMinutes: updated.lateMinutes,
          },
        });

        return { record: toAttendanceRecord(updated) };
      });
    },

    async summary(access, query) {
      const where = listWhere(access, {
        from: query.from,
        to: query.to,
        employeeId: query.employeeId,
        departmentId: query.departmentId,
      });
      const totals = await statusAggregates(client, where);

      return {
        from: query.from,
        to: query.to,
        totals: {
          recordedDays: totals.recordedDays,
          workedMinutes: totals.workedMinutes,
          lateMinutes: totals.lateMinutes,
        },
        byStatus: totals.counts,
      };
    },

    async daily(access, query) {
      const where = listWhere(access, {
        from: query.date,
        to: query.date,
        departmentId: query.departmentId,
        status: query.status,
        search: query.search,
      });
      const offset = (query.page - 1) * query.pageSize;
      const [records, totals] = await Promise.all([
        client.attendanceRecord.findMany({
          where,
          include: attendanceRecordInclude,
          orderBy: [
            { employee: { lastName: 'asc' } },
            { employee: { firstName: 'asc' } },
            { id: 'asc' },
          ],
          skip: offset,
          take: query.pageSize,
        }),
        statusAggregates(client, where),
      ]);

      return {
        date: query.date,
        records: records.map(toAttendanceRecord),
        pagination: pagination(query.page, query.pageSize, totals.recordedDays),
        totals: {
          recordedDays: totals.recordedDays,
          workedMinutes: totals.workedMinutes,
          lateMinutes: totals.lateMinutes,
        },
        byStatus: totals.counts,
      };
    },

    async missingCheckouts(access, query) {
      const asOf = query.asOf ?? isoDateInTimeZone(now(), access.organization.timezone);
      const where: Prisma.AttendanceRecordWhereInput = {
        organizationId: access.organizationId,
        checkInAt: { not: null },
        checkOutAt: null,
        attendanceDate: { lte: parseIsoDateUtc(asOf) },
      };

      if (query.employeeId) {
        where.employeeId = query.employeeId;
      }

      if (query.departmentId) {
        where.employee = { departmentId: query.departmentId };
      }

      const offset = (query.page - 1) * query.pageSize;
      const [total, records] = await Promise.all([
        client.attendanceRecord.count({ where }),
        client.attendanceRecord.findMany({
          where,
          include: attendanceRecordInclude,
          orderBy: [{ attendanceDate: 'desc' }, { employee: { lastName: 'asc' } }, { id: 'asc' }],
          skip: offset,
          take: query.pageSize,
        }),
      ]);

      return {
        asOf,
        records: records.map(toAttendanceRecord),
        pagination: pagination(query.page, query.pageSize, total),
      };
    },
  };
}
