import {
  ATTENDANCE_STATUSES,
  attendanceCorrectionCreateInputSchema,
  toValidationIssues,
  type AttendanceRecord,
  type AttendanceStatus,
} from '@peoplecore/shared';
import { useState, type FormEvent } from 'react';
import { FormAlert } from '../auth/form-alert';
import { TextField } from '../auth/field';
import { Button } from '../ui/button';
import { SelectField } from '../ui/select-field';
import { useToast } from '../ui/toast';
import { ApiRequestError } from '../../lib/api';
import { describeApiError } from '../../lib/api-errors';
import {
  attendanceStatusLabel,
  instantToLocalInput,
  localInputToInstant,
} from '../../lib/attendance';
import { requestAttendanceCorrection } from '../../lib/attendance-api';
import { fieldErrorsFromIssues } from '../../lib/auth-form';

const nonWorkingStatuses = new Set<AttendanceStatus>([
  'ABSENT',
  'ON_LEAVE',
  'HOLIDAY',
  'WEEKLY_OFF',
]);

interface CorrectionFormProps {
  record: AttendanceRecord;
  timezone: string;
  onSubmitted: () => void;
  onCancel?: () => void;
}

export function CorrectionForm({ record, timezone, onSubmitted, onCancel }: CorrectionFormProps) {
  const { notify } = useToast();
  const [status, setStatus] = useState<AttendanceStatus>(record.status);
  const [checkInLocal, setCheckInLocal] = useState(instantToLocalInput(record.checkInAt, timezone));
  const [checkOutLocal, setCheckOutLocal] = useState(
    instantToLocalInput(record.checkOutAt, timezone),
  );
  const [notes, setNotes] = useState(record.notes ?? '');
  const [reason, setReason] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const nonWorking = nonWorkingStatuses.has(status);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (saving) {
      return;
    }

    setFieldErrors({});
    setFormError(null);

    const parsed = attendanceCorrectionCreateInputSchema.safeParse({
      checkInAt: nonWorking ? null : localInputToInstant(checkInLocal, timezone),
      checkOutAt: nonWorking ? null : localInputToInstant(checkOutLocal, timezone),
      status,
      notes: notes.trim() === '' ? null : notes,
      reason,
    });

    if (!parsed.success) {
      setFieldErrors(fieldErrorsFromIssues(toValidationIssues(parsed.error)));
      setFormError('Check the highlighted fields before submitting the correction.');
      return;
    }

    setSaving(true);
    try {
      await requestAttendanceCorrection(record.id, parsed.data);
      notify({
        tone: 'success',
        title: 'Correction requested',
        description: 'An attendance reviewer will approve or reject the change.',
      });
      setReason('');
      onSubmitted();
    } catch (error) {
      if (error instanceof ApiRequestError && error.issues.length > 0) {
        setFieldErrors(fieldErrorsFromIssues(error.issues));
      }

      setFormError(describeApiError(error, 'The correction could not be submitted.'));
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
            Correction request
          </p>
          <h3 className="mt-2 font-display text-[24px] leading-tight tracking-[-0.025em] text-ink-950">
            Propose corrected attendance
          </h3>
        </div>
        <span className="font-mono text-[8px] uppercase tracking-[0.12em] text-ink-500">
          {record.attendanceDate} · {timezone}
        </span>
      </div>

      {formError ? <FormAlert message={formError} /> : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField
          id={`correction-status-${record.id}`}
          label="Status"
          value={status}
          error={fieldErrors.status}
          onChange={(event) => {
            const next = event.target.value as AttendanceStatus;
            setStatus(next);

            if (nonWorkingStatuses.has(next)) {
              setCheckInLocal('');
              setCheckOutLocal('');
            }
          }}
        >
          {ATTENDANCE_STATUSES.map((option) => (
            <option key={option} value={option}>
              {attendanceStatusLabel(option)}
            </option>
          ))}
        </SelectField>

        <div className="flex items-end">
          <p className="text-[10px] leading-5 text-ink-500">
            Times are entered in the organization time zone and stored as UTC instants.
          </p>
        </div>

        <TextField
          id={`correction-check-in-${record.id}`}
          label="Check in"
          type="datetime-local"
          value={checkInLocal}
          disabled={nonWorking}
          error={fieldErrors.checkInAt}
          onChange={(event) => setCheckInLocal(event.target.value)}
        />
        <TextField
          id={`correction-check-out-${record.id}`}
          label="Check out"
          type="datetime-local"
          value={checkOutLocal}
          disabled={nonWorking}
          error={fieldErrors.checkOutAt}
          onChange={(event) => setCheckOutLocal(event.target.value)}
        />
      </div>

      <div>
        <label
          htmlFor={`correction-notes-${record.id}`}
          className="text-[11px] font-semibold tracking-[-0.005em] text-ink-800"
        >
          Notes
        </label>
        <textarea
          id={`correction-notes-${record.id}`}
          value={notes}
          onChange={(event) => setNotes(event.target.value)}
          rows={2}
          className="mt-2 w-full border border-ink-900/20 bg-bone-50 px-3 py-2.5 text-[12px] text-ink-900 transition-colors placeholder:text-ink-400 hover:border-ink-900/35 focus:border-ink-900"
          placeholder="Operational context for the reviewer (optional)"
        />
        {fieldErrors.notes ? (
          <p role="alert" className="mt-1.5 text-[10px] leading-4 text-clay-600">
            {fieldErrors.notes}
          </p>
        ) : null}
      </div>

      <div>
        <label
          htmlFor={`correction-reason-${record.id}`}
          className="text-[11px] font-semibold tracking-[-0.005em] text-ink-800"
        >
          Reason <span className="text-clay-600">*</span>
        </label>
        <textarea
          id={`correction-reason-${record.id}`}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          rows={3}
          required
          className="mt-2 w-full border border-ink-900/20 bg-bone-50 px-3 py-2.5 text-[12px] text-ink-900 transition-colors placeholder:text-ink-400 hover:border-ink-900/35 focus:border-ink-900"
          placeholder="Explain why the original record is inaccurate. This reason is retained in the audit trail."
        />
        {fieldErrors.reason ? (
          <p role="alert" className="mt-1.5 text-[10px] leading-4 text-clay-600">
            {fieldErrors.reason}
          </p>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t border-ink-900/10 pt-4">
        <Button type="submit" size="sm" disabled={saving}>
          {saving ? 'Submitting…' : 'Submit for review'}
        </Button>
        {onCancel ? (
          <Button type="button" variant="secondary" size="sm" onClick={onCancel} disabled={saving}>
            Cancel
          </Button>
        ) : null}
      </div>
    </form>
  );
}
