import type { AttendanceStatus } from '@peoplecore/shared';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../auth/auth-context';
import { AttendanceRecordTable } from '../../components/attendance/attendance-record-table';
import { AttendanceStatusBadge } from '../../components/attendance/attendance-status-badge';
import { FormAlert } from '../../components/auth/form-alert';
import { Icon } from '../../components/icons';
import { Badge } from '../../components/ui/badge';
import { Button, buttonClassName } from '../../components/ui/button';
import { EmptyState } from '../../components/ui/empty-state';
import { ErrorPanel } from '../../components/ui/error-panel';
import { LoadingPanel } from '../../components/ui/loading-panel';
import { SelectField } from '../../components/ui/select-field';
import { useToast } from '../../components/ui/toast';
import { ApiRequestError } from '../../lib/api';
import { describeApiError } from '../../lib/api-errors';
import {
  addIsoDays,
  attendanceStatusLabel,
  formatIsoDate,
  formatMinutes,
  formatTimeInTimeZone,
  todayInTimeZone,
} from '../../lib/attendance';
import {
  fetchAttendanceDaily,
  fetchAttendanceSummary,
  fetchAttendanceToday,
  fetchMissingCheckouts,
  selfCheckIn,
  selfCheckOut,
} from '../../lib/attendance-api';
import { fetchDepartments } from '../../lib/people-api';
import { useAsyncData } from '../../lib/use-async-data';

const statusOptions: AttendanceStatus[] = [
  'PRESENT',
  'LATE',
  'HALF_DAY',
  'ABSENT',
  'ON_LEAVE',
  'HOLIDAY',
  'WEEKLY_OFF',
];

