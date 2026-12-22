import {
  payrollReportQuerySchema,
  type PayrollComparisonReportData,
  type PayrollComponentsReportData,
  type PayrollDepartmentReportData,
  type PayrollEmployeeReportData,
  type PayrollPaymentReportData,
  type PayrollReportQuery,
  type PayrollSummaryReportData,
} from '@peoplecore/shared';
import { useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../auth/auth-context';
import { FormAlert } from '../../components/auth/form-alert';
import { TextField } from '../../components/auth/field';
import { Icon } from '../../components/icons';
import { PayrollPageHeader } from '../../components/payroll/payroll-page-header';
import {
  PayrollRunStatusBadge,
  PaymentStatusBadge,
} from '../../components/payroll/payroll-status-badge';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { ErrorPanel } from '../../components/ui/error-panel';
import { LoadingPanel } from '../../components/ui/loading-panel';
import { SelectField } from '../../components/ui/select-field';
import { describeApiError } from '../../lib/api-errors';
import { cn } from '../../lib/cn';
import {
  employeeFullName,
  formatMoney,
  formatSignedMoney,
  PAYROLL_RUN_VIEW_PERMISSIONS,
  payrollRunStatusLabel,
} from '../../lib/payroll';
import {
  fetchPayrollComparisonReport,
  fetchPayrollComponentsReport,
  fetchPayrollDepartmentReport,
  fetchPayrollEmployeeReport,
  fetchPayrollPaymentReport,
  fetchPayrollPeriods,
  fetchPayrollPolicy,
  fetchPayrollRuns,
  fetchPayrollSummaryReport,
} from '../../lib/payroll-api';
import { useAsyncData } from '../../lib/use-async-data';

type ReportTab = 'summary' | 'employees' | 'departments' | 'components' | 'payments' | 'comparison';

const reportTabs: Array<{ id: ReportTab; label: string; description: string }> = [
  {
    id: 'summary',
    label: 'Run summary',
    description: 'Approved and paid runs with gross, deductions, net, and payment counts.',
  },
  {
    id: 'employees',
    label: 'Employee-wise',
    description: 'Totals per employee across every approved or paid run in the filter.',
  },
  {
    id: 'departments',
    label: 'Department-wise',
    description: 'Payroll cost and payment progress grouped by the employee snapshot department.',
  },
  {
    id: 'components',
    label: 'Earnings & deductions',
    description: 'Component-level totals from the stored calculation snapshots.',
  },
  {
    id: 'payments',
    label: 'Payment status',
    description: 'Employee counts and amounts by current payment status.',
  },
  {
    id: 'comparison',
    label: 'Period comparison',
    description: 'Sequential deltas between the selected runs in period order.',
  },
];

type ReportResult =
  | { kind: 'summary'; data: PayrollSummaryReportData }
  | { kind: 'employees'; data: PayrollEmployeeReportData }
  | { kind: 'departments'; data: PayrollDepartmentReportData }
  | { kind: 'components'; data: PayrollComponentsReportData }
  | { kind: 'payments'; data: PayrollPaymentReportData }
  | { kind: 'comparison'; data: PayrollComparisonReportData };

const PAGE_SIZE = 10;

function loadReport(
  tab: ReportTab,
  query: PayrollReportQuery,
  signal: AbortSignal,
): Promise<ReportResult> {
  switch (tab) {
    case 'summary':
      return fetchPayrollSummaryReport(query, signal).then((data) => ({
        kind: 'summary' as const,
        data,
      }));
    case 'employees':
      return fetchPayrollEmployeeReport(query, signal).then((data) => ({
        kind: 'employees' as const,
        data,
      }));
    case 'departments':
      return fetchPayrollDepartmentReport(query, signal).then((data) => ({
        kind: 'departments' as const,
        data,
      }));
    case 'components':
      return fetchPayrollComponentsReport(query, signal).then((data) => ({
        kind: 'components' as const,
        data,
      }));
    case 'payments':
      return fetchPayrollPaymentReport(query, signal).then((data) => ({
        kind: 'payments' as const,
        data,
      }));
    case 'comparison':
      return fetchPayrollComparisonReport(query, signal).then((data) => ({
        kind: 'comparison' as const,
        data,
      }));
  }
}

interface ReportColumn<T> {
  header: string;
  align?: 'left' | 'right';
  render: (row: T) => ReactNode;
  className?: string;
}

function ReportTable<T>({
  columns,
  rows,
  rowKey,
  emptyMessage,
  footer,
}: {
  columns: Array<ReportColumn<T>>;
  rows: T[];
  rowKey: (row: T, index: number) => string;
  emptyMessage: string;
  footer?: ReactNode;
}) {
  const [page, setPage] = useState(1);
  const totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));

  if (rows.length === 0) {
    return (
      <div className="border border-ink-900/12 bg-bone-200/25 px-4 py-6 text-[10px] leading-5 text-ink-600">
        {emptyMessage}
      </div>
    );
  }

  const safePage = Math.min(page, totalPages);
  const pageRows = rows.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  return (
    <div className="space-y-3">
      <div className="overflow-x-auto border border-ink-900/15 bg-bone-50/70">
        <table className="w-full min-w-[760px] text-left">
          <thead className="bg-bone-200/50">
            <tr className="font-mono text-[8px] uppercase tracking-[0.1em] text-ink-500">
              {columns.map((column) => (
                <th
                  key={column.header}
                  className={cn(
                    'whitespace-nowrap px-4 py-3 font-medium',
                    column.align === 'right' ? 'text-right' : 'text-left',
                  )}
                >
                  {column.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-ink-900/10">
            {pageRows.map((row, index) => (
              <tr key={rowKey(row, (safePage - 1) * PAGE_SIZE + index)}>
                {columns.map((column) => (
                  <td
                    key={column.header}
                    className={cn(
                      'px-4 py-3 align-top text-[10px] text-ink-700',
                      column.align === 'right' ? 'text-right' : 'text-left',
                      column.className,
                    )}
                  >
                    {column.render(row)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 text-[10px] text-ink-500">
        <p>
          {footer ?? (
            <>
              Showing {(safePage - 1) * PAGE_SIZE + 1}–{Math.min(safePage * PAGE_SIZE, rows.length)}{' '}
              of {rows.length}
            </>
          )}
        </p>
        {totalPages > 1 ? (
          <div className="flex items-center gap-2">
            <span className="font-mono text-[8px] uppercase tracking-[0.08em] text-ink-400">
              Page {safePage} of {totalPages}
            </span>
            <Button
              size="sm"
              variant="secondary"
              disabled={safePage <= 1}
              onClick={() => setPage(Math.max(1, safePage - 1))}
            >
              Previous
            </Button>
            <Button
              size="sm"
              variant="secondary"
              disabled={safePage >= totalPages}
              onClick={() => setPage(Math.min(totalPages, safePage + 1))}
            >
              Next
            </Button>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function TotalsCard({
  label,
  value,
  hint,
  emphasis = false,
}: {
  label: string;
  value: string;
  hint?: string;
  emphasis?: boolean;
}) {
  return (
    <div
      className={cn(
        'border px-4 py-3.5',
        emphasis ? 'border-clay-500/35 bg-clay-500/[0.05]' : 'border-ink-900/12 bg-bone-200/30',
      )}
    >
      <p className="font-mono text-[7px] uppercase tracking-[0.12em] text-ink-400">{label}</p>
      <p className="mt-1.5 font-mono text-[13px] font-semibold text-ink-950">{value}</p>
      {hint ? <p className="mt-1 text-[9px] leading-4 text-ink-500">{hint}</p> : null}
    </div>
  );
}

export function PayrollReportsPage() {
  const { activeMembership, hasPermission } = useAuth();
  const organizationId = activeMembership?.organization.id ?? 'none';

  const canFilterByRuns = PAYROLL_RUN_VIEW_PERMISSIONS.some((permission) =>
    hasPermission(permission),
  );

  const [tab, setTab] = useState<ReportTab>('summary');
  const [periodId, setPeriodId] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [selectedRunIds, setSelectedRunIds] = useState<string[]>([]);

  const policyResource = useAsyncData(`payroll-reports-policy:${organizationId}`, (signal) =>
    fetchPayrollPolicy(signal),
  );
  const periodsResource = useAsyncData(
    `payroll-reports-periods:${organizationId}:${canFilterByRuns ? 'yes' : 'no'}`,
    (signal) => (canFilterByRuns ? fetchPayrollPeriods(signal) : Promise.resolve(null)),
  );
  const runsResource = useAsyncData(
    `payroll-reports-runs:${organizationId}:${canFilterByRuns ? 'yes' : 'no'}`,
    (signal) =>
      canFilterByRuns
        ? fetchPayrollRuns({ page: 1, pageSize: 100 }, signal)
        : Promise.resolve(null),
  );

  const policy = policyResource.status === 'ready' ? policyResource.data.policy : null;
  const currency = policy?.currency ?? 'USD';
  const precision = policy?.currencyPrecision ?? 2;
  const periods = periodsResource.status === 'ready' ? (periodsResource.data?.periods ?? []) : [];
  const runs = runsResource.status === 'ready' ? (runsResource.data?.runs ?? []) : [];

  const rawQuery = useMemo(
    () => ({
      periodId: periodId || undefined,
      from: from || undefined,
      to: to || undefined,
      runIds: selectedRunIds.length > 0 ? [...selectedRunIds].sort().join(',') : undefined,
    }),
    [periodId, from, to, selectedRunIds],
  );
  const parsedQuery = useMemo(() => payrollReportQuerySchema.safeParse(rawQuery), [rawQuery]);
  const query = parsedQuery.success ? parsedQuery.data : null;
  const filterError = parsedQuery.success
    ? null
    : (parsedQuery.error.issues[0]?.message ?? 'Check the report filters.');
  const queryKey = query ? JSON.stringify(query) : 'invalid';

  const resource = useAsyncData<ReportResult | null>(
    `payroll-report:${organizationId}:${tab}:${queryKey}`,
    (signal) => (query ? loadReport(tab, query, signal) : Promise.resolve(null)),
  );

  const activeFilterCount =
    (periodId ? 1 : 0) + (from ? 1 : 0) + (to ? 1 : 0) + (selectedRunIds.length > 0 ? 1 : 0);

  const resetFilters = () => {
    setPeriodId('');
    setFrom('');
    setTo('');
    setSelectedRunIds([]);
  };

  const toggleRun = (runId: string) => {
    setSelectedRunIds((current) =>
      current.includes(runId) ? current.filter((value) => value !== runId) : [...current, runId],
    );
  };

  const activeTab = reportTabs.find((entry) => entry.id === tab) ?? reportTabs[0]!;
  const result = resource.status === 'ready' ? resource.data : null;

  const money = (value: number) => formatMoney(value, currency, precision);
  const signedMoney = (value: number) => formatSignedMoney(value, currency, precision);

  return (
    <div className="space-y-6">
      <PayrollPageHeader
        eyebrow="Payroll analytics"
        title="Payroll reports"
        description="Approved and paid payroll runs only. Reports read the frozen employee snapshots and reflect current payment status, so later salary, attendance, leave, or policy changes never rewrite history."
        meta={
          <>
            <Badge tone="outline">
              {activeFilterCount} active filter{activeFilterCount === 1 ? '' : 's'}
            </Badge>
            <Badge tone="neutral">{currency}</Badge>
          </>
        }
        actions={
          activeFilterCount > 0 ? (
            <Button size="sm" variant="secondary" onClick={resetFilters}>
              Clear filters
            </Button>
          ) : undefined
        }
      />

      <section className="space-y-4 border border-ink-900/15 bg-bone-200/30 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="font-mono text-[8px] uppercase tracking-[0.2em] text-clay-600">
            Report filters
          </p>
          {!canFilterByRuns ? (
            <p className="text-[9px] leading-4 text-ink-500">
              Period and specific-run filters require a payroll run view permission; date filters
              remain available.
            </p>
          ) : null}
        </div>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {canFilterByRuns ? (
            <SelectField
              id="report-period"
              label="Payroll period"
              value={periodId}
              onChange={(event) => setPeriodId(event.target.value)}
              hint="Limits reports to runs in this period."
            >
              <option value="">All periods</option>
              {periods.map((period) => (
                <option key={period.id} value={period.id}>
                  {period.name} · {period.startDate} → {period.endDate}
                </option>
              ))}
            </SelectField>
          ) : (
            <div className="text-[10px] leading-5 text-ink-500">
              <p className="font-mono text-[8px] uppercase tracking-[0.12em] text-ink-500">
                Payroll period
              </p>
              <p className="mt-2">Not available for this role.</p>
            </div>
          )}
          <TextField
            id="report-from"
            label="Period end on or after"
            type="date"
            value={from}
            onChange={(event) => setFrom(event.target.value)}
          />
          <TextField
            id="report-to"
            label="Period start on or before"
            type="date"
            value={to}
            min={from || undefined}
            onChange={(event) => setTo(event.target.value)}
          />
          <div className="flex items-end">
            <p className="text-[9px] leading-4 text-ink-500">
              Only approved and paid runs are included. Date filters match the payroll period range;
              adjustments are excluded from gross and deductions, and paid amounts reflect current
              payment status.
            </p>
          </div>
        </div>

        {canFilterByRuns && runs.length > 0 ? (
          <div className="border-t border-ink-900/10 pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-mono text-[8px] uppercase tracking-[0.12em] text-ink-500">
                Specific runs (optional) · {selectedRunIds.length} selected
              </p>
              {selectedRunIds.length > 0 ? (
                <Button size="sm" variant="ghost" onClick={() => setSelectedRunIds([])}>
                  Clear run selection
                </Button>
              ) : null}
            </div>
            <div className="mt-2.5 grid max-h-36 gap-1.5 overflow-y-auto border border-ink-900/12 bg-bone-50 p-2.5 sm:grid-cols-2 xl:grid-cols-3">
              {runs.map((run) => (
                <label
                  key={run.id}
                  className="flex cursor-pointer items-start gap-2 px-1.5 py-1 text-[10px] leading-4 text-ink-700"
                >
                  <input
                    type="checkbox"
                    checked={selectedRunIds.includes(run.id)}
                    onChange={() => toggleRun(run.id)}
                    className="mt-0.5 h-3.5 w-3.5 shrink-0 accent-clay-600"
                  />
                  <span className="min-w-0">
                    <span className="block truncate font-semibold text-ink-900">
                      {run.period.name} · #{run.runNumber}
                    </span>
                    <span className="block font-mono text-[8px] uppercase tracking-[0.06em] text-ink-400">
                      {payrollRunStatusLabel(run.status)}
                    </span>
                  </span>
                </label>
              ))}
            </div>
          </div>
        ) : null}

        {filterError ? (
          <div>
            <FormAlert message={filterError} />
          </div>
        ) : null}
      </section>

      <div className="-mx-1 overflow-x-auto border-b border-ink-900/15">
        <div role="tablist" aria-label="Payroll report types" className="flex min-w-max gap-1 px-1">
          {reportTabs.map((entry) => {
            const isActive = entry.id === tab;
            return (
              <button
                key={entry.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setTab(entry.id)}
                className={cn(
                  'inline-flex border-b-2 px-3 py-3 text-[11px] font-semibold transition-colors',
                  isActive
                    ? 'border-clay-500 text-ink-950'
                    : 'border-transparent text-ink-500 hover:border-ink-900/20 hover:text-ink-900',
                )}
              >
                {entry.label}
              </button>
            );
          })}
        </div>
      </div>

      <section className="space-y-4">
        <div>
          <p className="font-mono text-[8px] uppercase tracking-[0.2em] text-clay-600">
            {activeTab.label}
          </p>
          <p className="mt-1.5 max-w-2xl text-[10px] leading-5 text-ink-500">
            {activeTab.description}
          </p>
        </div>

        {!query ? (
          <div className="border border-ink-900/12 bg-bone-200/25 px-4 py-6 text-[10px] leading-5 text-ink-600">
            Fix the report filters above to load results.
          </div>
        ) : null}

        {query && resource.status === 'loading' ? (
          <LoadingPanel label="Building payroll report" />
        ) : null}

        {query && resource.status === 'error' ? (
          <ErrorPanel
            title="Payroll report could not be loaded"
            message={describeApiError(
              resource.error,
              'Reports are unavailable for your role or the selected filters.',
            )}
            onRetry={resource.reload}
          />
        ) : null}

        {query && resource.status === 'ready' && result ? (
          <>
            {result.kind === 'summary' ? (
              <SummaryReport key={`${queryKey}:summary`} data={result.data} money={money} />
            ) : null}
            {result.kind === 'employees' ? (
              <EmployeeReport key={`${queryKey}:employees`} data={result.data} money={money} />
            ) : null}
            {result.kind === 'departments' ? (
              <DepartmentReport key={`${queryKey}:departments`} data={result.data} money={money} />
            ) : null}
            {result.kind === 'components' ? (
              <ComponentsReport key={`${queryKey}:components`} data={result.data} money={money} />
            ) : null}
            {result.kind === 'payments' ? (
              <PaymentsReport key={`${queryKey}:payments`} data={result.data} money={money} />
            ) : null}
            {result.kind === 'comparison' ? (
              <ComparisonReport
                key={`${queryKey}:comparison`}
                data={result.data}
                money={money}
                signedMoney={signedMoney}
              />
            ) : null}
          </>
        ) : null}
      </section>

      <p className="border border-ink-900/15 bg-bone-200/30 px-4 py-3 text-[10px] leading-5 text-ink-500">
        Reports expose organization-wide compensation totals and require{' '}
        <span className="font-mono text-[9px]">payroll.reports.view</span> or{' '}
        <span className="font-mono text-[9px]">payroll.manage</span>. Employees without payroll
        reporting permissions can only view their own payslips through self-service.
      </p>
    </div>
  );
}

function SummaryReport({
  data,
  money,
}: {
  data: PayrollSummaryReportData;
  money: (value: number) => string;
}) {
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
        <TotalsCard label="Runs" value={String(data.totals.runs)} />
        <TotalsCard label="Employee payslips" value={String(data.totals.employees)} />
        <TotalsCard label="Gross earnings" value={money(data.totals.grossEarnings)} />
        <TotalsCard label="Total deductions" value={money(data.totals.totalDeductions)} />
        <TotalsCard label="Net pay" value={money(data.totals.netPay)} emphasis />
        <TotalsCard
          label="Paid / pending"
          value={`${money(data.totals.paidAmount)} / ${money(data.totals.pendingAmount)}`}
          hint="Current payment status"
        />
      </div>

      <ReportTable
        columns={[
          {
            header: 'Run',
            render: (row) => (
              <div>
                <Link
                  to={`/payroll/runs/${row.runId}`}
                  className="text-[11px] font-semibold text-ink-900 hover:text-clay-600"
                >
                  {row.periodName} · #{row.runNumber}
                </Link>
                <p className="mt-0.5 font-mono text-[8px] text-ink-400">
                  {row.startDate} → {row.endDate} · pay {row.payDate}
                </p>
              </div>
            ),
          },
          {
            header: 'Status',
            render: (row) => <PayrollRunStatusBadge status={row.status} />,
          },
          {
            header: 'Employees',
            align: 'right',
            render: (row) => <span className="font-mono">{row.employeeCount}</span>,
          },
          {
            header: 'Gross',
            align: 'right',
            render: (row) => <span className="font-mono">{money(row.grossEarnings)}</span>,
          },
          {
            header: 'Deductions',
            align: 'right',
            render: (row) => <span className="font-mono">{money(row.totalDeductions)}</span>,
          },
          {
            header: 'Net',
            align: 'right',
            render: (row) => (
              <span className="font-mono font-semibold text-ink-950">{money(row.netPay)}</span>
            ),
          },
          {
            header: 'Paid / pending',
            align: 'right',
            render: (row) => (
              <span className="font-mono">
                {row.paidCount} / {row.pendingCount}
              </span>
            ),
          },
        ]}
        rows={data.rows}
        rowKey={(row) => row.runId}
        emptyMessage="No approved or paid payroll runs match these filters."
      />
    </div>
  );
}

function EmployeeReport({
  data,
  money,
}: {
  data: PayrollEmployeeReportData;
  money: (value: number) => string;
}) {
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <TotalsCard label="Employees" value={String(data.totals.employees)} />
        <TotalsCard label="Gross earnings" value={money(data.totals.grossEarnings)} />
        <TotalsCard label="Total deductions" value={money(data.totals.totalDeductions)} />
        <TotalsCard label="Net pay" value={money(data.totals.netPay)} emphasis />
        <TotalsCard
          label="Paid / pending"
          value={`${money(data.totals.paidAmount)} / ${money(data.totals.pendingAmount)}`}
          hint="Current payment status"
        />
      </div>

      <ReportTable
        columns={[
          {
            header: 'Employee',
            render: (row) => (
              <div>
                <p className="text-[11px] font-semibold text-ink-900">
                  {employeeFullName(row.employee)}
                </p>
                <p className="mt-0.5 font-mono text-[8px] uppercase tracking-[0.06em] text-ink-400">
                  {row.employee.employeeNumber} · {row.employee.department.name} ·{' '}
                  {row.employee.employmentType}
                </p>
              </div>
            ),
          },
          {
            header: 'Periods',
            align: 'right',
            render: (row) => <span className="font-mono">{row.periods}</span>,
          },
          {
            header: 'Gross',
            align: 'right',
            render: (row) => <span className="font-mono">{money(row.grossEarnings)}</span>,
          },
          {
            header: 'Deductions',
            align: 'right',
            render: (row) => <span className="font-mono">{money(row.totalDeductions)}</span>,
          },
          {
            header: 'Net',
            align: 'right',
            render: (row) => (
              <span className="font-mono font-semibold text-ink-950">{money(row.netPay)}</span>
            ),
          },
          {
            header: 'Paid',
            align: 'right',
            render: (row) => <span className="font-mono">{money(row.paidAmount)}</span>,
          },
          {
            header: 'Pending',
            align: 'right',
            render: (row) => <span className="font-mono">{money(row.pendingAmount)}</span>,
          },
        ]}
        rows={data.rows}
        rowKey={(row) => row.employee.id}
        emptyMessage="No employee payroll rows match these filters."
      />
    </div>
  );
}

function DepartmentReport({
  data,
  money,
}: {
  data: PayrollDepartmentReportData;
  money: (value: number) => string;
}) {
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <TotalsCard label="Employees" value={String(data.totals.employees)} />
        <TotalsCard label="Gross earnings" value={money(data.totals.grossEarnings)} />
        <TotalsCard label="Total deductions" value={money(data.totals.totalDeductions)} />
        <TotalsCard label="Net pay" value={money(data.totals.netPay)} emphasis />
        <TotalsCard label="Paid" value={money(data.totals.paidAmount)} />
      </div>

      <ReportTable
        columns={[
          {
            header: 'Department',
            render: (row) => (
              <span className="text-[11px] font-semibold text-ink-900">
                {row.department?.name ?? 'Unassigned'}
              </span>
            ),
          },
          {
            header: 'Employees',
            align: 'right',
            render: (row) => <span className="font-mono">{row.employees}</span>,
          },
          {
            header: 'Gross',
            align: 'right',
            render: (row) => <span className="font-mono">{money(row.grossEarnings)}</span>,
          },
          {
            header: 'Deductions',
            align: 'right',
            render: (row) => <span className="font-mono">{money(row.totalDeductions)}</span>,
          },
          {
            header: 'Net',
            align: 'right',
            render: (row) => (
              <span className="font-mono font-semibold text-ink-950">{money(row.netPay)}</span>
            ),
          },
          {
            header: 'Paid',
            align: 'right',
            render: (row) => <span className="font-mono">{money(row.paidAmount)}</span>,
          },
        ]}
        rows={data.rows}
        rowKey={(row) => row.department?.id ?? 'unassigned'}
        emptyMessage="No department payroll rows match these filters."
      />
    </div>
  );
}

function ComponentsReport({
  data,
  money,
}: {
  data: PayrollComponentsReportData;
  money: (value: number) => string;
}) {
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <TotalsCard label="Gross earnings" value={money(data.totals.grossEarnings)} />
        <TotalsCard label="Total deductions" value={money(data.totals.totalDeductions)} />
        <TotalsCard label="Net pay" value={money(data.totals.netPay)} emphasis />
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <section className="space-y-3">
          <h3 className="font-display text-[22px] leading-tight tracking-[-0.02em] text-ink-950">
            Earnings components
          </h3>
          <ReportTable
            columns={[
              {
                header: 'Component',
                render: (row) => (
                  <div>
                    <p className="text-[11px] font-semibold text-ink-900">{row.name}</p>
                    <p className="mt-0.5 font-mono text-[8px] uppercase tracking-[0.08em] text-ink-400">
                      {row.code}
                    </p>
                  </div>
                ),
              },
              {
                header: 'Lines',
                align: 'right',
                render: (row) => <span className="font-mono">{row.occurrences}</span>,
              },
              {
                header: 'Amount',
                align: 'right',
                render: (row) => (
                  <span className="font-mono font-semibold text-ink-900">{money(row.amount)}</span>
                ),
              },
            ]}
            rows={data.earnings}
            rowKey={(row) => `earning:${row.code}`}
            emptyMessage="No earnings components appear in the selected runs."
          />
        </section>

        <section className="space-y-3">
          <h3 className="font-display text-[22px] leading-tight tracking-[-0.02em] text-ink-950">
            Deduction components
          </h3>
          <ReportTable
            columns={[
              {
                header: 'Component',
                render: (row) => (
                  <div>
                    <p className="text-[11px] font-semibold text-ink-900">{row.name}</p>
                    <p className="mt-0.5 font-mono text-[8px] uppercase tracking-[0.08em] text-ink-400">
                      {row.code}
                    </p>
                  </div>
                ),
              },
              {
                header: 'Lines',
                align: 'right',
                render: (row) => <span className="font-mono">{row.occurrences}</span>,
              },
              {
                header: 'Amount',
                align: 'right',
                render: (row) => (
                  <span className="font-mono font-semibold text-ink-900">{money(row.amount)}</span>
                ),
              },
            ]}
            rows={data.deductions}
            rowKey={(row) => `deduction:${row.code}`}
            emptyMessage="No deduction components appear in the selected runs."
          />
        </section>
      </div>
    </div>
  );
}

function PaymentsReport({
  data,
  money,
}: {
  data: PayrollPaymentReportData;
  money: (value: number) => string;
}) {
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <TotalsCard label="Employee payslips" value={String(data.totals.employees)} />
        <TotalsCard label="Calculated net" value={money(data.totals.netPay)} />
        <TotalsCard
          label="Adjusted net"
          value={money(data.totals.adjustedNetPay)}
          hint="Includes post-approval adjustments"
          emphasis
        />
      </div>

      <ReportTable
        columns={[
          {
            header: 'Payment status',
            render: (row) => <PaymentStatusBadge status={row.paymentStatus} />,
          },
          {
            header: 'Employees',
            align: 'right',
            render: (row) => <span className="font-mono">{row.employees}</span>,
          },
          {
            header: 'Calculated net',
            align: 'right',
            render: (row) => <span className="font-mono">{money(row.netPay)}</span>,
          },
          {
            header: 'Adjusted net pay',
            align: 'right',
            render: (row) => (
              <span className="font-mono font-semibold text-ink-950">
                {money(row.adjustedNetPay)}
              </span>
            ),
          },
          {
            header: 'Share of employees',
            align: 'right',
            render: (row) => (
              <span className="font-mono">
                {data.totals.employees > 0
                  ? `${Math.round((row.employees / data.totals.employees) * 100)}%`
                  : '—'}
              </span>
            ),
          },
        ]}
        rows={data.rows}
        rowKey={(row) => row.paymentStatus}
        emptyMessage="No payment records match these filters."
      />
    </div>
  );
}

function ComparisonReport({
  data,
  money,
  signedMoney,
}: {
  data: PayrollComparisonReportData;
  money: (value: number) => string;
  signedMoney: (value: number) => string;
}) {
  const runLabel = (runId: string) => {
    const row = data.rows.find((entry) => entry.runId === runId);
    return row ? `${row.periodName} · #${row.runNumber}` : runId.slice(0, 8);
  };

  return (
    <div className="space-y-5">
      <ReportTable
        columns={[
          {
            header: 'Run',
            render: (row) => (
              <div>
                <Link
                  to={`/payroll/runs/${row.runId}`}
                  className="text-[11px] font-semibold text-ink-900 hover:text-clay-600"
                >
                  {row.periodName} · #{row.runNumber}
                </Link>
                <p className="mt-0.5 font-mono text-[8px] text-ink-400">
                  {row.startDate} → {row.endDate}
                </p>
              </div>
            ),
          },
          {
            header: 'Status',
            render: (row) => <PayrollRunStatusBadge status={row.status} />,
          },
          {
            header: 'Employees',
            align: 'right',
            render: (row) => <span className="font-mono">{row.employeeCount}</span>,
          },
          {
            header: 'Gross',
            align: 'right',
            render: (row) => <span className="font-mono">{money(row.grossEarnings)}</span>,
          },
          {
            header: 'Deductions',
            align: 'right',
            render: (row) => <span className="font-mono">{money(row.totalDeductions)}</span>,
          },
          {
            header: 'Net',
            align: 'right',
            render: (row) => (
              <span className="font-mono font-semibold text-ink-950">{money(row.netPay)}</span>
            ),
          },
        ]}
        rows={data.rows}
        rowKey={(row) => row.runId}
        emptyMessage="No approved or paid runs match these filters. At least two runs are needed for deltas."
      />

      <section className="space-y-3">
        <div>
          <p className="font-mono text-[8px] uppercase tracking-[0.2em] text-clay-600">
            Period-over-period deltas
          </p>
          <p className="mt-1.5 text-[10px] leading-5 text-ink-500">
            Deltas compare consecutive runs in period order within the filtered result set.
          </p>
        </div>
        {data.deltas.length === 0 ? (
          <div className="border border-ink-900/12 bg-bone-200/25 px-4 py-6 text-[10px] leading-5 text-ink-600">
            At least two approved or paid runs are required to compute a comparison.
          </div>
        ) : (
          <ul className="space-y-3">
            {data.deltas.map((delta) => (
              <li
                key={`${delta.fromRunId}:${delta.toRunId}`}
                className="border border-ink-900/15 bg-bone-50/70 p-4 sm:p-5"
              >
                <div className="flex flex-wrap items-center gap-2 text-[10px] font-semibold text-ink-900">
                  <span>{runLabel(delta.fromRunId)}</span>
                  <Icon name="arrow-right" className="h-3.5 w-3.5 text-ink-400" />
                  <span>{runLabel(delta.toRunId)}</span>
                </div>
                <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                  <div>
                    <p className="font-mono text-[7px] uppercase tracking-[0.12em] text-ink-400">
                      Gross delta
                    </p>
                    <p className="mt-1 font-mono text-[11px] font-semibold text-ink-900">
                      {signedMoney(delta.grossDelta)}
                    </p>
                  </div>
                  <div>
                    <p className="font-mono text-[7px] uppercase tracking-[0.12em] text-ink-400">
                      Deductions delta
                    </p>
                    <p className="mt-1 font-mono text-[11px] font-semibold text-ink-900">
                      {signedMoney(delta.deductionsDelta)}
                    </p>
                  </div>
                  <div>
                    <p className="font-mono text-[7px] uppercase tracking-[0.12em] text-ink-400">
                      Net delta
                    </p>
                    <p className="mt-1 font-mono text-[11px] font-semibold text-ink-950">
                      {signedMoney(delta.netDelta)}
                    </p>
                  </div>
                  <div>
                    <p className="font-mono text-[7px] uppercase tracking-[0.12em] text-ink-400">
                      Employee count delta
                    </p>
                    <p className="mt-1 font-mono text-[11px] font-semibold text-ink-900">
                      {delta.employeeDelta > 0 ? '+' : ''}
                      {delta.employeeDelta}
                    </p>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
