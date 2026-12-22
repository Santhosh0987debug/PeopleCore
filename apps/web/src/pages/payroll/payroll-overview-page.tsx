import type { PermissionKey } from '@peoplecore/shared';
import { Link } from 'react-router-dom';
import { useAuth } from '../../auth/auth-context';
import { Icon } from '../../components/icons';
import { Badge } from '../../components/ui/badge';
import { buttonClassName } from '../../components/ui/button';
import { EmptyState } from '../../components/ui/empty-state';
import { ErrorPanel } from '../../components/ui/error-panel';
import { LoadingPanel } from '../../components/ui/loading-panel';
import { describeApiError } from '../../lib/api-errors';
import {
  formatMoney,
  payrollFrequencyLabel,
  payBasisLabel,
  roundingModeLabel,
} from '../../lib/payroll';
import {
  fetchMyPayslips,
  fetchPayrollPolicy,
  fetchPayrollRuns,
  fetchSalaryStructures,
} from '../../lib/payroll-api';
import { useAsyncData } from '../../lib/use-async-data';
import { PayrollRunStatusBadge } from '../../components/payroll/payroll-status-badge';

interface QuickLink {
  label: string;
  to: string;
  description: string;
  permissions: PermissionKey[];
}

const quickLinks: QuickLink[] = [
  {
    label: 'Salary structures',
    to: '/payroll/salary-structures',
    description: 'Earnings, deductions, percentage bases, and effective dates.',
    permissions: [
      'salary_structures.manage',
      'payroll.view',
      'payroll.manage',
      'employee_compensation.view',
      'employee_compensation.manage',
    ],
  },
  {
    label: 'Employee compensation',
    to: '/payroll/compensations',
    description: 'Assign monthly salaries and maintain revision history.',
    permissions: ['employee_compensation.view', 'employee_compensation.manage', 'payroll.manage'],
  },
  {
    label: 'Periods & runs',
    to: '/payroll/runs',
    description: 'Create periods, preview calculations, process, review, approve, and track pay.',
    permissions: [
      'payroll.view',
      'payroll.manage',
      'payroll.process',
      'payroll.review',
      'payroll.approve',
      'payroll.pay',
    ],
  },
  {
    label: 'Payslips',
    to: '/payroll/payslips',
    description: 'Issued payslips with print-friendly views and PDF downloads.',
    permissions: [
      'payroll.view',
      'payroll.manage',
      'payroll.process',
      'payroll.review',
      'payroll.approve',
      'payroll.pay',
    ],
  },
  {
    label: 'Reports',
    to: '/payroll/reports',
    description: 'Summary, employee, department, component, payment, and comparison views.',
    permissions: ['payroll.reports.view', 'payroll.manage'],
  },
  {
    label: 'Policy & settings',
    to: '/payroll/policy',
    description: 'Currency, precision, rounding, pay basis, and attendance deductions.',
    permissions: [
      'payroll.manage',
      'payroll.view',
      'payroll.process',
      'payroll.reports.view',
      'salary_structures.manage',
      'employee_compensation.view',
      'employee_compensation.manage',
    ],
  },
];

