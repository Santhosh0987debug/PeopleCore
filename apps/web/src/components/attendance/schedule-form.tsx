import {
  WEEKDAY_LABELS,
  toValidationIssues,
  workScheduleCreateInputSchema,
  type WorkSchedule,
  type WorkScheduleCreateInput,
} from '@peoplecore/shared';
import { useState, type FormEvent } from 'react';
import { FormAlert } from '../auth/form-alert';
import { TextField } from '../auth/field';
import { Button } from '../ui/button';
import { SelectField } from '../ui/select-field';
import { useToast } from '../ui/toast';
import { ApiRequestError } from '../../lib/api';
import { describeApiError } from '../../lib/api-errors';
import { supportedTimeZones } from '../../lib/attendance';
import { createWorkSchedule, updateWorkSchedule } from '../../lib/attendance-api';
import { fieldErrorsFromIssues } from '../../lib/auth-form';

const timeZoneOptions = supportedTimeZones();

interface ScheduleFormProps {
  mode: 'create' | 'edit';
  schedule?: WorkSchedule;
  defaultTimezone: string;
  onSaved: (schedule: WorkSchedule) => void;
  onCancel?: () => void;
}

function initialWorkingDays(schedule: WorkSchedule | undefined): number[] {
  if (schedule) {
    return [...schedule.workingDays].sort((left, right) => left - right);
  }

  return [1, 2, 3, 4, 5];
}

