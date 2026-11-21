import {
  WEEKDAY_LABELS,
  holidayCreateInputSchema,
  toValidationIssues,
  type Department,
  type Holiday,
} from '@peoplecore/shared';
import { useState, type FormEvent } from 'react';
import { useAuth } from '../../auth/auth-context';
import { FormAlert } from '../../components/auth/form-alert';
import { TextField } from '../../components/auth/field';
import { Icon } from '../../components/icons';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { EmptyState } from '../../components/ui/empty-state';
import { ErrorPanel } from '../../components/ui/error-panel';
import { LoadingPanel } from '../../components/ui/loading-panel';
import { SelectField } from '../../components/ui/select-field';
import { useToast } from '../../components/ui/toast';
import { ApiRequestError } from '../../lib/api';
import { describeApiError } from '../../lib/api-errors';
import {
  daysInMonth,
  formatIsoDate,
  isoDateForMonth,
  isoWeekday,
  monthLabel,
  todayInTimeZone,
} from '../../lib/attendance';
import { fetchHolidays, createHoliday, updateHoliday } from '../../lib/attendance-api';
import { fieldErrorsFromIssues } from '../../lib/auth-form';
import { fetchDepartments } from '../../lib/people-api';
import { useAsyncData } from '../../lib/use-async-data';

