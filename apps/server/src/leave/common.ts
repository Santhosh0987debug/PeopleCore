import {
  API_ERROR_CODES,
  leaveCalculationSchema,
  type LeaveAttendanceConflict,
  type LeaveBalance,
  type LeaveBalanceTransaction,
  type LeaveEmployee,
  type LeavePolicy,
  type LeavePolicyAssignment,
  type LeavePolicySummary,
  type LeaveRequest,
  type LeaveType,
  type LeaveTypeSummary,
} from '@peoplecore/shared';
import type { Prisma } from '../generated/prisma/client.js';
import { ApiError } from '../http/api-error.js';
import {
  departmentSummarySelect,
  notFound,
  toDepartmentSummary,
  toEmployeeReference,
  userReferenceSelect,
} from '../people/common.js';
import type { OrganizationAccess, RbacDatabase } from '../rbac/authorization.js';
import { formatIsoDateUtc } from '../attendance/time.js';

export const leaveTypeSummarySelect = {
  id: true,
  name: true,
  code: true,
  isPaid: true,
} as const;

export const leaveEmployeeSelect = {
  id: true,
  employeeNumber: true,
  firstName: true,
  lastName: true,
  status: true,
  userId: true,
  employmentType: true,
  joiningDate: true,
  employmentEndDate: true,
  departmentId: true,
  department: { select: departmentSummarySelect },
} as const;

export const leavePolicySummaryInclude = {
  leaveType: { select: leaveTypeSummarySelect },
} as const;

export const leavePolicyAssignmentInclude = {
  employee: { select: leaveEmployeeSelect },
  leavePolicy: { include: leavePolicySummaryInclude },
} as const;

export const leaveBalanceInclude = {
  employee: { select: leaveEmployeeSelect },
  leaveType: { select: leaveTypeSummarySelect },
} as const;

export const leaveBalanceTransactionInclude = {
  employee: { select: leaveEmployeeSelect },
  leaveType: { select: leaveTypeSummarySelect },
  actor: { select: userReferenceSelect },
} as const;

export const leaveRequestInclude = {
  employee: { select: leaveEmployeeSelect },
  leaveType: { select: leaveTypeSummarySelect },
  leavePolicy: { include: leavePolicySummaryInclude },
  createdBy: { select: userReferenceSelect },
  submittedBy: { select: userReferenceSelect },
  reviewedBy: { select: userReferenceSelect },
  cancellationRequestedBy: { select: userReferenceSelect },
  cancellationReviewedBy: { select: userReferenceSelect },
} as const;

export const leaveTypeWithCountsInclude = {
  _count: { select: { policies: true } },
  policies: { where: { isActive: true }, select: { id: true } },
} as const;

export const leavePolicyWithCountsInclude = {
  leaveType: { select: leaveTypeSummarySelect },
  _count: { select: { assignments: true } },
  assignments: { select: { id: true, effectiveTo: true } },
} as const;

export type LeaveEmployeeRecord = Prisma.EmployeeGetPayload<{ select: typeof leaveEmployeeSelect }>;
export type LeaveTypeWithCountsRow = Prisma.LeaveTypeGetPayload<{
  include: typeof leaveTypeWithCountsInclude;
}>;
export type LeavePolicyWithCountsRow = Prisma.LeavePolicyGetPayload<{
  include: typeof leavePolicyWithCountsInclude;
}>;
export type LeavePolicyAssignmentRow = Prisma.LeavePolicyAssignmentGetPayload<{
  include: typeof leavePolicyAssignmentInclude;
}>;
export type LeaveBalanceRow = Prisma.LeaveBalanceGetPayload<{
  include: typeof leaveBalanceInclude;
}>;
export type LeaveBalanceTransactionRow = Prisma.LeaveBalanceTransactionGetPayload<{
  include: typeof leaveBalanceTransactionInclude;
}>;
export type LeaveRequestRow = Prisma.LeaveRequestGetPayload<{
  include: typeof leaveRequestInclude;
}>;
export type LeavePolicySummarySource = Prisma.LeavePolicyGetPayload<{
  include: typeof leavePolicySummaryInclude;
}>;