export function ScheduleForm({
  mode,
  schedule,
  defaultTimezone,
  onSaved,
  onCancel,
}: ScheduleFormProps) {
  const { notify } = useToast();
  const [name, setName] = useState(schedule?.name ?? '');
  const [description, setDescription] = useState(schedule?.description ?? '');
  const [timezone, setTimezone] = useState(schedule?.timezone ?? defaultTimezone);
  const [workingDays, setWorkingDays] = useState<number[]>(() => initialWorkingDays(schedule));
  const [startTime, setStartTime] = useState(schedule?.startTime ?? '09:00');
  const [endTime, setEndTime] = useState(schedule?.endTime ?? '18:00');
  const [breakMinutes, setBreakMinutes] = useState(String(schedule?.breakMinutes ?? 60));
  const [graceMinutes, setGraceMinutes] = useState(String(schedule?.graceMinutes ?? 10));
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const toggleDay = (day: number, checked: boolean) => {
    setWorkingDays((current) => {
      const without = current.filter((entry) => entry !== day);
      return checked ? [...without, day].sort((left, right) => left - right) : without;
    });
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (saving) {
      return;
    }

    setFieldErrors({});
    setFormError(null);

    const parsed = workScheduleCreateInputSchema.safeParse({
      name,
      description: description.trim() === '' ? null : description,
      timezone,
      workingDays,
      startTime,
      endTime,
      breakMinutes: Number(breakMinutes),
      graceMinutes: Number(graceMinutes),
    });

    if (!parsed.success) {
      setFieldErrors(fieldErrorsFromIssues(toValidationIssues(parsed.error)));
      setFormError(
        parsed.error.issues.find((issue) => issue.path.length === 0)?.message ??
          'Check the highlighted fields before saving the schedule.',
      );
      return;
    }

    setSaving(true);
    try {
      const input: WorkScheduleCreateInput = parsed.data;
      const result =
        mode === 'create' || !schedule
          ? await createWorkSchedule(input)
          : await updateWorkSchedule(schedule.id, input);

      notify({
        tone: 'success',
        title: mode === 'create' ? 'Schedule created' : 'Schedule updated',
        description:
          mode === 'create'
            ? 'Assign the schedule to employees before attendance can use it.'
            : 'Existing attendance records keep their original calculations.',
      });
      onSaved(result.schedule);
    } catch (error) {
      if (error instanceof ApiRequestError && error.issues.length > 0) {
        setFieldErrors(fieldErrorsFromIssues(error.issues));
      }

      setFormError(describeApiError(error, 'The schedule could not be saved.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      className="space-y-5 border border-ink-900/15 bg-bone-50/70 p-6 sm:p-7"
      onSubmit={(event) => void handleSubmit(event)}
      noValidate
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-ink-900/10 pb-5">
        <div>
          <p className="font-mono text-[8px] uppercase tracking-[0.2em] text-clay-600">
            {mode === 'create' ? 'New schedule' : 'Schedule editor'}
          </p>
          <h2 className="mt-2 font-display text-[28px] leading-tight tracking-[-0.025em] text-ink-950">
            {mode === 'create' ? 'Define working hours' : 'Edit working hours'}
          </h2>
          <p className="mt-2 max-w-lg text-[10px] leading-5 text-ink-500">
            Times are wall-clock values in the schedule time zone. Breaks are deducted when a
            check-out completes the day.
          </p>
        </div>
      </div>

      {formError ? <FormAlert message={formError} /> : null}

      <div className="grid gap-5 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <TextField
            id={`schedule-name-${mode}`}
            label="Schedule name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            error={fieldErrors.name}
            placeholder="Standard day shift"
            required
          />
        </div>

        <div className="sm:col-span-2">
          <label
            htmlFor={`schedule-description-${mode}`}
            className="text-[11px] font-semibold tracking-[-0.005em] text-ink-800"
          >
            Description
          </label>
          <textarea
            id={`schedule-description-${mode}`}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            rows={2}
            placeholder="Who this schedule is intended for (optional)"
            className="mt-2 w-full border border-ink-900/20 bg-bone-50 px-3 py-2.5 text-[12px] text-ink-900 transition-colors placeholder:text-ink-400 hover:border-ink-900/35 focus:border-ink-900"
          />
          {fieldErrors.description ? (
            <p role="alert" className="mt-1.5 text-[10px] leading-4 text-clay-600">
              {fieldErrors.description}
            </p>
          ) : null}
        </div>

        <SelectField
          id={`schedule-timezone-${mode}`}
          label="Time zone"
          value={timezone}
          error={fieldErrors.timezone}
          onChange={(event) => setTimezone(event.target.value)}
        >
          {timeZoneOptions.map((zone) => (
            <option key={zone} value={zone}>
              {zone}
            </option>
          ))}
        </SelectField>

        <div>
          <span className="text-[11px] font-semibold tracking-[-0.005em] text-ink-800">
            Working days
          </span>
          <div className="mt-2 grid grid-cols-2 gap-1.5 sm:grid-cols-4">
            {WEEKDAY_LABELS.map((label, day) => (
              <label
                key={label}
                className="flex cursor-pointer items-center gap-2 border border-ink-900/15 bg-bone-50 px-2.5 py-2 text-[10px] text-ink-700 transition-colors hover:border-ink-900/30"
              >
                <input
                  type="checkbox"
                  checked={workingDays.includes(day)}
                  onChange={(event) => toggleDay(day, event.target.checked)}
                  className="h-3.5 w-3.5 accent-clay-600"
                />
                <span className="truncate">{label.slice(0, 3)}</span>
              </label>
            ))}
          </div>
          {fieldErrors.workingDays ? (
            <p role="alert" className="mt-1.5 text-[10px] leading-4 text-clay-600">
              {fieldErrors.workingDays}
            </p>
          ) : null}
        </div>

        <TextField
          id={`schedule-start-${mode}`}
          label="Start time"
          type="time"
          value={startTime}
          onChange={(event) => setStartTime(event.target.value)}
          error={fieldErrors.startTime}
          required
        />

        <TextField
          id={`schedule-end-${mode}`}
          label="End time"
          type="time"
          value={endTime}
          onChange={(event) => setEndTime(event.target.value)}
          error={fieldErrors.endTime}
          hint="Overnight schedules are not supported"
          required
        />

        <TextField
          id={`schedule-break-${mode}`}
          label="Break minutes"
          type="number"
          min={0}
          max={480}
          value={breakMinutes}
          onChange={(event) => setBreakMinutes(event.target.value)}
          error={fieldErrors.breakMinutes}
          hint="Deducted from worked time"
          required
        />

        <TextField
          id={`schedule-grace-${mode}`}
          label="Grace minutes"
          type="number"
          min={0}
          max={240}
          value={graceMinutes}
          onChange={(event) => setGraceMinutes(event.target.value)}
          error={fieldErrors.graceMinutes}
          hint="Late minutes only accrue after grace"
          required
        />
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t border-ink-900/10 pt-5">
        <Button type="submit" disabled={saving}>
          {saving ? 'Saving…' : mode === 'create' ? 'Create schedule' : 'Save changes'}
        </Button>
        {onCancel ? (
          <Button type="button" variant="secondary" onClick={onCancel} disabled={saving}>
            Cancel
          </Button>
        ) : null}
      </div>
    </form>
  );
}
