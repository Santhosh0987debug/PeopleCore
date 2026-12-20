import type { LeaveCalculation } from '@peoplecore/shared';
import { Badge } from '../ui/badge';
import { formatIsoDate } from '../../lib/attendance';
import { formatDays } from '../../lib/leave';

const excludedReasonLabels: Record<string, string> = {
  HOLIDAY: 'Holiday',
  WEEKLY_OFF: 'Weekly off',
};

export function LeaveCalculationCard({
  calculation,
  compact = false,
}: {
  calculation: LeaveCalculation;
  compact?: boolean;
}) {
  return (
    <div className={compact ? 'space-y-4' : 'border border-ink-900/15 bg-bone-50/70 p-5 sm:p-6'}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="font-mono text-[8px] uppercase tracking-[0.18em] text-clay-600">
            Calculated leave days
          </p>
          <p className="mt-2 font-display text-[30px] leading-none tracking-[-0.03em] text-ink-950">
            {formatDays(calculation.totalDays)}
          </p>
          <p className="mt-1.5 font-mono text-[8px] uppercase tracking-[0.08em] text-ink-500">
            Leave year {calculation.leaveYear}
            {calculation.policy ? ` · ${calculation.policy.name}` : ''}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="outline">{calculation.leaveType.name}</Badge>
          {calculation.leaveType.isPaid ? (
            <Badge tone="sage">Paid</Badge>
          ) : (
            <Badge tone="neutral">Unpaid</Badge>
          )}
          {calculation.policy ? (
            <Badge tone={calculation.policy.allowNegativeBalance ? 'brass' : 'outline'}>
              {calculation.policy.allowNegativeBalance
                ? 'Negative balance allowed'
                : 'Balance checked'}
            </Badge>
          ) : null}
        </div>
      </div>

      <div>
        <p className="font-mono text-[8px] uppercase tracking-[0.16em] text-ink-500">
          Working dates included ({calculation.workingDates.length})
        </p>
        {calculation.workingDates.length === 0 ? (
          <p className="mt-2 text-[10px] leading-5 text-ink-500">
            No working dates fall inside this range.
          </p>
        ) : (
          <div className="mt-2 flex max-h-52 flex-wrap gap-1.5 overflow-y-auto pr-1">
            {calculation.workingDates.map((date) => (
              <span
                key={date}
                className="border border-ink-900/15 bg-bone-50 px-2 py-1 font-mono text-[8px] text-ink-700"
              >
                {formatIsoDate(date)}
              </span>
            ))}
          </div>
        )}
      </div>

      {calculation.excludedDates.length > 0 ? (
        <div>
          <p className="font-mono text-[8px] uppercase tracking-[0.16em] text-ink-500">
            Excluded holidays and weekly offs ({calculation.excludedDates.length})
          </p>
          <div className="mt-2 flex max-h-36 flex-wrap gap-1.5 overflow-y-auto pr-1">
            {calculation.excludedDates.map((entry) => (
              <span
                key={`${entry.date}:${entry.reason}`}
                className="inline-flex items-center gap-1.5 border border-ink-900/12 bg-bone-200/40 px-2 py-1 font-mono text-[8px] text-ink-600"
              >
                {formatIsoDate(entry.date)}
                <span className="text-ink-400">·</span>
                {excludedReasonLabels[entry.reason] ?? entry.reason}
              </span>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
