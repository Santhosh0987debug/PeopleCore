import { LEAVE_REQUEST_STATUSES, type LeaveRequestStatus } from '@peoplecore/shared';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../auth/auth-context';
import { Icon } from '../../components/icons';
import { LeavePagination } from '../../components/leave/leave-pagination';
import { LeaveRequestList } from '../../components/leave/leave-request-list';
import { Badge } from '../../components/ui/badge';
import { buttonClassName } from '../../components/ui/button';
import { EmptyState } from '../../components/ui/empty-state';
import { ErrorPanel } from '../../components/ui/error-panel';
import { LoadingPanel } from '../../components/ui/loading-panel';
import { SelectField } from '../../components/ui/select-field';
import { describeApiError } from '../../lib/api-errors';
import { fetchLeaveTypes, fetchMyLeaveRequests } from '../../lib/leave-api';
import { leaveRequestStatusLabel } from '../../lib/leave';
import { useAsyncData } from '../../lib/use-async-data';

export function LeaveMyRequestsPage() {
  const { activeMembership, hasPermission } = useAuth();
  const organizationId = activeMembership?.organization.id ?? 'none';
  const timezone = activeMembership?.organization.timezone ?? 'UTC';
  const canRequest = hasPermission('leave.self_request');
  const [status, setStatus] = useState<LeaveRequestStatus | ''>('');
  const [leaveTypeId, setLeaveTypeId] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  const typesResource = useAsyncData(`leave-my-requests-types:${organizationId}`, (signal) =>
    fetchLeaveTypes(signal),
  );
  const leaveTypes = typesResource.status === 'ready' ? typesResource.data.leaveTypes : [];

  const resource = useAsyncData(
    `leave-my-requests:${organizationId}:${status}:${leaveTypeId}:${page}:${pageSize}`,
    (signal) =>
      fetchMyLeaveRequests(
        {
          ...(status ? { status } : {}),
          ...(leaveTypeId ? { leaveTypeId } : {}),
          page,
          pageSize,
        },
        signal,
      ),
  );

  const data = resource.status === 'ready' ? resource.data : null;
  const hasFilters = status !== '' || leaveTypeId !== '';

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 border-b border-ink-900/15 pb-5 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <Link
            to="/leave"
            className="inline-flex items-center gap-1.5 font-mono text-[8px] uppercase tracking-[0.16em] text-ink-500 transition-colors hover:text-clay-600"
          >
            <Icon name="arrow-right" className="h-3 w-3 rotate-180" />
            Leave overview
          </Link>
          <h2 className="mt-3 font-display text-[32px] leading-none tracking-[-0.03em] text-ink-950">
            My leave requests
          </h2>
          <p className="mt-2 max-w-xl text-[10px] leading-5 text-ink-500">
            Drafts, pending reviews, approved leave, and cancellations for your linked employee
            profile. Open a request to review its calculation and act on it.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="neutral">{timezone}</Badge>
          {canRequest ? (
            <Link to="/leave/new" className={buttonClassName({ size: 'sm' })}>
              <Icon name="plus" className="h-3.5 w-3.5" />
              Request leave
            </Link>
          ) : null}
        </div>
      </div>

      <div className="flex flex-wrap items-end gap-3 border border-ink-900/15 bg-bone-200/35 p-4 sm:p-5">
        <div className="min-w-44">
          <SelectField
            id="my-request-status-filter"
            label="Status"
            value={status}
            onChange={(event) => {
              setStatus(event.target.value as LeaveRequestStatus | '');
              setPage(1);
            }}
          >
            <option value="">All statuses</option>
            {LEAVE_REQUEST_STATUSES.map((option) => (
              <option key={option} value={option}>
                {leaveRequestStatusLabel(option)}
              </option>
            ))}
          </SelectField>
        </div>
        <div className="min-w-52">
          <SelectField
            id="my-request-type-filter"
            label="Leave type"
            value={leaveTypeId}
            onChange={(event) => {
              setLeaveTypeId(event.target.value);
              setPage(1);
            }}
          >
            <option value="">All leave types</option>
            {leaveTypes.map((type) => (
              <option key={type.id} value={type.id}>
                {type.name}
                {type.isActive ? '' : ' · inactive'}
              </option>
            ))}
          </SelectField>
        </div>
        <div className="min-w-28">
          <SelectField
            id="my-request-page-size"
            label="Per page"
            value={String(pageSize)}
            onChange={(event) => {
              setPageSize(Number(event.target.value));
              setPage(1);
            }}
          >
            {[10, 20, 50, 100].map((size) => (
              <option key={size} value={size}>
                {size}
              </option>
            ))}
          </SelectField>
        </div>
        {data ? (
          <p className="ml-auto self-end font-mono text-[8px] uppercase tracking-[0.12em] text-ink-500">
            {data.pagination.total} {data.pagination.total === 1 ? 'request' : 'requests'}
          </p>
        ) : null}
      </div>

      {resource.status === 'loading' ? <LoadingPanel label="Loading your leave requests" /> : null}
      {resource.status === 'error' ? (
        <ErrorPanel
          title="Your leave requests could not be loaded"
          message={describeApiError(
            resource.error,
            'Self-service leave requires a linked employee profile.',
          )}
          onRetry={resource.reload}
        />
      ) : null}

      {data ? (
        data.requests.length === 0 ? (
          hasFilters ? (
            <div className="border border-ink-900/15 bg-bone-50/60 px-5 py-7">
              <h3 className="font-display text-[26px] leading-tight tracking-[-0.025em] text-ink-950">
                No requests match these filters.
              </h3>
              <p className="mt-2 text-[11px] leading-6 text-ink-600">
                Clear the status or leave-type filter to see your full history.
              </p>
            </div>
          ) : (
            <EmptyState
              icon="leave"
              title="No leave requests yet."
              description="Start a request, choose a leave type and dates, and preview the calculated working days before submitting."
              action={
                canRequest ? (
                  <Link to="/leave/new" className={buttonClassName({ size: 'sm' })}>
                    <Icon name="plus" className="h-3.5 w-3.5" />
                    Request leave
                  </Link>
                ) : undefined
              }
            />
          )
        ) : (
          <>
            <LeaveRequestList
              requests={data.requests}
              timezone={timezone}
              requestHref={(request) => `/leave/requests/${request.id}`}
            />
            <LeavePagination
              page={data.pagination.page}
              totalPages={data.pagination.totalPages}
              total={data.pagination.total}
              itemLabel={data.pagination.total === 1 ? 'request' : 'requests'}
              onPageChange={setPage}
            />
          </>
        )
      ) : null}
    </div>
  );
}
