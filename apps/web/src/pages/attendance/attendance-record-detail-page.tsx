import { useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useAuth } from '../../auth/auth-context';
import { AttendanceStatusBadge } from '../../components/attendance/attendance-status-badge';
import { CorrectionForm } from '../../components/attendance/correction-form';
import { Icon } from '../../components/icons';
import { Badge } from '../../components/ui/badge';
import { Button, buttonClassName } from '../../components/ui/button';
import { ErrorPanel } from '../../components/ui/error-panel';
import { LoadingPanel } from '../../components/ui/loading-panel';
import { describeApiError } from '../../lib/api-errors';
import {
  attendanceSourceLabel,
  formatDateTimeInTimeZone,
  formatIsoDate,
  formatMinutes,
  formatTimeInTimeZone,
} from '../../lib/attendance';
import { fetchAttendanceRecord } from '../../lib/attendance-api';
import { useAsyncData } from '../../lib/use-async-data';

export function AttendanceRecordDetailPage() {
  const { recordId } = useParams<{ recordId: string }>();
  const { activeMembership } = useAuth();
  const organizationId = activeMembership?.organization.id ?? 'none';
  const timezone = activeMembership?.organization.timezone ?? 'UTC';

  const resource = useAsyncData(
    `attendance-record:${organizationId}:${recordId ?? 'missing'}`,
    (signal) =>
      recordId
        ? fetchAttendanceRecord(recordId, signal)
        : Promise.reject(new Error('Attendance record identifier is missing.')),
  );

  if (resource.status === 'loading') {
    return <LoadingPanel label="Loading attendance record" />;
  }

  if (resource.status === 'error') {
    return (
      <div className="space-y-5">
        <ErrorPanel
          title="Attendance record unavailable"
          message={describeApiError(
            resource.error,
            'That attendance record could not be found in this organization.',
          )}
          onRetry={resource.reload}
        />
        <Link to="/attendance" className={buttonClassName({ variant: 'secondary', size: 'sm' })}>
          Back to attendance
        </Link>
      </div>
    );
  }

  return (
    <RecordDetailView
      key={`${resource.data.record.id}:${resource.data.record.updatedAt}`}
      record={resource.data.record}
      timezone={timezone}
      onChanged={resource.reload}
    />
  );
}

