import {
  LEAVE_GRANT_METHODS,
  leavePolicyCreateInputSchema,
  leavePolicyUpdateInputSchema,
  toValidationIssues,
  type LeaveGrantMethod,
  type LeavePolicy,
  type LeaveType,
} from '@peoplecore/shared';
import { useState, type FormEvent } from 'react';
import { useAuth } from '../../auth/auth-context';
import { ApiRequestError } from '../../lib/api';
import { describeApiError } from '../../lib/api-errors';
import { todayInTimeZone } from '../../lib/attendance';
import { fieldErrorsFromIssues } from '../../lib/auth-form';
import { createLeavePolicy, updateLeavePolicy } from '../../lib/leave-api';
import { monthName } from '../../lib/leave';
import { TextField } from '../auth/field';
import { FormAlert } from '../auth/form-alert';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { SelectField } from '../ui/select-field';
import { LeaveCheckbox } from './leave-checkbox';

const grantMethodLabels: Record<LeaveGrantMethod, string> = {
  MANUAL: 'Manual entry',
  ANNUAL_GRANT: 'Annual grant',
};

interface LeavePolicyFormPanelProps {
  policy?: LeavePolicy;
  leaveTypes: LeaveType[];
  onSaved: (policy: LeavePolicy) => void;
  onCancel: () => void;
}

