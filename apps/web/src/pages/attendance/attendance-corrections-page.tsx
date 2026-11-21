import { CORRECTION_STATUSES, type AttendanceCorrectionStatus } from '@peoplecore/shared';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../auth/auth-context';
import { CorrectionStatusBadge } from '../../components/attendance/attendance-status-badge';
import { Icon } from '../../components/icons';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { EmptyState } from '../../components/ui/empty-state';
import { ErrorPanel } from '../../components/ui/error-panel';
import { LoadingPanel } from '../../components/ui/loading-panel';
import { SelectField } from '../../components/ui/select-field';
import { describeApiError } from '../../lib/api-errors';
import { formatDateTimeInTimeZone, formatIsoDate } from '../../lib/attendance';
import { fetchAttendanceCorrections } from '../../lib/attendance-api';
import { useAsyncData } from '../../lib/use-async-data';

const statusLabels: Record<AttendanceCorrectionStatus, string> = {
  PENDING: 'Pending review',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
};

export function AttendanceCorrectionsPage() {
  const { activeMembership } = useAuth();
  const organizationId = activeMembership?.organization.id ?? 'none';
  const timezone = activeMembership?.organization.timezone ?? 'UTC';
  const [status, setStatus] = useState<AttendanceCorrectionStatus | ''>('PENDING');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  const resource = useAsyncData(
    `attendance-corrections:${organizationId}:${status}:${page}:${pageSize}`,
    (signal) =>
      fetchAttendanceCorrections(
        {
          status: status || undefined,
          page,
          pageSize,
        },
        signal,
      ),
  );

  const data = resource.status === 'ready' ? resource.data : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 border-b border-ink-900/15 pb-5 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="font-mono text-[8px] uppercase tracking-[0.22em] text-clay-600">
            Correction inbox
          </p>
          <h2 className="mt-2 font-display text-[32px] leading-none tracking-[-0.03em] text-ink-950">
            Review attendance changes
          </h2>
          <p className="mt-2 max-w-xl text-[10px] leading-5 text-ink-500">
            Approving a correction recalculates worked and late minutes through the attendance rules
            engine. Reviewers cannot approve their own requests, and every decision is audited.
          </p>
        </div>
        <Badge tone="outline">{timezone}</Badge>
      </div>

      <div className="flex flex-wrap items-end gap-3 border border-ink-900/15 bg-bone-200/35 p-4 sm:p-5">
        <div className="min-w-44">
          <SelectField
            id="correction-status-filter"
            label="Status"
            value={status}
            onChange={(event) => {
              setStatus(event.target.value as AttendanceCorrectionStatus | '');
              setPage(1);
            }}
          >
            <option value="">All statuses</option>
            {CORRECTION_STATUSES.map((option) => (
              <option key={option} value={option}>
                {statusLabels[option]}
              </option>
            ))}
          </SelectField>
        </div>
        <div className="min-w-28">
          <SelectField
            id="correction-page-size"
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

      {resource.status === 'loading' ? <LoadingPanel label="Loading corrections" /> : null}
      {resource.status === 'error' ? (
        <ErrorPanel
          title="Corrections could not be loaded"
          message={describeApiError(resource.error, 'The correction inbox is unavailable.')}
          onRetry={resource.reload}
        />
      ) : null}

      {resource.status === 'ready' && data ? (
        data.corrections.length === 0 ? (
          <EmptyState
            icon="check"
            title={
              status === 'PENDING'
                ? 'No corrections waiting for review.'
                : 'No corrections match this view.'
            }
            description={
              status === 'PENDING'
                ? 'Employees and administrators can propose changes from an attendance record. New requests appear here with the original and proposed values.'
                : 'Adjust the status filter to review other correction decisions.'
            }
          />
        ) : (
          <>
            <div className="border border-ink-900/15">
              <div className="hidden border-b border-ink-900/15 bg-bone-200/30 px-5 py-2.5 font-mono text-[7px] uppercase tracking-[0.14em] text-ink-500 lg:grid lg:grid-cols-[minmax(0,1.2fr)_110px_110px_minmax(0,1.4fr)_120px_110px_20px] lg:gap-3">
                <span>Employee</span>
                <span>Date</span>
                <span>Status</span>
                <span>Reason</span>
                <span>Requested by</span>
                <span>Submitted</span>
                <span />
              </div>
              <ul className="divide-y divide-ink-900/10">
                {data.corrections.map((correction) => (
                  <li key={correction.id}>
                    <Link
                      to={`/attendance/corrections/${correction.id}`}
                      className="grid gap-2 bg-bone-50/40 px-4 py-4 transition-colors hover:bg-bone-50 sm:px-5 lg:grid-cols-[minmax(0,1.2fr)_110px_110px_minmax(0,1.4fr)_120px_110px_20px] lg:items-center lg:gap-3"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-[11px] font-semibold text-ink-900">
                          {correction.employee.firstName} {correction.employee.lastName}
                        </p>
                        <p className="truncate font-mono text-[8px] uppercase tracking-[0.06em] text-ink-500">
                          {correction.employee.employeeNumber} ·{' '}
                          {correction.employee.department.name}
                        </p>
                      </div>
                      <p className="text-[10px] text-ink-700">
                        {formatIsoDate(correction.attendanceDate)}
                      </p>
                      <div>
                        <CorrectionStatusBadge status={correction.status} />
                      </div>
                      <p className="line-clamp-2 text-[10px] leading-5 text-ink-600">
                        {correction.reason}
                      </p>
                      <p className="truncate text-[10px] text-ink-600">
                        {correction.requestedBy.firstName} {correction.requestedBy.lastName}
                      </p>
                      <p className="font-mono text-[8px] text-ink-500">
                        {formatDateTimeInTimeZone(correction.createdAt, timezone)}
                      </p>
                      <span className="grid h-7 w-7 place-items-center border border-ink-900/15 text-ink-500">
                        <Icon name="arrow-right" className="h-3.5 w-3.5" />
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>

            <div className="flex flex-col gap-3 border border-t-0 border-ink-900/15 bg-bone-200/35 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
              <p className="font-mono text-[8px] uppercase tracking-[0.12em] text-ink-500">
                Page {data.pagination.page} of {Math.max(data.pagination.totalPages, 1)} ·{' '}
                {data.pagination.total} requests
              </p>
              <div className="flex gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={page <= 1}
                  onClick={() => setPage((current) => Math.max(1, current - 1))}
                >
                  Previous
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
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
    </div>
  );
}
