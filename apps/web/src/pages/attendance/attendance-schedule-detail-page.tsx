import {
  WEEKDAY_LABELS,
  scheduleAssignmentCreateInputSchema,
  toValidationIssues,
  type AttendanceEmployee,
  type ScheduleAssignment,
  type WorkScheduleDetailData,
} from '@peoplecore/shared';
import { useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useAuth } from '../../auth/auth-context';
import { ScheduleForm } from '../../components/attendance/schedule-form';
import { FormAlert } from '../../components/auth/form-alert';
import { TextField } from '../../components/auth/field';
import { Icon } from '../../components/icons';
import { Badge } from '../../components/ui/badge';
import { Button, buttonClassName } from '../../components/ui/button';
import { ConfirmDialog } from '../../components/ui/confirm-dialog';
import { ErrorPanel } from '../../components/ui/error-panel';
import { LoadingPanel } from '../../components/ui/loading-panel';
import { SelectField } from '../../components/ui/select-field';
import { useToast } from '../../components/ui/toast';
import { ApiRequestError } from '../../lib/api';
import { describeApiError } from '../../lib/api-errors';
import { addIsoDays, formatIsoDate, todayInTimeZone } from '../../lib/attendance';
import {
  createScheduleAssignment,
  endScheduleAssignment,
  fetchAttendanceEmployees,
  fetchWorkSchedule,
  setWorkScheduleStatus,
} from '../../lib/attendance-api';
import { fieldErrorsFromIssues } from '../../lib/auth-form';
import { useAsyncData } from '../../lib/use-async-data';

export function AttendanceScheduleDetailPage() {
  const { scheduleId } = useParams<{ scheduleId: string }>();
  const { activeMembership, hasPermission } = useAuth();
  const organizationId = activeMembership?.organization.id ?? 'none';
  const timezone = activeMembership?.organization.timezone ?? 'UTC';
  const canManage = hasPermission('attendance.manage');

  const resource = useAsyncData(
    `attendance-schedule:${organizationId}:${scheduleId ?? 'missing'}`,
    (signal) =>
      scheduleId
        ? fetchWorkSchedule(scheduleId, signal)
        : Promise.reject(new Error('Schedule identifier is missing.')),
  );

  if (resource.status === 'loading') {
    return <LoadingPanel label="Loading schedule" />;
  }

  if (resource.status === 'error') {
    return (
      <div className="space-y-5">
        <ErrorPanel
          title="Schedule unavailable"
          message={describeApiError(
            resource.error,
            'That schedule could not be found in this organization.',
          )}
          onRetry={resource.reload}
        />
        <Link
          to="/attendance/schedules"
          className={buttonClassName({ variant: 'secondary', size: 'sm' })}
        >
          Back to schedules
        </Link>
      </div>
    );
  }

  return (
    <ScheduleDetailView
      key={`${resource.data.schedule.id}:${resource.data.schedule.updatedAt}`}
      data={resource.data}
      timezone={timezone}
      canManage={canManage}
      onChanged={resource.reload}
    />
  );
}

