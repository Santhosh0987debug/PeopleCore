import {
  attendanceCorrectionValuesSchema,
  type AttendanceCorrection,
  type AttendanceEmployee,
  type AttendancePolicy,
  type AttendanceRecord,
  type Holiday,
  type HolidaySummary,
  type ScheduleAssignment,
  type WorkSchedule,
  type WorkScheduleSummary,
} from '@peoplecore/shared';
import type { Prisma } from '../generated/prisma/client.js';
import {
  departmentSummarySelect,
  notFound,
  toDepartmentSummary,
  toEmployeeReference,
  userReferenceSelect,
} from '../people/common.js';
import type { RbacDatabase } from '../rbac/authorization.js';
import type { AttendancePolicyRule, ScheduleRule } from './rules.js';
import { endOfIsoDateUtc, formatIsoDateUtc, parseIsoDateUtc, startOfIsoDateUtc } from './time.js';

export const attendanceEmployeeSelect = {
  id: true,
  employeeNumber: true,
  firstName: true,
  lastName: true,
  status: true,
  userId: true,
  department: { select: departmentSummarySelect },
} as const;

export const workScheduleSummarySelect = {
  id: true,
  name: true,
  timezone: true,
  startTime: true,
  endTime: true,
  isActive: true,
} as const;

export const scheduleAssignmentInclude = {
  employee: { select: attendanceEmployeeSelect },
  schedule: { select: workScheduleSummarySelect },
} as const;

export type ScheduleAssignmentRecord = Prisma.EmployeeScheduleAssignmentGetPayload<{
  include: typeof scheduleAssignmentInclude;
}>;

export const attendanceRecordInclude = {
  employee: { select: attendanceEmployeeSelect },
  schedule: { select: workScheduleSummarySelect },
} as const;

export type AttendanceRecordRow = Prisma.AttendanceRecordGetPayload<{
  include: typeof attendanceRecordInclude;
}>;

export const attendanceCorrectionInclude = {
  attendanceRecord: { include: attendanceRecordInclude },
  requestedBy: { select: userReferenceSelect },
  reviewedBy: { select: userReferenceSelect },
} as const;

export type AttendanceCorrectionRow = Prisma.AttendanceCorrectionGetPayload<{
  include: typeof attendanceCorrectionInclude;
}>;

export const holidayInclude = {
  department: { select: departmentSummarySelect },
} as const;

export type HolidayRow = Prisma.HolidayGetPayload<{ include: typeof holidayInclude }>;

export const workScheduleWithAssignmentDatesInclude = {
  assignments: { select: { effectiveTo: true } },
} as const;

export type WorkScheduleRow = Prisma.WorkScheduleGetPayload<{
  include: typeof workScheduleWithAssignmentDatesInclude;
}>;

export type AttendancePolicyRow = Prisma.AttendancePolicyGetPayload<Record<string, never>>;

export function toWorkScheduleSummary(schedule: {
  id: string;
  name: string;
  timezone: string;
  startTime: string;
  endTime: string;
  isActive: boolean;
}): WorkScheduleSummary {
  return {
    id: schedule.id,
    name: schedule.name,
    timezone: schedule.timezone,
    startTime: schedule.startTime,
    endTime: schedule.endTime,
    isActive: schedule.isActive,
  };
}