export function AttendanceOverviewPage() {
  const { activeMembership, hasPermission } = useAuth();
  const timezone = activeMembership?.organization.timezone ?? 'UTC';
  const organizationId = activeMembership?.organization.id ?? 'none';
  const canView = hasPermission('attendance.view') || hasPermission('attendance.manage');
  const canManage = hasPermission('attendance.manage');
  const canViewDepartments = hasPermission('employees.view');
  const canSelf =
    hasPermission('attendance.self_view') || hasPermission('attendance.self_check_in');
  const canCheckIn = hasPermission('attendance.self_check_in');

  const [today] = useState(() => todayInTimeZone(timezone));
  const [selectedDate, setSelectedDate] = useState(today);
  const [departmentId, setDepartmentId] = useState('');
  const [status, setStatus] = useState<AttendanceStatus | ''>('');
  const [searchDraft, setSearchDraft] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  const selfResource = useAsyncData(
    `attendance-today:${organizationId}:${canSelf ? 'self' : 'none'}`,
    (signal) => (canSelf ? fetchAttendanceToday(signal) : Promise.resolve(null)),
  );

  const departmentsResource = useAsyncData(
    `attendance-departments:${organizationId}:${canView && canViewDepartments ? 'view' : 'none'}`,
    (signal) =>
      canView && canViewDepartments
        ? fetchDepartments(signal)
        : Promise.resolve({ departments: [] }),
  );

  const dailyResource = useAsyncData(
    `attendance-daily:${organizationId}:${selectedDate}:${departmentId}:${status}:${search}:${page}:${pageSize}`,
    (signal) =>
      canView
        ? fetchAttendanceDaily(
            {
              date: selectedDate,
              departmentId: departmentId || undefined,
              status: status || undefined,
              search: search || undefined,
              page,
              pageSize,
            },
            signal,
          )
        : Promise.resolve(null),
  );

  const summaryFrom = addIsoDays(selectedDate, -6);
  const summaryResource = useAsyncData(
    `attendance-summary:${organizationId}:${summaryFrom}:${selectedDate}:${departmentId}`,
    (signal) =>
      canView
        ? fetchAttendanceSummary(
            {
              from: summaryFrom,
              to: selectedDate,
              departmentId: departmentId || undefined,
            },
            signal,
          )
        : Promise.resolve(null),
  );

  const missingResource = useAsyncData(
    `attendance-missing:${organizationId}:${selectedDate}:${departmentId}`,
    (signal) =>
      canView
        ? fetchMissingCheckouts(
            {
              asOf: selectedDate,
              departmentId: departmentId || undefined,
              pageSize: 5,
            },
            signal,
          )
        : Promise.resolve(null),
  );

  const departments =
    departmentsResource.status === 'ready' ? departmentsResource.data.departments : [];
  const daily = dailyResource.status === 'ready' ? dailyResource.data : null;
  const summary = summaryResource.status === 'ready' ? summaryResource.data : null;
  const missing = missingResource.status === 'ready' ? missingResource.data : null;

  const reloadAdmin = () => {
    dailyResource.reload();
    summaryResource.reload();
    missingResource.reload();
  };

  const applySearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSearch(searchDraft.trim());
    setPage(1);
  };

  const resetFilters = () => {
    setDepartmentId('');
    setStatus('');
    setSearch('');
    setSearchDraft('');
    setPage(1);
  };

  return (
    <div className="space-y-8">
      {canSelf ? (
        <SelfAttendanceCard
          resource={selfResource}
          timezone={timezone}
          canCheckIn={canCheckIn}
          onChanged={() => {
            selfResource.reload();
            reloadAdmin();
          }}
        />
      ) : null}

      {canView ? (
        <>
          <section className="space-y-4">
            <div className="flex flex-col gap-4 border-b border-ink-900/15 pb-5 lg:flex-row lg:items-end lg:justify-between">
              <div>
                <p className="font-mono text-[8px] uppercase tracking-[0.22em] text-clay-600">
                  Daily overview
                </p>
                <h2 className="mt-2 font-display text-[32px] leading-none tracking-[-0.03em] text-ink-950">
                  {formatIsoDate(selectedDate)}
                </h2>
                <p className="mt-2 max-w-xl text-[10px] leading-5 text-ink-500">
                  Daily attendance is derived from organization-local calendar dates. Summary
                  figures cover the seven days ending on the selected date.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone="neutral">{timezone}</Badge>
                {daily ? (
                  <Badge tone="outline">
                    {daily.pagination.total} {daily.pagination.total === 1 ? 'record' : 'records'}
                  </Badge>
                ) : null}
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <MetricCard
                label="Recorded days"
                value={summary ? String(summary.totals.recordedDays) : '—'}
                hint={`${formatIsoDate(summaryFrom)} – ${formatIsoDate(selectedDate)}`}
              />
              <MetricCard
                label="Worked time"
                value={summary ? formatMinutes(summary.totals.workedMinutes) : '—'}
                hint="Completed and open records in range"
              />
              <MetricCard
                label="Late minutes"
                value={summary ? String(summary.totals.lateMinutes) : '—'}
                hint="Grace-period adjusted"
              />
              <MetricCard
                label="Missing check-outs"
                value={missing ? String(missing.pagination.total) : '—'}
                hint={`As of ${formatIsoDate(selectedDate)}`}
              />
            </div>

            <form
              className="border border-ink-900/15 bg-bone-200/35 p-4 sm:p-5"
              onSubmit={applySearch}
            >
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                <div>
                  <label
                    htmlFor="attendance-date"
                    className="text-[11px] font-semibold tracking-[-0.005em] text-ink-800"
                  >
                    Date
                  </label>
                  <input
                    id="attendance-date"
                    type="date"
                    value={selectedDate}
                    onChange={(event) => {
                      setSelectedDate(event.target.value);
                      setPage(1);
                    }}
                    className="mt-2 h-11 w-full border border-ink-900/20 bg-bone-50 px-3 text-[12px] text-ink-900 transition-colors hover:border-ink-900/35 focus:border-ink-900"
                  />
                </div>
                <SelectField
                  id="attendance-department"
                  label="Department"
                  value={departmentId}
                  onChange={(event) => {
                    setDepartmentId(event.target.value);
                    setPage(1);
                  }}
                >
                  <option value="">All departments</option>
                  {departments.map((department) => (
                    <option key={department.id} value={department.id}>
                      {department.name}
                    </option>
                  ))}
                </SelectField>
                <SelectField
                  id="attendance-status"
                  label="Status"
                  value={status}
                  onChange={(event) => {
                    setStatus(event.target.value as AttendanceStatus | '');
                    setPage(1);
                  }}
                >
                  <option value="">All statuses</option>
                  {statusOptions.map((option) => (
                    <option key={option} value={option}>
                      {attendanceStatusLabel(option)}
                    </option>
                  ))}
                </SelectField>
                <div>
                  <label
                    htmlFor="attendance-search"
                    className="text-[11px] font-semibold tracking-[-0.005em] text-ink-800"
                  >
                    Search
                  </label>
                  <div className="relative mt-2">
                    <Icon
                      name="search"
                      className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-400"
                    />
                    <input
                      id="attendance-search"
                      type="search"
                      value={searchDraft}
                      onChange={(event) => setSearchDraft(event.target.value)}
                      placeholder="Name, number, or email"
                      className="h-11 w-full border border-ink-900/20 bg-bone-50 pl-9 pr-3 text-[12px] text-ink-900 transition-colors placeholder:text-ink-400 hover:border-ink-900/35 focus:border-ink-900"
                    />
                  </div>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-ink-900/10 pt-3">
                <Button type="submit" size="sm">
                  Apply filters
                </Button>
                <Button type="button" variant="secondary" size="sm" onClick={resetFilters}>
                  Reset
                </Button>
                <div className="ml-auto flex items-center gap-2">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setSelectedDate(today);
                      setPage(1);
                    }}
                  >
                    Today
                  </Button>
                  {canManage ? (
                    <Link
                      to="/attendance/corrections"
                      className={buttonClassName({ variant: 'secondary', size: 'sm' })}
                    >
                      Correction inbox
                    </Link>
                  ) : null}
                </div>
              </div>
            </form>

            {daily ? (
              <div className="flex flex-wrap gap-2">
                {statusOptions.map((option) => (
                  <span
                    key={option}
                    className="inline-flex items-center gap-1.5 border border-ink-900/12 bg-bone-50/60 px-2.5 py-1 font-mono text-[8px] uppercase tracking-[0.08em] text-ink-500"
                  >
                    {attendanceStatusLabel(option)}
                    <span className="font-semibold text-ink-800">
                      {daily.byStatus[option] ?? 0}
                    </span>
                  </span>
                ))}
              </div>
            ) : null}

            {dailyResource.status === 'loading' ? (
              <LoadingPanel label="Loading daily attendance" />
            ) : null}
            {dailyResource.status === 'error' ? (
              <ErrorPanel
                title="Daily attendance could not be loaded"
                message={describeApiError(
                  dailyResource.error,
                  'The daily attendance view is unavailable.',
                )}
                onRetry={dailyResource.reload}
              />
            ) : null}
            {dailyResource.status === 'ready' && daily ? (
              daily.records.length === 0 ? (
                <EmptyState
                  icon="calendar"
                  title="No attendance recorded for this day."
                  description="Records created by self-service check-in, administrators, or imports will appear here. Adjust the date or filters to review another day."
                />
              ) : (
                <>
                  <AttendanceRecordTable
                    records={daily.records}
                    timezone={timezone}
                    showEmployee
                    employeeHref={(record) => `/attendance/employees/${record.employee.id}`}
                    recordHref={(record) => `/attendance/records/${record.id}`}
                  />
                  <div className="flex flex-col gap-3 border border-t-0 border-ink-900/15 bg-bone-200/35 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
                    <p className="font-mono text-[8px] uppercase tracking-[0.12em] text-ink-500">
                      Page {daily.pagination.page} of {Math.max(daily.pagination.totalPages, 1)} ·{' '}
                      {daily.pagination.total} records
                    </p>
                    <div className="flex items-center gap-2">
                      <SelectField
                        id="attendance-page-size"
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
                      <div className="flex gap-2 self-end">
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
                          disabled={page >= daily.pagination.totalPages}
                          onClick={() => setPage((current) => current + 1)}
                        >
                          Next
                        </Button>
                      </div>
                    </div>
                  </div>
                </>
              )
            ) : null}
          </section>

          <section className="space-y-3">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="font-mono text-[8px] uppercase tracking-[0.22em] text-clay-600">
                  Operational follow-up
                </p>
                <h2 className="mt-2 font-display text-[26px] leading-tight tracking-[-0.025em] text-ink-950">
                  Open check-outs
                </h2>
              </div>
              {canManage && missing && missing.pagination.total > 5 ? (
                <Link
                  to="/attendance/corrections"
                  className="font-mono text-[8px] uppercase tracking-[0.12em] text-clay-600 underline decoration-clay-500/40 underline-offset-4 hover:decoration-clay-500"
                >
                  Review workflows
                </Link>
              ) : null}
            </div>
            {missingResource.status === 'loading' ? (
              <LoadingPanel label="Loading missing check-outs" />
            ) : null}
            {missingResource.status === 'error' ? (
              <ErrorPanel
                title="Open check-outs could not be loaded"
                message={describeApiError(missingResource.error, 'This list is unavailable.')}
                onRetry={missingResource.reload}
              />
            ) : null}
            {missingResource.status === 'ready' && missing ? (
              missing.records.length === 0 ? (
                <div className="border border-ink-900/15 bg-bone-50/60 px-5 py-5">
                  <p className="text-[11px] leading-6 text-ink-600">
                    No open check-outs as of {formatIsoDate(selectedDate)}. Every started record has
                    a matching check-out.
                  </p>
                </div>
              ) : (
                <AttendanceRecordTable
                  records={missing.records}
                  timezone={timezone}
                  showEmployee
                  employeeHref={(record) => `/attendance/employees/${record.employee.id}`}
                  recordHref={(record) => `/attendance/records/${record.id}`}
                />
              )
            ) : null}
          </section>
        </>
      ) : !canSelf ? (
        <EmptyState
          icon="calendar"
          title="Attendance is not available for this role."
          description="Your role does not include attendance permissions. Ask an administrator if you need to view or record attendance."
        />
      ) : null}
    </div>
  );
}