function ScheduleDetailView({
  data,
  timezone,
  canManage,
  onChanged,
}: {
  data: WorkScheduleDetailData;
  timezone: string;
  canManage: boolean;
  onChanged: () => void;
}) {
  const { notify } = useToast();
  const [editing, setEditing] = useState(false);
  const [confirmStatus, setConfirmStatus] = useState(false);
  const [statusBusy, setStatusBusy] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);

  const schedule = data.schedule;

  const toggleStatus = async () => {
    if (statusBusy) {
      return;
    }

    setStatusBusy(true);
    setStatusError(null);
    try {
      await setWorkScheduleStatus(schedule.id, { isActive: !schedule.isActive });
      notify({
        tone: 'success',
        title: schedule.isActive ? 'Schedule deactivated' : 'Schedule activated',
        description: schedule.isActive
          ? 'Existing assignments and historical attendance are unchanged.'
          : 'The schedule can now receive new assignments.',
      });
      setConfirmStatus(false);
      onChanged();
    } catch (error) {
      setStatusError(describeApiError(error, 'The schedule status could not be changed.'));
    } finally {
      setStatusBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 border-b border-ink-900/15 pb-5 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <Link
            to="/attendance/schedules"
            className="inline-flex items-center gap-1.5 font-mono text-[8px] uppercase tracking-[0.16em] text-ink-500 transition-colors hover:text-clay-600"
          >
            <Icon name="arrow-right" className="h-3 w-3 rotate-180" />
            All schedules
          </Link>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <h2 className="font-display text-[34px] leading-none tracking-[-0.03em] text-ink-950">
              {schedule.name}
            </h2>
            <Badge tone={schedule.isActive ? 'sage' : 'neutral'}>
              {schedule.isActive ? 'Active' : 'Inactive'}
            </Badge>
          </div>
          {schedule.description ? (
            <p className="mt-2 max-w-2xl text-[11px] leading-6 text-ink-600">
              {schedule.description}
            </p>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canManage ? (
            <>
              <Button size="sm" variant="secondary" onClick={() => setEditing((value) => !value)}>
                {editing ? 'Close editor' : 'Edit schedule'}
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setConfirmStatus(true)}>
                {schedule.isActive ? 'Deactivate' : 'Activate'}
              </Button>
            </>
          ) : null}
        </div>
      </div>

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <SummaryItem label="Time zone" value={schedule.timezone} mono />
        <SummaryItem
          label="Working hours"
          value={`${schedule.startTime} – ${schedule.endTime}`}
          mono
        />
        <SummaryItem label="Break" value={`${schedule.breakMinutes} minutes`} />
        <SummaryItem label="Grace period" value={`${schedule.graceMinutes} minutes`} />
      </section>

      <section className="border border-ink-900/15 bg-bone-50/70 p-5">
        <p className="font-mono text-[8px] uppercase tracking-[0.18em] text-ink-500">
          Working days
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          {WEEKDAY_LABELS.map((label, day) => (
            <Badge key={label} tone={schedule.workingDays.includes(day) ? 'sage' : 'outline'}>
              {label}
            </Badge>
          ))}
        </div>
        <p className="mt-3 text-[9px] leading-4 text-ink-500">
          Weekly-off attendance is derived from these days in the schedule time zone. Holidays may
          override a working day. Historical records are never recalculated after a schedule edit.
        </p>
      </section>

      {editing ? (
        <ScheduleForm
          mode="edit"
          schedule={schedule}
          defaultTimezone={timezone}
          onSaved={() => {
            setEditing(false);
            onChanged();
          }}
          onCancel={() => setEditing(false)}
        />
      ) : null}

      <AssignmentsSection
        scheduleId={schedule.id}
        assignments={data.assignments}
        canManage={canManage}
        timezone={timezone}
        onChanged={onChanged}
      />

      <ConfirmDialog
        open={confirmStatus}
        title={schedule.isActive ? 'Deactivate this schedule?' : 'Activate this schedule?'}
        description={
          schedule.isActive
            ? 'New assignments will be blocked. Deactivation is rejected while open or future assignments exist. Historical attendance keeps its original schedule reference.'
            : 'The schedule will become available for new employee assignments.'
        }
        confirmLabel={schedule.isActive ? 'Deactivate schedule' : 'Activate schedule'}
        busy={statusBusy}
        error={statusError}
        onConfirm={() => void toggleStatus()}
        onCancel={() => {
          if (!statusBusy) {
            setConfirmStatus(false);
            setStatusError(null);
          }
        }}
      />
    </div>
  );
}

function SummaryItem({
  label,
  value,
  mono = false,
}: {
  label: string;
  value: string;
  mono?: boolean;
}) {
  return (
    <div className="border border-ink-900/15 bg-bone-50/70 p-4">
      <p className="font-mono text-[8px] uppercase tracking-[0.16em] text-ink-500">{label}</p>
      <p
        className={
          mono
            ? 'mt-2 font-mono text-[13px] text-ink-900'
            : 'mt-2 text-[12px] font-semibold text-ink-900'
        }
      >
        {value}
      </p>
    </div>
  );
}