export function PayrollOverviewPage() {
  const { activeMembership, permissions, hasPermission } = useAuth();
  const organizationId = activeMembership?.organization.id ?? 'none';

  const canViewPolicy = (
    [
      'payroll.manage',
      'payroll.view',
      'payroll.process',
      'payroll.reports.view',
      'salary_structures.manage',
      'employee_compensation.view',
      'employee_compensation.manage',
    ] satisfies PermissionKey[]
  ).some((entry) => hasPermission(entry));
  const canViewRuns =
    hasPermission('payroll.view') ||
    hasPermission('payroll.manage') ||
    hasPermission('payroll.process') ||
    hasPermission('payroll.review') ||
    hasPermission('payroll.approve') ||
    hasPermission('payroll.pay');
  const canViewStructures =
    hasPermission('salary_structures.manage') ||
    hasPermission('payroll.view') ||
    hasPermission('payroll.manage') ||
    hasPermission('employee_compensation.view') ||
    hasPermission('employee_compensation.manage');
  const canSelf = hasPermission('payroll.self_view');

  const policyResource = useAsyncData(
    `payroll-overview-policy:${organizationId}:${canViewPolicy ? 'yes' : 'no'}`,
    (signal) => (canViewPolicy ? fetchPayrollPolicy(signal) : Promise.resolve(null)),
  );
  const runsResource = useAsyncData(
    `payroll-overview-runs:${organizationId}:${canViewRuns ? 'yes' : 'no'}`,
    (signal) =>
      canViewRuns ? fetchPayrollRuns({ page: 1, pageSize: 4 }, signal) : Promise.resolve(null),
  );
  const structuresResource = useAsyncData(
    `payroll-overview-structures:${organizationId}:${canViewStructures ? 'yes' : 'no'}`,
    (signal) => (canViewStructures ? fetchSalaryStructures(signal) : Promise.resolve(null)),
  );
  const selfResource = useAsyncData(
    `payroll-overview-self:${organizationId}:${canSelf ? 'yes' : 'no'}`,
    (signal) =>
      canSelf ? fetchMyPayslips({ page: 1, pageSize: 3 }, signal) : Promise.resolve(null),
  );

  const policy = policyResource.status === 'ready' ? (policyResource.data?.policy ?? null) : null;
  const runs = runsResource.status === 'ready' ? runsResource.data : null;
  const structures =
    structuresResource.status === 'ready' ? (structuresResource.data?.structures ?? null) : null;
  const selfPayslips = selfResource.status === 'ready' ? selfResource.data : null;
  const links = quickLinks.filter((link) =>
    link.permissions.some((permission) => permissions.includes(permission)),
  );

  return (
    <div className="space-y-8">
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,0.9fr)]">
        <section className="border border-ink-900/15 bg-bone-50/70 p-6 sm:p-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-mono text-[8px] uppercase tracking-[0.2em] text-clay-600">
              Active payroll policy
            </p>
            {canViewPolicy ? (
              <Link
                to="/payroll/policy"
                className={buttonClassName({ variant: 'secondary', size: 'sm' })}
              >
                Open policy
              </Link>
            ) : null}
          </div>
          {!canViewPolicy ? (
            <p className="mt-4 text-[10px] leading-5 text-ink-600">
              Your role has payroll self-service access only. Policy settings and organization-wide
              payroll data remain restricted.
            </p>
          ) : null}
          {policyResource.status === 'loading' ? (
            <div className="mt-4">
              <LoadingPanel label="Loading payroll policy" />
            </div>
          ) : null}
          {policyResource.status === 'error' ? (
            <div className="mt-4">
              <ErrorPanel
                title="Payroll policy could not be loaded"
                message={describeApiError(policyResource.error, 'The policy is unavailable.')}
                onRetry={policyResource.reload}
              />
            </div>
          ) : null}
          {policy ? (
            <>
              <h2 className="mt-3 font-display text-[30px] leading-none tracking-[-0.03em] text-ink-950">
                {policy.currency} · {policy.currencyPrecision} decimal places
              </h2>
              <div className="mt-4 flex flex-wrap gap-2">
                <Badge tone="brass">{roundingModeLabel(policy.roundingMode)} rounding</Badge>
                <Badge tone="outline">{payrollFrequencyLabel(policy.frequency)} cycle</Badge>
                <Badge tone="outline">
                  {payBasisLabel(policy.payBasis)}
                  {policy.payBasis === 'FIXED_30_DAYS' ? ` (${policy.fixedMonthDays})` : ''}
                </Badge>
              </div>
              <dl className="mt-5 grid gap-3 border-t border-ink-900/10 pt-4 text-[10px] leading-5 sm:grid-cols-2">
                <div>
                  <dt className="font-mono text-[8px] uppercase tracking-[0.12em] text-ink-400">
                    Absence deductions
                  </dt>
                  <dd className="mt-1 text-ink-800">
                    {policy.absenceDeductionEnabled ? 'Enabled' : 'Disabled'} for absent and
                    half-day attendance.
                  </dd>
                </div>
                <div>
                  <dt className="font-mono text-[8px] uppercase tracking-[0.12em] text-ink-400">
                    Late deductions
                  </dt>
                  <dd className="mt-1 text-ink-800">
                    {policy.lateDeductionEnabled
                      ? `Enabled · grace ${policy.lateGraceMinutes} min · ${policy.lateOccurrencesPerDay} occurrences per half-day block`
                      : 'Disabled'}
                  </dd>
                </div>
                <div>
                  <dt className="font-mono text-[8px] uppercase tracking-[0.12em] text-ink-400">
                    Unpaid leave
                  </dt>
                  <dd className="mt-1 text-ink-800">
                    {policy.unpaidLeaveDeductionEnabled
                      ? 'Reduces payable days'
                      : 'No unpaid-leave deduction'}
                  </dd>
                </div>
                <div>
                  <dt className="font-mono text-[8px] uppercase tracking-[0.12em] text-ink-400">
                    Statutory treatment
                  </dt>
                  <dd className="mt-1 text-ink-800">
                    Organization-configured components only; no statutory slabs are hardcoded.
                  </dd>
                </div>
              </dl>
            </>
          ) : null}
        </section>

        <section className="border border-ink-900/15 bg-bone-50/70 p-6 sm:p-7">
          <p className="font-mono text-[8px] uppercase tracking-[0.2em] text-clay-600">
            Configuration ready
          </p>
          {structuresResource.status === 'loading' ? (
            <div className="mt-4">
              <LoadingPanel label="Loading salary structures" />
            </div>
          ) : null}
          {structuresResource.status === 'error' ? (
            <p className="mt-4 text-[10px] leading-5 text-ink-600">
              {describeApiError(structuresResource.error, 'Salary structures are unavailable.')}
            </p>
          ) : null}
          {structures ? (
            <>
              <p className="mt-3 font-display text-[46px] leading-none tracking-[-0.04em] text-ink-950">
                {structures.length}
              </p>
              <p className="mt-2 text-[10px] leading-5 text-ink-600">
                salary {structures.length === 1 ? 'structure' : 'structures'} ·{' '}
                {structures.filter((entry) => entry.isActive).length} active
              </p>
              {structures.length === 0 ? (
                <p className="mt-4 text-[10px] leading-5 text-ink-500">
                  Create a salary structure with one fixed basic earning before assigning
                  compensation.
                </p>
              ) : (
                <ul className="mt-4 space-y-2 border-t border-ink-900/10 pt-3">
                  {structures.slice(0, 4).map((structure) => (
                    <li
                      key={structure.id}
                      className="flex items-center justify-between gap-2 text-[10px]"
                    >
                      <span className="truncate font-semibold text-ink-900">{structure.name}</span>
                      <span className="font-mono text-[8px] uppercase tracking-[0.08em] text-ink-500">
                        {structure.components.length} components
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </>
          ) : null}
        </section>
      </div>

      {canViewRuns || canSelf ? (
        <div className="grid gap-4 xl:grid-cols-2">
          {canViewRuns ? (
            <section className="border border-ink-900/15 bg-bone-50/70 p-6">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="font-mono text-[8px] uppercase tracking-[0.2em] text-clay-600">
                    Payroll runs
                  </p>
                  <h3 className="mt-1.5 font-display text-[24px] leading-tight tracking-[-0.02em] text-ink-950">
                    Recent activity
                  </h3>
                </div>
                <Link
                  to="/payroll/runs"
                  className={buttonClassName({ variant: 'secondary', size: 'sm' })}
                >
                  View runs
                </Link>
              </div>
              <div className="mt-4">
                {runsResource.status === 'loading' ? (
                  <LoadingPanel label="Loading recent payroll runs" />
                ) : null}
                {runsResource.status === 'error' ? (
                  <ErrorPanel
                    title="Recent runs could not be loaded"
                    message={describeApiError(runsResource.error, 'Runs are unavailable.')}
                    onRetry={runsResource.reload}
                  />
                ) : null}
                {runs ? (
                  runs.runs.length === 0 ? (
                    <p className="border border-ink-900/12 bg-bone-200/30 px-4 py-5 text-[10px] leading-5 text-ink-600">
                      No payroll runs yet. Open Periods &amp; runs to create a period and start a
                      draft run.
                    </p>
                  ) : (
                    <ul className="divide-y divide-ink-900/10 border-t border-ink-900/10">
                      {runs.runs.map((run) => (
                        <li key={run.id}>
                          <Link
                            to={`/payroll/runs/${run.id}`}
                            className="flex flex-wrap items-center justify-between gap-2 py-3 transition-colors hover:text-clay-600"
                          >
                            <span className="min-w-0">
                              <span className="block truncate text-[11px] font-semibold text-ink-900">
                                {run.period.name} · run #{run.runNumber}
                              </span>
                              <span className="mt-0.5 block font-mono text-[8px] uppercase tracking-[0.08em] text-ink-500">
                                {run.employeeCount} employees ·{' '}
                                {formatMoney(run.totalNet, run.currency, run.currencyPrecision)} net
                              </span>
                            </span>
                            <PayrollRunStatusBadge status={run.status} />
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )
                ) : null}
              </div>
            </section>
          ) : null}

          {canSelf ? (
            <section className="border border-ink-900/15 bg-bone-50/70 p-6">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="font-mono text-[8px] uppercase tracking-[0.2em] text-clay-600">
                    Self-service
                  </p>
                  <h3 className="mt-1.5 font-display text-[24px] leading-tight tracking-[-0.02em] text-ink-950">
                    My payslips
                  </h3>
                </div>
                <Link
                  to="/payroll/me/payslips"
                  className={buttonClassName({ variant: 'secondary', size: 'sm' })}
                >
                  Open my payslips
                </Link>
              </div>
              <div className="mt-4">
                {selfResource.status === 'loading' ? (
                  <LoadingPanel label="Loading your payslips" />
                ) : null}
                {selfResource.status === 'error' ? (
                  <ErrorPanel
                    title="Your payslips could not be loaded"
                    message={describeApiError(
                      selfResource.error,
                      'Self-service payslips require a linked employee profile.',
                    )}
                    onRetry={selfResource.reload}
                  />
                ) : null}
                {selfPayslips ? (
                  selfPayslips.payslips.length === 0 ? (
                    <p className="border border-ink-900/12 bg-bone-200/30 px-4 py-5 text-[10px] leading-5 text-ink-600">
                      No payslips have been issued to you yet. Payslips appear here once payroll is
                      approved.
                    </p>
                  ) : (
                    <ul className="divide-y divide-ink-900/10 border-t border-ink-900/10">
                      {selfPayslips.payslips.map((payslip) => (
                        <li key={payslip.id}>
                          <Link
                            to={`/payroll/me/payslips/${payslip.id}`}
                            className="flex flex-wrap items-center justify-between gap-2 py-3 transition-colors hover:text-clay-600"
                          >
                            <span>
                              <span className="block text-[11px] font-semibold text-ink-900">
                                {payslip.period.name}
                              </span>
                              <span className="mt-0.5 block font-mono text-[8px] uppercase tracking-[0.08em] text-ink-500">
                                {payslip.payslipNumber} · net{' '}
                                {formatMoney(
                                  payslip.adjustedNetPay,
                                  payslip.currency,
                                  payslip.precision,
                                )}
                              </span>
                            </span>
                            <Badge tone="outline">{payslip.paymentStatus}</Badge>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )
                ) : null}
              </div>
            </section>
          ) : null}
        </div>
      ) : null}

      {links.length > 0 ? (
        <section className="space-y-4 border-t border-ink-900/15 pt-7">
          <div>
            <p className="font-mono text-[8px] uppercase tracking-[0.2em] text-clay-600">
              Workspaces
            </p>
            <h2 className="mt-2 font-display text-[28px] leading-none tracking-[-0.03em] text-ink-950">
              Payroll administration
            </h2>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {links.map((link) => (
              <Link
                key={link.to}
                to={link.to}
                className="group border border-ink-900/15 bg-bone-50/70 p-4 transition-colors hover:border-ink-900/35 hover:bg-bone-50"
              >
                <div className="flex items-center justify-between gap-3">
                  <p className="text-[11px] font-semibold text-ink-900">{link.label}</p>
                  <Icon
                    name="arrow-up-right"
                    className="h-3.5 w-3.5 text-ink-400 transition-colors group-hover:text-clay-600"
                  />
                </div>
                <p className="mt-1.5 text-[10px] leading-5 text-ink-500">{link.description}</p>
              </Link>
            ))}
          </div>
        </section>
      ) : null}

      {links.length === 0 && !canSelf ? (
        <EmptyState
          icon="briefcase"
          title="No payroll access for this role."
          description="Ask an organization owner to grant payroll permissions through a role if you need to work with payroll."
        />
      ) : null}
    </div>
  );
}
