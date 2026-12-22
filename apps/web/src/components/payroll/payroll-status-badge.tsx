import type { PayrollPaymentStatus, PayrollRunStatus } from '@peoplecore/shared';
import {
  paymentStatusLabel,
  paymentStatusTone,
  payrollRunStatusLabel,
  payrollRunStatusTone,
} from '../../lib/payroll';
import { Badge } from '../ui/badge';

export function PayrollRunStatusBadge({ status }: { status: PayrollRunStatus }) {
  return <Badge tone={payrollRunStatusTone(status)}>{payrollRunStatusLabel(status)}</Badge>;
}

export function PaymentStatusBadge({ status }: { status: PayrollPaymentStatus }) {
  return <Badge tone={paymentStatusTone(status)}>{paymentStatusLabel(status)}</Badge>;
}
