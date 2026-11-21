import { attendancePolicyUpdateInputSchema, toValidationIssues } from '@peoplecore/shared';
import { useState, type FormEvent } from 'react';
import { useAuth } from '../../auth/auth-context';
import { FormAlert } from '../../components/auth/form-alert';
import { TextField } from '../../components/auth/field';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { ErrorPanel } from '../../components/ui/error-panel';
import { LoadingPanel } from '../../components/ui/loading-panel';
import { useToast } from '../../components/ui/toast';
import { ApiRequestError } from '../../lib/api';
import { describeApiError } from '../../lib/api-errors';
import { formatMinutes } from '../../lib/attendance';
import { fetchAttendancePolicy, updateAttendancePolicy } from '../../lib/attendance-api';
import { fieldErrorsFromIssues } from '../../lib/auth-form';
import { useAsyncData } from '../../lib/use-async-data';

export function AttendancePolicyPage() {
  const { activeMembership } = useAuth();
  const organizationId = activeMembership?.organization.id ?? 'none';
  const timezone = activeMembership?.organization.timezone ?? 'UTC';

  const resource = useAsyncData(`attendance-policy:${organizationId}`, (signal) =>
    fetchAttendancePolicy(signal),
  );

  if (resource.status === 'loading') {
    return <LoadingPanel label="Loading attendance policy" />;
  }

  if (resource.status === 'error') {
    return (
      <ErrorPanel
        title="Attendance policy could not be loaded"
        message={describeApiError(resource.error, 'The policy is unavailable.')}
        onRetry={resource.reload}
      />
    );
  }

  return (
    <PolicyForm
      key={`${resource.data.organizationId}:${resource.data.updatedAt}`}
      policy={resource.data}
      timezone={timezone}
      onSaved={resource.reload}
    />
  );
}

