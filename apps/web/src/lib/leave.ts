import type {
  HalfDayPeriod,
  LeaveBalanceTransactionType,
  LeaveCancellationStatus,
  LeaveRequestStatus,
} from '@peoplecore/shared';

const requestStatusLabels: Record<LeaveRequestStatus, string> = {
  DRAFT: 'Draft',
  PENDING: 'Pending approval',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  CANCELLED: 'Cancelled',
};

const cancellationStatusLabels: Record<LeaveCancellationStatus, string> = {
  PENDING: 'Cancellation pending',
  APPROVED: 'Cancellation approved',
  REJECTED: 'Cancellation rejected',
};

const transactionTypeLabels: Record<LeaveBalanceTransactionType, string> = {
  OPENING: 'Opening balance',
  GRANT: 'Grant',
  ADJUSTMENT: 'Adjustment',
  CARRY_FORWARD: 'Carry forward',
  LEAVE_USED: 'Leave used',
  LEAVE_REVERSAL: 'Leave reversal',
};

const halfDayPeriodLabels: Record<HalfDayPeriod, string> = {
  MORNING: 'Morning',
  AFTERNOON: 'Afternoon',
};

export function leaveRequestStatusLabel(status: LeaveRequestStatus): string {
  return requestStatusLabels[status];
}

export function leaveCancellationStatusLabel(status: LeaveCancellationStatus): string {
  return cancellationStatusLabels[status];
}

export function leaveTransactionTypeLabel(type: LeaveBalanceTransactionType): string {
  return transactionTypeLabels[type];
}

export function halfDayPeriodLabel(period: HalfDayPeriod): string {
  return halfDayPeriodLabels[period];
}

/** Format a day quantity without trailing zeros (for example `1.5` or `2`). */
export function formatDays(days: number): string {
  const rounded = Math.round(days * 100) / 100;
  const formatted = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
  return `${formatted} ${Math.abs(rounded) === 1 ? 'day' : 'days'}`;
}

/** Format a signed day quantity with an explicit plus or minus marker. */
export function formatSignedDays(days: number): string {
  const rounded = Math.round(days * 100) / 100;
  const value = Number.isInteger(rounded)
    ? String(Math.abs(rounded))
    : Math.abs(rounded).toFixed(1);
  const sign = rounded > 0 ? '+' : rounded < 0 ? '-' : '';
  const unit = Math.abs(rounded) === 1 ? 'day' : 'days';
  return `${sign}${value} ${unit}`;
}

/** Human-readable month index (1–12) for policy leave-year starts. */
export function monthName(month: number): string {
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    return `Month ${month}`;
  }

  return new Intl.DateTimeFormat(undefined, {
    timeZone: 'UTC',
    month: 'long',
  }).format(new Date(Date.UTC(2024, month - 1, 1)));
}
