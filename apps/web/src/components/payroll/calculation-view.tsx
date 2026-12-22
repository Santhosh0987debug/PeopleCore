import type { PayrollCalculation, PayrollCalculationLine } from '@peoplecore/shared';
import { formatDays } from '../../lib/leave';
import {
  calculationTypeLabel,
  formatDecimal,
  formatMoney,
  roundingModeLabel,
} from '../../lib/payroll';
import { Badge } from '../ui/badge';

interface CalculationViewProps {
  calculation: PayrollCalculation;
  dense?: boolean;
}

function LineTable({
  lines,
  currency,
  precision,
  emptyLabel,
}: {
  lines: PayrollCalculationLine[];
  currency: string;
  precision: number;
  emptyLabel: string;
}) {
  if (lines.length === 0) {
    return <p className="px-4 py-4 text-[10px] leading-5 text-ink-500">{emptyLabel}</p>;
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[540px] text-left">
        <thead className="bg-bone-200/45">
          <tr className="font-mono text-[8px] uppercase tracking-[0.1em] text-ink-500">
            <th className="px-4 py-2.5 font-medium">Component</th>
            <th className="px-4 py-2.5 font-medium">Method</th>
            <th className="px-4 py-2.5 text-right font-medium">Base</th>
            <th className="px-4 py-2.5 text-right font-medium">Rate</th>
            <th className="px-4 py-2.5 text-right font-medium">Amount</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-ink-900/10">
          {lines.map((line) => (
            <tr key={`${line.code}:${line.componentId ?? line.name}`}>
              <td className="px-4 py-2.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[10px] font-semibold text-ink-900">{line.name}</span>
                  <span className="font-mono text-[8px] uppercase tracking-[0.08em] text-ink-400">
                    {line.code}
                  </span>
                  {line.isBasic ? <Badge tone="outline">Basic</Badge> : null}
                  {line.prorated ? <Badge tone="brass">Prorated</Badge> : null}
                </div>
              </td>
              <td className="px-4 py-2.5 text-[10px] text-ink-600">
                {calculationTypeLabel(line.calculationType)}
              </td>
              <td className="px-4 py-2.5 text-right font-mono text-[10px] text-ink-600">
                {line.baseAmount === null ? '—' : formatMoney(line.baseAmount, currency, precision)}
              </td>
              <td className="px-4 py-2.5 text-right font-mono text-[10px] text-ink-600">
                {line.rate === null ? '—' : `${formatDecimal(line.rate)}%`}
              </td>
              <td className="px-4 py-2.5 text-right font-mono text-[10px] font-semibold text-ink-900">
                {formatMoney(line.amount, currency, precision)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function PayrollCalculationView({ calculation, dense = false }: CalculationViewProps) {
  const { currency, precision } = calculation;
  const attendance = calculation.attendance;

  return (
    <div className={dense ? 'space-y-3' : 'space-y-4'}>
      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
        <div className="border border-ink-900/12 bg-bone-200/30 px-3.5 py-3">
          <p className="font-mono text-[7px] uppercase tracking-[0.12em] text-ink-400">
            Payable days
          </p>
          <p className="mt-1.5 font-mono text-[12px] font-semibold text-ink-950">
            {formatDays(attendance.payableDays)}
          </p>
          <p className="mt-1 text-[9px] leading-4 text-ink-500">
            {attendance.employedDays} employed of {attendance.denominatorDays} base days
          </p>
        </div>
        <div className="border border-ink-900/12 bg-bone-200/30 px-3.5 py-3">
          <p className="font-mono text-[7px] uppercase tracking-[0.12em] text-ink-400">
            Attendance
          </p>
          <p className="mt-1.5 text-[10px] leading-5 text-ink-800">
            {attendance.presentDays} present · {attendance.absentDays} absent ·{' '}
            {attendance.halfDays} half · {attendance.lateOccurrences} late
          </p>
          <p className="mt-1 text-[9px] leading-4 text-ink-500">
            {attendance.holidayDays} holidays · {attendance.weeklyOffDays} weekly offs
          </p>
        </div>
        <div className="border border-ink-900/12 bg-bone-200/30 px-3.5 py-3">
          <p className="font-mono text-[7px] uppercase tracking-[0.12em] text-ink-400">Leave</p>
          <p className="mt-1.5 text-[10px] leading-5 text-ink-800">
            {formatDays(attendance.paidLeaveDays)} paid · {formatDays(attendance.unpaidLeaveDays)}{' '}
            unpaid
          </p>
          <p className="mt-1 text-[9px] leading-4 text-ink-500">
            Late deducted: {formatDays(attendance.lateDeductedDays)}
          </p>
        </div>
        <div className="border border-ink-900/12 bg-bone-200/30 px-3.5 py-3">
          <p className="font-mono text-[7px] uppercase tracking-[0.12em] text-ink-400">
            Currency & rounding
          </p>
          <p className="mt-1.5 font-mono text-[11px] font-semibold text-ink-950">
            {currency} · {precision} dp
          </p>
          <p className="mt-1 text-[9px] leading-4 text-ink-500">
            {roundingModeLabel(calculation.roundingMode)} ·{' '}
            {calculation.policy.payBasis === 'CALENDAR_DAYS'
              ? 'Calendar days'
              : `Fixed ${calculation.policy.fixedMonthDays}-day month`}
          </p>
        </div>
      </div>

      {calculation.segments.length > 0 ? (
        <div className="border border-ink-900/12">
          <div className="border-b border-ink-900/10 bg-bone-200/35 px-4 py-2.5">
            <p className="font-mono text-[8px] uppercase tracking-[0.14em] text-clay-600">
              Effective compensation segments
            </p>
          </div>
          <ul className="divide-y divide-ink-900/10">
            {calculation.segments.map((segment) => (
              <li
                key={`${segment.compensationId}:${segment.effectiveFrom}`}
                className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-[10px] text-ink-700"
              >
                <span>
                  <span className="font-semibold text-ink-900">
                    {segment.structureName} ({segment.structureCode})
                  </span>{' '}
                  · {formatMoney(segment.monthlySalary, currency, precision)} monthly
                </span>
                <span className="font-mono text-[9px] text-ink-500">
                  {segment.effectiveFrom} → {segment.effectiveTo} · {segment.segmentDays} days /{' '}
                  {segment.segmentUnits} units
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="overflow-hidden border border-ink-900/12">
        <div className="border-b border-ink-900/10 bg-bone-200/35 px-4 py-2.5">
          <p className="font-mono text-[8px] uppercase tracking-[0.14em] text-clay-600">Earnings</p>
        </div>
        <LineTable
          lines={calculation.earnings}
          currency={currency}
          precision={precision}
          emptyLabel="No earnings were calculated."
        />
        <div className="border-t border-ink-900/10 bg-bone-200/35 px-4 py-2.5">
          <p className="font-mono text-[8px] uppercase tracking-[0.14em] text-clay-600">
            Deductions
          </p>
        </div>
        <LineTable
          lines={calculation.deductions}
          currency={currency}
          precision={precision}
          emptyLabel="No configured deductions applied to this employee."
        />
      </div>

      <div className="grid gap-3 border border-ink-900/15 bg-bone-50/70 p-4 sm:grid-cols-3">
        <div>
          <p className="font-mono text-[8px] uppercase tracking-[0.12em] text-ink-400">
            Gross earnings
          </p>
          <p className="mt-1.5 font-mono text-[14px] font-semibold text-ink-950">
            {formatMoney(calculation.grossEarnings, currency, precision)}
          </p>
        </div>
        <div>
          <p className="font-mono text-[8px] uppercase tracking-[0.12em] text-ink-400">
            Total deductions
          </p>
          <p className="mt-1.5 font-mono text-[14px] font-semibold text-ink-950">
            {formatMoney(calculation.totalDeductions, currency, precision)}
          </p>
        </div>
        <div>
          <p className="font-mono text-[8px] uppercase tracking-[0.12em] text-ink-400">Net pay</p>
          <p className="mt-1.5 font-mono text-[16px] font-semibold text-ink-950">
            {formatMoney(calculation.netPay, currency, precision)}
          </p>
        </div>
      </div>

      {calculation.warnings.length > 0 ? (
        <ul className="space-y-1.5 border border-brass-500/30 bg-brass-400/[0.06] px-4 py-3">
          {calculation.warnings.map((warning) => (
            <li key={warning} className="text-[10px] leading-5 text-ink-700">
              <span className="mr-2 font-mono text-[8px] uppercase tracking-[0.1em] text-brass-600">
                Warning
              </span>
              {warning}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
