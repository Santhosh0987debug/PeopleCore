import { API_ERROR_CODES, type HalfDayPeriod, type LeaveCalculation } from '@peoplecore/shared';
import type { Prisma, PrismaClient } from '../generated/prisma/client.js';
import { conflict, notFound } from '../people/common.js';
import type { RbacDatabase } from '../rbac/authorization.js';
import { formatIsoDateUtc, parseIsoDateUtc } from '../attendance/time.js';
import {
  assertLeaveEmployeeEligible,
  calculateLeave,
  type LeaveCalculationEmployee,
  type LeaveCalculationPolicy,
  type LeaveScheduleDay,
} from './calculation.js';
import { loadLeaveEmployee, type LeaveEmployeeRecord } from './common.js';

export type LeavePolicyAssignmentWithPolicy = Prisma.LeavePolicyAssignmentGetPayload<{
  include: { leavePolicy: true };
}>;

export async function findLeaveTypeRow(
  database: RbacDatabase,
  organizationId: string,
  leaveTypeId: string,
  missingMessage = 'Leave type',
) {
  const leaveType = await database.leaveType.findFirst({
    where: { id: leaveTypeId, organizationId },
  });

  if (!leaveType) {
    notFound(missingMessage);
  }

  return leaveType;
}

export async function resolvePolicyAssignmentForRange(
  database: RbacDatabase,
  organizationId: string,
  employeeId: string,
  leaveTypeId: string,
  startDate: string,
  endDate: string,
): Promise<LeavePolicyAssignmentWithPolicy> {
  const assignment = await database.leavePolicyAssignment.findFirst({
    where: {
      organizationId,
      employeeId,
      leaveTypeId,
      effectiveFrom: { lte: parseIsoDateUtc(startDate) },
      OR: [{ effectiveTo: null }, { effectiveTo: { gte: parseIsoDateUtc(endDate) } }],
    },
    orderBy: [{ effectiveFrom: 'desc' }, { createdAt: 'desc' }],
    include: { leavePolicy: true },
  });

  if (!assignment) {
    conflict(
      API_ERROR_CODES.LEAVE_POLICY_NOT_EFFECTIVE,
      'No leave policy is assigned to this employee for the requested leave type and dates.',
    );
  }

  return assignment;
}

export async function resolvePolicyAssignmentForDate(
  database: RbacDatabase,
  organizationId: string,
  employeeId: string,
  leaveTypeId: string,
  isoDate: string,
): Promise<LeavePolicyAssignmentWithPolicy> {
  const assignment = await database.leavePolicyAssignment.findFirst({
    where: {
      organizationId,
      employeeId,
      leaveTypeId,
      effectiveFrom: { lte: parseIsoDateUtc(isoDate) },
      OR: [{ effectiveTo: null }, { effectiveTo: { gte: parseIsoDateUtc(isoDate) } }],
    },
    orderBy: [{ effectiveFrom: 'desc' }, { createdAt: 'desc' }],
    include: { leavePolicy: true },
  });

  if (!assignment) {
    conflict(
      API_ERROR_CODES.LEAVE_POLICY_NOT_EFFECTIVE,
      'No leave policy is assigned to this employee for this leave type and date.',
    );
  }

  return assignment;
}

export function toCalculationPolicy(
  policy: Prisma.LeavePolicyGetPayload<Record<string, never>>,
): LeaveCalculationPolicy {
  return {
    id: policy.id,
    name: policy.name,
    leaveYearStartMonth: policy.leaveYearStartMonth,
    annualEntitlementDays: Number(policy.annualEntitlementDays),
    maxConsecutiveDays: policy.maxConsecutiveDays,
    allowNegativeBalance: policy.allowNegativeBalance,
    requiresCancellationApproval: policy.requiresCancellationApproval,
    effectiveFrom: policy.effectiveFrom,
    effectiveTo: policy.effectiveTo,
    isActive: policy.isActive,
  };
}

export function toCalculationEmployee(employee: {
  id: string;
  status: 'ACTIVE' | 'ON_LEAVE' | 'TERMINATED';
  employmentType: LeaveCalculationEmployee['employmentType'];
  joiningDate: Date;
  employmentEndDate: Date | null;
}): LeaveCalculationEmployee {
  return {
    id: employee.id,
    status: employee.status,
    employmentType: employee.employmentType,
    joiningDate: employee.joiningDate,
    employmentEndDate: employee.employmentEndDate,
  };
}