export interface PaginationData {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export function pagination(page: number, pageSize: number, total: number): PaginationData {
  return {
    page,
    pageSize,
    total,
    totalPages: total === 0 ? 0 : Math.ceil(total / pageSize),
  };
}

export function toLeaveTypeSummary(record: {
  id: string;
  name: string;
  code: string;
  isPaid: boolean;
}): LeaveTypeSummary {
  return {
    id: record.id,
    name: record.name,
    code: record.code,
    isPaid: record.isPaid,
  };
}

export function toLeavePolicySummary(record: LeavePolicySummarySource): LeavePolicySummary {
  return {
    id: record.id,
    name: record.name,
    leaveType: toLeaveTypeSummary(record.leaveType),
    annualEntitlementDays: Number(record.annualEntitlementDays),
    leaveYearStartMonth: record.leaveYearStartMonth,
    effectiveFrom: formatIsoDateUtc(record.effectiveFrom),
    effectiveTo: record.effectiveTo ? formatIsoDateUtc(record.effectiveTo) : null,
    isActive: record.isActive,
  };
}

export function toLeaveEmployee(record: LeaveEmployeeRecord): LeaveEmployee {
  return {
    ...toEmployeeReference(record),
    department: toDepartmentSummary(record.department),
  };
}

export function toLeaveType(record: LeaveTypeWithCountsRow): LeaveType {
  return {
    id: record.id,
    organizationId: record.organizationId,
    name: record.name,
    code: record.code,
    description: record.description,
    isPaid: record.isPaid,
    allowHalfDay: record.allowHalfDay,
    requiresApproval: record.requiresApproval,
    applicableEmploymentTypes: record.applicableEmploymentTypes,
    isActive: record.isActive,
    policyCount: record._count.policies,
    activePolicyCount: record.policies.length,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

export function toLeavePolicy(record: LeavePolicyWithCountsRow, todayIso: string): LeavePolicy {
  const activeAssignmentCount = record.assignments.filter(
    (assignment) =>
      assignment.effectiveTo === null || formatIsoDateUtc(assignment.effectiveTo) >= todayIso,
  ).length;

  return {
    id: record.id,
    organizationId: record.organizationId,
    name: record.name,
    description: record.description,
    leaveType: toLeaveTypeSummary(record.leaveType),
    leaveYearStartMonth: record.leaveYearStartMonth,
    annualEntitlementDays: Number(record.annualEntitlementDays),
    grantMethod: record.grantMethod,
    carryForwardAllowed: record.carryForwardAllowed,
    maxCarryForwardDays: Number(record.maxCarryForwardDays),
    maxConsecutiveDays: record.maxConsecutiveDays,
    allowNegativeBalance: record.allowNegativeBalance,
    requiresCancellationApproval: record.requiresCancellationApproval,
    effectiveFrom: formatIsoDateUtc(record.effectiveFrom),
    effectiveTo: record.effectiveTo ? formatIsoDateUtc(record.effectiveTo) : null,
    isActive: record.isActive,
    assignmentCount: record._count.assignments,
    activeAssignmentCount,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

export function toLeavePolicyAssignment(record: LeavePolicyAssignmentRow): LeavePolicyAssignment {
  return {
    id: record.id,
    organizationId: record.organizationId,
    employee: toLeaveEmployee(record.employee),
    policy: toLeavePolicySummary(record.leavePolicy),
    effectiveFrom: formatIsoDateUtc(record.effectiveFrom),
    effectiveTo: record.effectiveTo ? formatIsoDateUtc(record.effectiveTo) : null,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

export function toLeaveBalance(record: LeaveBalanceRow): LeaveBalance {
  const availableBalance = Number(record.availableBalance);
  const pendingBalance = Number(record.pendingBalance);

  return {
    id: record.id,
    organizationId: record.organizationId,
    employee: toLeaveEmployee(record.employee),
    leaveType: toLeaveTypeSummary(record.leaveType),
    leaveYear: record.leaveYear,
    openingBalance: Number(record.openingBalance),
    grantedBalance: Number(record.grantedBalance),
    adjustedBalance: Number(record.adjustedBalance),
    usedBalance: Number(record.usedBalance),
    availableBalance,
    pendingBalance,
    remainingBalance: Math.round((availableBalance - pendingBalance) * 100) / 100,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

function toUserReference(user: {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
}): {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
} {
  return {
    id: user.id,
    email: user.email,
    firstName: user.firstName,
    lastName: user.lastName,
  };
}

export function toLeaveBalanceTransaction(
  record: LeaveBalanceTransactionRow,
): LeaveBalanceTransaction {
  return {
    id: record.id,
    organizationId: record.organizationId,
    employee: toLeaveEmployee(record.employee),
    leaveType: toLeaveTypeSummary(record.leaveType),
    leaveYear: record.leaveYear,
    leaveRequestId: record.leaveRequestId,
    transactionType: record.transactionType,
    quantity: Number(record.quantity),
    effectiveDate: formatIsoDateUtc(record.effectiveDate),
    reason: record.reason,
    actor: toUserReference(record.actor),
    reversalOfTransactionId: record.reversalOfTransactionId,
    createdAt: record.createdAt.toISOString(),
  };
}

export function toLeaveRequest(
  record: LeaveRequestRow,
  attendanceConflicts: LeaveAttendanceConflict[],
): LeaveRequest {
  return {
    id: record.id,
    organizationId: record.organizationId,
    employee: toLeaveEmployee(record.employee),
    leaveType: toLeaveTypeSummary(record.leaveType),
    policy: record.leavePolicy ? toLeavePolicySummary(record.leavePolicy) : null,
    startDate: formatIsoDateUtc(record.startDate),
    endDate: formatIsoDateUtc(record.endDate),
    totalDays: Number(record.totalDays),
    isHalfDay: record.isHalfDay,
    halfDayPeriod: record.halfDayPeriod,
    reason: record.reason,
    status: record.status,
    calculation: leaveCalculationSchema.parse(record.calculation),
    createdBy: record.createdBy ? toUserReference(record.createdBy) : null,
    submittedBy: record.submittedBy ? toUserReference(record.submittedBy) : null,
    submittedAt: record.submittedAt ? record.submittedAt.toISOString() : null,
    reviewedBy: record.reviewedBy ? toUserReference(record.reviewedBy) : null,
    reviewedAt: record.reviewedAt ? record.reviewedAt.toISOString() : null,
    reviewNote: record.reviewNote,
    cancelledAt: record.cancelledAt ? record.cancelledAt.toISOString() : null,
    cancellationStatus: record.cancellationStatus,
    cancellationReason: record.cancellationReason,
    cancellationRequestedAt: record.cancellationRequestedAt
      ? record.cancellationRequestedAt.toISOString()
      : null,
    cancellationRequestedBy: record.cancellationRequestedBy
      ? toUserReference(record.cancellationRequestedBy)
      : null,
    cancellationReviewedAt: record.cancellationReviewedAt
      ? record.cancellationReviewedAt.toISOString()
      : null,
    cancellationReviewedBy: record.cancellationReviewedBy
      ? toUserReference(record.cancellationReviewedBy)
      : null,
    cancellationReviewNote: record.cancellationReviewNote,
    attendanceConflicts,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

export function selfAccessDenied(): never {
  throw new ApiError(
    403,
    API_ERROR_CODES.LEAVE_SELF_ACCESS_DENIED,
    'You can only access your own leave records.',
  );
}

export async function loadLinkedLeaveEmployee(
  database: RbacDatabase,
  access: OrganizationAccess,
): Promise<LeaveEmployeeRecord> {
  const employee = await database.employee.findFirst({
    where: { organizationId: access.organizationId, userId: access.userId },
    select: leaveEmployeeSelect,
  });

  if (!employee) {
    throw new ApiError(
      409,
      API_ERROR_CODES.LEAVE_SELF_NOT_LINKED,
      'Your account is not linked to an employee record in this organization.',
    );
  }

  return employee;
}

export async function loadLeaveEmployee(
  database: RbacDatabase,
  organizationId: string,
  employeeId: string,
): Promise<LeaveEmployeeRecord> {
  const employee = await database.employee.findFirst({
    where: { id: employeeId, organizationId },
    select: leaveEmployeeSelect,
  });

  if (!employee) {
    notFound('Employee');
  }

  return employee;
}

export type AttendanceConflictRecord = {
  id: string;
  organizationId: string;
  employeeId: string;
  attendanceDate: Date;
  status: string;
  checkInAt: Date | null;
  checkOutAt: Date | null;
  source: string;
  workedMinutes: number;
  leaveRequestId: string | null;
};

function isUntouchedAutoLeave(record: AttendanceConflictRecord, leaveRequestId: string): boolean {
  return (
    record.leaveRequestId === leaveRequestId &&
    record.source === 'ADMIN' &&
    record.status === 'ON_LEAVE' &&
    record.checkInAt === null &&
    record.checkOutAt === null &&
    record.workedMinutes === 0
  );
}

/**
 * Resolve attendance conflicts for a batch of requests. Any attendance row on
 * a requested working date that is not the untouched `ON_LEAVE` row created by
 * the same request is surfaced so reviewers can see it before approval.
 */
export async function loadAttendanceConflicts(
  database: RbacDatabase,
  organizationId: string,
  requests: Array<{ id: string; employeeId: string; calculation: Prisma.JsonValue }>,
): Promise<Map<string, LeaveAttendanceConflict[]>> {
  const result = new Map<string, LeaveAttendanceConflict[]>();

  if (requests.length === 0) {
    return result;
  }

  const parsed = requests.map((request) => {
    const calculation = leaveCalculationSchema.parse(request.calculation);
    return { id: request.id, employeeId: request.employeeId, calculation };
  });

  const allDates = new Set<string>();
  let minDate: string | null = null;
  let maxDate: string | null = null;

  for (const request of parsed) {
    for (const date of request.calculation.workingDates) {
      allDates.add(date);
      if (minDate === null || date < minDate) {
        minDate = date;
      }
      if (maxDate === null || date > maxDate) {
        maxDate = date;
      }
    }
  }

  if (allDates.size === 0 || minDate === null || maxDate === null) {
    for (const request of parsed) {
      result.set(request.id, []);
    }
    return result;
  }

  const employeeIds = [...new Set(parsed.map((request) => request.employeeId))];
  const records = await database.attendanceRecord.findMany({
    where: {
      organizationId,
      employeeId: { in: employeeIds },
      attendanceDate: {
        gte: new Date(`${minDate}T00:00:00.000Z`),
        lte: new Date(`${maxDate}T00:00:00.000Z`),
      },
    },
    select: {
      id: true,
      organizationId: true,
      employeeId: true,
      attendanceDate: true,
      status: true,
      checkInAt: true,
      checkOutAt: true,
      source: true,
      workedMinutes: true,
      leaveRequestId: true,
    },
  });

  const byEmployeeAndDate = new Map<string, AttendanceConflictRecord>();

  for (const record of records) {
    byEmployeeAndDate.set(
      `${record.employeeId}:${formatIsoDateUtc(record.attendanceDate)}`,
      record,
    );
  }

  for (const request of parsed) {
    const conflicts: LeaveAttendanceConflict[] = [];

    for (const date of request.calculation.workingDates) {
      const record = byEmployeeAndDate.get(`${request.employeeId}:${date}`);

      if (!record || isUntouchedAutoLeave(record, request.id)) {
        continue;
      }

      conflicts.push({
        attendanceRecordId: record.id,
        date,
        status: record.status,
        checkInAt: record.checkInAt ? record.checkInAt.toISOString() : null,
        checkOutAt: record.checkOutAt ? record.checkOutAt.toISOString() : null,
      });
    }

    result.set(request.id, conflicts);
  }

  return result;
}
