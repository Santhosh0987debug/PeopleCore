import {
  ATTENDANCE_STATUSES,
  attendanceRecordCreateInputSchema,
  toValidationIssues,
  type AttendanceStatus,
} from '@peoplecore/shared';
import { useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useAuth } from '../../auth/auth-context';
import { AttendanceRecordTable } from '../../components/attendance/attendance-record-table';
import { CorrectionStatusBadge } from '../../components/attendance/attendance-status-badge';
import { FormAlert } from '../../components/auth/form-alert';
import { TextField } from '../../components/auth/field';
import { Icon } from '../../components/icons';
import { Badge } from '../../components/ui/badge';
import { Button, buttonClassName } from '../../components/ui/button';
import { ErrorPanel } from '../../components/ui/error-panel';
import { LoadingPanel } from '../../components/ui/loading-panel';
import { SelectField } from '../../components/ui/select-field';
import { useToast } from '../../components/ui/toast';
import { ApiRequestError } from '../../lib/api';
import { describeApiError } from '../../lib/api-errors';
import {
  addIsoDays,
  attendanceStatusLabel,
  formatDateTimeInTimeZone,
  formatIsoDate,
  formatMinutes,
  localInputToInstant,
  todayInTimeZone,
} from '../../lib/attendance';
import {
  createAttendanceRecord,
  fetchAttendanceCorrections,
  fetchAttendanceEmployee,
  fetchAttendanceRecords,
  fetchAttendanceSummary,
} from '../../lib/attendance-api';
import { fieldErrorsFromIssues } from '../../lib/auth-form';
import { useAsyncData } from '../../lib/use-async-data';

