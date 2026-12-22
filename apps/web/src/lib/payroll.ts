import type {
  PayrollAdjustmentStatus,
  PayrollAdjustmentType,
  PayrollCalculationType,
  PayrollComponentType,
  PayrollFrequency,
  PayrollPayBasis,
  PayrollPaymentStatus,
  PayrollPercentageBase,
  PayrollRoundingMode,
  PayrollRunStatus,
  PermissionKey,
} from '@peoplecore/shared';
import type { BadgeTone } from '../components/ui/badge';

export const PAYROLL_PERMISSIONS: readonly PermissionKey[] = [
  'payroll.view',
  'payroll.manage',
  'payroll.process',
  'payroll.review',
  'payroll.approve',
  'payroll.pay',
  'payroll.reports.view',
  'payroll.self_view',
  'salary_structures.manage',
  'employee_compensation.view',
  'employee_compensation.manage',
];

export const PAYROLL_RUN_VIEW_PERMISSIONS: readonly PermissionKey[] = [
  'payroll.view',
  'payroll.manage',
  'payroll.process',
  'payroll.review',
  'payroll.approve',
  'payroll.pay',
];

export const PAYSLIP_ADMIN_PERMISSIONS: readonly PermissionKey[] = [
  'payroll.view',
  'payroll.manage',
  'payroll.process',
  'payroll.review',
  'payroll.approve',
  'payroll.pay',
];

const runStatusLabels: Record<PayrollRunStatus, string> = {
  DRAFT: 'Draft',
  PROCESSING: 'Processing',
  REVIEWED: 'Reviewed',
  APPROVED: 'Approved',
  PAID: 'Paid',
  CANCELLED: 'Cancelled',
};

const runStatusTones: Record<PayrollRunStatus, BadgeTone> = {
  DRAFT: 'neutral',
  PROCESSING: 'brass',
  REVIEWED: 'brass',
  APPROVED: 'sage',
  PAID: 'sage',
  CANCELLED: 'danger',
};

const paymentStatusLabels: Record<PayrollPaymentStatus, string> = {
  PENDING: 'Pending',
  PAID: 'Paid',
  FAILED: 'Failed',
};

const paymentStatusTones: Record<PayrollPaymentStatus, BadgeTone> = {
  PENDING: 'brass',
  PAID: 'sage',
  FAILED: 'danger',
};

const frequencyLabels: Record<PayrollFrequency, string> = {
  MONTHLY: 'Monthly',
  BIWEEKLY: 'Biweekly',
  WEEKLY: 'Weekly',
};

const roundingModeLabels: Record<PayrollRoundingMode, string> = {
  HALF_UP: 'Half up',
  HALF_EVEN: 'Half even',
  FLOOR: 'Floor',
  CEIL: 'Ceil',
};

const payBasisLabels: Record<PayrollPayBasis, string> = {
  CALENDAR_DAYS: 'Calendar days',
  FIXED_30_DAYS: 'Fixed 30 days',
};

const componentTypeLabels: Record<PayrollComponentType, string> = {
  EARNING: 'Earning',
  DEDUCTION: 'Deduction',
};

const calculationTypeLabels: Record<PayrollCalculationType, string> = {
  FIXED: 'Fixed amount',
  PERCENTAGE: 'Percentage',
};

const percentageBaseLabels: Record<PayrollPercentageBase, string> = {
  BASIC: 'Basic salary',
  GROSS_EARNINGS: 'Gross earnings',
};

const adjustmentTypeLabels: Record<PayrollAdjustmentType, string> = {
  EARNING: 'Earning adjustment',
  DEDUCTION: 'Deduction adjustment',
};

const adjustmentStatusLabels: Record<PayrollAdjustmentStatus, string> = {
  ACTIVE: 'Active',
  REVERSED: 'Reversed',
};

export function payrollRunStatusLabel(status: PayrollRunStatus): string {
  return runStatusLabels[status];
}

export function payrollRunStatusTone(status: PayrollRunStatus): BadgeTone {
  return runStatusTones[status];
}

export function payrollRunStatusDescription(status: PayrollRunStatus): string {
  switch (status) {
    case 'DRAFT':
      return 'Not calculated yet or waiting for processing.';
    case 'PROCESSING':
      return 'Calculation stored; awaiting review.';
    case 'REVIEWED':
      return 'Reviewed; awaiting approval and payslip issue.';
    case 'APPROVED':
      return 'Approved with immutable snapshots and issued payslips.';
    case 'PAID':
      return 'Every included employee is marked paid.';
    case 'CANCELLED':
      return 'Cancelled with a recorded reason; retained for history.';
  }
}

export function paymentStatusLabel(status: PayrollPaymentStatus): string {
  return paymentStatusLabels[status];
}

export function paymentStatusTone(status: PayrollPaymentStatus): BadgeTone {
  return paymentStatusTones[status];
}

export function payrollFrequencyLabel(frequency: PayrollFrequency): string {
  return frequencyLabels[frequency];
}

export function roundingModeLabel(mode: PayrollRoundingMode): string {
  return roundingModeLabels[mode];
}

export function payBasisLabel(basis: PayrollPayBasis): string {
  return payBasisLabels[basis];
}

export function componentTypeLabel(type: PayrollComponentType): string {
  return componentTypeLabels[type];
}

export function calculationTypeLabel(type: PayrollCalculationType): string {
  return calculationTypeLabels[type];
}

export function percentageBaseLabel(base: PayrollPercentageBase): string {
  return percentageBaseLabels[base];
}

export function adjustmentTypeLabel(type: PayrollAdjustmentType): string {
  return adjustmentTypeLabels[type];
}

export function adjustmentStatusLabel(status: PayrollAdjustmentStatus): string {
  return adjustmentStatusLabels[status];
}

export function formatMoney(value: number, currency: string, precision = 2): string {
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency,
      minimumFractionDigits: precision,
      maximumFractionDigits: precision,
    }).format(value);
  } catch {
    return `${currency} ${value.toFixed(precision)}`;
  }
}

export function formatSignedMoney(value: number, currency: string, precision = 2): string {
  const sign = value > 0 ? '+' : value < 0 ? '−' : '';
  return `${sign}${formatMoney(Math.abs(value), currency, precision)}`;
}

export function formatDecimal(value: number): string {
  return new Intl.NumberFormat(undefined, { maximumFractionDigits: 4 }).format(value);
}

export function employeeFullName(employee: { firstName: string; lastName: string }): string {
  return `${employee.firstName} ${employee.lastName}`;
}