export function LeavePolicyFormPanel({
  policy,
  leaveTypes,
  onSaved,
  onCancel,
}: LeavePolicyFormPanelProps) {
  const { activeMembership } = useAuth();
  const timezone = activeMembership?.organization.timezone ?? 'UTC';

  const [leaveTypeId, setLeaveTypeId] = useState(policy?.leaveType.id ?? '');
  const [name, setName] = useState(policy?.name ?? '');
  const [description, setDescription] = useState(policy?.description ?? '');
  const [leaveYearStartMonth, setLeaveYearStartMonth] = useState(
    String(policy?.leaveYearStartMonth ?? 1),
  );
  const [annualEntitlementDays, setAnnualEntitlementDays] = useState(
    String(policy?.annualEntitlementDays ?? 0),
  );
  const [grantMethod, setGrantMethod] = useState<LeaveGrantMethod>(policy?.grantMethod ?? 'MANUAL');
  const [carryForwardAllowed, setCarryForwardAllowed] = useState(
    policy?.carryForwardAllowed ?? false,
  );
  const [maxCarryForwardDays, setMaxCarryForwardDays] = useState(
    String(policy?.maxCarryForwardDays ?? 0),
  );
  const [maxConsecutiveDays, setMaxConsecutiveDays] = useState(
    String(policy?.maxConsecutiveDays ?? 30),
  );
  const [allowNegativeBalance, setAllowNegativeBalance] = useState(
    policy?.allowNegativeBalance ?? false,
  );
  const [requiresCancellationApproval, setRequiresCancellationApproval] = useState(
    policy?.requiresCancellationApproval ?? true,
  );
  const [effectiveFrom, setEffectiveFrom] = useState(
    policy?.effectiveFrom ?? todayInTimeZone(timezone),
  );
  const [effectiveTo, setEffectiveTo] = useState(policy?.effectiveTo ?? '');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const selectableLeaveTypes = policy
    ? leaveTypes.filter((type) => type.id === policy.leaveType.id || type.isActive)
    : leaveTypes.filter((type) => type.isActive);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving) {
      return;
    }

    setFieldErrors({});
    setFormError(null);

    const numericErrors: Record<string, string> = {};
    const numericChecks: Array<[string, string]> = [
      ['annualEntitlementDays', 'annual entitlement days'],
      ['maxCarryForwardDays', 'maximum carry-forward days'],
      ['maxConsecutiveDays', 'maximum consecutive days'],
    ];
    for (const [key, label] of numericChecks) {
      const raw =
        key === 'annualEntitlementDays'
          ? annualEntitlementDays
          : key === 'maxCarryForwardDays'
            ? maxCarryForwardDays
            : maxConsecutiveDays;
      if (raw.trim() === '' || !Number.isFinite(Number(raw))) {
        numericErrors[key] = `Enter ${label} as a number.`;
      }
    }
    if (Object.keys(numericErrors).length > 0) {
      setFieldErrors(numericErrors);
      setFormError('Check the highlighted fields before saving the policy.');
      return;
    }

    const updatePayload = {
      name,
      description: description.trim() === '' ? null : description,
      leaveYearStartMonth: Number(leaveYearStartMonth),
      annualEntitlementDays: Number(annualEntitlementDays),
      grantMethod,
      carryForwardAllowed,
      maxCarryForwardDays: carryForwardAllowed ? Number(maxCarryForwardDays) : 0,
      maxConsecutiveDays: Number(maxConsecutiveDays),
      allowNegativeBalance,
      requiresCancellationApproval,
      effectiveFrom,
      effectiveTo: effectiveTo.trim() === '' ? null : effectiveTo,
    };

    setSaving(true);
    try {
      if (policy) {
        const parsed = leavePolicyUpdateInputSchema.safeParse(updatePayload);
        if (!parsed.success) {
          setFieldErrors(fieldErrorsFromIssues(toValidationIssues(parsed.error)));
          setFormError('Check the highlighted fields before saving the policy.');
          return;
        }
        const result = await updateLeavePolicy(policy.id, parsed.data);
        onSaved(result.policy);
      } else {
        const parsed = leavePolicyCreateInputSchema.safeParse({
          leaveTypeId,
          ...updatePayload,
        });
        if (!parsed.success) {
          setFieldErrors(fieldErrorsFromIssues(toValidationIssues(parsed.error)));
          setFormError('Check the highlighted fields before saving the policy.');
          return;
        }
        const result = await createLeavePolicy(parsed.data);
        onSaved(result.policy);
      }
    } catch (error) {
      if (error instanceof ApiRequestError && error.issues.length > 0) {
        setFieldErrors(fieldErrorsFromIssues(error.issues));
        setFormError('Check the highlighted fields before saving the policy.');
      } else if (error instanceof ApiRequestError && error.code === 'LEAVE_POLICY_NAME_IN_USE') {
        setFieldErrors({ name: error.message });
        setFormError('A policy with this name already exists.');
      } else if (error instanceof ApiRequestError && error.code === 'LEAVE_TYPE_INACTIVE') {
        setFieldErrors({ leaveTypeId: error.message });
        setFormError('Check the highlighted fields before saving the policy.');
      } else {
        setFormError(describeApiError(error, 'The leave policy could not be saved.'));
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="border border-ink-900/20 bg-bone-200/35 p-6 sm:p-7">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-mono text-[8px] uppercase tracking-[0.22em] text-clay-600">
            {policy ? 'Edit leave policy' : 'New leave policy'}
          </p>
          <h3 className="mt-2 font-display text-[26px] leading-tight tracking-[-0.025em] text-ink-950">
            {policy ? policy.name : 'Set entitlement and rules.'}
          </h3>
        </div>
        <Badge tone="outline">{policy ? 'Updating' : 'Draft'}</Badge>
      </div>

      <form className="mt-5 space-y-4" onSubmit={(event) => void handleSubmit(event)} noValidate>
        {formError ? <FormAlert message={formError} /> : null}

        {selectableLeaveTypes.length === 0 ? (
          <FormAlert message="Create and activate a leave type before creating a leave policy." />
        ) : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <SelectField
            id="leave-policy-type"
            label="Leave type"
            value={leaveTypeId}
            onChange={(event) => setLeaveTypeId(event.target.value)}
            disabled={policy !== undefined}
            error={fieldErrors.leaveTypeId}
            hint={
              policy
                ? 'The leave type of an existing policy cannot be changed.'
                : 'Each policy belongs to a single leave type.'
            }
            required
          >
            <option value="">Select a leave type</option>
            {selectableLeaveTypes.map((type) => (
              <option key={type.id} value={type.id}>
                {type.name} ({type.code}){type.isActive ? '' : ' · inactive'}
              </option>
            ))}
          </SelectField>
          <TextField
            id="leave-policy-name"
            label="Policy name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            error={fieldErrors.name}
            hint="Unique per organization"
            placeholder="e.g. Annual leave — standard"
            required
          />
          <div className="sm:col-span-2">
            <label
              htmlFor="leave-policy-description"
              className="text-[11px] font-semibold tracking-[-0.005em] text-ink-800"
            >
              Description
            </label>
            <textarea
              id="leave-policy-description"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              rows={2}
              maxLength={500}
              placeholder="Optional context about who this policy applies to"
              aria-invalid={fieldErrors.description ? true : undefined}
              aria-describedby={
                fieldErrors.description ? 'leave-policy-description-error' : undefined
              }
              className={`mt-2 w-full border bg-bone-50 px-3 py-2.5 text-[12px] text-ink-900 transition-colors placeholder:text-ink-400 hover:border-ink-900/35 focus:border-ink-900 ${
                fieldErrors.description ? 'border-clay-500' : 'border-ink-900/20'
              }`}
            />
            {fieldErrors.description ? (
              <p
                id="leave-policy-description-error"
                role="alert"
                className="mt-1.5 text-[10px] leading-4 text-clay-600"
              >
                {fieldErrors.description}
              </p>
            ) : null}
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <TextField
            id="leave-policy-entitlement"
            label="Annual entitlement (days)"
            type="number"
            step="0.5"
            min="0"
            inputMode="decimal"
            value={annualEntitlementDays}
            onChange={(event) => setAnnualEntitlementDays(event.target.value)}
            error={fieldErrors.annualEntitlementDays}
            hint="Half-day increments"
            required
          />
          <SelectField
            id="leave-policy-year-start"
            label="Leave year starts"
            value={leaveYearStartMonth}
            onChange={(event) => setLeaveYearStartMonth(event.target.value)}
            error={fieldErrors.leaveYearStartMonth}
            required
          >
            {Array.from({ length: 12 }, (_, index) => index + 1).map((month) => (
              <option key={month} value={String(month)}>
                {monthName(month)}
              </option>
            ))}
          </SelectField>
          <SelectField
            id="leave-policy-grant-method"
            label="Grant method"
            value={grantMethod}
            onChange={(event) => setGrantMethod(event.target.value as LeaveGrantMethod)}
            error={fieldErrors.grantMethod}
            hint="Balances are granted manually; no automatic accrual runs"
          >
            {LEAVE_GRANT_METHODS.map((method) => (
              <option key={method} value={method}>
                {grantMethodLabels[method]}
              </option>
            ))}
          </SelectField>
          <TextField
            id="leave-policy-max-consecutive"
            label="Max consecutive days"
            type="number"
            min="1"
            max="366"
            step="1"
            value={maxConsecutiveDays}
            onChange={(event) => setMaxConsecutiveDays(event.target.value)}
            error={fieldErrors.maxConsecutiveDays}
            hint="Applies to a single request"
            required
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            id="leave-policy-effective-from"
            label="Effective from"
            type="date"
            value={effectiveFrom}
            onChange={(event) => setEffectiveFrom(event.target.value)}
            error={fieldErrors.effectiveFrom}
            hint="Assignments and requests must fall within the effective range"
            required
          />
          <TextField
            id="leave-policy-effective-to"
            label="Effective to"
            type="date"
            value={effectiveTo}
            min={effectiveFrom || undefined}
            onChange={(event) => setEffectiveTo(event.target.value)}
            error={fieldErrors.effectiveTo}
            hint="Optional; leave empty for open-ended"
          />
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          <LeaveCheckbox
            id="leave-policy-carry-forward"
            checked={carryForwardAllowed}
            onChange={(checked) => {
              setCarryForwardAllowed(checked);
              if (!checked) {
                setMaxCarryForwardDays('0');
              }
            }}
            label="Carry forward allowed"
            description="Enables manual carry-forward entries up to the configured maximum."
          />
          <div className="border border-ink-900/15 bg-bone-50/70 p-4">
            <TextField
              id="leave-policy-max-carry-forward"
              label="Max carry-forward (days)"
              type="number"
              step="0.5"
              min="0"
              inputMode="decimal"
              value={maxCarryForwardDays}
              disabled={!carryForwardAllowed}
              onChange={(event) => setMaxCarryForwardDays(event.target.value)}
              error={fieldErrors.maxCarryForwardDays}
              hint={carryForwardAllowed ? 'Half-day increments' : 'Enable carry forward first'}
            />
          </div>
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          <LeaveCheckbox
            id="leave-policy-negative-balance"
            checked={allowNegativeBalance}
            onChange={setAllowNegativeBalance}
            label="Allow negative balance"
            description="When enabled, paid leave requests may be submitted and approved beyond the available balance."
          />
          <LeaveCheckbox
            id="leave-policy-cancellation-approval"
            checked={requiresCancellationApproval}
            onChange={setRequiresCancellationApproval}
            label="Require cancellation approval"
            description="Cancelling approved leave creates a pending cancellation request for a reviewer instead of applying immediately."
          />
        </div>

        <div className="flex flex-wrap items-center gap-3 border-t border-ink-900/10 pt-4">
          <Button
            type="submit"
            size="sm"
            disabled={saving || (!policy && selectableLeaveTypes.length === 0)}
          >
            {saving ? 'Saving…' : policy ? 'Save policy' : 'Create policy'}
          </Button>
          <Button type="button" variant="secondary" size="sm" onClick={onCancel} disabled={saving}>
            Cancel
          </Button>
        </div>
      </form>
    </section>
  );
}
