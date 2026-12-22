import {
  payrollPeriodCreateInputSchema,
  toValidationIssues,
  type PayrollFrequency,
  type PayrollPeriod,
  type PayrollRunStatus,
} from '@peoplecore/shared';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/auth-context';
import { FormAlert } from '../../components/auth/form-alert';
import { TextField } from '../../components/auth/field';
import { Icon } from '../../components/icons';
import { PayrollPageHeader } from '../../components/payroll/payroll-page-header';
import { PayrollRunStatusBadge } from '../../components/payroll/payroll-status-badge';
import { Badge } from '../../components/ui/badge';
import { Button, buttonClassName } from '../../components/ui/button';
import { EmptyState } from '../../components/ui/empty-state';
import { ErrorPanel } from '../../components/ui/error-panel';
import { LoadingPanel } from '../../components/ui/loading-panel';
import { SelectField } from '../../components/ui/select-field';
import { useToast } from '../../components/ui/toast';
import { ApiRequestError } from '../../lib/api';
import { describeApiError } from '../../lib/api-errors';
import { formatIsoDate } from '../../lib/attendance';
import { fieldErrorsFromIssues } from '../../lib/auth-form';
import { todayIsoDate } from '../../lib/people';
import {
  formatMoney,
  payrollFrequencyLabel,
  payrollRunStatusDescription,
  payrollRunStatusLabel,
} from '../../lib/payroll';
import {
  createPayrollPeriod,
  createPayrollRun,
  fetchPayrollPeriods,
  fetchPayrollRuns,
} from '../../lib/payroll-api';
import { useAsyncData } from '../../lib/use-async-data';

const statusOptions: PayrollRunStatus[] = [
  'DRAFT',
  'PROCESSING',
  'REVIEWED',
  'APPROVED',
  'PAID',
  'CANCELLED',
];

const PAGE_SIZE = 10;

const frequencyValues: PayrollFrequency[] = ['MONTHLY', 'BIWEEKLY', 'WEEKLY'];

