import type { LeaveBalance } from '@peoplecore/shared';
import { Badge } from '../ui/badge';
import { formatDateTimeInTimeZone } from '../../lib/attendance';
import { formatDays } from '../../lib/leave';

export function LeaveBalanceCard({
  balance,
  timezone,
  detailed = false,
}: {
  balance: LeaveBalance;
  timezone: string;
  detailed?: boolean;
}) {
  const negative = balance.remainingBalance < 0;

  return (
    <div className="border border-ink-900/15 bg-bone-50/70 p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-[12px] font-semibold text-ink-900">{balance.leaveType.name}</h3>
            <Badge tone="outline">{balance.leaveType.code}</Badge>
            {balance.leaveType.isPaid ? (
              <Badge tone="sage">Paid</Badge>
            ) : (
              <Badge tone="neutral">Unpaid</Badge>
            )}
          </div>
          <p className="mt-1 font-mono text-[8px] uppercase tracking-[0.08em] text-ink-500">
            Leave year {balance.leaveYear}
          </p>
        </div>
        <div className="text-right">
          <p className="font-mono text-[8px] uppercase tracking-[0.12em] text-ink-500">Remaining</p>
          <p
            className={`mt-1 font-display text-[28px] leading-none tracking-[-0.03em] ${
              negative ? 'text-clay-600' : 'text-ink-950'
            }`}
          >
            {formatDays(balance.remainingBalance)}
          </p>
        </div>
      </div>

      <dl className="mt-4 grid grid-cols-2 gap-2 border-t border-ink-900/10 pt-3 sm:grid-cols-3">
        <BalanceMetric label="Available" value={formatDays(balance.availableBalance)} />
        <BalanceMetric label="Pending" value={formatDays(balance.pendingBalance)} />
        <BalanceMetric label="Used" value={formatDays(balance.usedBalance)} />
        {detailed ? (
          <>
            <BalanceMetric label="Opening" value={formatDays(balance.openingBalance)} />
            <BalanceMetric label="Granted" value={formatDays(balance.grantedBalance)} />
            <BalanceMetric label="Adjusted" value={formatSigned(balance.adjustedBalance)} />
          </>
        ) : null}
      </dl>

      {detailed ? (
        <p className="mt-3 border-t border-ink-900/10 pt-2.5 font-mono text-[8px] uppercase tracking-[0.06em] text-ink-400">
          Updated {formatDateTimeInTimeZone(balance.updatedAt, timezone)}
        </p>
      ) : null}
    </div>
  );
}

function BalanceMetric({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="font-mono text-[8px] uppercase tracking-[0.1em] text-ink-400">{label}</dt>
      <dd className="mt-1 font-mono text-[10px] font-semibold text-ink-800">{value}</dd>
    </div>
  );
}

function formatSigned(days: number): string {
  const rounded = Math.round(days * 100) / 100;
  const sign = rounded > 0 ? '+' : rounded < 0 ? '-' : '';
  const value = Number.isInteger(Math.abs(rounded))
    ? String(Math.abs(rounded))
    : Math.abs(rounded).toFixed(1);
  return `${sign}${value} ${Math.abs(rounded) === 1 ? 'day' : 'days'}`;
}