export async function loadCalendarForRange(
  database: RbacDatabase,
  organizationId: string,
  employee: { id: string; departmentId: string },
  startDate: string,
  endDate: string,
): Promise<{
  scheduleForDate: (isoDate: string) => LeaveScheduleDay | null;
  isHoliday: (isoDate: string) => boolean;
}> {
  const start = parseIsoDateUtc(startDate);
  const end = parseIsoDateUtc(endDate);

  const [assignments, holidays] = await Promise.all([
    database.employeeScheduleAssignment.findMany({
      where: {
        organizationId,
        employeeId: employee.id,
        effectiveFrom: { lte: end },
        OR: [{ effectiveTo: null }, { effectiveTo: { gte: start } }],
      },
      orderBy: [{ effectiveFrom: 'desc' }, { createdAt: 'desc' }],
      include: {
        schedule: { select: { id: true, workingDays: true } },
      },
    }),
    database.holiday.findMany({
      where: {
        organizationId,
        date: { gte: start, lte: end },
        OR: [{ departmentId: null }, { departmentId: employee.departmentId }],
      },
      select: { date: true },
    }),
  ]);

  const holidayDates = new Set(holidays.map((holiday) => formatIsoDateUtc(holiday.date)));
  const assignmentRows = assignments.map((assignment) => ({
    effectiveFrom: formatIsoDateUtc(assignment.effectiveFrom),
    effectiveTo: assignment.effectiveTo ? formatIsoDateUtc(assignment.effectiveTo) : null,
    schedule: {
      id: assignment.schedule.id,
      workingDays: assignment.schedule.workingDays,
    },
  }));

  return {
    scheduleForDate(isoDate: string): LeaveScheduleDay | null {
      const match = assignmentRows.find(
        (assignment) =>
          assignment.effectiveFrom <= isoDate &&
          (assignment.effectiveTo === null || assignment.effectiveTo >= isoDate),
      );

      return match ? match.schedule : null;
    },
    isHoliday(isoDate: string): boolean {
      return holidayDates.has(isoDate);
    },
  };
}

export interface PreparedLeaveCalculation {
  leaveType: Prisma.LeaveTypeGetPayload<Record<string, never>>;
  assignment: LeavePolicyAssignmentWithPolicy;
  policy: Prisma.LeavePolicyGetPayload<Record<string, never>>;
  calculation: LeaveCalculation;
}

export async function prepareLeaveCalculation(
  database: RbacDatabase,
  organizationId: string,
  employee: LeaveEmployeeRecord,
  input: {
    leaveTypeId: string;
    startDate: string;
    endDate: string;
    isHalfDay: boolean;
    halfDayPeriod: HalfDayPeriod | null | undefined;
  },
): Promise<PreparedLeaveCalculation> {
  const leaveType = await findLeaveTypeRow(database, organizationId, input.leaveTypeId);
  assertLeaveEmployeeEligible({
    startDate: input.startDate,
    endDate: input.endDate,
    leaveType,
    employee: toCalculationEmployee(employee),
  });
  const assignment = await resolvePolicyAssignmentForRange(
    database,
    organizationId,
    employee.id,
    input.leaveTypeId,
    input.startDate,
    input.endDate,
  );
  const calendar = await loadCalendarForRange(
    database,
    organizationId,
    employee,
    input.startDate,
    input.endDate,
  );

  const calculation = calculateLeave({
    startDate: input.startDate,
    endDate: input.endDate,
    isHalfDay: input.isHalfDay,
    halfDayPeriod: input.halfDayPeriod ?? null,
    leaveType: {
      id: leaveType.id,
      name: leaveType.name,
      code: leaveType.code,
      isPaid: leaveType.isPaid,
      allowHalfDay: leaveType.allowHalfDay,
      requiresApproval: leaveType.requiresApproval,
      applicableEmploymentTypes: leaveType.applicableEmploymentTypes,
      isActive: leaveType.isActive,
    },
    policy: toCalculationPolicy(assignment.leavePolicy),
    employee: toCalculationEmployee(employee),
    ...calendar,
  });

  return {
    leaveType,
    assignment,
    policy: assignment.leavePolicy,
    calculation,
  };
}

// Re-export for services that need to validate effective assignment dates.
export async function loadEmployeeForLeaveRequest(
  database: RbacDatabase,
  organizationId: string,
  employeeId: string,
): Promise<LeaveEmployeeRecord> {
  return loadLeaveEmployee(database, organizationId, employeeId);
}

export type LeaveDatabase = PrismaClient | Prisma.TransactionClient;