function PolicyForm({
  policy,
  timezone,
  onSaved,
}: {
  policy: Awaited<ReturnType<typeof fetchAttendancePolicy>>;
  timezone: string;
  onSaved: () => void;
}) {
  const { notify } = useToast();
  const [fullDayMinutes, setFullDayMinutes] = useState(String(policy.fullDayMinutes));
  const [halfDayMinutes, setHalfDayMinutes] = useState(String(policy.halfDayMinutes));
  const [allowNonWorking, setAllowNonWorking] = useState(policy.allowSelfCheckInOnNonWorkingDays);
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

    const parsed = attendancePolicyUpdateInputSchema.safeParse({
      fullDayMinutes: Number(fullDayMinutes),
      halfDayMinutes: Number(halfDayMinutes),
      allowSelfCheckInOnNonWorkingDays: allowNonWorking,
    });

    if (!parsed.success) {
      setFieldErrors(fieldErrorsFromIssues(toValidationIssues(parsed.error)));
      setFormError('Check the highlighted thresholds before saving.');
      return;
    }

    setSaving(true);
    try {
      await updateAttendancePolicy(parsed.data);
      notify({
        tone: 'success',
        title: 'Attendance policy saved',
        description: 'New attendance calculations use the updated thresholds.',
      });
      onSaved();
    } catch (error) {
      if (error instanceof ApiRequestError && error.issues.length > 0) {
        setFieldErrors(fieldErrorsFromIssues(error.issues));
      }
      setFormError(describeApiError(error, 'The attendance policy could not be saved.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1.3fr)_minmax(280px,0.7fr)]">
      <form
        className="space-y-5 border border-ink-900/15 bg-bone-50/70 p-6 sm:p-8"
        onSubmit={(event) => void handleSubmit(event)}
        noValidate
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="font-mono text-[8px] uppercase tracking-[0.22em] text-clay-600">
            Organization attendance policy
          </p>
          <Badge tone="outline">{timezone}</Badge>
        </div>
        <div>
          <h2 className="font-display text-[32px] leading-[1] tracking-[-0.03em] text-ink-950">
            Thresholds and self-service.
          </h2>
          <p className="mt-3 max-w-xl text-[11px] leading-6 text-ink-600">
            Completed attendance below the full-day threshold is recorded as a half day once the
            half-day threshold is met. These values affect future calculations only; existing
            records keep their stored minutes until a correction is approved.
          </p>
        </div>

        {formError ? <FormAlert message={formError} /> : null}

        <div className="grid gap-5 border-t border-ink-900/10 pt-5 sm:grid-cols-2">
          <TextField
            id="policy-full-day"
            label="Full day (minutes)"
            type="number"
            min={60}
            max={1440}
            value={fullDayMinutes}
            onChange={(event) => setFullDayMinutes(event.target.value)}
            error={fieldErrors.fullDayMinutes}
            hint={`Currently ${formatMinutes(Number(fullDayMinutes) || 0)}`}
            required
          />
          <TextField
            id="policy-half-day"
            label="Half day (minutes)"
            type="number"
            min={30}
            max={1440}
            value={halfDayMinutes}
            onChange={(event) => setHalfDayMinutes(event.target.value)}
            error={fieldErrors.halfDayMinutes}
            hint={`Currently ${formatMinutes(Number(halfDayMinutes) || 0)}`}
            required
          />
        </div>

        <label className="flex cursor-pointer items-start gap-3 border border-ink-900/15 bg-bone-200/35 px-4 py-3.5">
          <input
            type="checkbox"
            checked={allowNonWorking}
            onChange={(event) => setAllowNonWorking(event.target.checked)}
            className="mt-0.5 h-4 w-4 shrink-0 accent-clay-600"
          />
          <span>
            <span className="block text-[11px] font-semibold text-ink-900">
              Allow self check-in on holidays and weekly offs
            </span>
            <span className="mt-1 block text-[10px] leading-5 text-ink-500">
              When disabled, employees cannot start a self-service record on a non-working day.
              Administrators and imports can still create records for those dates.
            </span>
          </span>
        </label>

        <div className="flex flex-wrap items-center gap-3 border-t border-ink-900/10 pt-5">
          <Button type="submit" disabled={saving}>
            {saving ? 'Saving…' : 'Save policy'}
          </Button>
          <Button
            type="button"
            variant="ghost"
            disabled={saving}
            onClick={() => {
              setFullDayMinutes(String(policy.fullDayMinutes));
              setHalfDayMinutes(String(policy.halfDayMinutes));
              setAllowNonWorking(policy.allowSelfCheckInOnNonWorkingDays);
              setFieldErrors({});
              setFormError(null);
            }}
          >
            Reset
          </Button>
        </div>
      </form>

      <aside className="space-y-5">
        <section className="border border-ink-900/15 bg-bone-200/45 p-6">
          <p className="font-mono text-[8px] uppercase tracking-[0.22em] text-clay-600">
            How calculations work
          </p>
          <ul className="mt-4 space-y-3 text-[10px] leading-5 text-ink-700">
            <li className="flex gap-2.5">
              <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-clay-500" />
              Worked minutes are elapsed time minus the schedule break, never below zero.
            </li>
            <li className="flex gap-2.5">
              <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-clay-500" />
              Late minutes are measured against the schedule start plus its grace period.
            </li>
            <li className="flex gap-2.5">
              <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-clay-500" />A completed day
              below the full-day threshold becomes a half day; ABSENT is reserved for administrative
              or imported no-show records.
            </li>
            <li className="flex gap-2.5">
              <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-clay-500" />
              Schedule and holiday lookups use the date effective for the employee, not today&apos;s
              configuration.
            </li>
          </ul>
        </section>

        <section className="border border-ink-900/15 bg-bone-50/60 p-6">
          <p className="font-mono text-[8px] uppercase tracking-[0.22em] text-clay-600">
            Audit trail
          </p>
          <p className="mt-2 text-[10px] leading-5 text-ink-500">
            Policy changes are recorded in the organization audit log with the previous and new
            values. They never rewrite historical attendance minutes in place.
          </p>
        </section>
      </aside>
    </div>
  );
}
