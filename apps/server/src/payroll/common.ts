import {
  API_ERROR_CODES,
  payrollCalculationSchema,
  type PayrollAdjustment,
  type PayrollEmployeeSnapshot,
  type PayrollPolicy,
  type PayrollRun,
  type PayrollRunDetail,
  type PayrollRunEmployee,
  type PayrollRunExclusion,
  type PayrollPeriod,
} from '@peoplecore/shared';
import type { Prisma } from '../generated/prisma/client.js';
import { ApiError } from '../http/api-error.js';
import { formatIsoDateUtc } from '../attendance/time.js';
import { departmentSummarySelect, userReferenceSelect } from '../people/common.js';
import { parseDecimalToScaled, scaledToNumber } from './calculation.js';
import type { RbacDatabase } from '../rbac/authorization.js';

export const payrollEmployeeSelect = {
  id: true,
  employeeNumber: true,
  firstName: true,
  lastName: true,
  status: true,
  employmentType: true,
  joiningDate: true,
  employmentEndDate: true,
  departmentId: true,
  department: { select: departmentSummarySelect },
} as const;

export type PayrollEmployeeRecord = Prisma.EmployeeGetPayload<{
  select: typeof payrollEmployeeSelect;
}>;

export function toPayrollEmployeeSnapshot(record: PayrollEmployeeRecord): PayrollEmployeeSnapshot {
  return {
    id: record.id,
    employeeNumber: record.employeeNumber,
    firstName: record.firstName,
    lastName: record.lastName,
    status: record.status,
    department: {
      id: record.department.id,
      name: record.department.name,
      code: record.department.code,
      isActive: record.department.isActive,
    },
    employmentType: record.employmentType,
    joiningDate: formatIsoDateUtc(record.joiningDate),
    employmentEndDate: record.employmentEndDate ? formatIsoDateUtc(record.employmentEndDate) : null,
  };
}