export function PayrollRunsPage() {
  const { activeMembership, hasPermission } = useAuth();
  const { notify } = useToast();
  const navigate = useNavigate();
  const organizationId = activeMembership?.organization.id ?? 'none';
  const timezone = activeMembership?.organization.timezone ?? 'UTC';

  const canManage = hasPermission('payroll.manage');
  const canProcess = hasPermission('payroll.process');
  const canCreateRun = canManage || canProcess;

  const [periodFormOpen, setPeriodFormOpen] = useState(false);
  const [name, setName] = useState('');
  const [startDate, setStartDate] = useState(() => {
    const today = todayIsoDate();
    return `${today.slice(0, 7)}-01`;
  });
  const [endDate, setEndDate] = useState('');
  const [payDate, setPayDate] = useState('');
  const [frequency, setFrequency] = useState<PayrollFrequency | ''>('');
  const [notes, setNotes] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [savingPeriod, setSavingPeriod] = useState(false);

  const [statusFilter, setStatusFilter] = useState<PayrollRunStatus | ''>('');
  const [periodFilter, setPeriodFilter] = useState('');
  const [page, setPage] = useState(1);
  const [creatingRunFor, setCreatingRunFor] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const periodsResource = useAsyncData(`payroll-periods:${organizationId}`, (signal) =>
    fetchPayrollPeriods(signal),
  );

  const runsQuery = {
    page,
    pageSize: PAGE_SIZE,
    ...(statusFilter ? { status: statusFilter } : {}),
    ...(periodFilter ? { periodId: periodFilter } : {}),
  };
  const runsResource = useAsyncData(
    `payroll-runs:${organizationId}:${statusFilter}:${periodFilter}:${page}`,
    (signal) => fetchPayrollRuns(runsQuery, signal),
  );

  const periods = periodsResource.status === 'ready' ? periodsResource.data.periods : [];
  const runsData = runsResource.status === 'ready' ? runsResource.data : null;

  const resetPeriodForm = () => {
    const today = todayIsoDate();
    setName('');
    setStartDate(`${today.slice(0, 7)}-01`);
    setEndDate('');
    setPayDate('');
    setFrequency('');
    setNotes('');
    setFieldErrors({});
    setFormError(null);
  };

  const submitPeriod = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (savingPeriod) {
      return;
    }
    setFieldErrors({});
    setFormError(null);
    const parsed = payrollPeriodCreateInputSchema.safeParse({
      name,
      startDate,
      endDate,
      payDate,
      ...(frequency ? { frequency } : {}),
      notes: notes.trim() === '' ? null : notes.trim(),
    });
    if (!parsed.success) {
      setFieldErrors(fieldErrorsFromIssues(toValidationIssues(parsed.error)));
      setFormError(
        parsed.error.issues[0]?.message ?? 'Check the highlighted fields before saving.',
      );
      return;
    }
    setSavingPeriod(true);
    try {
      const result = await createPayrollPeriod(parsed.data);
      notify({
        tone: 'success',
        title: 'Payroll period created',
        description: `${result.period.name} · ${result.period.startDate} → ${result.period.endDate}`,
      });
      resetPeriodForm();
      setPeriodFormOpen(false);
      periodsResource.reload();
    } catch (error) {
      if (error instanceof ApiRequestError && error.issues.length > 0) {
        setFieldErrors(fieldErrorsFromIssues(error.issues));
      }
      setFormError(describeApiError(error, 'The payroll period could not be created.'));
    } finally {
      setSavingPeriod(false);
    }
  };

  const startRun = async (period: PayrollPeriod) => {
    if (creatingRunFor) {
      return;
    }
    setCreatingRunFor(period.id);
    setActionError(null);
    try {
      const result = await createPayrollRun({ periodId: period.id });
      notify({
        tone: 'success',
        title: `Draft payroll run #${result.run.runNumber} created`,
        description: `${period.name} · review inclusions and preview before processing.`,
      });
      void navigate(`/payroll/runs/${result.run.id}`);
    } catch (error) {
      setActionError(describeApiError(error, 'The payroll run could not be created.'));
      periodsResource.reload();
    } finally {
      setCreatingRunFor(null);
    }
  };

  const activeRunForPeriod = (period: PayrollPeriod) => {
    if (!period.activeRunId) {
      return null;
    }
    if (runsData) {
      const found = runsData.runs.find((run) => run.id === period.activeRunId);
      if (found) {
        return found;
      }
    }
    return null;
  };

  return (
    <div className="space-y-6">
      <PayrollPageHeader
        eyebrow="Payroll operations"
        title="Periods & runs"
        description="Create non-overlapping payroll periods, start draft runs, and track each run through calculation, review, approval, finalization, and payment. Only one active run is allowed per period."
        meta={
          <>
            <Badge tone="outline">{timezone}</Badge>
            {!canManage ? <Badge tone="neutral">Periods read only</Badge> : null}
          </>
        }
        actions={
          canManage ? (
            <Button
              size="sm"
              onClick={() => {
                resetPeriodForm();
                setPeriodFormOpen((open) => !open);
              }}
            >
              <Icon name={periodFormOpen ? 'close' : 'plus'} className="h-3.5 w-3.5" />
              {periodFormOpen ? 'Close period form' : 'New period'}
            </Button>
          ) : undefined
        }
      />

      {actionError ? <FormAlert message={actionError} /> : null}

      {periodFormOpen && canManage ? (
        <form
          className="space-y-5 border border-ink-900/15 bg-bone-50/70 p-6 sm:p-7"
          onSubmit={(event) => void submitPeriod(event)}
          noValidate
        >
          <div>
            <p className="font-mono text-[8px] uppercase tracking-[0.22em] text-clay-600">
              New payroll period
            </p>
            <h3 className="mt-1.5 font-display text-[26px] leading-tight tracking-[-0.025em] text-ink-950">
              Define the pay cycle
            </h3>
            <p className="mt-1.5 max-w-2xl text-[10px] leading-5 text-ink-500">
              Periods are date-only ranges in the organization calendar and cannot overlap or share
              the same name. The pay date must fall on or after the start date.
            </p>
          </div>

          {formError ? <FormAlert message={formError} /> : null}

          <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
            <TextField
              id="period-name"
              label="Period name"
              value={name}
              maxLength={120}
              disabled={savingPeriod}
              onChange={(event) => setName(event.target.value)}
              error={fieldErrors.name}
              placeholder="e.g. December 2026"
              required
            />
            <SelectField
              id="period-frequency"
              label="Frequency"
              value={frequency}
              disabled={savingPeriod}
              onChange={(event) => setFrequency(event.target.value as PayrollFrequency | '')}
              error={fieldErrors.frequency}
              hint="Leave on organization default to inherit the payroll policy frequency."
            >
              <option value="">Organization default</option>
              {frequencyValues.map((value) => (
                <option key={value} value={value}>
                  {payrollFrequencyLabel(value)}
                </option>
              ))}
            </SelectField>
            <TextField
              id="period-notes"
              label="Notes (optional)"
              value={notes}
              maxLength={1000}
              disabled={savingPeriod}
              onChange={(event) => setNotes(event.target.value)}
              error={fieldErrors.notes}
            />
            <TextField
              id="period-start"
              label="Start date"
              type="date"
              value={startDate}
              disabled={savingPeriod}
              onChange={(event) => setStartDate(event.target.value)}
              error={fieldErrors.startDate}
              required
            />
            <TextField
              id="period-end"
              label="End date"
              type="date"
              value={endDate}
              min={startDate || undefined}
              disabled={savingPeriod}
              onChange={(event) => setEndDate(event.target.value)}
              error={fieldErrors.endDate}
              required
            />
            <TextField
              id="period-pay-date"
              label="Pay date"
              type="date"
              value={payDate}
              min={startDate || undefined}
              disabled={savingPeriod}
              onChange={(event) => setPayDate(event.target.value)}
              error={fieldErrors.payDate}
              required
            />
          </div>

          <div className="flex flex-wrap items-center gap-3 border-t border-ink-900/10 pt-5">
            <Button type="submit" disabled={savingPeriod}>
              {savingPeriod ? 'Creating…' : 'Create period'}
            </Button>
            <Button
              type="button"
              variant="ghost"
              disabled={savingPeriod}
              onClick={() => {
                resetPeriodForm();
                setPeriodFormOpen(false);
              }}
            >
              Cancel
            </Button>
          </div>
        </form>
      ) : null}

      {!canManage ? (
        <p className="border border-ink-900/15 bg-bone-200/40 px-4 py-3 text-[10px] leading-5 text-ink-600">
          Creating periods requires <span className="font-mono text-[9px]">payroll.manage</span>.
          {canProcess
            ? ' Your role can create and process draft runs for existing periods.'
            : ' Your role can view runs and actions permitted by your payroll permissions.'}
        </p>
      ) : null}

      <section className="space-y-4">
        <div>
          <p className="font-mono text-[8px] uppercase tracking-[0.2em] text-clay-600">
            Pay periods
          </p>
          <h3 className="mt-1.5 font-display text-[26px] leading-tight tracking-[-0.025em] text-ink-950">
            Configured periods
          </h3>
        </div>

        {periodsResource.status === 'loading' ? (
          <LoadingPanel label="Loading payroll periods" />
        ) : null}
        {periodsResource.status === 'error' ? (
          <ErrorPanel
            title="Payroll periods could not be loaded"
            message={describeApiError(
              periodsResource.error,
              'Payroll periods are unavailable for your role.',
            )}
            onRetry={periodsResource.reload}
          />
        ) : null}
        {periodsResource.status === 'ready' ? (
          periods.length === 0 ? (
            <EmptyState
              icon="calendar"
              title="No payroll periods yet."
              description="Create a payroll period with a start, end, and pay date. Then start a draft run to preview and process compensation."
              action={
                canManage ? (
                  <Button size="sm" onClick={() => setPeriodFormOpen(true)}>
                    <Icon name="plus" className="h-3.5 w-3.5" />
                    Create a payroll period
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <div className="overflow-x-auto border border-ink-900/15 bg-bone-50/70">
              <table className="w-full min-w-[900px] text-left">
                <thead className="bg-bone-200/50">
                  <tr className="font-mono text-[8px] uppercase tracking-[0.1em] text-ink-500">
                    <th className="px-4 py-3 font-medium">Period</th>
                    <th className="px-4 py-3 font-medium">Date range</th>
                    <th className="px-4 py-3 font-medium">Pay date</th>
                    <th className="px-4 py-3 font-medium">Frequency</th>
                    <th className="px-4 py-3 font-medium">Runs</th>
                    <th className="px-4 py-3 text-right font-medium">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-ink-900/10">
                  {periods.map((period) => {
                    const activeRun = activeRunForPeriod(period);
                    return (
                      <tr key={period.id}>
                        <td className="px-4 py-3">
                          <p className="text-[11px] font-semibold text-ink-900">{period.name}</p>
                          {period.notes ? (
                            <p className="mt-0.5 max-w-[260px] truncate text-[9px] text-ink-500">
                              {period.notes}
                            </p>
                          ) : null}
                        </td>
                        <td className="px-4 py-3 font-mono text-[9px] text-ink-700">
                          {formatIsoDate(period.startDate)} → {formatIsoDate(period.endDate)}
                        </td>
                        <td className="px-4 py-3 font-mono text-[9px] text-ink-700">
                          {formatIsoDate(period.payDate)}
                        </td>
                        <td className="px-4 py-3">
                          <Badge tone="outline">{payrollFrequencyLabel(period.frequency)}</Badge>
                        </td>
                        <td className="px-4 py-3 text-[10px] text-ink-700">
                          {period.runCount === 0
                            ? 'No runs yet'
                            : `${period.runCount} ${period.runCount === 1 ? 'run' : 'runs'}`}
                          {activeRun ? (
                            <span className="mt-1 block">
                              <PayrollRunStatusBadge status={activeRun.status} />
                            </span>
                          ) : null}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap justify-end gap-2">
                            {period.activeRunId ? (
                              <Link
                                to={`/payroll/runs/${period.activeRunId}`}
                                className={buttonClassName({ variant: 'secondary', size: 'sm' })}
                              >
                                Open active run
                              </Link>
                            ) : canCreateRun ? (
                              <Button
                                size="sm"
                                disabled={creatingRunFor !== null}
                                onClick={() => {
                                  void startRun(period);
                                }}
                              >
                                {creatingRunFor === period.id ? 'Creating…' : 'Start draft run'}
                              </Button>
                            ) : (
                              <span className="text-[9px] text-ink-500">
                                Requires payroll.manage or payroll.process
                              </span>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        ) : null}
      </section>

      <section className="space-y-4 border-t border-ink-900/15 pt-7">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="font-mono text-[8px] uppercase tracking-[0.2em] text-clay-600">
              Payroll runs
            </p>
            <h3 className="mt-1.5 font-display text-[26px] leading-tight tracking-[-0.025em] text-ink-950">
              Run history
            </h3>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:w-[520px]">
            <SelectField
              id="runs-period-filter"
              label="Period"
              value={periodFilter}
              onChange={(event) => {
                setPeriodFilter(event.target.value);
                setPage(1);
              }}
            >
              <option value="">All periods</option>
              {periods.map((period) => (
                <option key={period.id} value={period.id}>
                  {period.name}
                </option>
              ))}
            </SelectField>
            <SelectField
              id="runs-status-filter"
              label="Status"
              value={statusFilter}
              onChange={(event) => {
                setStatusFilter(event.target.value as PayrollRunStatus | '');
                setPage(1);
              }}
            >
              <option value="">All statuses</option>
              {statusOptions.map((status) => (
                <option key={status} value={status}>
                  {payrollRunStatusLabel(status)}
                </option>
              ))}
            </SelectField>
          </div>
        </div>

        <div className="grid gap-2 sm:grid-cols-3 xl:grid-cols-6">
          {statusOptions.map((status) => (
            <div
              key={status}
              className="border border-ink-900/12 bg-bone-200/30 px-3 py-2.5 text-[9px] leading-4 text-ink-500"
            >
              <p className="font-mono text-[7px] uppercase tracking-[0.1em] text-ink-600">
                {payrollRunStatusLabel(status)}
              </p>
              <p className="mt-1">{payrollRunStatusDescription(status)}</p>
            </div>
          ))}
        </div>

        {runsResource.status === 'loading' ? <LoadingPanel label="Loading payroll runs" /> : null}
        {runsResource.status === 'error' ? (
          <ErrorPanel
            title="Payroll runs could not be loaded"
            message={describeApiError(
              runsResource.error,
              'Payroll runs are unavailable for your role.',
            )}
            onRetry={runsResource.reload}
          />
        ) : null}
        {runsResource.status === 'ready' && runsData ? (
          runsData.runs.length === 0 ? (
            <EmptyState
              icon="briefcase"
              title={
                statusFilter || periodFilter
                  ? 'No runs match these filters.'
                  : 'No payroll runs yet.'
              }
              description="Start a draft run from an active period to preview eligible employees, exclusions, and calculated pay."
            />
          ) : (
            <>
              <div className="overflow-x-auto border border-ink-900/15 bg-bone-50/70">
                <table className="w-full min-w-[960px] text-left">
                  <thead className="bg-bone-200/50">
                    <tr className="font-mono text-[8px] uppercase tracking-[0.1em] text-ink-500">
                      <th className="px-4 py-3 font-medium">Period / run</th>
                      <th className="px-4 py-3 font-medium">Status</th>
                      <th className="px-4 py-3 text-right font-medium">Employees</th>
                      <th className="px-4 py-3 text-right font-medium">Gross</th>
                      <th className="px-4 py-3 text-right font-medium">Deductions</th>
                      <th className="px-4 py-3 text-right font-medium">Net</th>
                      <th className="px-4 py-3 text-right font-medium">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-ink-900/10">
                    {runsData.runs.map((run) => (
                      <tr key={run.id}>
                        <td className="px-4 py-3">
                          <Link
                            to={`/payroll/runs/${run.id}`}
                            className="text-[11px] font-semibold text-ink-900 hover:text-clay-600"
                          >
                            {run.period.name} · #{run.runNumber}
                          </Link>
                          <p className="mt-0.5 font-mono text-[8px] text-ink-400">
                            {run.period.startDate} → {run.period.endDate} · pay {run.period.payDate}
                          </p>
                          {run.calculationVersion > 0 ? (
                            <p className="mt-0.5 font-mono text-[8px] uppercase tracking-[0.06em] text-ink-400">
                              calculation v{run.calculationVersion}
                            </p>
                          ) : null}
                        </td>
                        <td className="px-4 py-3">
                          <PayrollRunStatusBadge status={run.status} />
                          {run.rejectionReason ? (
                            <p className="mt-1 max-w-[220px] truncate text-[9px] text-clay-700">
                              Rejected: {run.rejectionReason}
                            </p>
                          ) : null}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-[10px] text-ink-700">
                          {run.employeeCount}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-[10px] text-ink-700">
                          {formatMoney(run.totalGross, run.currency, run.currencyPrecision)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-[10px] text-ink-700">
                          {formatMoney(run.totalDeductions, run.currency, run.currencyPrecision)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-[10px] font-semibold text-ink-900">
                          {formatMoney(run.totalNet, run.currency, run.currencyPrecision)}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <Link
                            to={`/payroll/runs/${run.id}`}
                            className={buttonClassName({ variant: 'secondary', size: 'sm' })}
                          >
                            Open run
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 text-[10px] text-ink-500">
                <p>
                  Showing page {runsData.pagination.page} of{' '}
                  {Math.max(1, runsData.pagination.totalPages)} · {runsData.pagination.total} total
                  {runsData.pagination.total === 1 ? ' run' : ' runs'}
                </p>
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={page <= 1}
                    onClick={() => setPage((current) => Math.max(1, current - 1))}
                  >
                    Previous
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={page >= runsData.pagination.totalPages}
                    onClick={() => setPage((current) => current + 1)}
                  >
                    Next
                  </Button>
                </div>
              </div>
            </>
          )
        ) : null}
      </section>
    </div>
  );
}
