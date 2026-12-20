import type {
  LeaveBalanceTransactionType,
  LeaveCancellationStatus,
  LeaveRequestStatus,
} from '@peoplecore/shared';
import { Badge, type BadgeTone } from '../ui/badge';
import {
  leaveCancellationStatusLabel,
  leaveRequestStatusLabel,
  leaveTransactionTypeLabel,
} from '../../lib/leave';

const requestTones: Record<LeaveRequestStatus, BadgeTone> = {
  DRAFT: 'outline',
  PENDING: 'brass',
  APPROVED: 'sage',
  REJECTED: 'danger',
  CANCELLED: 'neutral',
};

const cancellationTones: Record<LeaveCancellationStatus, BadgeTone> = {
  PENDING: 'brass',
  APPROVED: 'sage',
  REJECTED: 'danger',
};

const transactionTones: Record<LeaveBalanceTransactionType, BadgeTone> = {
  OPENING: 'outline',
  GRANT: 'sage',
  ADJUSTMENT: 'clay',
  CARRY_FORWARD: 'brass',
  LEAVE_USED: 'neutral',
  LEAVE_REVERSAL: 'sage',
};

export function LeaveRequestStatusBadge({ status }: { status: LeaveRequestStatus }) {
  return <Badge tone={requestTones[status]}>{leaveRequestStatusLabel(status)}</Badge>;
}

export function LeaveCancellationStatusBadge({ status }: { status: LeaveCancellationStatus }) {
  return <Badge tone={cancellationTones[status]}>{leaveCancellationStatusLabel(status)}</Badge>;
}

export function LeaveTransactionTypeBadge({ type }: { type: LeaveBalanceTransactionType }) {
  return <Badge tone={transactionTones[type]}>{leaveTransactionTypeLabel(type)}</Badge>;
}