function MetricCard({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="border border-ink-900/15 bg-bone-50/70 p-4 sm:p-5">
      <p className="font-mono text-[8px] uppercase tracking-[0.16em] text-ink-500">{label}</p>
      <p className="mt-3 font-display text-[30px] leading-none tracking-[-0.03em] text-ink-950">
        {value}
      </p>
      <p className="mt-2 text-[9px] leading-4 text-ink-500">{hint}</p>
    </div>
  );
}

interface SelfAttendanceResource {
  status: 'loading' | 'ready' | 'error';
  data: Awaited<ReturnType<typeof fetchAttendanceToday>> | null;
  error: unknown;
  reload: () => void;
}

function SelfAttendanceCard({
  resource,
  timezone,
  canCheckIn,
  onChanged,
}: {
  resource: SelfAttendanceResource;
  timezone: string;
  canCheckIn: boolean;
  onChanged: () => void;
}) {
  const { notify } = useToast();
  const [busy, setBusy] = useState<'in' | 'out' | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const run = async (kind: 'in' | 'out') => {
    if (busy) {
      return;
    }

    setBusy(kind);
    setActionError(null);

    try {
      if (kind === 'in') {
        const result = await selfCheckIn();
        notify({
          tone: 'success',
          title: 'Checked in',
          description: `${formatTimeInTimeZone(result.record.checkInAt, timezone)} · ${attendanceStatusLabel(result.record.status)}`,
        });
      } else {
        const result = await selfCheckOut();
        notify({
          tone: 'success',
          title: 'Checked out',
          description: `${formatMinutes(result.record.workedMinutes)} worked today.`,
        });
      }

      onChanged();
      resource.reload();
    } catch (error) {
      setActionError(describeApiError(error, 'The attendance action could not be completed.'));
    } finally {
      setBusy(null);
    }
  };

  if (resource.status === 'loading') {
    return <LoadingPanel label="Loading today's attendance" />;
  }

  if (resource.status === 'error') {
    const notLinked =
      resource.error instanceof ApiRequestError &&
      resource.error.code === 'ATTENDANCE_SELF_NOT_LINKED';

    return (
      <section className="border border-ink-900/15 bg-bone-50/60 p-5 sm:p-6">
        <p className="font-mono text-[8px] uppercase tracking-[0.2em] text-clay-600">My day</p>
        <h2 className="mt-2 font-display text-[28px] leading-tight tracking-[-0.025em] text-ink-950">
          {notLinked ? 'No employee record is linked to your account.' : 'Today is unavailable.'}
        </h2>
        <p className="mt-2 max-w-xl text-[11px] leading-6 text-ink-600">
          {notLinked
            ? 'Self-service attendance requires an employee record linked to your login. Ask an administrator to link your employee profile.'
            : describeApiError(resource.error, "Today's attendance could not be loaded.")}
        </p>
        {!notLinked ? (
          <Button variant="secondary" size="sm" className="mt-4" onClick={resource.reload}>
            Try again
          </Button>
        ) : null}
      </section>
    );
  }

  if (!resource.data) {
    return null;
  }

  const today = resource.data;
  const record = today.record ?? today.openRecord;
  const isOpenToday = Boolean(today.record?.checkInAt && !today.record.checkOutAt);
  const openElsewhere = Boolean(today.openRecord && today.openRecord.attendanceDate !== today.date);

  return (
    <section className="grid gap-5 border border-ink-900/15 bg-bone-50/70 p-5 sm:p-6 lg:grid-cols-[minmax(0,1.3fr)_minmax(280px,0.7fr)]">
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <p className="font-mono text-[8px] uppercase tracking-[0.2em] text-clay-600">My day</p>
          <Badge tone="outline">{today.timezone}</Badge>
          {today.holiday ? <Badge tone="brass">{today.holiday.name}</Badge> : null}
          {today.isWeeklyOff ? <Badge tone="neutral">Weekly off</Badge> : null}
        </div>
        <div className="mt-3 flex flex-wrap items-end gap-3">
          <h2 className="font-display text-[36px] leading-[0.95] tracking-[-0.03em] text-ink-950">
            {formatIsoDate(today.date)}
          </h2>
          {record ? <AttendanceStatusBadge status={record.status} /> : null}
        </div>

        <div className="mt-5 grid gap-3 sm:grid-cols-3">
          <div className="border border-ink-900/12 bg-bone-200/30 px-3 py-3">
            <p className="font-mono text-[7px] uppercase tracking-[0.14em] text-ink-500">
              Schedule
            </p>
            <p className="mt-1.5 text-[11px] font-semibold text-ink-900">
              {today.schedule ? today.schedule.name : 'No schedule'}
            </p>
            <p className="mt-1 font-mono text-[8px] text-ink-500">
              {today.schedule
                ? `${today.schedule.startTime} – ${today.schedule.endTime}`
                : 'Ask an administrator'}
            </p>
          </div>
          <div className="border border-ink-900/12 bg-bone-200/30 px-3 py-3">
            <p className="font-mono text-[7px] uppercase tracking-[0.14em] text-ink-500">
              Check in
            </p>
            <p className="mt-1.5 font-mono text-[15px] text-ink-900">
              {formatTimeInTimeZone(record?.checkInAt ?? null, timezone)}
            </p>
            <p className="mt-1 font-mono text-[8px] text-ink-500">
              {record?.lateMinutes ? `${record.lateMinutes}m late` : 'Grace applied'}
            </p>
          </div>
          <div className="border border-ink-900/12 bg-bone-200/30 px-3 py-3">
            <p className="font-mono text-[7px] uppercase tracking-[0.14em] text-ink-500">Worked</p>
            <p className="mt-1.5 font-mono text-[15px] text-ink-900">
              {record ? formatMinutes(record.workedMinutes) : '—'}
            </p>
            <p className="mt-1 font-mono text-[8px] text-ink-500">
              {record?.breakMinutes ? `${record.breakMinutes}m break applied` : 'No break applied'}
            </p>
          </div>
        </div>

        {actionError ? (
          <div className="mt-4">
            <FormAlert message={actionError} />
          </div>
        ) : null}

        {today.blockedReason ? (
          <p className="mt-4 border-l-2 border-brass-500 bg-brass-400/10 px-3.5 py-3 text-[10px] leading-5 text-ink-700">
            {today.blockedReason}
          </p>
        ) : null}

        {openElsewhere ? (
          <p className="mt-3 border-l-2 border-clay-500 bg-clay-500/[0.06] px-3.5 py-3 text-[10px] leading-5 text-ink-700">
            An earlier record from {formatIsoDate(today.openRecord?.attendanceDate ?? '')} is still
            open. Ask an administrator to correct it before starting a new day.
          </p>
        ) : null}

        <div className="mt-5 flex flex-wrap items-center gap-2">
          {canCheckIn ? (
            <>
              <Button
                size="sm"
                disabled={!today.canCheckIn || busy !== null}
                onClick={() => void run('in')}
              >
                <Icon name="clock" className="h-3.5 w-3.5" />
                {busy === 'in' ? 'Checking in…' : 'Check in'}
              </Button>
              <Button
                size="sm"
                variant="secondary"
                disabled={!today.canCheckOut || busy !== null}
                onClick={() => void run('out')}
              >
                <Icon name="check" className="h-3.5 w-3.5" />
                {busy === 'out' ? 'Checking out…' : 'Check out'}
              </Button>
            </>
          ) : (
            <p className="font-mono text-[8px] uppercase tracking-[0.1em] text-ink-400">
              Self check-in permission required
            </p>
          )}
          {isOpenToday ? (
            <span className="font-mono text-[8px] uppercase tracking-[0.1em] text-sage-600">
              Session open
            </span>
          ) : null}
        </div>
      </div>

      <aside className="space-y-3 border-t border-ink-900/10 pt-5 lg:border-l lg:border-t-0 lg:pl-5 lg:pt-0">
        <p className="font-mono text-[8px] uppercase tracking-[0.18em] text-ink-500">
          Today&apos;s policy
        </p>
        <dl className="space-y-2.5 text-[10px] leading-5">
          <div className="flex items-center justify-between gap-3 border-b border-ink-900/10 pb-2">
            <dt className="text-ink-500">Full day</dt>
            <dd className="font-semibold text-ink-900">
              {formatMinutes(today.policy.fullDayMinutes)}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-3 border-b border-ink-900/10 pb-2">
            <dt className="text-ink-500">Half day</dt>
            <dd className="font-semibold text-ink-900">
              {formatMinutes(today.policy.halfDayMinutes)}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-3">
            <dt className="text-ink-500">Non-working check-in</dt>
            <dd className="font-semibold text-ink-900">
              {today.policy.allowSelfCheckInOnNonWorkingDays ? 'Allowed' : 'Blocked'}
            </dd>
          </div>
        </dl>
        <p className="text-[9px] leading-4 text-ink-500">
          Worked minutes are derived from the check-out instant minus the schedule break. A
          completed day below the full-day threshold is recorded as a half day.
        </p>
      </aside>
    </section>
  );
}