export function toScheduleAssignment(record: ScheduleAssignmentRecord): ScheduleAssignment {
  return {
    id: record.id,
    organizationId: record.organizationId,
    employee: toEmployeeReference(record.employee),
    schedule: toWorkScheduleSummary(record.schedule),
    effectiveFrom: formatIsoDateUtc(record.effectiveFrom),
    effectiveTo: record.effectiveTo ? formatIsoDateUtc(record.effectiveTo) : null,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

export function toAttendanceEmployee(record: {
  id: string;
  employeeNumber: string;
  firstName: string;
  lastName: string;
  status: 'ACTIVE' | 'ON_LEAVE' | 'TERMINATED';
  department: {
    id: string;
    name: string;
    code: string;
    isActive: boolean;
  };
}): AttendanceEmployee {
  return {
    ...toEmployeeReference(record),
    department: toDepartmentSummary(record.department),
  };
}

export function toAttendanceRecord(record: AttendanceRecordRow): AttendanceRecord {
  return {
    id: record.id,
    organizationId: record.organizationId,
    employee: toAttendanceEmployee(record.employee),
    attendanceDate: formatIsoDateUtc(record.attendanceDate),
    checkInAt: record.checkInAt ? record.checkInAt.toISOString() : null,
    checkOutAt: record.checkOutAt ? record.checkOutAt.toISOString() : null,
    source: record.source,
    status: record.status,
    workedMinutes: record.workedMinutes,
    breakMinutes: record.breakMinutes,
    lateMinutes: record.lateMinutes,
    notes: record.notes,
    schedule: record.schedule ? toWorkScheduleSummary(record.schedule) : null,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

export function toHoliday(record: HolidayRow): Holiday {
  return {
    id: record.id,
    organizationId: record.organizationId,
    name: record.name,
    date: formatIsoDateUtc(record.date),
    description: record.description,
    department: record.department ? toDepartmentSummary(record.department) : null,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

export function toHolidaySummary(record: HolidayRow): HolidaySummary {
  return {
    id: record.id,
    name: record.name,
    date: formatIsoDateUtc(record.date),
    departmentId: record.department?.id ?? null,
  };
}

export function toAttendancePolicy(record: AttendancePolicyRow): AttendancePolicy {
  return {
    organizationId: record.organizationId,
    fullDayMinutes: record.fullDayMinutes,
    halfDayMinutes: record.halfDayMinutes,
    allowSelfCheckInOnNonWorkingDays: record.allowSelfCheckInOnNonWorkingDays,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

export function toWorkSchedule(record: WorkScheduleRow, todayIso: string): WorkSchedule {
  const assignmentCount = record.assignments.length;
  const activeAssignmentCount = record.assignments.filter(
    (assignment) =>
      assignment.effectiveTo === null || formatIsoDateUtc(assignment.effectiveTo) >= todayIso,
  ).length;

  return {
    id: record.id,
    organizationId: record.organizationId,
    name: record.name,
    description: record.description,
    timezone: record.timezone,
    workingDays: record.workingDays,
    startTime: record.startTime,
    endTime: record.endTime,
    breakMinutes: record.breakMinutes,
    graceMinutes: record.graceMinutes,
    isActive: record.isActive,
    assignmentCount,
    activeAssignmentCount,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

export function toAttendanceCorrection(record: AttendanceCorrectionRow): AttendanceCorrection {
  return {
    id: record.id,
    organizationId: record.organizationId,
    attendanceRecordId: record.attendanceRecordId,
    attendanceDate: formatIsoDateUtc(record.attendanceRecord.attendanceDate),
    employee: toAttendanceEmployee(record.attendanceRecord.employee),
    status: record.status,
    reason: record.reason,
    reviewNote: record.reviewNote,
    originalValues: attendanceCorrectionValuesSchema.parse(record.originalValues),
    proposedValues: attendanceCorrectionValuesSchema.parse(record.proposedValues),
    requestedBy: record.requestedBy,
    reviewedBy: record.reviewedBy,
    reviewedAt: record.reviewedAt ? record.reviewedAt.toISOString() : null,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

export function toScheduleRule(schedule: {
  id: string;
  timezone: string;
  workingDays: number[];
  startTime: string;
  endTime: string;
  breakMinutes: number;
  graceMinutes: number;
}): ScheduleRule {
  return {
    id: schedule.id,
    timezone: schedule.timezone,
    workingDays: schedule.workingDays,
    startTime: schedule.startTime,
    endTime: schedule.endTime,
    breakMinutes: schedule.breakMinutes,
    graceMinutes: schedule.graceMinutes,
  };
}

export const DEFAULT_ATTENDANCE_POLICY = {
  fullDayMinutes: 480,
  halfDayMinutes: 240,
  allowSelfCheckInOnNonWorkingDays: false,
} as const;

export function toPolicyRule(policy: {
  fullDayMinutes: number;
  halfDayMinutes: number;
  allowSelfCheckInOnNonWorkingDays: boolean;
}): AttendancePolicyRule {
  return {
    fullDayMinutes: policy.fullDayMinutes,
    halfDayMinutes: policy.halfDayMinutes,
    allowSelfCheckInOnNonWorkingDays: policy.allowSelfCheckInOnNonWorkingDays,
  };
}

export async function ensureAttendancePolicy(
  transaction: Prisma.TransactionClient,
  organizationId: string,
): Promise<AttendancePolicyRow> {
  return transaction.attendancePolicy.upsert({
    where: { organizationId },
    create: {
      organizationId,
      ...DEFAULT_ATTENDANCE_POLICY,
    },
    update: {},
  });
}

export async function readAttendancePolicyRow(
  database: RbacDatabase,
  organizationId: string,
): Promise<AttendancePolicyRow | null> {
  return database.attendancePolicy.findUnique({ where: { organizationId } });
}

export function findAttendanceRecord(
  database: RbacDatabase,
  organizationId: string,
  recordId: string,
): Promise<AttendanceRecordRow> {
  return database.attendanceRecord
    .findFirst({
      where: { id: recordId, organizationId },
      include: attendanceRecordInclude,
    })
    .then((record) => {
      if (!record) {
        notFound('Attendance record');
      }
      return record;
    });
}

export async function findHolidayForEmployeeDate(
  database: RbacDatabase,
  organizationId: string,
  departmentId: string,
  isoDate: string,
): Promise<HolidayRow | null> {
  const date = parseIsoDateUtc(isoDate);
  const holidays = await database.holiday.findMany({
    where: {
      organizationId,
      date,
      OR: [{ departmentId: null }, { departmentId }],
    },
    include: holidayInclude,
    orderBy: { departmentId: { sort: 'asc', nulls: 'last' } },
  });

  return holidays.find((holiday) => holiday.departmentId === departmentId) ?? holidays[0] ?? null;
}

export async function findScheduleForEmployeeDate(
  database: RbacDatabase,
  organizationId: string,
  employeeId: string,
  isoDate: string,
): Promise<{
  id: string;
  timezone: string;
  workingDays: number[];
  startTime: string;
  endTime: string;
  breakMinutes: number;
  graceMinutes: number;
  name: string;
  isActive: boolean;
} | null> {
  const date = parseIsoDateUtc(isoDate);
  const assignment = await database.employeeScheduleAssignment.findFirst({
    where: {
      organizationId,
      employeeId,
      effectiveFrom: { lte: date },
      OR: [{ effectiveTo: null }, { effectiveTo: { gte: date } }],
    },
    orderBy: [{ effectiveFrom: 'desc' }, { createdAt: 'desc' }],
    include: {
      schedule: {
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
      },
    },
  });

  return assignment?.schedule ?? null;
}

export async function findHolidayRow(
  database: RbacDatabase,
  organizationId: string,
  holidayId: string,
): Promise<HolidayRow> {
  const holiday = await database.holiday.findFirst({
    where: { id: holidayId, organizationId },
    include: holidayInclude,
  });

  if (!holiday) {
    notFound('Holiday');
  }

  return holiday;
}

export function dateRangeFilter(
  from: string | undefined,
  to: string | undefined,
):
  | {
      gte?: Date;
      lt?: Date;
    }
  | undefined {
  if (!from && !to) {
    return undefined;
  }

  return {
    ...(from === undefined ? {} : { gte: startOfIsoDateUtc(from) }),
    ...(to === undefined ? {} : { lt: endOfIsoDateUtc(to) }),
  };
}
