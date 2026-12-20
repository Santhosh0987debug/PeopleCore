import {
  HALF_DAY_PERIODS,
  leaveRequestCreateInputSchema,
  leaveRequestPreviewInputSchema,
  toValidationIssues,
  type HalfDayPeriod,
  type LeaveEmployee,
  type LeaveEmployeeListData,
  type LeaveRequestCreateInput,
  type LeaveRequestDetailData,
  type LeaveRequestPreviewData,
  type LeaveRequestPreviewInput,
} from '@peoplecore/shared';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useAuth } from '../../auth/auth-context';
import { FormAlert } from '../auth/form-alert';
import { TextField } from '../auth/field';
import { Icon } from '../icons';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { EmptyState } from '../ui/empty-state';
import { ErrorPanel } from '../ui/error-panel';
import { SelectField } from '../ui/select-field';
import { useToast } from '../ui/toast';
import { ApiRequestError } from '../../lib/api';
import { describeApiError } from '../../lib/api-errors';
import { todayInTimeZone } from '../../lib/attendance';
import { fieldErrorsFromIssues } from '../../lib/auth-form';
import {
  createLeaveRequest,
  createMyLeaveRequest,
  fetchLeaveTypes,
  previewLeaveRequest,
  previewMyLeaveRequest,
} from '../../lib/leave-api';
import { formatDays, halfDayPeriodLabel } from '../../lib/leave';
import { useAsyncData } from '../../lib/use-async-data';
import { LeaveCalculationCard } from './leave-calculation-card';

interface LeaveRequestFormProps {
  mode: 'self' | 'management';
  employees?: LeaveEmployee[];
  initialEmployeeId?: string;
  onCreated: (result: LeaveRequestDetailData) => void;
  onCancel?: () => void;
}

