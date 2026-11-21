import {
  API_ERROR_CODES,
  type AttendanceEmployeeDetailData,
  type AttendanceEmployeeListData,
  type AttendanceEmployeeListQuery,
  type ScheduleAssignmentCreateInput,
  type ScheduleAssignmentDetailData,
  type ScheduleAssignmentEndInput,
  type ScheduleAssignmentListData,
  type WorkScheduleCreateInput,
  type WorkScheduleDetailData,
  type WorkScheduleListData,
  type WorkScheduleStatusInput,
  type WorkScheduleUpdateInput,
} from '@peoplecore/shared';
import type { Prisma, PrismaClient } from '../generated/prisma/client.js';
import { conflict, isUniqueConstraintError, notFound } from '../people/common.js';
import { AUDIT_ACTIONS, recordAuditEvent } from '../rbac/audit.js';
import type { OrganizationAccess } from '../rbac/authorization.js';
import {
  attendanceEmployeeSelect,
  scheduleAssignmentInclude,
  toAttendanceEmployee,
  toScheduleAssignment,
  toWorkSchedule,
  workScheduleWithAssignmentDatesInclude,
} from './common.js';
import { formatIsoDateUtc, isoDateInTimeZone, parseIsoDateUtc } from './time.js';

const OPEN_ENDED_ASSIGNMENT_DATE = new Date('9999-12-31T00:00:00.000Z');

export interface ScheduleService {
  list: (access: OrganizationAccess) => Promise<WorkScheduleListData>;
  get: (access: OrganizationAccess, scheduleId: string) => Promise<WorkScheduleDetailData>;
  create: (
    access: OrganizationAccess,
    input: WorkScheduleCreateInput,
  ) => Promise<WorkScheduleDetailData>;
  update: (
    access: OrganizationAccess,
    scheduleId: string,
    input: WorkScheduleUpdateInput,
  ) => Promise<WorkScheduleDetailData>;
  setStatus: (
    access: OrganizationAccess,
    scheduleId: string,
    input: WorkScheduleStatusInput,
  ) => Promise<WorkScheduleDetailData>;
  listAssignments: (
    access: OrganizationAccess,
    scheduleId: string,
  ) => Promise<ScheduleAssignmentListData>;
  assign: (
    access: OrganizationAccess,
    scheduleId: string,
    input: ScheduleAssignmentCreateInput,
  ) => Promise<ScheduleAssignmentDetailData>;
  endAssignment: (
    access: OrganizationAccess,
    scheduleId: string,
    assignmentId: string,
    input: ScheduleAssignmentEndInput,
  ) => Promise<ScheduleAssignmentDetailData>;
  listEmployees: (
    access: OrganizationAccess,
    query: AttendanceEmployeeListQuery,
  ) => Promise<AttendanceEmployeeListData>;
  getEmployee: (
    access: OrganizationAccess,
    employeeId: string,
  ) => Promise<AttendanceEmployeeDetailData>;
}

export interface ScheduleServiceOptions {
  client: PrismaClient;
  now?: (() => Date) | undefined;
}

const scheduleDetailInclude = {
  assignments: {
    include: scheduleAssignmentInclude,
  },
} as const;

type ScheduleDetailRow = Prisma.WorkScheduleGetPayload<{ include: typeof scheduleDetailInclude }>;

function detailData(record: ScheduleDetailRow, todayIso: string): WorkScheduleDetailData {
  const assignments = [...record.assignments].sort((left, right) => {
    const dateDifference = right.effectiveFrom.getTime() - left.effectiveFrom.getTime();
    return dateDifference !== 0
      ? dateDifference
      : right.createdAt.getTime() - left.createdAt.getTime();
  });

  return {
    schedule: toWorkSchedule(record, todayIso),
    assignments: assignments.map((assignment) => toScheduleAssignment(assignment)),
  };
}

function normalizeWorkingDays(days: number[]): number[] {
  return [...new Set(days)].sort((left, right) => left - right);
}

function assertScheduleTimes(startTime: string, endTime: string): void {
  if (endTime <= startTime) {
    conflict(
      API_ERROR_CODES.ATTENDANCE_INVALID_TIME_RANGE,
      'The schedule end time must be later than the start time. Overnight schedules are not supported.',
    );
  }
}

