import type { AttendanceRecord } from '@peoplecore/shared';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../auth/auth-context';
import { AttendanceRecordTable } from '../../components/attendance/attendance-record-table';
import {
  AttendanceStatusBadge,
  CorrectionStatusBadge,
} from '../../components/attendance/attendance-status-badge';
import { CorrectionForm } from '../../components/attendance/correction-form';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { EmptyState } from '../../components/ui/empty-state';
import { ErrorPanel } from '../../components/ui/error-panel';
import { LoadingPanel } from '../../components/ui/loading-panel';
import { SelectField } from '../../components/ui/select-field';
import { describeApiError } from '../../lib/api-errors';
import {
  addIsoDays,
  attendanceStatusLabel,
  formatDateTimeInTimeZone,
  formatIsoDate,
  formatMinutes,
  todayInTimeZone,
} from '../../lib/attendance';
import { fetchMyAttendance, fetchMyCorrections } from '../../lib/attendance-api';
import { useAsyncData } from '../../lib/use-async-data';

export function AttendanceHistoryPage() {
  const { activeMembership, hasPermission } = useAuth();
  const organizationId = activeMembership?.organization.id ?? 'none';
  const timezone = activeMembership?.organization.timezone ?? 'UTC';
  const canRequestCorrection = hasPermission('attendance.self_view');

  const [today] = useState(() => todayInTimeZone(timezone));
  const [from, setFrom] = useState(() => addIsoDays(todayInTimeZone(timezone), -29));
  const [to, setTo] = useState(() => todayInTimeZone(timezone));
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [selectedRecordId, setSelectedRecordId] = useState('');

  const resource = useAsyncData(
    `attendance-me-records:${organizationId}:${from}:${to}:${page}:${pageSize}`,
    (signal) => fetchMyAttendance({ from, to, page, pageSize }, signal),
  );

  const correctionsResource = useAsyncData(
    `attendance-me-corrections:${organizationId}:${from}:${to}`,
    (signal) => fetchMyCorrections({ page: 1, pageSize: 10 }, signal),
  );

  const data = resource.status === 'ready' ? resource.data : null;
  const corrections =
    correctionsResource.status === 'ready' ? correctionsResource.data.corrections : [];
  const selectedRecord = data?.records.find((record) => record.id === selectedRecordId) ?? null;

  const applyRange = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPage(1);
    setSelectedRecordId('');
  };

  return (
    <div className="space-y-7">
      <div className="flex flex-col gap-4 border-b border-ink-900/15 pb-5 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="font-mono text-[8px] uppercase tracking-[0.22em] text-clay-600">
            My attendance
          </p>
          <h2 className="mt-2 font-display text-[32px] leading-none tracking-[-0.03em] text-ink-950">
            Personal history
          </h2>
          <p className="mt-2 max-w-xl text-[10px] leading-5 text-ink-500">
            Only records linked to your employee profile are shown. Dates and times use the
            organization time zone; stored timestamps remain UTC.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="neutral">{timezone}</Badge>
          {data ? (
            <Badge tone="outline">
              {data.pagination.total} {data.pagination.total === 1 ? 'record' : 'records'}
            </Badge>
          ) : null}
          <Link
            to="/attendance"
            className="font-mono text-[8px] uppercase tracking-[0.1em] text-clay-600 underline decoration-clay-500/40 underline-offset-4 hover:decoration-clay-500"
          >
            Back to today
          </Link>
        </div>
      </div>

      <form
        className="flex flex-wrap items-end gap-3 border border-ink-900/15 bg-bone-200/35 p-4 sm:p-5"
        onSubmit={applyRange}
      >
        <label className="text-[11px] font-semibold tracking-[-0.005em] text-ink-800">
          <span className="block">From</span>
          <input
            type="date"
            value={from}
            onChange={(event) => setFrom(event.target.value)}
            className="mt-2 h-11 w-40 border border-ink-900/20 bg-bone-50 px-3 text-[12px] text-ink-900 transition-colors hover:border-ink-900/35 focus:border-ink-900"
          />
        </label>
        <label className="text-[11px] font-semibold tracking-[-0.005em] text-ink-800">
          <span className="block">To</span>
          <input
            type="date"
            value={to}
            onChange={(event) => setTo(event.target.value)}
            className="mt-2 h-11 w-40 border border-ink-900/20 bg-bone-50 px-3 text-[12px] text-ink-900 transition-colors hover:border-ink-900/35 focus:border-ink-900"
          />
        </label>
        <Button type="submit" size="sm">
          Apply range
        </Button>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={() => {
            setFrom(addIsoDays(today, -29));
            setTo(today);
            setPage(1);
          }}
        >
          Last 30 days
        </Button>
        <div className="ml-auto flex items-end gap-2">
          <SelectField
            id="history-page-size"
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
      </form>

      {resource.status === 'loading' ? <LoadingPanel label="Loading your attendance" /> : null}
      {resource.status === 'error' ? (
        <ErrorPanel
          title="Your history could not be loaded"
          message={describeApiError(
            resource.error,
            'Attendance history requires a linked employee profile.',
          )}
          onRetry={resource.reload}
        />
      ) : null}

      {resource.status === 'ready' && data ? (
        data.records.length === 0 ? (
          <EmptyState
            icon="calendar"
            title="No attendance in this range."
            description="Check in from the overview or widen the date range. Administrators can also create records for a past date."
          />
        ) : (
          <>
            <AttendanceRecordTable
              records={data.records}
              timezone={timezone}
              emptyMessage="No attendance records match this range."
            />

            <div className="flex flex-col gap-3 border border-t-0 border-ink-900/15 bg-bone-200/35 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
              <p className="font-mono text-[8px] uppercase tracking-[0.12em] text-ink-500">
                Page {data.pagination.page} of {Math.max(data.pagination.totalPages, 1)} ·{' '}
                {data.pagination.total} records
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

            {canRequestCorrection ? (
              <section className="space-y-3">
                <div>
                  <p className="font-mono text-[8px] uppercase tracking-[0.2em] text-clay-600">
                    Something inaccurate?
                  </p>
                  <h3 className="mt-2 font-display text-[24px] leading-tight tracking-[-0.02em] text-ink-950">
                    Request a correction
                  </h3>
                  <p className="mt-1 max-w-xl text-[10px] leading-5 text-ink-500">
                    Choose a record from the loaded range. A reviewer must approve the change before
                    the attendance record is updated; you cannot approve your own request.
                  </p>
                </div>

                <SelectField
                  id="history-record-select"
                  label="Attendance record"
                  value={selectedRecordId}
                  onChange={(event) => setSelectedRecordId(event.target.value)}
                >
                  <option value="">Select a record</option>
                  {data.records.map((record) => (
                    <option key={record.id} value={record.id}>
                      {formatIsoDate(record.attendanceDate)} ·{' '}
                      {attendanceStatusLabel(record.status)} · {recordSourceTime(record)}
                    </option>
                  ))}
                </SelectField>

                {selectedRecord ? (
                  <CorrectionForm
                    key={selectedRecord.id}
                    record={selectedRecord}
                    timezone={timezone}
                    onSubmitted={() => {
                      setSelectedRecordId('');
                      correctionsResource.reload();
                    }}
                    onCancel={() => setSelectedRecordId('')}
                  />
                ) : null}
              </section>
            ) : null}
          </>
        )
      ) : null}

      <section className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="font-mono text-[8px] uppercase tracking-[0.2em] text-clay-600">
              My requests
            </p>
            <h3 className="mt-2 font-display text-[24px] leading-tight tracking-[-0.02em] text-ink-950">
              Correction status
            </h3>
          </div>
          <Badge tone="outline">{corrections.length}</Badge>
        </div>

        {correctionsResource.status === 'loading' ? (
          <p className="font-mono text-[8px] uppercase tracking-[0.1em] text-ink-500">
            Loading correction requests…
          </p>
        ) : null}

        {correctionsResource.status === 'ready' ? (
          corrections.length === 0 ? (
            <div className="border border-ink-900/15 bg-bone-50/60 px-5 py-5">
              <p className="text-[11px] leading-6 text-ink-600">
                You have not requested any attendance corrections. Approved and rejected requests
                remain visible here.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-ink-900/10 border border-ink-900/15">
              {corrections.map((correction) => (
                <li
                  key={correction.id}
                  className="flex flex-col gap-2 bg-bone-50/40 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-[11px] font-semibold text-ink-900">
                        {formatIsoDate(correction.attendanceDate)}
                      </p>
                      <CorrectionStatusBadge status={correction.status} />
                    </div>
                    <p className="mt-1 line-clamp-2 text-[10px] leading-5 text-ink-600">
                      {correction.reason}
                    </p>
                    <p className="mt-1 font-mono text-[8px] uppercase tracking-[0.06em] text-ink-500">
                      Requested {formatDateTimeInTimeZone(correction.createdAt, timezone)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <AttendanceStatusBadge status={correction.originalValues.status} />
                    <span className="font-mono text-[9px] text-ink-400">→</span>
                    <AttendanceStatusBadge status={correction.proposedValues.status} />
                  </div>
                </li>
              ))}
            </ul>
          )
        ) : null}
      </section>
    </div>
  );
}

function recordSourceTime(record: AttendanceRecord): string {
  if (!record.checkInAt && !record.checkOutAt) {
    return 'No times recorded';
  }

  if (!record.checkOutAt) {
    return 'Open check-in';
  }

  return `${formatMinutes(record.workedMinutes)} worked`;
}