function AssignmentsSection({
  scheduleId,
  assignments,
  canManage,
  timezone,
  onChanged,
}: {
  scheduleId: string;
  assignments: ScheduleAssignment[];
  canManage: boolean;
  timezone: string;
  onChanged: () => void;
}) {
  const { notify } = useToast();
  const [employeeId, setEmployeeId] = useState('');
  const [effectiveFrom, setEffectiveFrom] = useState(() => todayInTimeZone(timezone));
  const [effectiveTo, setEffectiveTo] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [ending, setEnding] = useState<ScheduleAssignment | null>(null);
  const [endDate, setEndDate] = useState(() => addIsoDays(todayInTimeZone(timezone), 0));
  const [endError, setEndError] = useState<string | null>(null);
  const [endBusy, setEndBusy] = useState(false);

  const employeesResource = useAsyncData(
    `attendance-assignment-employees:${scheduleId}:${canManage ? 'manage' : 'view'}`,
    (signal) =>
      canManage
        ? fetchAttendanceEmployees({ includeTerminated: false }, signal)
        : Promise.resolve({ employees: [] as AttendanceEmployee[] }),
  );

  const employees = employeesResource.status === 'ready' ? employeesResource.data.employees : [];

  const handleAssign = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (saving) {
      return;
    }

    setFieldErrors({});
    setFormError(null);

    const parsed = scheduleAssignmentCreateInputSchema.safeParse({
      employeeId,
      effectiveFrom,
      effectiveTo: effectiveTo === '' ? null : effectiveTo,
    });

    if (!parsed.success) {
      setFieldErrors(fieldErrorsFromIssues(toValidationIssues(parsed.error)));
      setFormError('Choose an employee and a valid effective date range.');
      return;
    }

    setSaving(true);
    try {
      await createScheduleAssignment(scheduleId, parsed.data);
      notify({
        tone: 'success',
        title: 'Schedule assigned',
        description: 'Attendance on and after the effective date uses this schedule.',
      });
      setEmployeeId('');
      setEffectiveTo('');
      onChanged();
    } catch (error) {
      if (error instanceof ApiRequestError && error.issues.length > 0) {
        setFieldErrors(fieldErrorsFromIssues(error.issues));
      }
      setFormError(describeApiError(error, 'The assignment could not be created.'));
    } finally {
      setSaving(false);
    }
  };

  const handleEnd = async () => {
    if (!ending || endBusy) {
      return;
    }

    setEndBusy(true);
    setEndError(null);
    try {
      await endScheduleAssignment(scheduleId, ending.id, { effectiveTo: endDate });
      notify({
        tone: 'success',
        title: 'Assignment ended',
        description: 'The schedule history remains available for attendance records.',
      });
      setEnding(null);
      onChanged();
    } catch (error) {
      setEndError(describeApiError(error, 'The assignment could not be ended.'));
    } finally {
      setEndBusy(false);
    }
  };

  return (
    <section className="space-y-4">
      <div className="flex flex-col gap-3 border-b border-ink-900/15 pb-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="font-mono text-[8px] uppercase tracking-[0.2em] text-clay-600">
            Assignments
          </p>
          <h2 className="mt-2 font-display text-[26px] leading-tight tracking-[-0.025em] text-ink-950">
            Employee schedule history
          </h2>
        </div>
        <Badge tone="outline">{assignments.length} total</Badge>
      </div>

      {canManage ? (
        <form
          className="border border-ink-900/15 bg-bone-200/35 p-5"
          onSubmit={(event) => void handleAssign(event)}
          noValidate
        >
          <p className="font-mono text-[8px] uppercase tracking-[0.16em] text-ink-500">
            New assignment
          </p>
          {formError ? (
            <div className="mt-3">
              <FormAlert message={formError} />
            </div>
          ) : null}
          <div className="mt-3 grid gap-3 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)_auto]">
            <SelectField
              id="assignment-employee"
              label="Employee"
              value={employeeId}
              error={fieldErrors.employeeId}
              onChange={(event) => setEmployeeId(event.target.value)}
            >
              <option value="">
                {employeesResource.status === 'loading' ? 'Loading employees…' : 'Select employee'}
              </option>
              {employees.map((employee) => (
                <option key={employee.id} value={employee.id}>
                  {employee.firstName} {employee.lastName} · {employee.employeeNumber}
                </option>
              ))}
            </SelectField>
            <TextField
              id="assignment-from"
              label="Effective from"
              type="date"
              value={effectiveFrom}
              onChange={(event) => setEffectiveFrom(event.target.value)}
              error={fieldErrors.effectiveFrom}
              required
            />
            <TextField
              id="assignment-to"
              label="Effective to"
              type="date"
              value={effectiveTo}
              onChange={(event) => setEffectiveTo(event.target.value)}
              error={fieldErrors.effectiveTo}
              hint="Leave blank for open-ended"
            />
            <div className="flex items-end">
              <Button type="submit" size="sm" disabled={saving}>
                {saving ? 'Assigning…' : 'Assign schedule'}
              </Button>
            </div>
          </div>
        </form>
      ) : null}

      {assignments.length === 0 ? (
        <div className="border border-ink-900/15 bg-bone-50/60 px-5 py-6">
          <p className="text-[11px] leading-6 text-ink-600">
            No employees are assigned to this schedule yet. Attendance cannot use the schedule until
            an assignment takes effect.
          </p>
        </div>
      ) : (
        <div className="border border-ink-900/15">
          <div className="hidden border-b border-ink-900/15 bg-bone-200/30 px-5 py-2.5 font-mono text-[7px] uppercase tracking-[0.14em] text-ink-500 lg:grid lg:grid-cols-[minmax(0,1.3fr)_130px_130px_minmax(0,0.7fr)_auto] lg:gap-3">
            <span>Employee</span>
            <span>Effective from</span>
            <span>Effective to</span>
            <span>Status</span>
            <span />
          </div>
          <ul className="divide-y divide-ink-900/10">
            {assignments.map((assignment) => {
              const open = assignment.effectiveTo === null;
              return (
                <li
                  key={assignment.id}
                  className="grid gap-2 bg-bone-50/40 px-4 py-4 sm:px-5 lg:grid-cols-[minmax(0,1.3fr)_130px_130px_minmax(0,0.7fr)_auto] lg:items-center lg:gap-3"
                >
                  <div className="min-w-0">
                    <Link
                      to={`/attendance/employees/${assignment.employee.id}`}
                      className="truncate text-[11px] font-semibold text-ink-900 underline decoration-ink-900/20 underline-offset-2 hover:decoration-clay-500"
                    >
                      {assignment.employee.firstName} {assignment.employee.lastName}
                    </Link>
                    <p className="font-mono text-[8px] uppercase tracking-[0.06em] text-ink-500">
                      {assignment.employee.employeeNumber}
                    </p>
                  </div>
                  <p className="text-[10px] text-ink-700">
                    {formatIsoDate(assignment.effectiveFrom)}
                  </p>
                  <p className="text-[10px] text-ink-700">
                    {assignment.effectiveTo ? formatIsoDate(assignment.effectiveTo) : 'Open-ended'}
                  </p>
                  <div>
                    <Badge tone={open ? 'sage' : 'neutral'}>{open ? 'Current' : 'Ended'}</Badge>
                  </div>
                  <div className="flex justify-end">
                    {canManage && open ? (
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => {
                          setEnding(assignment);
                          setEndDate(addIsoDays(todayInTimeZone(timezone), 0));
                          setEndError(null);
                        }}
                      >
                        End assignment
                      </Button>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <ConfirmDialog
        open={ending !== null}
        title="End this schedule assignment?"
        description={
          <div className="space-y-3">
            <p>
              The employee keeps this schedule through the end date. A later assignment can begin
              the following day.
            </p>
            <div>
              <label
                htmlFor="assignment-end-date"
                className="text-[11px] font-semibold text-ink-800"
              >
                Effective end date
              </label>
              <input
                id="assignment-end-date"
                type="date"
                value={endDate}
                min={ending?.effectiveFrom}
                onChange={(event) => setEndDate(event.target.value)}
                className="mt-2 h-11 w-full border border-ink-900/20 bg-bone-50 px-3 text-[12px] text-ink-900 transition-colors hover:border-ink-900/35 focus:border-ink-900"
              />
            </div>
          </div>
        }
        confirmLabel="End assignment"
        busy={endBusy}
        error={endError}
        onConfirm={() => void handleEnd()}
        onCancel={() => {
          if (!endBusy) {
            setEnding(null);
            setEndError(null);
          }
        }}
      />
    </section>
  );
}