export function LeaveRequestForm({
  mode,
  employees = [],
  initialEmployeeId = '',
  onCreated,
  onCancel,
}: LeaveRequestFormProps) {
  const { activeMembership } = useAuth();
  const { notify } = useToast();
  const organizationId = activeMembership?.organization.id ?? 'none';
  const timezone = activeMembership?.organization.timezone ?? 'UTC';
  const [today] = useState(() => todayInTimeZone(timezone));

  const typesResource = useAsyncData(`leave-form-types:${organizationId}`, (signal) =>
    fetchLeaveTypes(signal),
  );

  const leaveTypes =
    typesResource.status === 'ready'
      ? typesResource.data.leaveTypes.filter((type) => type.isActive)
      : [];

  const [employeeId, setEmployeeId] = useState(initialEmployeeId);
  const [leaveTypeId, setLeaveTypeId] = useState('');
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState(today);
  const [isHalfDay, setIsHalfDay] = useState(false);
  const [halfDayPeriod, setHalfDayPeriod] = useState<HalfDayPeriod | ''>('');
  const [reason, setReason] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState<'submit' | 'draft' | null>(null);
  const [previewState, setPreviewState] = useState<{
    key: string;
    preview: LeaveRequestPreviewData | null;
    error: string | null;
  } | null>(null);

  const selectedType = leaveTypes.find((type) => type.id === leaveTypeId);
  const halfDayAllowed = selectedType?.allowHalfDay ?? true;

  const previewRequest = useMemo<
    | { status: 'idle' }
    | { status: 'invalid'; message: string }
    | { status: 'ready'; key: string; input: LeaveRequestPreviewInput }
  >(() => {
    if (!leaveTypeId || !startDate || !endDate) {
      return { status: 'idle' };
    }

    if (endDate < startDate) {
      return {
        status: 'invalid',
        message: 'The end date cannot be before the start date.',
      };
    }

    if (isHalfDay && startDate !== endDate) {
      return {
        status: 'invalid',
        message: 'A half-day request must start and end on the same date.',
      };
    }

    if (isHalfDay && !halfDayPeriod) {
      return {
        status: 'invalid',
        message: 'Select morning or afternoon for a half-day request.',
      };
    }

    if (mode === 'management' && !employeeId) {
      return { status: 'idle' };
    }

    const candidate: LeaveRequestPreviewInput = {
      leaveTypeId,
      startDate,
      endDate,
      isHalfDay,
      halfDayPeriod: isHalfDay ? (halfDayPeriod as HalfDayPeriod) : null,
      ...(mode === 'management' ? { employeeId: employeeId || undefined } : {}),
    };
    const parsed = leaveRequestPreviewInputSchema.safeParse(candidate);

    if (!parsed.success) {
      return { status: 'idle' };
    }

    return {
      status: 'ready',
      key: `${mode}:${JSON.stringify(parsed.data)}`,
      input: parsed.data,
    };
  }, [mode, employeeId, leaveTypeId, startDate, endDate, isHalfDay, halfDayPeriod]);

  useEffect(() => {
    if (previewRequest.status !== 'ready') {
      return;
    }

    const controller = new AbortController();
    const { key, input } = previewRequest;
    const request =
      mode === 'self'
        ? previewMyLeaveRequest(input, controller.signal)
        : previewLeaveRequest(input, controller.signal);

    request
      .then((result) => {
        if (!controller.signal.aborted) {
          setPreviewState({ key, preview: result, error: null });
        }
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setPreviewState({
            key,
            preview: null,
            error: describeApiError(error, 'The leave calculation could not be previewed.'),
          });
        }
      });

    return () => {
      controller.abort();
    };
  }, [mode, previewRequest]);

  const handleSubmit = async (submitNow: boolean) => {
    if (saving) {
      return;
    }

    setFieldErrors({});
    setFormError(null);

    const nextErrors: Record<string, string> = {};

    if (mode === 'management' && !employeeId) {
      nextErrors.employeeId = 'Select an employee.';
    }
    if (!leaveTypeId) {
      nextErrors.leaveTypeId = 'Select a leave type.';
    }

    const payload: LeaveRequestCreateInput = {
      leaveTypeId,
      startDate,
      endDate,
      isHalfDay,
      halfDayPeriod: isHalfDay ? halfDayPeriod || null : null,
      reason,
      submitNow,
      ...(mode === 'management' ? { employeeId: employeeId || undefined } : {}),
    };
    const parsed = leaveRequestCreateInputSchema.safeParse(payload);

    if (!parsed.success || Object.keys(nextErrors).length > 0) {
      if (!parsed.success) {
        const merged = {
          ...fieldErrorsFromIssues(toValidationIssues(parsed.error)),
          ...nextErrors,
        };
        setFieldErrors(merged);
        if (Object.keys(merged).length > 0) {
          setFormError('Check the highlighted fields before saving the request.');
        }
      } else {
        setFieldErrors(nextErrors);
        setFormError('Check the highlighted fields before saving the request.');
      }
      return;
    }

    setSaving(submitNow ? 'submit' : 'draft');
    try {
      const result =
        mode === 'self'
          ? await createMyLeaveRequest(parsed.data)
          : await createLeaveRequest(parsed.data);

      const statusMessage =
        result.request.status === 'APPROVED'
          ? 'Approved automatically under the leave type rules.'
          : result.request.status === 'PENDING'
            ? 'Waiting for a reviewer.'
            : 'Saved as a draft.';

      notify({
        tone: 'success',
        title: submitNow ? 'Leave request submitted' : 'Draft saved',
        description: `${formatDays(result.request.totalDays)} · ${statusMessage}`,
      });
      onCreated(result);
    } catch (error) {
      if (error instanceof ApiRequestError && error.issues.length > 0) {
        setFieldErrors(fieldErrorsFromIssues(error.issues));
      }
      setFormError(describeApiError(error, 'The leave request could not be saved.'));
    } finally {
      setSaving(null);
    }
  };

  const handleFormSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void handleSubmit(true);
  };

  if (typesResource.status === 'loading') {
    return (
      <div className="border border-ink-900/15 bg-bone-50/70 p-6">
        <p className="font-mono text-[8px] uppercase tracking-[0.16em] text-ink-500">
          Loading leave types…
        </p>
      </div>
    );
  }

  if (typesResource.status === 'error') {
    return (
      <ErrorPanel
        title="Leave types could not be loaded"
        message={describeApiError(typesResource.error, 'Leave configuration is unavailable.')}
        onRetry={typesResource.reload}
      />
    );
  }

  if (leaveTypes.length === 0) {
    return (
      <EmptyState
        icon="leave"
        title="No active leave types yet."
        description="An administrator with leave configuration access must create an active leave type and policy assignment before requests can be submitted."
      />
    );
  }

  const preview = previewRequest.status === 'ready' ? (previewState?.preview ?? null) : null;
  const previewLoading =
    previewRequest.status === 'ready' && previewState?.key !== previewRequest.key;
  const previewError =
    previewRequest.status === 'invalid'
      ? previewRequest.message
      : previewRequest.status === 'ready' && previewState?.key === previewRequest.key
        ? previewState.error
        : null;
  const insufficient = preview !== null && !preview.sufficientBalance;

  return (
    <form
      className="grid gap-5 xl:grid-cols-[minmax(0,1.1fr)_minmax(320px,0.9fr)]"
      onSubmit={handleFormSubmit}
      noValidate
    >
      <div className="space-y-5 border border-ink-900/15 bg-bone-50/70 p-5 sm:p-6">
        <div>
          <p className="font-mono text-[8px] uppercase tracking-[0.2em] text-clay-600">
            {mode === 'self' ? 'Self-service request' : 'Management request'}
          </p>
          <h2 className="mt-2 font-display text-[28px] leading-tight tracking-[-0.03em] text-ink-950">
            {mode === 'self' ? 'Request time away' : 'Create a request for an employee'}
          </h2>
          <p className="mt-2 max-w-xl text-[10px] leading-5 text-ink-500">
            Dates are organization-local calendar dates. Holidays and weekly offs inside the range
            are excluded, and half-day requests count as 0.5 day.
          </p>
        </div>

        {formError ? <FormAlert message={formError} /> : null}

        {mode === 'management' ? (
          <SelectField
            id="leave-request-employee"
            label="Employee"
            value={employeeId}
            onChange={(event) => setEmployeeId(event.target.value)}
            error={fieldErrors.employeeId}
            hint="Choose the employee this request belongs to."
            required
          >
            <option value="">Select an employee</option>
            {employees.map((employee) => (
              <option key={employee.id} value={employee.id}>
                {employee.firstName} {employee.lastName} · {employee.employeeNumber}
                {employee.status === 'TERMINATED' ? ' (terminated)' : ''}
              </option>
            ))}
          </SelectField>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <SelectField
              id="leave-request-type"
              label="Leave type"
              value={leaveTypeId}
              onChange={(event) => {
                const nextId = event.target.value;
                setLeaveTypeId(nextId);
                const nextType = leaveTypes.find((type) => type.id === nextId);
                if (nextType && !nextType.allowHalfDay) {
                  setIsHalfDay(false);
                  setHalfDayPeriod('');
                }
              }}
              error={fieldErrors.leaveTypeId}
              hint={
                halfDayAllowed
                  ? 'Half-day requests are available for the selected type.'
                  : 'This leave type only supports full-day requests.'
              }
              required
            >
              <option value="">Select a leave type</option>
              {leaveTypes.map((type) => (
                <option key={type.id} value={type.id}>
                  {type.name} ({type.code}) · {type.isPaid ? 'Paid' : 'Unpaid'}
                </option>
              ))}
            </SelectField>
          </div>

          <TextField
            id="leave-request-start"
            label="Start date"
            type="date"
            value={startDate}
            onChange={(event) => {
              const next = event.target.value;
              setStartDate(next);
              if (isHalfDay) {
                setEndDate(next);
              } else if (next && endDate && endDate < next) {
                setEndDate(next);
              }
            }}
            error={fieldErrors.startDate}
            required
          />
          <TextField
            id="leave-request-end"
            label="End date"
            type="date"
            value={endDate}
            min={startDate || undefined}
            disabled={isHalfDay}
            onChange={(event) => setEndDate(event.target.value)}
            error={fieldErrors.endDate}
            hint={isHalfDay ? 'A half-day request is a single date.' : undefined}
            required
          />

          <div className="sm:col-span-2">
            <label className="flex cursor-pointer items-start gap-3 border border-ink-900/15 bg-bone-200/35 px-4 py-3.5">
              <input
                type="checkbox"
                checked={isHalfDay}
                disabled={!halfDayAllowed}
                onChange={(event) => {
                  const checked = event.target.checked;
                  setIsHalfDay(checked);
                  if (checked) {
                    setEndDate(startDate);
                  } else {
                    setHalfDayPeriod('');
                  }
                }}
                className="mt-0.5 h-4 w-4 shrink-0 accent-clay-600 disabled:opacity-50"
              />
              <span>
                <span className="block text-[11px] font-semibold text-ink-900">
                  Half-day request
                </span>
                <span className="mt-1 block text-[10px] leading-5 text-ink-500">
                  {halfDayAllowed
                    ? 'Counts as 0.5 day on a single working date.'
                    : 'The selected leave type does not allow half days.'}
                </span>
              </span>
            </label>
          </div>

          {isHalfDay ? (
            <div className="sm:col-span-2">
              <SelectField
                id="leave-request-half-day-period"
                label="Half-day period"
                value={halfDayPeriod}
                onChange={(event) => setHalfDayPeriod(event.target.value as HalfDayPeriod | '')}
                error={fieldErrors.halfDayPeriod}
                required
              >
                <option value="">Select morning or afternoon</option>
                {HALF_DAY_PERIODS.map((period) => (
                  <option key={period} value={period}>
                    {halfDayPeriodLabel(period)}
                  </option>
                ))}
              </SelectField>
            </div>
          ) : null}

          <div className="sm:col-span-2">
            <label
              htmlFor="leave-request-reason"
              className="text-[11px] font-semibold tracking-[-0.005em] text-ink-800"
            >
              Reason
            </label>
            <textarea
              id="leave-request-reason"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              rows={3}
              placeholder="Share context for the reviewer (at least 5 characters)"
              aria-invalid={fieldErrors.reason ? true : undefined}
              aria-describedby={fieldErrors.reason ? 'leave-request-reason-error' : undefined}
              className={`mt-2 w-full border bg-bone-50 px-3 py-2.5 text-[12px] text-ink-900 transition-colors placeholder:text-ink-400 hover:border-ink-900/35 focus:border-ink-900 ${
                fieldErrors.reason ? 'border-clay-500' : 'border-ink-900/20'
              }`}
            />
            {fieldErrors.reason ? (
              <p
                id="leave-request-reason-error"
                role="alert"
                className="mt-1.5 text-[10px] leading-4 text-clay-600"
              >
                {fieldErrors.reason}
              </p>
            ) : (
              <p className="mt-1.5 font-mono text-[8px] uppercase leading-4 tracking-[0.08em] text-ink-500">
                Retained with the request and its audit trail
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-t border-ink-900/10 pt-4">
          <Button
            type="submit"
            size="sm"
            disabled={saving !== null || insufficient}
            title={insufficient ? 'Insufficient balance for this leave type.' : undefined}
          >
            <Icon name="check" className="h-3.5 w-3.5" />
            {saving === 'submit' ? 'Submitting…' : 'Submit request'}
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={saving !== null}
            onClick={() => void handleSubmit(false)}
          >
            {saving === 'draft' ? 'Saving draft…' : 'Save as draft'}
          </Button>
          {onCancel ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={saving !== null}
              onClick={onCancel}
            >
              Cancel
            </Button>
          ) : null}
          {insufficient ? (
            <p className="w-full text-[10px] leading-5 text-clay-600">
              The preview shows insufficient balance. You can still save a draft, but submission
              requires enough available days or a policy that allows a negative balance.
            </p>
          ) : null}
        </div>
      </div>

      <aside className="space-y-4">
        <div className="border border-ink-900/15 bg-bone-200/30 p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-mono text-[8px] uppercase tracking-[0.2em] text-clay-600">
              Live calculation
            </p>
            {previewLoading ? (
              <span className="font-mono text-[8px] uppercase tracking-[0.1em] text-ink-500">
                Recalculating…
              </span>
            ) : null}
          </div>

          {previewError ? (
            <div className="mt-4">
              <FormAlert message={previewError} />
            </div>
          ) : null}

          {!preview && !previewError ? (
            <p className="mt-3 text-[10px] leading-5 text-ink-500">
              Select a leave type and dates to preview working days, excluded holidays and weekly
              offs, and the projected balance.
            </p>
          ) : null}

          {preview ? (
            <div className={previewLoading ? 'mt-4 space-y-4 opacity-60' : 'mt-4 space-y-4'}>
              <div className="grid gap-2 sm:grid-cols-2">
                <div className="border border-ink-900/12 bg-bone-50/70 p-3">
                  <p className="font-mono text-[8px] uppercase tracking-[0.12em] text-ink-500">
                    Total
                  </p>
                  <p className="mt-1.5 font-display text-[24px] leading-none tracking-[-0.02em] text-ink-950">
                    {formatDays(preview.calculation.totalDays)}
                  </p>
                </div>
                <div className="border border-ink-900/12 bg-bone-50/70 p-3">
                  <p className="font-mono text-[8px] uppercase tracking-[0.12em] text-ink-500">
                    Approval
                  </p>
                  <p className="mt-1.5 text-[11px] font-semibold text-ink-900">
                    {preview.requiresApproval ? 'Review required' : 'Auto-approved'}
                  </p>
                </div>
                <div className="border border-ink-900/12 bg-bone-50/70 p-3">
                  <p className="font-mono text-[8px] uppercase tracking-[0.12em] text-ink-500">
                    Projected balance
                  </p>
                  <p
                    className={`mt-1.5 font-display text-[22px] leading-none tracking-[-0.02em] ${
                      preview.projectedBalance !== null && preview.projectedBalance < 0
                        ? 'text-clay-600'
                        : 'text-ink-950'
                    }`}
                  >
                    {preview.projectedBalance === null ? '—' : formatDays(preview.projectedBalance)}
                  </p>
                </div>
                <div className="border border-ink-900/12 bg-bone-50/70 p-3">
                  <p className="font-mono text-[8px] uppercase tracking-[0.12em] text-ink-500">
                    Balance status
                  </p>
                  <div className="mt-1.5">
                    <Badge tone={preview.sufficientBalance ? 'sage' : 'danger'}>
                      {preview.sufficientBalance ? 'Sufficient' : 'Insufficient'}
                    </Badge>
                  </div>
                </div>
              </div>

              <div className="border border-ink-900/12 bg-bone-50/70 px-3.5 py-3">
                <p className="font-mono text-[8px] uppercase tracking-[0.12em] text-ink-500">
                  Current balance for leave year {preview.calculation.leaveYear}
                </p>
                {preview.balance ? (
                  <p className="mt-1.5 text-[10px] leading-5 text-ink-700">
                    Available {formatDays(preview.balance.availableBalance)} · Pending{' '}
                    {formatDays(preview.balance.pendingBalance)} · Remaining{' '}
                    {formatDays(preview.balance.remainingBalance)}
                  </p>
                ) : (
                  <p className="mt-1.5 text-[10px] leading-5 text-ink-600">
                    No balance has been recorded for this leave year yet.
                  </p>
                )}
              </div>

              {preview.warnings.length > 0 ? (
                <ul className="space-y-1.5 border border-brass-500/35 bg-brass-400/[0.07] px-3.5 py-3">
                  {preview.warnings.map((warning) => (
                    <li key={warning} className="flex gap-2 text-[10px] leading-5 text-ink-700">
                      <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-brass-500" />
                      {warning}
                    </li>
                  ))}
                </ul>
              ) : null}

              <LeaveCalculationCard calculation={preview.calculation} compact />
            </div>
          ) : null}
        </div>

        <div className="border border-ink-900/15 bg-bone-50/60 p-5">
          <p className="font-mono text-[8px] uppercase tracking-[0.18em] text-clay-600">
            How days are counted
          </p>
          <ul className="mt-3 space-y-2.5 text-[10px] leading-5 text-ink-600">
            <li className="flex gap-2.5">
              <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-clay-500" />
              Holidays and schedule weekly offs inside the range are excluded.
            </li>
            <li className="flex gap-2.5">
              <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-clay-500" />
              Schedule coverage and policy assignment rules apply to every working date.
            </li>
            <li className="flex gap-2.5">
              <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-clay-500" />
              Requests cannot cross leave-year boundaries or overlap active requests.
            </li>
          </ul>
        </div>
      </aside>
    </form>
  );
}

export function ManagementLeaveRequestForm({
  employees,
  initialEmployeeId,
  onCreated,
  onCancel,
}: {
  employees: LeaveEmployee[];
  initialEmployeeId?: string;
  onCreated: (result: LeaveRequestDetailData) => void;
  onCancel?: () => void;
}) {
  return (
    <LeaveRequestForm
      mode="management"
      employees={employees}
      {...(initialEmployeeId !== undefined ? { initialEmployeeId } : {})}
      onCreated={onCreated}
      {...(onCancel ? { onCancel } : {})}
    />
  );
}

export type LeaveEmployeeDirectory = LeaveEmployeeListData['employees'];
