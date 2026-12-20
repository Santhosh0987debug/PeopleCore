import type { PermissionKey } from '@peoplecore/shared';
import { Link } from 'react-router-dom';
import { useAuth } from '../../auth/auth-context';
import { Icon } from '../../components/icons';
import { LeaveBalanceCard } from '../../components/leave/leave-balance-card';
import { LeaveRequestList } from '../../components/leave/leave-request-list';
import { Badge } from '../../components/ui/badge';
import { buttonClassName } from '../../components/ui/button';
import { EmptyState } from '../../components/ui/empty-state';
import { ErrorPanel } from '../../components/ui/error-panel';
import { LoadingPanel } from '../../components/ui/loading-panel';
import { describeApiError } from '../../lib/api-errors';
import {
  fetchLeavePendingReport,
  fetchMyLeaveBalances,
  fetchMyLeaveRequests,
} from '../../lib/leave-api';
import { formatDays } from '../../lib/leave';
import { useAsyncData } from '../../lib/use-async-data';

interface QuickLink {
  label: string;
  to: string;
  description: string;
  permissions: PermissionKey[];
}

const quickLinks: QuickLink[] = [
  {
    label: 'Review inbox',
    to: '/leave/inbox',
    description: 'Approve, reject, or create requests for employees.',
    permissions: [
      'leave.view',
      'leave.manage',
      'leave.requests.view',
      'leave.requests.approve',
      'leave.requests.create',
    ],
  },
  {
    label: 'Team balances',
    to: '/leave/team',
    description: 'Inspect balances, read the ledger, and post adjustments.',
    permissions: ['leave.view', 'leave.manage', 'leave.balances.view', 'leave.balances.adjust'],
  },
  {
    label: 'Leave types',
    to: '/leave/types',
    description: 'Configure paid, half-day, and approval rules.',
    permissions: ['leave.view', 'leave.manage', 'leave.types.manage', 'leave.policies.manage'],
  },
  {
    label: 'Policies',
    to: '/leave/policies',
    description: 'Entitlements, carry forward, and negative balance rules.',
    permissions: ['leave.view', 'leave.manage', 'leave.policies.manage'],
  },
  {
    label: 'Assignments',
    to: '/leave/assignments',
    description: 'Effective-dated policy assignments by employee.',
    permissions: ['leave.view', 'leave.manage', 'leave.policies.manage'],
  },
  {
    label: 'Reports',
    to: '/leave/reports',
    description: 'Employee, department, utilization, and pending views.',
    permissions: ['leave.reports.view', 'leave.manage'],
  },
];