export function AttendanceHolidaysPage() {
  const { activeMembership, hasPermission } = useAuth();
  const organizationId = activeMembership?.organization.id ?? 'none';
  const timezone = activeMembership?.organization.timezone ?? 'UTC';
  const canManage = hasPermission('attendance.manage');
  const canViewDepartments = hasPermission('employees.view');

  const [todayIso] = useState(() => todayInTimeZone(timezone));
  const [year, setYear] = useState(() => Number(todayIso.slice(0, 4)));
  const [monthIndex, setMonthIndex] = useState(() => Number(todayIso.slice(5, 7)) - 1);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Holiday | null>(null);
  const [pendingDate, setPendingDate] = useState(() =>
    isoDateForMonth(Number(todayIso.slice(0, 4)), Number(todayIso.slice(5, 7)) - 1, 1),
  );

  const monthStart = isoDateForMonth(year, monthIndex, 1);
  const monthEnd = isoDateForMonth(year, monthIndex, daysInMonth(year, monthIndex));

  const holidaysResource = useAsyncData(
    `attendance-holidays:${organizationId}:${monthStart}:${monthEnd}`,
    (signal) => fetchHolidays({ from: monthStart, to: monthEnd }, signal),
  );

  const departmentsResource = useAsyncData(
    `attendance-holiday-departments:${organizationId}:${canManage && canViewDepartments ? 'manage' : 'view'}`,
    (signal) =>
      canManage && canViewDepartments
        ? fetchDepartments(signal)
        : Promise.resolve({ departments: [] as Department[] }),
  );

  const holidays = holidaysResource.status === 'ready' ? holidaysResource.data.holidays : [];
  const departments =
    departmentsResource.status === 'ready' ? departmentsResource.data.departments : [];
  const byDate = new Map<string, Holiday[]>();

  for (const holiday of holidays) {
    const existing = byDate.get(holiday.date) ?? [];
    existing.push(holiday);
    byDate.set(holiday.date, existing);
  }

  const openCreate = (date?: string) => {
    setEditing(null);
    setFormOpen(true);

    if (date) {
      setPendingDate(date);
    }
  };

  const previousMonth = () => {
    const date = new Date(Date.UTC(year, monthIndex - 1, 1));
    setYear(date.getUTCFullYear());
    setMonthIndex(date.getUTCMonth());
  };

  const nextMonth = () => {
    const date = new Date(Date.UTC(year, monthIndex + 1, 1));
    setYear(date.getUTCFullYear());
    setMonthIndex(date.getUTCMonth());
  };

  const goToCurrentMonth = () => {
    setYear(Number(todayIso.slice(0, 4)));
    setMonthIndex(Number(todayIso.slice(5, 7)) - 1);
  };

  const leadingBlanks = isoWeekday(monthStart);
  const dayCount = daysInMonth(year, monthIndex);

  return (
    <div className="space-y-7">
      <div className="flex flex-col gap-4 border-b border-ink-900/15 pb-5 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="font-mono text-[8px] uppercase tracking-[0.22em] text-clay-600">
            Holiday calendar
          </p>
          <h2 className="mt-2 font-display text-[32px] leading-none tracking-[-0.03em] text-ink-950">
            {monthLabel(year, monthIndex)}
          </h2>
          <p className="mt-2 max-w-xl text-[10px] leading-5 text-ink-500">
            Holidays are organization-local dates. A department-scoped holiday applies only to that
            department; organization-wide dates apply to everyone. The calendar does not call an
            external public-holiday service.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="neutral">{timezone}</Badge>
          <Button variant="secondary" size="sm" onClick={previousMonth} aria-label="Previous month">
            <Icon name="arrow-right" className="h-3.5 w-3.5 rotate-180" />
          </Button>
          <Button variant="secondary" size="sm" onClick={goToCurrentMonth}>
            Today
          </Button>
          <Button variant="secondary" size="sm" onClick={nextMonth} aria-label="Next month">
            <Icon name="arrow-right" className="h-3.5 w-3.5" />
          </Button>
          {canManage ? (
            <Button
              size="sm"
              onClick={() => {
                setEditing(null);
                setPendingDate(todayIso.startsWith(monthStart.slice(0, 7)) ? todayIso : monthStart);
                setFormOpen(true);
              }}
            >
              <Icon name="plus" className="h-3.5 w-3.5" />
              Add holiday
            </Button>
          ) : null}
        </div>
      </div>

      {formOpen && canManage ? (
        <HolidayForm
          key={editing?.id ?? `new-${pendingDate}`}
          holiday={editing}
          initialDate={pendingDate}
          departments={departments}
          timezone={timezone}
          onSaved={() => {
            setFormOpen(false);
            setEditing(null);
            holidaysResource.reload();
          }}
          onCancel={() => {
            setFormOpen(false);
            setEditing(null);
          }}
        />
      ) : null}

      {holidaysResource.status === 'loading' ? <LoadingPanel label="Loading holidays" /> : null}
      {holidaysResource.status === 'error' ? (
        <ErrorPanel
          title="Holidays could not be loaded"
          message={describeApiError(holidaysResource.error, 'The calendar is unavailable.')}
          onRetry={holidaysResource.reload}
        />
      ) : null}

      {holidaysResource.status === 'ready' ? (
        <>
          <div className="overflow-hidden border border-ink-900/15">
            <div className="grid grid-cols-7 border-b border-ink-900/15 bg-bone-200/35">
              {WEEKDAY_LABELS.map((label) => (
                <div
                  key={label}
                  className="px-2 py-2.5 text-center font-mono text-[7px] uppercase tracking-[0.12em] text-ink-500"
                >
                  {label.slice(0, 3)}
                </div>
              ))}
            </div>
            <div className="grid grid-cols-7">
              {Array.from({ length: leadingBlanks }, (_, index) => (
                <div
                  key={`blank-${index}`}
                  className="min-h-24 border-b border-r border-ink-900/10 bg-bone-200/20"
                />
              ))}
              {Array.from({ length: dayCount }, (_, index) => {
                const day = index + 1;
                const isoDate = isoDateForMonth(year, monthIndex, day);
                const dayHolidays = byDate.get(isoDate) ?? [];
                const isToday = isoDate === todayIso;

                return (
                  <div
                    key={isoDate}
                    className={`min-h-24 border-b border-r border-ink-900/10 p-1.5 ${
                      isToday ? 'bg-clay-500/[0.06]' : 'bg-bone-50/40'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span
                        className={`font-mono text-[9px] ${
                          isToday ? 'font-semibold text-clay-600' : 'text-ink-500'
                        }`}
                      >
                        {day}
                      </span>
                      {canManage ? (
                        <button
                          type="button"
                          aria-label={`Add holiday on ${formatIsoDate(isoDate)}`}
                          onClick={() => openCreate(isoDate)}
                          className="grid h-4 w-4 place-items-center text-ink-400 opacity-0 transition-opacity hover:text-clay-600 focus:opacity-100"
                        >
                          <Icon name="plus" className="h-3 w-3" />
                        </button>
                      ) : null}
                    </div>
                    <div className="mt-1 space-y-1">
                      {dayHolidays.map((holiday) => (
                        <button
                          key={holiday.id}
                          type="button"
                          onClick={() => {
                            if (!canManage) {
                              return;
                            }
                            setEditing(holiday);
                            setPendingDate(holiday.date);
                            setFormOpen(true);
                          }}
                          className="block w-full truncate border border-brass-500/30 bg-brass-400/10 px-1.5 py-1 text-left text-[8px] leading-3 text-brass-600 transition-colors hover:border-brass-500"
                          title={`${holiday.name}${
                            holiday.department ? ` · ${holiday.department.name}` : ' · Organization'
                          }`}
                        >
                          {holiday.name}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {holidays.length === 0 ? (
            <EmptyState
              icon="calendar"
              title="No holidays this month."
              description="Add organization-wide dates or restrict a holiday to a department. Duplicate dates for the same scope are rejected."
              action={
                canManage ? (
                  <Button size="sm" onClick={() => openCreate(todayIso)}>
                    Add a holiday
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <p className="font-mono text-[8px] uppercase tracking-[0.18em] text-ink-500">
                  This month&apos;s dates
                </p>
                <Badge tone="outline">{holidays.length}</Badge>
              </div>
              <ul className="divide-y divide-ink-900/10 border border-ink-900/15">
                {holidays.map((holiday) => (
                  <li
                    key={holiday.id}
                    className="flex flex-col gap-2 bg-bone-50/40 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5"
                  >
                    <div className="min-w-0">
                      <p className="text-[11px] font-semibold text-ink-900">{holiday.name}</p>
                      <p className="mt-0.5 font-mono text-[8px] uppercase tracking-[0.06em] text-ink-500">
                        {formatIsoDate(holiday.date)}
                        {holiday.department ? ` · ${holiday.department.name}` : ' · Organization'}
                      </p>
                      {holiday.description ? (
                        <p className="mt-1 text-[10px] leading-5 text-ink-600">
                          {holiday.description}
                        </p>
                      ) : null}
                    </div>
                    <div className="flex items-center gap-2">
                      {holiday.department ? (
                        <Badge tone="outline">Department</Badge>
                      ) : (
                        <Badge tone="brass">Organization</Badge>
                      )}
                      {canManage ? (
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => {
                            setEditing(holiday);
                            setPendingDate(holiday.date);
                            setFormOpen(true);
                          }}
                        >
                          Edit
                        </Button>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      ) : null}
    </div>
  );
}

function HolidayForm({
  holiday,
  initialDate,
  departments,
  timezone,
  onSaved,
  onCancel,
}: {
  holiday: Holiday | null;
  initialDate: string;
  departments: Department[];
  timezone: string;
  onSaved: () => void;
  onCancel: () => void;
}) {
  const { notify } = useToast();
  const [name, setName] = useState(holiday?.name ?? '');
  const [date, setDate] = useState(holiday?.date ?? initialDate);
  const [departmentId, setDepartmentId] = useState(holiday?.department?.id ?? '');
  const [description, setDescription] = useState(holiday?.description ?? '');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (saving) {
      return;
    }

    setFieldErrors({});
    setFormError(null);

    const payload = {
      name,
      date,
      departmentId: departmentId === '' ? null : departmentId,
      description: description.trim() === '' ? null : description,
    };
    const parsed = holidayCreateInputSchema.safeParse(payload);

    if (!parsed.success) {
      setFieldErrors(fieldErrorsFromIssues(toValidationIssues(parsed.error)));
      setFormError('Check the highlighted fields before saving the holiday.');
      return;
    }

    setSaving(true);
    try {
      if (holiday) {
        await updateHoliday(holiday.id, parsed.data);
      } else {
        await createHoliday(parsed.data);
      }

      notify({
        tone: 'success',
        title: holiday ? 'Holiday updated' : 'Holiday added',
        description: 'The calendar and attendance rules will use the organization-local date.',
      });
      onSaved();
    } catch (error) {
      if (error instanceof ApiRequestError && error.issues.length > 0) {
        setFieldErrors(fieldErrorsFromIssues(error.issues));
      }
      setFormError(describeApiError(error, 'The holiday could not be saved.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      className="border border-ink-900/15 bg-bone-50/70 p-5 sm:p-6"
      onSubmit={(event) => void handleSubmit(event)}
      noValidate
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-mono text-[8px] uppercase tracking-[0.2em] text-clay-600">
            {holiday ? 'Edit holiday' : 'New holiday'}
          </p>
          <h3 className="mt-2 font-display text-[26px] leading-tight tracking-[-0.025em] text-ink-950">
            {holiday ? holiday.name : 'Add a non-working date'}
          </h3>
          <p className="mt-1 font-mono text-[8px] uppercase tracking-[0.1em] text-ink-500">
            {timezone}
          </p>
        </div>
        <span className="font-mono text-[8px] uppercase tracking-[0.1em] text-ink-500">
          Organization time zone
        </span>
      </div>

      {formError ? (
        <div className="mt-4">
          <FormAlert message={formError} />
        </div>
      ) : null}

      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <TextField
            id="holiday-name"
            label="Holiday name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            error={fieldErrors.name}
            placeholder="Founders' Day"
            required
          />
        </div>
        <TextField
          id="holiday-date"
          label="Date"
          type="date"
          value={date}
          onChange={(event) => setDate(event.target.value)}
          error={fieldErrors.date}
          required
        />
        <SelectField
          id="holiday-department"
          label="Applies to"
          value={departmentId}
          error={fieldErrors.departmentId}
          onChange={(event) => setDepartmentId(event.target.value)}
        >
          <option value="">Organization-wide</option>
          {departments.map((department) => (
            <option key={department.id} value={department.id}>
              {department.name}
            </option>
          ))}
        </SelectField>
        <div className="sm:col-span-2">
          <label
            htmlFor="holiday-description"
            className="text-[11px] font-semibold tracking-[-0.005em] text-ink-800"
          >
            Description
          </label>
          <textarea
            id="holiday-description"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            rows={2}
            placeholder="Optional context shown in the calendar"
            className="mt-2 w-full border border-ink-900/20 bg-bone-50 px-3 py-2.5 text-[12px] text-ink-900 transition-colors placeholder:text-ink-400 hover:border-ink-900/35 focus:border-ink-900"
          />
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-ink-900/10 pt-4">
        <Button type="submit" size="sm" disabled={saving}>
          {saving ? 'Saving…' : holiday ? 'Save holiday' : 'Add holiday'}
        </Button>
        <Button variant="secondary" size="sm" onClick={onCancel} disabled={saving}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