function RecordDetailView({
  record,
  timezone,
  onChanged,
}: {
  record: Awaited<ReturnType<typeof fetchAttendanceRecord>>['record'];
  timezone: string;
  onChanged: () => void;
}) {
  const { hasPermission } = useAuth();
  const canRequestCorrection =
    hasPermission('attendance.manage') || hasPermission('attendance.self_view');
  const [correcting, setCorrecting] = useState(false);
  const open = record.checkInAt !== null && record.checkOutAt === null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 border-b border-ink-900/15 pb-5 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <Link
            to="/attendance"
            className="inline-flex items-center gap-1.5 font-mono text-[8px] uppercase tracking-[0.16em] text-ink-500 transition-colors hover:text-clay-600"
          >
            <Icon name="arrow-right" className="h-3 w-3 rotate-180" />
            Attendance overview
          </Link>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <h2 className="font-display text-[32px] leading-none tracking-[-0.03em] text-ink-950">
              {formatIsoDate(record.attendanceDate)}
            </h2>
            <AttendanceStatusBadge status={record.status} />
            {open ? <Badge tone="brass">Open session</Badge> : null}
          </div>
          <p className="mt-2 text-[11px] leading-6 text-ink-600">
            <Link
              to={`/attendance/employees/${record.employee.id}`}
              className="font-semibold text-ink-900 underline decoration-ink-900/20 underline-offset-2 hover:decoration-clay-500"
            >
              {record.employee.firstName} {record.employee.lastName}
            </Link>{' '}
            · {record.employee.employeeNumber} · {record.employee.department.name}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="neutral">{timezone}</Badge>
          <Badge tone="outline">{attendanceSourceLabel(record.source)}</Badge>
          {canRequestCorrection && !correcting ? (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setCorrecting(true)}
              disabled={open}
            >
              Request correction
            </Button>
          ) : null}
        </div>
      </div>

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Metric label="Check in" value={formatTimeInTimeZone(record.checkInAt, timezone)} mono />
        <Metric label="Check out" value={formatTimeInTimeZone(record.checkOutAt, timezone)} mono />
        <Metric label="Worked" value={formatMinutes(record.workedMinutes)} />
        <Metric
          label="Late"
          value={record.lateMinutes > 0 ? `${record.lateMinutes} minutes` : 'None'}
        />
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <div className="border border-ink-900/15 bg-bone-50/70 p-5 sm:p-6">
          <p className="font-mono text-[8px] uppercase tracking-[0.18em] text-clay-600">
            Record detail
          </p>
          <dl className="mt-4 space-y-3">
            <DetailRow label="Schedule">{record.schedule?.name ?? 'No schedule applied'}</DetailRow>
            <DetailRow label="Break deducted">{formatMinutes(record.breakMinutes)}</DetailRow>
            <DetailRow label="Created">
              {formatDateTimeInTimeZone(record.createdAt, timezone)}
            </DetailRow>
            <DetailRow label="Last updated">
              {formatDateTimeInTimeZone(record.updatedAt, timezone)}
            </DetailRow>
            <DetailRow label="Organization-local date">{record.attendanceDate}</DetailRow>
          </dl>
          {record.notes ? (
            <div className="mt-4 border-t border-ink-900/10 pt-4">
              <p className="font-mono text-[8px] uppercase tracking-[0.12em] text-ink-400">Notes</p>
              <p className="mt-1 whitespace-pre-wrap text-[10px] leading-5 text-ink-700">
                {record.notes}
              </p>
            </div>
          ) : null}
        </div>

        <div className="border border-ink-900/15 bg-bone-200/35 p-5 sm:p-6">
          <p className="font-mono text-[8px] uppercase tracking-[0.18em] text-clay-600">
            How this was calculated
          </p>
          <ul className="mt-4 space-y-3 text-[10px] leading-5 text-ink-700">
            <li className="flex gap-2.5">
              <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-clay-500" />
              Times are stored as UTC instants and rendered in {timezone}.
            </li>
            <li className="flex gap-2.5">
              <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-clay-500" />
              The schedule is resolved from the assignment effective on the attendance date, not the
              employee&apos;s current assignment.
            </li>
            <li className="flex gap-2.5">
              <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-clay-500" />
              Worked minutes deduct the schedule break; late minutes apply only beyond the grace
              period.
            </li>
            <li className="flex gap-2.5">
              <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-clay-500" />
              {open
                ? 'This session is still open. An administrator can correct it or the employee can check out.'
                : 'Completed attendance is never recalculated in place; approved corrections update the record with an audit trail.'}
            </li>
          </ul>
        </div>
      </section>

      {correcting ? (
        <CorrectionForm
          record={record}
          timezone={timezone}
          onSubmitted={() => {
            setCorrecting(false);
            onChanged();
          }}
          onCancel={() => setCorrecting(false)}
        />
      ) : null}
    </div>
  );
}

function Metric({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="border border-ink-900/15 bg-bone-50/70 p-4">
      <p className="font-mono text-[8px] uppercase tracking-[0.16em] text-ink-500">{label}</p>
      <p
        className={
          mono
            ? 'mt-2 font-mono text-[15px] text-ink-900'
            : 'mt-2 text-[13px] font-semibold text-ink-900'
        }
      >
        {value}
      </p>
    </div>
  );
}

function DetailRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-ink-900/10 pb-2.5 last:border-b-0 last:pb-0">
      <dt className="text-[10px] text-ink-500">{label}</dt>
      <dd className="text-right font-mono text-[10px] text-ink-800">{children}</dd>
    </div>
  );
}