export function LeaveOverviewPage() {
  const { activeMembership, permissions, hasPermission } = useAuth();
  const organizationId = activeMembership?.organization.id ?? 'none';
  const timezone = activeMembership?.organization.timezone ?? 'UTC';

  const canSelf = hasPermission('leave.self_view') || hasPermission('leave.self_request');
  const canRequest = hasPermission('leave.self_request');
  const canViewPendingReport = hasPermission('leave.reports.view') || hasPermission('leave.manage');

  const selfBalancesResource = useAsyncData(
    `leave-overview-self-balances:${organizationId}:${canSelf ? 'self' : 'none'}`,
    (signal) => (canSelf ? fetchMyLeaveBalances({}, signal) : Promise.resolve(null)),
  );
  const selfRequestsResource = useAsyncData(
    `leave-overview-self-requests:${organizationId}:${canSelf ? 'self' : 'none'}`,
    (signal) =>
      canSelf ? fetchMyLeaveRequests({ page: 1, pageSize: 5 }, signal) : Promise.resolve(null),
  );
  const pendingReportResource = useAsyncData(
    `leave-overview-pending:${organizationId}:${canViewPendingReport ? 'report' : 'none'}`,
    (signal) => (canViewPendingReport ? fetchLeavePendingReport(signal) : Promise.resolve(null)),
  );

  const selfBalances = selfBalancesResource.status === 'ready' ? selfBalancesResource.data : null;
  const selfRequests = selfRequestsResource.status === 'ready' ? selfRequestsResource.data : null;
  const pendingReport =
    pendingReportResource.status === 'ready' ? pendingReportResource.data : null;
  const links = quickLinks.filter((link) =>
    permissions.some((permission) => link.permissions.includes(permission)),
  );

  return (
    <div className="space-y-8">
      {canSelf ? (
        <section className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="font-mono text-[8px] uppercase tracking-[0.2em] text-clay-600">
                Self-service
              </p>
              <h2 className="mt-2 font-display text-[28px] leading-none tracking-[-0.03em] text-ink-950">
                My leave
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {canRequest ? (
                <Link
                  to="/leave/new"
                  className={buttonClassName({ variant: 'primary', size: 'sm' })}
                >
                  <Icon name="plus" className="h-3.5 w-3.5" />
                  Request leave
                </Link>
              ) : null}
              <Link
                to="/leave/requests"
                className={buttonClassName({ variant: 'secondary', size: 'sm' })}
              >
                My requests
              </Link>
              <Link
                to="/leave/balances"
                className={buttonClassName({ variant: 'secondary', size: 'sm' })}
              >
                My balances
              </Link>
            </div>
          </div>

          {selfBalancesResource.status === 'loading' ? (
            <LoadingPanel label="Loading your leave balances" />
          ) : null}
          {selfBalancesResource.status === 'error' ? (
            <ErrorPanel
              title="Your leave balances could not be loaded"
              message={describeApiError(
                selfBalancesResource.error,
                'Self-service leave requires a linked employee profile.',
              )}
              onRetry={selfBalancesResource.reload}
            />
          ) : null}
          {selfBalances ? (
            selfBalances.balances.length === 0 ? (
              <EmptyState
                icon="leave"
                title="No leave balances recorded yet."
                description="Balances appear after a policy assignment and a manual opening balance, grant, or carry-forward entry. Ask an administrator to set up your leave balance."
              />
            ) : (
              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {selfBalances.balances.map((balance) => (
                  <LeaveBalanceCard key={balance.id} balance={balance} timezone={timezone} />
                ))}
              </div>
            )
          ) : null}

          <div className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="font-mono text-[8px] uppercase tracking-[0.2em] text-clay-600">
                  Recent requests
                </p>
                <h3 className="mt-2 font-display text-[22px] leading-tight tracking-[-0.02em] text-ink-950">
                  My leave history
                </h3>
              </div>
              {selfRequests ? (
                <Badge tone="outline">{selfRequests.pagination.total} total</Badge>
              ) : null}
            </div>
            {selfRequestsResource.status === 'loading' ? (
              <LoadingPanel label="Loading your leave requests" />
            ) : null}
            {selfRequestsResource.status === 'error' ? (
              <ErrorPanel
                title="Your leave requests could not be loaded"
                message={describeApiError(
                  selfRequestsResource.error,
                  'Your history is unavailable.',
                )}
                onRetry={selfRequestsResource.reload}
              />
            ) : null}
            {selfRequestsResource.status === 'ready' ? (
              <LeaveRequestList
                requests={selfRequests?.requests ?? []}
                timezone={timezone}
                requestHref={(request) => `/leave/requests/${request.id}`}
                emptyMessage="You have not created any leave requests yet. Start one from the Request leave screen."
              />
            ) : null}
          </div>
        </section>
      ) : null}

      {links.length > 0 || canViewPendingReport ? (
        <section className="space-y-4 border-t border-ink-900/15 pt-7">
          <div>
            <p className="font-mono text-[8px] uppercase tracking-[0.2em] text-clay-600">
              Management
            </p>
            <h2 className="mt-2 font-display text-[28px] leading-none tracking-[-0.03em] text-ink-950">
              Leave administration
            </h2>
            <p className="mt-2 max-w-2xl text-[11px] leading-6 text-ink-600">
              Review pending requests, maintain balances and configuration, and inspect leave
              utilization without leaving the organization boundary.
            </p>
          </div>

          {links.length > 0 ? (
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
          ) : null}

          {canViewPendingReport ? (
            <div className="space-y-3">
              {pendingReportResource.status === 'loading' ? (
                <LoadingPanel label="Loading pending leave requests" />
              ) : null}
              {pendingReportResource.status === 'error' ? (
                <ErrorPanel
                  title="Pending leave requests could not be loaded"
                  message={describeApiError(
                    pendingReportResource.error,
                    'The pending report is unavailable.',
                  )}
                  onRetry={pendingReportResource.reload}
                />
              ) : null}
              {pendingReport ? (
                <>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone="brass">
                      {pendingReport.totals.requests}{' '}
                      {pendingReport.totals.requests === 1 ? 'request' : 'requests'} pending
                    </Badge>
                    <Badge tone="outline">{formatDays(pendingReport.totals.days)}</Badge>
                    <span className="font-mono text-[8px] uppercase tracking-[0.08em] text-ink-500">
                      As of {pendingReport.asOf}
                    </span>
                  </div>
                  <LeaveRequestList
                    requests={pendingReport.requests.slice(0, 5)}
                    timezone={timezone}
                    showEmployee
                    requestHref={(request) => `/leave/requests/${request.id}`}
                    emptyMessage="No leave requests are waiting for review."
                  />
                  {pendingReport.requests.length > 5 ? (
                    <p className="font-mono text-[8px] uppercase tracking-[0.08em] text-ink-500">
                      Showing the first 5 of {pendingReport.requests.length} pending requests. Open
                      the inbox for the full list.
                    </p>
                  ) : null}
                </>
              ) : null}
            </div>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
