import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../auth/auth-context';
import { PayrollPageHeader } from '../../components/payroll/payroll-page-header';
import { PaymentStatusBadge } from '../../components/payroll/payroll-status-badge';
import { Badge } from '../../components/ui/badge';
import { Button, buttonClassName } from '../../components/ui/button';
import { EmptyState } from '../../components/ui/empty-state';
import { ErrorPanel } from '../../components/ui/error-panel';
import { LoadingPanel } from '../../components/ui/loading-panel';
import { SelectField } from '../../components/ui/select-field';
import { describeApiError } from '../../lib/api-errors';
import { formatIsoDate } from '../../lib/attendance';
import { employeeFullName, formatMoney, payrollRunStatusLabel } from '../../lib/payroll';
import { fetchMyPayslips, fetchPayrollRuns, fetchPayslips } from '../../lib/payroll-api';
import { useAsyncData } from '../../lib/use-async-data';

export type PayslipScope = 'admin' | 'self';

const PAGE_SIZE = 10;

export function PayslipsPage({ scope }: { scope: PayslipScope }) {
  const { activeMembership } = useAuth();
  const organizationId = activeMembership?.organization.id ?? 'none';
  const [searchParams] = useSearchParams();
  const [runFilter, setRunFilter] = useState(() => searchParams.get('runId') ?? '');
  const [page, setPage] = useState(1);

  const isAdmin = scope === 'admin';

  const runsResource = useAsyncData(
    `payslip-run-options:${organizationId}:${isAdmin ? 'yes' : 'no'}`,
    (signal) =>
      isAdmin ? fetchPayrollRuns({ page: 1, pageSize: 100 }, signal) : Promise.resolve(null),
  );

  const listResource = useAsyncData(
    `payslips:${scope}:${organizationId}:${runFilter}:${page}`,
    (signal) => {
      if (isAdmin) {
        return fetchPayslips(
          {
            page,
            pageSize: PAGE_SIZE,
            ...(runFilter ? { runId: runFilter } : {}),
          },
          signal,
        );
      }
      return fetchMyPayslips({ page, pageSize: PAGE_SIZE }, signal);
    },
  );

  const data = listResource.status === 'ready' ? listResource.data : null;
  const runs = runsResource.status === 'ready' ? (runsResource.data?.runs ?? []) : [];

  return (
    <div className="space-y-6">
      <PayrollPageHeader
        eyebrow={isAdmin ? 'Payroll records' : 'Employee self-service'}
        title={isAdmin ? 'Payslips' : 'My payslips'}
        description={
          isAdmin
            ? 'Issued payslips are generated once payroll is approved from immutable employee snapshots. Payment status and post-approval adjustments stay current while calculation details remain fixed.'
            : 'View and download payslips issued to your own linked employee record. You cannot see payslips for other employees from this view.'
        }
        {...(isAdmin ? {} : { backTo: '/payroll', backLabel: 'Payroll overview' })}
        meta={
          <>
            <Badge tone="outline">{isAdmin ? 'Administrator view' : 'Own records only'}</Badge>
            {data ? <Badge tone="neutral">{data.pagination.total} total</Badge> : null}
          </>
        }
      />

      {isAdmin ? (
        <div className="flex flex-wrap items-end gap-4 border border-ink-900/15 bg-bone-200/35 p-4 sm:p-5">
          <div className="w-full max-w-sm">
            <SelectField
              id="payslip-run-filter"
              label="Payroll run"
              value={runFilter}
              onChange={(event) => {
                setRunFilter(event.target.value);
                setPage(1);
              }}
              hint="Filter issued payslips to one payroll run."
            >
              <option value="">All runs with payslips</option>
              {runs.map((run) => (
                <option key={run.id} value={run.id}>
                  {run.period.name} · #{run.runNumber} · {payrollRunStatusLabel(run.status)}
                </option>
              ))}
            </SelectField>
          </div>
          {runFilter ? (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setRunFilter('');
                setPage(1);
              }}
            >
              Clear filter
            </Button>
          ) : null}
        </div>
      ) : null}

      {listResource.status === 'loading' ? (
        <LoadingPanel label={isAdmin ? 'Loading payslips' : 'Loading your payslips'} />
      ) : null}

      {listResource.status === 'error' ? (
        <ErrorPanel
          title={isAdmin ? 'Payslips could not be loaded' : 'Your payslips could not be loaded'}
          message={describeApiError(
            listResource.error,
            isAdmin
              ? 'Payslips are unavailable for your role.'
              : 'Your account may not be linked to an employee record in this organization.',
          )}
          onRetry={listResource.reload}
        />
      ) : null}

      {listResource.status === 'ready' && data ? (
        data.payslips.length === 0 ? (
          <EmptyState
            icon="briefcase"
            title={isAdmin ? 'No payslips issued yet.' : 'No payslips issued to you yet.'}
            description={
              isAdmin
                ? 'Payslips are issued when a reviewed payroll run is approved. Filtered runs may not have been approved.'
                : 'Once payroll for a period containing your compensation is approved, your payslip appears here with PDF and print options.'
            }
            action={
              isAdmin ? (
                <Link
                  to="/payroll/runs"
                  className={buttonClassName({ variant: 'secondary', size: 'sm' })}
                >
                  Open periods &amp; runs
                </Link>
              ) : undefined
            }
          />
        ) : (
          <>
            <ul className="space-y-3">
              {data.payslips.map((payslip) => (
                <li
                  key={payslip.id}
                  className="border border-ink-900/15 bg-bone-50/70 p-5 transition-colors hover:border-ink-900/25"
                >
                  <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-[12px] font-semibold text-ink-950">
                          {payslip.period.name}
                        </p>
                        <span className="font-mono text-[8px] uppercase tracking-[0.08em] text-ink-400">
                          {payslip.payslipNumber}
                        </span>
                        <PaymentStatusBadge status={payslip.paymentStatus} />
                        {payslip.adjustmentsNet !== 0 ? <Badge tone="brass">Adjusted</Badge> : null}
                      </div>
                      <p className="mt-1.5 text-[10px] leading-5 text-ink-600">
                        {employeeFullName(payslip.employee)} ·{' '}
                        <span className="font-mono text-[9px]">
                          {payslip.employee.employeeNumber}
                        </span>{' '}
                        · {payslip.employee.department.name}
                      </p>
                      <p className="mt-1 font-mono text-[8px] uppercase tracking-[0.08em] text-ink-400">
                        {formatIsoDate(payslip.period.startDate)} →{' '}
                        {formatIsoDate(payslip.period.endDate)} · pay date{' '}
                        {formatIsoDate(payslip.period.payDate)} · run #{payslip.runNumber}
                      </p>
                      {payslip.paymentDate ? (
                        <p className="mt-1 font-mono text-[8px] text-ink-500">
                          Paid {payslip.paymentDate}
                          {payslip.paymentReference
                            ? ` · reference ${payslip.paymentReference}`
                            : ''}
                        </p>
                      ) : null}
                    </div>

                    <div className="grid shrink-0 grid-cols-2 gap-x-6 gap-y-2 sm:grid-cols-4 lg:text-right">
                      <div>
                        <p className="font-mono text-[7px] uppercase tracking-[0.12em] text-ink-400">
                          Gross
                        </p>
                        <p className="mt-1 font-mono text-[10px] font-semibold text-ink-900">
                          {formatMoney(payslip.grossEarnings, payslip.currency, payslip.precision)}
                        </p>
                      </div>
                      <div>
                        <p className="font-mono text-[7px] uppercase tracking-[0.12em] text-ink-400">
                          Deductions
                        </p>
                        <p className="mt-1 font-mono text-[10px] font-semibold text-ink-900">
                          {formatMoney(
                            payslip.totalDeductions,
                            payslip.currency,
                            payslip.precision,
                          )}
                        </p>
                      </div>
                      <div>
                        <p className="font-mono text-[7px] uppercase tracking-[0.12em] text-ink-400">
                          Net pay
                        </p>
                        <p className="mt-1 font-mono text-[10px] font-semibold text-ink-900">
                          {formatMoney(payslip.netPay, payslip.currency, payslip.precision)}
                        </p>
                      </div>
                      <div>
                        <p className="font-mono text-[7px] uppercase tracking-[0.12em] text-clay-600">
                          Adjusted net
                        </p>
                        <p className="mt-1 font-mono text-[11px] font-semibold text-ink-950">
                          {formatMoney(payslip.adjustedNetPay, payslip.currency, payslip.precision)}
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-end gap-2 border-t border-ink-900/10 pt-4">
                    <Link
                      to={
                        isAdmin
                          ? `/payroll/payslips/${payslip.id}`
                          : `/payroll/me/payslips/${payslip.id}`
                      }
                      className={buttonClassName({ variant: 'secondary', size: 'sm' })}
                    >
                      View payslip
                    </Link>
                  </div>
                </li>
              ))}
            </ul>

            <div className="flex flex-wrap items-center justify-between gap-3 text-[10px] text-ink-500">
              <p>
                Page {data.pagination.page} of {Math.max(1, data.pagination.totalPages)} ·{' '}
                {data.pagination.total} total {data.pagination.total === 1 ? 'payslip' : 'payslips'}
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
                  disabled={page >= data.pagination.totalPages}
                  onClick={() => setPage((current) => current + 1)}
                >
                  Next
                </Button>
              </div>
            </div>
          </>
        )
      ) : null}

      <p className="border border-ink-900/15 bg-bone-200/30 px-4 py-3 text-[10px] leading-5 text-ink-500">
        {isAdmin
          ? 'Salary and payslip data are sensitive. Access follows payroll permissions and every organization-scoped query is tenant-isolated. Viewing payslips requires an authorized payroll role.'
          : 'Your payslips are private to your account. Requests for another employee’s payslip are rejected by the server.'}
      </p>
    </div>
  );
}