export function toPayrollPolicy(record: {
  organizationId: string;
  currency: string;
  currencyPrecision: number;
  roundingMode: PayrollPolicy['roundingMode'];
  frequency: PayrollPolicy['frequency'];
  payBasis: PayrollPolicy['payBasis'];
  fixedMonthDays: number;
  absenceDeductionEnabled: boolean;
  lateDeductionEnabled: boolean;
  lateGraceMinutes: number;
  lateOccurrencesPerDay: number;
  unpaidLeaveDeductionEnabled: boolean;
  createdAt: Date;
  updatedAt: Date;
}): PayrollPolicy {
  return {
    organizationId: record.organizationId,
    currency: record.currency,
    currencyPrecision: record.currencyPrecision,
    roundingMode: record.roundingMode,
    frequency: record.frequency,
    payBasis: record.payBasis,
    fixedMonthDays: record.fixedMonthDays,
    absenceDeductionEnabled: record.absenceDeductionEnabled,
    lateDeductionEnabled: record.lateDeductionEnabled,
    lateGraceMinutes: record.lateGraceMinutes,
    lateOccurrencesPerDay: record.lateOccurrencesPerDay,
    unpaidLeaveDeductionEnabled: record.unpaidLeaveDeductionEnabled,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

export async function loadOrCreatePayrollPolicy(
  database: RbacDatabase,
  organizationId: string,
): Promise<PayrollPolicy> {
  const policy = await database.payrollPolicy.upsert({
    where: { organizationId },
    update: {},
    create: { organizationId },
  });
  return toPayrollPolicy(policy);
}

export const periodInclude = {
  runs: {
    orderBy: { runNumber: 'desc' as const },
    select: { id: true, status: true, runNumber: true },
  },
  createdBy: { select: userReferenceSelect },
} as const;

export type PayrollPeriodRecord = Prisma.PayrollPeriodGetPayload<{
  include: typeof periodInclude;
}>;

export function toPayrollPeriod(record: PayrollPeriodRecord): PayrollPeriod {
  const activeRun = record.runs.find((run) => run.status !== 'CANCELLED') ?? null;
  return {
    id: record.id,
    organizationId: record.organizationId,
    name: record.name,
    startDate: formatIsoDateUtc(record.startDate),
    endDate: formatIsoDateUtc(record.endDate),
    payDate: formatIsoDateUtc(record.payDate),
    frequency: record.frequency,
    notes: record.notes,
    runCount: record.runs.length,
    activeRunId: activeRun?.id ?? null,
    createdBy: record.createdBy
      ? {
          id: record.createdBy.id,
          email: record.createdBy.email,
          firstName: record.createdBy.firstName,
          lastName: record.createdBy.lastName,
        }
      : null,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

export const exclusionInclude = {
  employee: { select: payrollEmployeeSelect },
  createdBy: { select: userReferenceSelect },
} as const;

export type PayrollExclusionRecord = Prisma.PayrollRunExclusionGetPayload<{
  include: typeof exclusionInclude;
}>;

export function toPayrollRunExclusion(record: PayrollExclusionRecord): PayrollRunExclusion {
  return {
    id: record.id,
    employee: toPayrollEmployeeSnapshot(record.employee),
    reason: record.reason,
    createdBy: record.createdBy
      ? {
          id: record.createdBy.id,
          email: record.createdBy.email,
          firstName: record.createdBy.firstName,
          lastName: record.createdBy.lastName,
        }
      : null,
    createdAt: record.createdAt.toISOString(),
  };
}

export const runInclude = {
  period: { include: periodInclude },
  exclusions: { include: exclusionInclude, orderBy: { createdAt: 'asc' as const } },
  createdBy: { select: userReferenceSelect },
  processedBy: { select: userReferenceSelect },
  reviewedBy: { select: userReferenceSelect },
  approvedBy: { select: userReferenceSelect },
  cancelledBy: { select: userReferenceSelect },
  _count: { select: { payslips: true, employees: true } },
} as const;

export type PayrollRunRecord = Prisma.PayrollRunGetPayload<{ include: typeof runInclude }>;

export const adjustmentInclude = {
  createdBy: { select: userReferenceSelect },
} as const;

export type PayrollAdjustmentRecord = Prisma.PayrollAdjustmentGetPayload<{
  include: typeof adjustmentInclude;
}>;

export function toPayrollAdjustment(record: PayrollAdjustmentRecord): PayrollAdjustment {
  return {
    id: record.id,
    runId: record.runId,
    employeeId: record.employeeId,
    runEmployeeId: record.runEmployeeId,
    type: record.type,
    amount: Number(record.amount),
    reason: record.reason,
    status: record.status,
    reversalOfAdjustmentId: record.reversalOfAdjustmentId,
    createdBy: record.createdBy
      ? {
          id: record.createdBy.id,
          email: record.createdBy.email,
          firstName: record.createdBy.firstName,
          lastName: record.createdBy.lastName,
        }
      : null,
    createdAt: record.createdAt.toISOString(),
  };
}

export const runEmployeeInclude = {
  employee: { select: payrollEmployeeSelect },
  adjustments: { include: adjustmentInclude, orderBy: { createdAt: 'asc' as const } },
  payslip: { select: { id: true } },
} as const;

export type PayrollRunEmployeeRecord = Prisma.PayrollRunEmployeeGetPayload<{
  include: typeof runEmployeeInclude;
}>;

export function toPayrollRunEmployee(record: PayrollRunEmployeeRecord): PayrollRunEmployee {
  const calculation = payrollCalculationSchema.parse(record.calculation);
  const netPay = Number(record.netPay);
  const adjustmentsNet = Number(record.adjustmentsNet);
  return {
    id: record.id,
    runId: record.runId,
    employee: toPayrollEmployeeSnapshot(record.employee),
    calculation,
    payableDays: Number(record.payableDays),
    grossEarnings: Number(record.grossEarnings),
    totalDeductions: Number(record.totalDeductions),
    netPay,
    adjustmentsNet,
    adjustedNetPay: scaledToNumber(
      parseDecimalToScaled(String(record.netPay)) +
        parseDecimalToScaled(String(record.adjustmentsNet)),
      4,
    ),
    paymentStatus: record.paymentStatus,
    paymentDate: record.paymentDate ? formatIsoDateUtc(record.paymentDate) : null,
    paymentReference: record.paymentReference,
    paymentNotes: record.paymentNotes,
    adjustments: record.adjustments.map(toPayrollAdjustment),
    payslipId: record.payslip?.id ?? null,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

function toUserReference(
  user: {
    id: string;
    email: string;
    firstName: string;
    lastName: string;
  } | null,
): { id: string; email: string; firstName: string; lastName: string } | null {
  return user
    ? { id: user.id, email: user.email, firstName: user.firstName, lastName: user.lastName }
    : null;
}

export function toPayrollRun(record: PayrollRunRecord): PayrollRun {
  return {
    id: record.id,
    organizationId: record.organizationId,
    period: toPayrollPeriod(record.period),
    runNumber: record.runNumber,
    status: record.status,
    currency: record.currency,
    currencyPrecision: record.currencyPrecision,
    roundingMode: record.roundingMode,
    totalGross: Number(record.totalGross),
    totalDeductions: Number(record.totalDeductions),
    totalNet: Number(record.totalNet),
    employeeCount: record.employeeCount,
    calculationVersion: record.calculationVersion,
    exclusions: record.exclusions.map(toPayrollRunExclusion),
    createdBy: toUserReference(record.createdBy),
    processedBy: toUserReference(record.processedBy),
    processedAt: record.processedAt ? record.processedAt.toISOString() : null,
    reviewedBy: toUserReference(record.reviewedBy),
    reviewedAt: record.reviewedAt ? record.reviewedAt.toISOString() : null,
    reviewedNote: record.reviewedNote,
    approvedBy: toUserReference(record.approvedBy),
    approvedAt: record.approvedAt ? record.approvedAt.toISOString() : null,
    approvalNote: record.approvalNote,
    rejectionReason: record.rejectionReason,
    cancelledBy: toUserReference(record.cancelledBy),
    cancelledAt: record.cancelledAt ? record.cancelledAt.toISOString() : null,
    cancellationReason: record.cancellationReason,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

export function toPayrollRunDetail(
  record: PayrollRunRecord,
  employees: PayrollRunEmployeeRecord[],
): PayrollRunDetail {
  return {
    ...toPayrollRun(record),
    employees: employees.map(toPayrollRunEmployee),
    payslipCount: record._count.payslips,
  };
}

export function selfPayrollAccessDenied(): never {
  throw new ApiError(
    403,
    API_ERROR_CODES.PAYSLIP_SELF_ACCESS_DENIED,
    'You can only access your own payslips.',
  );
}

export function payrollConflict(code: string, message: string): never {
  throw new ApiError(409, code, message);
}

export const payrollRunInclude = runInclude;
export const payrollRunEmployeeInclude = runEmployeeInclude;

export async function loadRunRecord(
  database: RbacDatabase,
  organizationId: string,
  runId: string,
): Promise<PayrollRunRecord> {
  const run = await database.payrollRun.findFirst({
    where: { id: runId, organizationId },
    include: runInclude,
  });
  if (!run) {
    throw new ApiError(404, API_ERROR_CODES.NOT_FOUND, 'Payroll run was not found.');
  }
  return run;
}

export async function loadRunEmployees(
  database: RbacDatabase,
  organizationId: string,
  runId: string,
): Promise<PayrollRunEmployeeRecord[]> {
  return database.payrollRunEmployee.findMany({
    where: { organizationId, runId },
    include: runEmployeeInclude,
    orderBy: [
      { employee: { firstName: 'asc' } },
      { employee: { lastName: 'asc' } },
      { employeeId: 'asc' },
    ],
  });
}