export function AttendanceEmployeePage() {
  const { employeeId } = useParams<{ employeeId: string }>();
  const { activeMembership, hasPermission } = useAuth();
  const organizationId = activeMembership?.organization.id ?? 'none';
  const timezone = activeMembership?.organization.timezone ?? 'UTC';
  const canManage = hasPermission('attendance.manage');

  const [today] = useState(() => todayInTimeZone(timezone));
  const [from, setFrom] = useState(() => addIsoDays(todayInTimeZone(timezone), -29));
  const [to, setTo] = useState(() => todayInTimeZone(timezone));
  const [page, setPage] = useState(1);
  const pageSize = 20;
  const [createOpen, setCreateOpen] = useState(false);

  const employeeResource = useAsyncData(
    `attendance-employee:${organizationId}:${employeeId ?? 'missing'}`,
    (signal) =>
      employeeId
        ? fetchAttendanceEmployee(employeeId, signal)
        : Promise.reject(new Error('Employee identifier is missing.')),
  );

  const recordsResource = useAsyncData(
    `attendance-employee-records:${organizationId}:${employeeId ?? 'missing'}:${from}:${to}:${page}`,
    (signal) =>
      employeeId
        ? fetchAttendanceRecords(
            {
              employeeId,
              from,
              to,
              page,
              pageSize,
              sortBy: 'attendanceDate',
              sortDirection: 'desc',
            },
            signal,
          )
        : Promise.reject(new Error('Employee identifier is missing.')),
  );

  const summaryResource = useAsyncData(
    `attendance-employee-summary:${organizationId}:${employeeId ?? 'missing'}:${from}:${to}`,
    (signal) =>
      employeeId
        ? fetchAttendanceSummary({ employeeId, from, to }, signal)
        : Promise.reject(new Error('Employee identifier is missing.')),
  );

  const correctionsResource = useAsyncData(
    `attendance-employee-corrections:${organizationId}:${employeeId ?? 'missing'}`,
    (signal) =>
      employeeId
        ? fetchAttendanceCorrections({ employeeId, page: 1, pageSize: 10 }, signal)
        : Promise.reject(new Error('Employee identifier is missing.')),
  );

  if (employeeResource.status === 'loading') {
    return <LoadingPanel label="Loading employee attendance" />;
  }

  if (employeeResource.status === 'error') {
    return (
      <div className="space-y-5">
        <ErrorPanel
          title="Employee attendance unavailable"
          message={describeApiError(
            employeeResource.error,
            'That employee could not be found in this organization.',
          )}
          onRetry={employeeResource.reload}
        />
        <Link to="/attendance" className={buttonClassName({ variant: 'secondary', size: 'sm' })}>
          Back to attendance
        </Link>
      </div>
    );
  }

  const { employee, assignments } = employeeResource.data;
  const records = recordsResource.status === 'ready' ? recordsResource.data : null;
  const summary = summaryResource.status === 'ready' ? summaryResource.data : null;
  const corrections =
    correctionsResource.status === 'ready' ? correctionsResource.data.corrections : [];

  const currentAssignment = assignments.find(
    (assignment) =>
      assignment.effectiveFrom <= today &&
      (assignment.effectiveTo === null || assignment.effectiveTo >= today),
  );
  const nextAssignment = assignments.find((assignment) => assignment.effectiveFrom > today);

  const reloadAll = () => {
    recordsResource.reload();
    summaryResource.reload();
    correctionsResource.reload();
  };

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
              {employee.firstName} {employee.lastName}
            </h2>
            <Badge tone="outline">{employee.employeeNumber}</Badge>
            <Badge tone={employee.status === 'ACTIVE' ? 'sage' : 'neutral'}>
              {employee.status.replace('_', ' ')}
            </Badge>
          </div>
          <p className="mt-2 text-[11px] leading-6 text-ink-600">
            {employee.department.name} · Attendance history and schedule assignments
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="neutral">{timezone}</Badge>
          {canManage ? (
            <Button size="sm" variant="secondary" onClick={() => setCreateOpen((value) => !value)}>
              <Icon name={createOpen ? 'close' : 'plus'} className="h-3.5 w-3.5" />
              {createOpen ? 'Close record form' : 'Create record'}
            </Button>
          ) : null}
        </div>
      </div>

      {createOpen && canManage ? (
        <AdminRecordForm
          employeeId={employee.id}
          timezone={timezone}
          onCreated={() => {
            setCreateOpen(false);
            reloadAll();
          }}
          onCancel={() => setCreateOpen(false)}
        />
      ) : null}

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <SummaryCard
          label="Current schedule"
          value={currentAssignment?.schedule.name ?? 'Not assigned'}
          hint={
            currentAssignment
              ? `${currentAssignment.schedule.startTime} – ${currentAssignment.schedule.endTime}`
              : 'Attendance needs an assignment'
          }
        />
        <SummaryCard
          label="Recorded days"
          value={summary ? String(summary.totals.recordedDays) : '—'}
          hint={`${formatIsoDate(from)} – ${formatIsoDate(to)}`}
        />
        <SummaryCard
          label="Worked time"
          value={summary ? formatMinutes(summary.totals.workedMinutes) : '—'}
          hint="In selected range"
        />
        <SummaryCard
          label="Late minutes"
          value={summary ? String(summary.totals.lateMinutes) : '—'}
          hint="Grace-period adjusted"
        />
      </section>

      {nextAssignment ? (
        <p className="border-l-2 border-brass-500 bg-brass-400/10 px-3.5 py-3 text-[10px] leading-5 text-ink-700">
          A future assignment to <strong>{nextAssignment.schedule.name}</strong> begins on{' '}
          {formatIsoDate(nextAssignment.effectiveFrom)}.
        </p>
      ) : null}

      <section className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="font-mono text-[8px] uppercase tracking-[0.2em] text-clay-600">
              Attendance history
            </p>
            <h3 className="mt-2 font-display text-[24px] leading-tight tracking-[-0.02em] text-ink-950">
              Recorded days
            </h3>
          </div>
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              setPage(1);
            }}
          >
            <label className="text-[10px] font-semibold text-ink-700">
              <span className="block">From</span>
              <input
                type="date"
                value={from}
                onChange={(event) => setFrom(event.target.value)}
                className="mt-1 h-9 border border-ink-900/20 bg-bone-50 px-2 text-[11px] text-ink-900"
              />
            </label>
            <label className="text-[10px] font-semibold text-ink-700">
              <span className="block">To</span>
              <input
                type="date"
                value={to}
                onChange={(event) => setTo(event.target.value)}
                className="mt-1 h-9 border border-ink-900/20 bg-bone-50 px-2 text-[11px] text-ink-900"
              />
            </label>
            <Button type="submit" size="sm">
              Apply
            </Button>
          </form>
        </div>

        {recordsResource.status === 'loading' ? <LoadingPanel label="Loading records" /> : null}
        {recordsResource.status === 'error' ? (
          <ErrorPanel
            title="Attendance records could not be loaded"
            message={describeApiError(recordsResource.error, 'This history is unavailable.')}
            onRetry={recordsResource.reload}
          />
        ) : null}
        {recordsResource.status === 'ready' && records ? (
          <>
            <AttendanceRecordTable
              records={records.records}
              timezone={timezone}
              recordHref={(record) => `/attendance/records/${record.id}`}
              emptyMessage="No attendance records in this range."
            />
            <div className="flex flex-col gap-3 border border-t-0 border-ink-900/15 bg-bone-200/35 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
              <p className="font-mono text-[8px] uppercase tracking-[0.12em] text-ink-500">
                Page {records.pagination.page} of {Math.max(records.pagination.totalPages, 1)} ·{' '}
                {records.pagination.total} records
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
                  disabled={page >= records.pagination.totalPages}
                  onClick={() => setPage((current) => current + 1)}
                >
                  Next
                </Button>
              </div>
            </div>
          </>
        ) : null}
      </section>

      <section className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <p className="font-mono text-[8px] uppercase tracking-[0.2em] text-clay-600">
                Schedule assignments
              </p>
              <h3 className="mt-2 font-display text-[24px] leading-tight tracking-[-0.02em] text-ink-950">
                Effective history
              </h3>
            </div>
            <Badge tone="outline">{assignments.length}</Badge>
          </div>

          {assignments.length === 0 ? (
            <div className="border border-ink-900/15 bg-bone-50/60 px-5 py-5">
              <p className="text-[11px] leading-6 text-ink-600">
                No schedule is assigned. An administrator with attendance.manage can assign one from
                the schedule directory.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-ink-900/10 border border-ink-900/15">
              {assignments.map((assignment) => {
                const isCurrent = assignment.id === currentAssignment?.id;
                return (
                  <li key={assignment.id} className="bg-bone-50/40 px-4 py-3.5 sm:px-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Link
                        to={`/attendance/schedules/${assignment.schedule.id}`}
                        className="text-[11px] font-semibold text-ink-900 underline decoration-ink-900/20 underline-offset-2 hover:decoration-clay-500"
                      >
                        {assignment.schedule.name}
                      </Link>
                      <Badge tone={isCurrent ? 'sage' : 'neutral'}>
                        {isCurrent
                          ? 'Current'
                          : assignment.effectiveFrom > today
                            ? 'Future'
                            : 'Ended'}
                      </Badge>
                    </div>
                    <p className="mt-1 font-mono text-[8px] uppercase tracking-[0.06em] text-ink-500">
                      {formatIsoDate(assignment.effectiveFrom)} →{' '}
                      {assignment.effectiveTo
                        ? formatIsoDate(assignment.effectiveTo)
                        : 'Open-ended'}
                    </p>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <p className="font-mono text-[8px] uppercase tracking-[0.2em] text-clay-600">
                Corrections
              </p>
              <h3 className="mt-2 font-display text-[24px] leading-tight tracking-[-0.02em] text-ink-950">
                Recent requests
              </h3>
            </div>
            <Badge tone="outline">{corrections.length}</Badge>
          </div>

          {corrections.length === 0 ? (
            <div className="border border-ink-900/15 bg-bone-50/60 px-5 py-5">
              <p className="text-[11px] leading-6 text-ink-600">
                No correction requests for this employee.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-ink-900/10 border border-ink-900/15">
              {corrections.map((correction) => (
                <li key={correction.id}>
                  <Link
                    to={`/attendance/corrections/${correction.id}`}
                    className="block bg-bone-50/40 px-4 py-3.5 transition-colors hover:bg-bone-50 sm:px-5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-[11px] font-semibold text-ink-900">
                        {formatIsoDate(correction.attendanceDate)}
                      </p>
                      <CorrectionStatusBadge status={correction.status} />
                    </div>
                    <p className="mt-1 line-clamp-2 text-[10px] leading-5 text-ink-600">
                      {correction.reason}
                    </p>
                    <p className="mt-1 font-mono text-[8px] uppercase tracking-[0.06em] text-ink-500">
                      {formatDateTimeInTimeZone(correction.createdAt, timezone)}
                    </p>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}

function SummaryCard({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="border border-ink-900/15 bg-bone-50/70 p-4">
      <p className="font-mono text-[8px] uppercase tracking-[0.16em] text-ink-500">{label}</p>
      <p className="mt-2 truncate font-display text-[24px] leading-none tracking-[-0.02em] text-ink-950">
        {value}
      </p>
      <p className="mt-1.5 text-[9px] leading-4 text-ink-500">{hint}</p>
    </div>
  );
}

function AdminRecordForm({
  employeeId,
  timezone,
  onCreated,
  onCancel,
}: {
  employeeId: string;
  timezone: string;
  onCreated: () => void;
  onCancel: () => void;
}) {
  const { notify } = useToast();
  const [attendanceDate, setAttendanceDate] = useState(() => todayInTimeZone(timezone));
  const [status, setStatus] = useState<AttendanceStatus | ''>('');
  const [checkInLocal, setCheckInLocal] = useState('');
  const [checkOutLocal, setCheckOutLocal] = useState('');
  const [notes, setNotes] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const nonWorking =
    status === 'ABSENT' || status === 'ON_LEAVE' || status === 'HOLIDAY' || status === 'WEEKLY_OFF';

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (saving) {
      return;
    }

    setFieldErrors({});
    setFormError(null);

    const parsed = attendanceRecordCreateInputSchema.safeParse({
      employeeId,
      attendanceDate,
      source: 'ADMIN',
      checkInAt: nonWorking ? null : localInputToInstant(checkInLocal, timezone),
      checkOutAt: nonWorking ? null : localInputToInstant(checkOutLocal, timezone),
      status: status === '' ? undefined : status,
      notes: notes.trim() === '' ? null : notes,
    });

    if (!parsed.success) {
      setFieldErrors(fieldErrorsFromIssues(toValidationIssues(parsed.error)));
      setFormError('Check the highlighted fields before creating the record.');
      return;
    }

    setSaving(true);
    try {
      const result = await createAttendanceRecord(parsed.data);
      notify({
        tone: 'success',
        title: 'Attendance recorded',
        description: `${attendanceStatusLabel(result.record.status)} · ${formatMinutes(result.record.workedMinutes)} worked.`,
      });
      setCheckInLocal('');
      setCheckOutLocal('');
      setNotes('');
      onCreated();
    } catch (error) {
      if (error instanceof ApiRequestError && error.issues.length > 0) {
        setFieldErrors(fieldErrorsFromIssues(error.issues));
      }
      setFormError(describeApiError(error, 'The attendance record could not be created.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      className="space-y-4 border border-ink-900/15 bg-bone-200/35 p-5 sm:p-6"
      onSubmit={(event) => void handleSubmit(event)}
      noValidate
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-mono text-[8px] uppercase tracking-[0.2em] text-clay-600">
            Administrator entry
          </p>
          <h3 className="mt-2 font-display text-[26px] leading-tight tracking-[-0.025em] text-ink-950">
            Create an attendance record
          </h3>
          <p className="mt-1 text-[10px] leading-5 text-ink-500">
            Times are entered in {timezone}. The server derives status and minutes through the same
            rules used by self-service.
          </p>
        </div>
        <Badge tone="outline">Source: Administrator</Badge>
      </div>

      {formError ? <FormAlert message={formError} /> : null}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <TextField
          id="admin-record-date"
          label="Attendance date"
          type="date"
          value={attendanceDate}
          onChange={(event) => setAttendanceDate(event.target.value)}
          error={fieldErrors.attendanceDate}
          required
        />
        <SelectField
          id="admin-record-status"
          label="Status"
          value={status}
          error={fieldErrors.status}
          onChange={(event) => {
            const next = event.target.value as AttendanceStatus | '';
            setStatus(next);

            if (
              next === 'ABSENT' ||
              next === 'ON_LEAVE' ||
              next === 'HOLIDAY' ||
              next === 'WEEKLY_OFF'
            ) {
              setCheckInLocal('');
              setCheckOutLocal('');
            }
          }}
        >
          <option value="">Derive from day and times</option>
          {ATTENDANCE_STATUSES.map((option) => (
            <option key={option} value={option}>
              {attendanceStatusLabel(option)}
            </option>
          ))}
        </SelectField>
        <TextField
          id="admin-record-check-in"
          label="Check in"
          type="datetime-local"
          value={checkInLocal}
          disabled={nonWorking}
          onChange={(event) => setCheckInLocal(event.target.value)}
          error={fieldErrors.checkInAt}
        />
        <TextField
          id="admin-record-check-out"
          label="Check out"
          type="datetime-local"
          value={checkOutLocal}
          disabled={nonWorking}
          onChange={(event) => setCheckOutLocal(event.target.value)}
          error={fieldErrors.checkOutAt}
        />
      </div>

      <div>
        <label
          htmlFor="admin-record-notes"
          className="text-[11px] font-semibold tracking-[-0.005em] text-ink-800"
        >
          Notes
        </label>
        <textarea
          id="admin-record-notes"
          value={notes}
          onChange={(event) => setNotes(event.target.value)}
          rows={2}
          placeholder="Operational context retained with the record (optional)"
          className="mt-2 w-full border border-ink-900/20 bg-bone-50 px-3 py-2.5 text-[12px] text-ink-900 transition-colors placeholder:text-ink-400 hover:border-ink-900/35 focus:border-ink-900"
        />
        {fieldErrors.notes ? (
          <p role="alert" className="mt-1.5 text-[10px] leading-4 text-clay-600">
            {fieldErrors.notes}
          </p>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t border-ink-900/10 pt-4">
        <Button type="submit" size="sm" disabled={saving}>
          {saving ? 'Creating…' : 'Create record'}
        </Button>
        <Button variant="secondary" size="sm" onClick={onCancel} disabled={saving}>
          Cancel
        </Button>
        <p className="ml-auto font-mono text-[8px] uppercase tracking-[0.08em] text-ink-500">
          One record per employee, per organization-local date
        </p>
      </div>
    </form>
  );
}
