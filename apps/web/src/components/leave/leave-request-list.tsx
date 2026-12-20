import type { LeaveRequest } from '@peoplecore/shared';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { LeaveCancellationStatusBadge, LeaveRequestStatusBadge } from './leave-status-badge';
import { Badge } from '../ui/badge';
import { formatDateTimeInTimeZone, formatIsoDate } from '../../lib/attendance';
import { formatDays, halfDayPeriodLabel } from '../../lib/leave';

interface LeaveRequestListProps {
  requests: LeaveRequest[];
  requestHref?: ((request: LeaveRequest) => string) | undefined;
  timezone: string;
  showEmployee?: boolean;
  emptyMessage?: string;
}

const rowClassName =
  'flex flex-col gap-2 bg-bone-50/40 px-4 py-3.5 transition-colors sm:flex-row sm:items-start sm:justify-between sm:px-5';

export function LeaveRequestList({
  requests,
  requestHref,
  timezone,
  showEmployee = false,
  emptyMessage = 'No leave requests yet.',
}: LeaveRequestListProps) {
  if (requests.length === 0) {
    return (
      <div className="border border-ink-900/15 bg-bone-50/60 px-5 py-5">
        <p className="text-[11px] leading-6 text-ink-600">{emptyMessage}</p>
      </div>
    );
  }

  return (
    <ul className="divide-y divide-ink-900/10 border border-ink-900/15">
      {requests.map((request) => (
        <li key={request.id}>
          <RequestRow
            request={request}
            href={requestHref ? requestHref(request) : undefined}
            timezone={timezone}
            showEmployee={showEmployee}
          />
        </li>
      ))}
    </ul>
  );
}

function RequestRow({
  request,
  href,
  timezone,
  showEmployee,
}: {
  request: LeaveRequest;
  href: string | undefined;
  timezone: string;
  showEmployee: boolean;
}) {
  const content = (
    <>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          {showEmployee ? (
            <p className="text-[11px] font-semibold text-ink-900">
              {request.employee.firstName} {request.employee.lastName}
            </p>
          ) : null}
          <p className="text-[11px] font-semibold text-ink-900">{request.leaveType.name}</p>
          <LeaveRequestStatusBadge status={request.status} />
          {request.cancellationStatus === 'PENDING' ? (
            <LeaveCancellationStatusBadge status="PENDING" />
          ) : null}
          {request.attendanceConflicts.length > 0 ? (
            <Badge tone="danger">Attendance conflict</Badge>
          ) : null}
        </div>
        <p className="mt-1 font-mono text-[8px] uppercase tracking-[0.06em] text-ink-500">
          {formatIsoDate(request.startDate)}
          {request.endDate !== request.startDate ? ` – ${formatIsoDate(request.endDate)}` : ''}
          {request.isHalfDay && request.halfDayPeriod
            ? ` · ${halfDayPeriodLabel(request.halfDayPeriod)} half day`
            : ''}
          {` · ${formatDays(request.totalDays)}`}
          {showEmployee ? ` · ${request.employee.department.name}` : ''}
        </p>
        <p className="mt-1 line-clamp-2 text-[10px] leading-5 text-ink-600">{request.reason}</p>
      </div>
      <div className="shrink-0 text-left sm:text-right">
        <p className="font-mono text-[8px] uppercase tracking-[0.08em] text-ink-400">
          {request.submittedAt ? 'Submitted' : 'Created'}
        </p>
        <p className="mt-1 font-mono text-[9px] text-ink-600">
          {formatDateTimeInTimeZone(request.submittedAt ?? request.createdAt, timezone)}
        </p>
      </div>
    </>
  );

  if (href) {
    return (
      <Link to={href} className={`${rowClassName} hover:bg-bone-50`}>
        {content}
      </Link>
    );
  }

  return <div className={rowClassName}>{content}</div>;
}

export function LeaveRequestListNote({ children }: { children: ReactNode }) {
  return <p className="text-[10px] leading-5 text-ink-500">{children}</p>;
}
