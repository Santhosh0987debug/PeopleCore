import type { LeaveBalanceTransaction } from '@peoplecore/shared';
import { formatDateTimeInTimeZone, formatIsoDate } from '../../lib/attendance';
import { formatSignedDays } from '../../lib/leave';
import { LeaveTransactionTypeBadge } from './leave-status-badge';

interface LeaveTransactionListProps {
  transactions: LeaveBalanceTransaction[];
  timezone: string;
  emptyMessage?: string;
}

export function LeaveTransactionList({
  transactions,
  timezone,
  emptyMessage = 'No ledger entries have been recorded for this selection.',
}: LeaveTransactionListProps) {
  if (transactions.length === 0) {
    return (
      <div className="border border-ink-900/15 bg-bone-50/60 px-5 py-5">
        <p className="text-[11px] leading-6 text-ink-600">{emptyMessage}</p>
      </div>
    );
  }

  return (
    <div className="border border-ink-900/15">
      <div className="hidden border-b border-ink-900/15 bg-bone-200/30 px-5 py-2.5 font-mono text-[7px] uppercase tracking-[0.14em] text-ink-500 lg:grid lg:grid-cols-[minmax(0,0.9fr)_118px_92px_118px_minmax(0,1.5fr)_130px] lg:gap-3">
        <span>Leave type</span>
        <span>Entry</span>
        <span>Quantity</span>
        <span>Effective date</span>
        <span>Reason</span>
        <span>Recorded</span>
      </div>
      <ul className="divide-y divide-ink-900/10">
        {transactions.map((transaction) => {
          const negative = transaction.quantity < 0;
          return (
            <li
              key={transaction.id}
              className="grid gap-2 bg-bone-50/40 px-4 py-4 sm:px-5 lg:grid-cols-[minmax(0,0.9fr)_118px_92px_118px_minmax(0,1.5fr)_130px] lg:items-start lg:gap-3"
            >
              <div className="min-w-0">
                <p className="text-[11px] font-semibold text-ink-900">
                  {transaction.leaveType.name}
                </p>
                <p className="font-mono text-[8px] uppercase tracking-[0.06em] text-ink-500">
                  {transaction.leaveType.code} · {transaction.leaveYear}
                </p>
              </div>
              <div>
                <LeaveTransactionTypeBadge type={transaction.transactionType} />
              </div>
              <p
                className={`font-mono text-[11px] font-semibold ${
                  negative ? 'text-clay-600' : 'text-sage-600'
                }`}
              >
                {formatSignedDays(transaction.quantity)}
              </p>
              <p className="font-mono text-[9px] text-ink-600">
                {formatIsoDate(transaction.effectiveDate)}
              </p>
              <div className="min-w-0">
                <p className="text-[10px] leading-5 text-ink-700">{transaction.reason}</p>
                {transaction.leaveRequestId ? (
                  <p className="mt-0.5 font-mono text-[8px] uppercase tracking-[0.06em] text-ink-400">
                    Leave request {transaction.leaveRequestId.slice(0, 8)}
                    {transaction.reversalOfTransactionId ? ' · reversal' : ''}
                  </p>
                ) : null}
              </div>
              <div className="min-w-0">
                <p className="font-mono text-[8px] text-ink-600">
                  {formatDateTimeInTimeZone(transaction.createdAt, timezone)}
                </p>
                <p className="mt-0.5 truncate text-[9px] text-ink-500">
                  {transaction.actor
                    ? `${transaction.actor.firstName} ${transaction.actor.lastName}`
                    : 'System'}
                </p>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