export function createScheduleService({
  client,
  now = () => new Date(),
}: ScheduleServiceOptions): ScheduleService {
  async function loadScheduleDetail(
    access: OrganizationAccess,
    scheduleId: string,
  ): Promise<ScheduleDetailRow> {
    const schedule = await client.workSchedule.findFirst({
      where: { id: scheduleId, organizationId: access.organizationId },
      include: scheduleDetailInclude,
    });

    if (!schedule) {
      notFound('Work schedule');
    }

    return schedule;
  }

  async function loadEmployee(
    access: OrganizationAccess,
    employeeId: string,
  ): Promise<{
    id: string;
    status: 'ACTIVE' | 'ON_LEAVE' | 'TERMINATED';
    joiningDate: Date;
    employmentEndDate: Date | null;
  }> {
    const employee = await client.employee.findFirst({
      where: { id: employeeId, organizationId: access.organizationId },
      select: {
        id: true,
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

  function assertAssignmentWithinEmployment(
    employee: {
      joiningDate: Date;
      employmentEndDate: Date | null;
    },
    effectiveFrom: string,
    effectiveTo: string | null,
  ): void {
    const joiningDate = formatIsoDateUtc(employee.joiningDate);
    const employmentEndDate = employee.employmentEndDate
      ? formatIsoDateUtc(employee.employmentEndDate)
      : null;

    if (effectiveFrom < joiningDate) {
      conflict(
        API_ERROR_CODES.SCHEDULE_ASSIGNMENT_OUTSIDE_EMPLOYMENT,
        'A schedule cannot start before the employee joining date.',
      );
    }

    if (employmentEndDate === null) {
      return;
    }

    if (
      effectiveFrom > employmentEndDate ||
      (effectiveTo !== null && effectiveTo > employmentEndDate)
    ) {
      conflict(
        API_ERROR_CODES.SCHEDULE_ASSIGNMENT_OUTSIDE_EMPLOYMENT,
        'A schedule assignment cannot extend beyond the employee employment end date.',
      );
    }
  }

  async function assertNoOverlap(
    transaction: Prisma.TransactionClient,
    access: OrganizationAccess,
    employeeId: string,
    effectiveFrom: string,
    effectiveTo: string | null,
    excludeAssignmentId?: string,
  ): Promise<void> {
    const overlapping = await transaction.employeeScheduleAssignment.findFirst({
      where: {
        organizationId: access.organizationId,
        employeeId,
        ...(excludeAssignmentId === undefined ? {} : { id: { not: excludeAssignmentId } }),
        effectiveFrom: {
          lte: effectiveTo === null ? OPEN_ENDED_ASSIGNMENT_DATE : parseIsoDateUtc(effectiveTo),
        },
        OR: [{ effectiveTo: null }, { effectiveTo: { gte: parseIsoDateUtc(effectiveFrom) } }],
      },
      select: { id: true },
    });

    if (overlapping) {
      conflict(
        API_ERROR_CODES.SCHEDULE_ASSIGNMENT_OVERLAP,
        'This employee already has a schedule assignment that overlaps the requested dates.',
      );
    }
  }

  return {
    async list(access) {
      const todayIso = isoDateInTimeZone(now(), access.organization.timezone);
      const schedules = await client.workSchedule.findMany({
        where: { organizationId: access.organizationId },
        include: workScheduleWithAssignmentDatesInclude,
        orderBy: [{ isActive: 'desc' }, { name: 'asc' }],
      });

      return { schedules: schedules.map((schedule) => toWorkSchedule(schedule, todayIso)) };
    },

    async get(access, scheduleId) {
      const schedule = await loadScheduleDetail(access, scheduleId);
      return detailData(schedule, isoDateInTimeZone(now(), access.organization.timezone));
    },

    async create(access, input) {
      const workingDays = normalizeWorkingDays(input.workingDays);
      assertScheduleTimes(input.startTime, input.endTime);

      try {
        return await client.$transaction(async (transaction) => {
          const existing = await transaction.workSchedule.findFirst({
            where: { organizationId: access.organizationId, name: input.name },
            select: { id: true },
          });

          if (existing) {
            conflict(
              API_ERROR_CODES.SCHEDULE_NAME_IN_USE,
              'A work schedule with this name already exists.',
            );
          }

          const created = await transaction.workSchedule.create({
            data: {
              organizationId: access.organizationId,
              name: input.name,
              description: input.description ?? null,
              timezone: input.timezone,
              workingDays,
              startTime: input.startTime,
              endTime: input.endTime,
              breakMinutes: input.breakMinutes,
              graceMinutes: input.graceMinutes,
            },
          });

          await recordAuditEvent(transaction, {
            organizationId: access.organizationId,
            actorUserId: access.userId,
            action: AUDIT_ACTIONS.WORK_SCHEDULE_CREATED,
            targetType: 'work_schedule',
            targetId: created.id,
            metadata: {
              name: created.name,
              timezone: created.timezone,
              workingDays: created.workingDays,
              startTime: created.startTime,
              endTime: created.endTime,
              breakMinutes: created.breakMinutes,
              graceMinutes: created.graceMinutes,
            },
          });

          const schedule = await transaction.workSchedule.findUniqueOrThrow({
            where: { id: created.id },
            include: scheduleDetailInclude,
          });

          return detailData(schedule, isoDateInTimeZone(now(), access.organization.timezone));
        });
      } catch (error) {
        if (isUniqueConstraintError(error, 'name')) {
          conflict(
            API_ERROR_CODES.SCHEDULE_NAME_IN_USE,
            'A work schedule with this name already exists.',
          );
        }

        throw error;
      }
    },

    async update(access, scheduleId, input) {
      return client.$transaction(async (transaction) => {
        const current = await transaction.workSchedule.findFirst({
          where: { id: scheduleId, organizationId: access.organizationId },
        });

        if (!current) {
          notFound('Work schedule');
        }

        const startTime = input.startTime ?? current.startTime;
        const endTime = input.endTime ?? current.endTime;
        assertScheduleTimes(startTime, endTime);

        if (input.name !== undefined && input.name !== current.name) {
          const duplicate = await transaction.workSchedule.findFirst({
            where: {
              organizationId: access.organizationId,
              name: input.name,
              id: { not: scheduleId },
            },
            select: { id: true },
          });

          if (duplicate) {
            conflict(
              API_ERROR_CODES.SCHEDULE_NAME_IN_USE,
              'A work schedule with this name already exists.',
            );
          }
        }

        const changes: Record<string, { from: unknown; to: unknown }> = {};

        if (input.name !== undefined && input.name !== current.name) {
          changes.name = { from: current.name, to: input.name };
        }

        if (input.description !== undefined && input.description !== current.description) {
          changes.description = { from: current.description, to: input.description };
        }

        if (input.timezone !== undefined && input.timezone !== current.timezone) {
          changes.timezone = { from: current.timezone, to: input.timezone };
        }

        if (input.workingDays !== undefined) {
          const workingDays = normalizeWorkingDays(input.workingDays);
          const currentDays = [...current.workingDays].sort((left, right) => left - right);

          if (workingDays.join(',') !== currentDays.join(',')) {
            changes.workingDays = { from: currentDays, to: workingDays };
          }
        }

        if (input.startTime !== undefined && input.startTime !== current.startTime) {
          changes.startTime = { from: current.startTime, to: input.startTime };
        }

        if (input.endTime !== undefined && input.endTime !== current.endTime) {
          changes.endTime = { from: current.endTime, to: input.endTime };
        }

        if (input.breakMinutes !== undefined && input.breakMinutes !== current.breakMinutes) {
          changes.breakMinutes = { from: current.breakMinutes, to: input.breakMinutes };
        }

        if (input.graceMinutes !== undefined && input.graceMinutes !== current.graceMinutes) {
          changes.graceMinutes = { from: current.graceMinutes, to: input.graceMinutes };
        }

        if (Object.keys(changes).length === 0) {
          const schedule = await transaction.workSchedule.findUniqueOrThrow({
            where: { id: scheduleId },
            include: scheduleDetailInclude,
          });
          return detailData(schedule, isoDateInTimeZone(now(), access.organization.timezone));
        }

        const updated = await transaction.workSchedule.update({
          where: { id: scheduleId },
          data: {
            ...(input.name === undefined ? {} : { name: input.name }),
            ...(input.description === undefined ? {} : { description: input.description }),
            ...(input.timezone === undefined ? {} : { timezone: input.timezone }),
            ...(input.workingDays === undefined
              ? {}
              : { workingDays: normalizeWorkingDays(input.workingDays) }),
            ...(input.startTime === undefined ? {} : { startTime: input.startTime }),
            ...(input.endTime === undefined ? {} : { endTime: input.endTime }),
            ...(input.breakMinutes === undefined ? {} : { breakMinutes: input.breakMinutes }),
            ...(input.graceMinutes === undefined ? {} : { graceMinutes: input.graceMinutes }),
          },
        });

        await recordAuditEvent(transaction, {
          organizationId: access.organizationId,
          actorUserId: access.userId,
          action: AUDIT_ACTIONS.WORK_SCHEDULE_UPDATED,
          targetType: 'work_schedule',
          targetId: updated.id,
          metadata: {
            name: updated.name,
            changes: changes as Prisma.InputJsonValue,
          },
        });

        const schedule = await transaction.workSchedule.findUniqueOrThrow({
          where: { id: scheduleId },
          include: scheduleDetailInclude,
        });

        return detailData(schedule, isoDateInTimeZone(now(), access.organization.timezone));
      });
    },

    async setStatus(access, scheduleId, input) {
      return client.$transaction(async (transaction) => {
        const schedule = await transaction.workSchedule.findFirst({
          where: { id: scheduleId, organizationId: access.organizationId },
        });

        if (!schedule) {
          notFound('Work schedule');
        }

        if (schedule.isActive === input.isActive) {
          const detail = await transaction.workSchedule.findUniqueOrThrow({
            where: { id: scheduleId },
            include: scheduleDetailInclude,
          });
          return detailData(detail, isoDateInTimeZone(now(), access.organization.timezone));
        }

        if (!input.isActive) {
          const today = parseIsoDateUtc(isoDateInTimeZone(now(), access.organization.timezone));
          const activeAssignments = await transaction.employeeScheduleAssignment.count({
            where: {
              organizationId: access.organizationId,
              scheduleId,
              OR: [{ effectiveTo: null }, { effectiveTo: { gte: today } }],
            },
          });

          if (activeAssignments > 0) {
            conflict(
              API_ERROR_CODES.SCHEDULE_IN_USE,
              'End the current and future assignments before deactivating this schedule.',
            );
          }
        }

        const updated = await transaction.workSchedule.update({
          where: { id: scheduleId },
          data: { isActive: input.isActive },
        });

        await recordAuditEvent(transaction, {
          organizationId: access.organizationId,
          actorUserId: access.userId,
          action: AUDIT_ACTIONS.WORK_SCHEDULE_STATUS_CHANGED,
          targetType: 'work_schedule',
          targetId: updated.id,
          metadata: {
            name: updated.name,
            from: schedule.isActive,
            to: updated.isActive,
          },
        });

        const detail = await transaction.workSchedule.findUniqueOrThrow({
          where: { id: scheduleId },
          include: scheduleDetailInclude,
        });

        return detailData(detail, isoDateInTimeZone(now(), access.organization.timezone));
      });
    },

    async listAssignments(access, scheduleId) {
      const schedule = await client.workSchedule.findFirst({
        where: { id: scheduleId, organizationId: access.organizationId },
        select: { id: true },
      });

      if (!schedule) {
        notFound('Work schedule');
      }

      const assignments = await client.employeeScheduleAssignment.findMany({
        where: { organizationId: access.organizationId, scheduleId },
        include: scheduleAssignmentInclude,
        orderBy: [{ effectiveFrom: 'desc' }, { createdAt: 'desc' }],
      });

      return { assignments: assignments.map(toScheduleAssignment) };
    },

    async assign(access, scheduleId, input) {
      try {
        return await client.$transaction(async (transaction) => {
          const schedule = await transaction.workSchedule.findFirst({
            where: { id: scheduleId, organizationId: access.organizationId },
          });

          if (!schedule) {
            notFound('Work schedule');
          }

          if (!schedule.isActive) {
            conflict(API_ERROR_CODES.SCHEDULE_INACTIVE, 'Inactive schedules cannot be assigned.');
          }

          const employee = await loadEmployee(access, input.employeeId);

          if (employee.status === 'TERMINATED') {
            conflict(
              API_ERROR_CODES.ATTENDANCE_EMPLOYEE_TERMINATED,
              'Terminated employees cannot receive a schedule assignment.',
            );
          }

          const effectiveTo = input.effectiveTo ?? null;
          assertAssignmentWithinEmployment(employee, input.effectiveFrom, effectiveTo);
          await assertNoOverlap(transaction, access, employee.id, input.effectiveFrom, effectiveTo);

          const assignment = await transaction.employeeScheduleAssignment.create({
            data: {
              organizationId: access.organizationId,
              employeeId: employee.id,
              scheduleId,
              effectiveFrom: parseIsoDateUtc(input.effectiveFrom),
              effectiveTo: effectiveTo === null ? null : parseIsoDateUtc(effectiveTo),
            },
            include: scheduleAssignmentInclude,
          });

          await recordAuditEvent(transaction, {
            organizationId: access.organizationId,
            actorUserId: access.userId,
            action: AUDIT_ACTIONS.SCHEDULE_ASSIGNED,
            targetType: 'schedule_assignment',
            targetId: assignment.id,
            metadata: {
              scheduleId,
              scheduleName: schedule.name,
              employeeId: employee.id,
              effectiveFrom: input.effectiveFrom,
              effectiveTo,
            },
          });

          return { assignment: toScheduleAssignment(assignment) };
        });
      } catch (error) {
        if (isUniqueConstraintError(error, 'effectiveTo')) {
          conflict(
            API_ERROR_CODES.SCHEDULE_ASSIGNMENT_OVERLAP,
            'This employee already has an open-ended schedule assignment.',
          );
        }

        throw error;
      }
    },

    async endAssignment(access, scheduleId, assignmentId, input) {
      return client.$transaction(async (transaction) => {
        const assignment = await transaction.employeeScheduleAssignment.findFirst({
          where: {
            id: assignmentId,
            scheduleId,
            organizationId: access.organizationId,
          },
          include: scheduleAssignmentInclude,
        });

        if (!assignment) {
          notFound('Schedule assignment');
        }

        if (assignment.effectiveTo !== null) {
          conflict(
            API_ERROR_CODES.SCHEDULE_ASSIGNMENT_ALREADY_ENDED,
            'This schedule assignment has already ended.',
          );
        }

        const effectiveFrom = formatIsoDateUtc(assignment.effectiveFrom);

        if (input.effectiveTo < effectiveFrom) {
          conflict(
            API_ERROR_CODES.SCHEDULE_ASSIGNMENT_INVALID_DATE_RANGE,
            'The assignment end date cannot be before its start date.',
          );
        }

        await assertNoOverlap(
          transaction,
          access,
          assignment.employeeId,
          effectiveFrom,
          input.effectiveTo,
          assignment.id,
        );

        const updated = await transaction.employeeScheduleAssignment.update({
          where: { id: assignment.id },
          data: { effectiveTo: parseIsoDateUtc(input.effectiveTo) },
          include: scheduleAssignmentInclude,
        });

        await recordAuditEvent(transaction, {
          organizationId: access.organizationId,
          actorUserId: access.userId,
          action: AUDIT_ACTIONS.SCHEDULE_ASSIGNMENT_ENDED,
          targetType: 'schedule_assignment',
          targetId: updated.id,
          metadata: {
            scheduleId,
            employeeId: updated.employeeId,
            effectiveFrom,
            effectiveTo: input.effectiveTo,
          },
        });

        return { assignment: toScheduleAssignment(updated) };
      });
    },

    async listEmployees(access, query) {
      const where: Prisma.EmployeeWhereInput = {
        organizationId: access.organizationId,
      };

      if (!query.includeTerminated) {
        where.status = { not: 'TERMINATED' };
      }

      if (query.departmentId) {
        where.departmentId = query.departmentId;
      }

      if (query.search) {
        where.OR = [
          { firstName: { contains: query.search, mode: 'insensitive' } },
          { lastName: { contains: query.search, mode: 'insensitive' } },
          { employeeNumber: { contains: query.search, mode: 'insensitive' } },
          { workEmail: { contains: query.search, mode: 'insensitive' } },
        ];
      }

      const employees = await client.employee.findMany({
        where,
        select: attendanceEmployeeSelect,
        orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }, { id: 'asc' }],
      });

      return { employees: employees.map(toAttendanceEmployee) };
    },

    async getEmployee(access, employeeId) {
      const employee = await client.employee.findFirst({
        where: { id: employeeId, organizationId: access.organizationId },
        select: attendanceEmployeeSelect,
      });

      if (!employee) {
        notFound('Employee');
      }

      const assignments = await client.employeeScheduleAssignment.findMany({
        where: { organizationId: access.organizationId, employeeId },
        include: scheduleAssignmentInclude,
        orderBy: [{ effectiveFrom: 'desc' }, { createdAt: 'desc' }],
      });

      return {
        employee: toAttendanceEmployee(employee),
        assignments: assignments.map(toScheduleAssignment),
      };
    },
  };
}
