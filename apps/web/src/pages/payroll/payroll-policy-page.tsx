import {
  payrollPolicyUpdateInputSchema,
  toValidationIssues,
  type PayrollPolicy,
} from '@peoplecore/shared';
import { useState, type FormEvent } from 'react';
import { useAuth } from '../../auth/auth-context';
import { FormAlert } from '../../components/auth/form-alert';
import { TextField } from '../../components/auth/field';
import { PayrollPageHeader } from '../../components/payroll/payroll-page-header';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { ErrorPanel } from '../../components/ui/error-panel';
import { LoadingPanel } from '../../components/ui/loading-panel';
import { SelectField } from '../../components/ui/select-field';
import { useToast } from '../../components/ui/toast';
import { ApiRequestError } from '../../lib/api';
import { describeApiError } from '../../lib/api-errors';
import { fieldErrorsFromIssues } from '../../lib/auth-form';
import { fetchPayrollPolicy, updatePayrollPolicy } from '../../lib/payroll-api';
import { useAsyncData } from '../../lib/use-async-data';

export function PayrollPolicyPage() {
  const { activeMembership, hasPermission } = useAuth();
  const organizationId = activeMembership?.organization.id ?? 'none';
  const canManage = hasPermission('payroll.manage');

  const resource = useAsyncData(`payroll-policy:${organizationId}`, (signal) =>
    fetchPayrollPolicy(signal),
  );

  return (
    <div className="space-y-6">
      <PayrollPageHeader
        eyebrow="Payroll configuration"
        title="Policy & settings"
        description="Control the currency, arithmetic precision, rounding, pay basis, and attendance deduction switches used by every new payroll calculation. Finalized runs keep the policy that produced them."
        meta={
          canManage ? <Badge tone="brass">Editable</Badge> : <Badge tone="outline">Read only</Badge>
        }
      />

      {resource.status === 'loading' ? <LoadingPanel label="Loading payroll policy" /> : null}

      {resource.status === 'error' ? (
        <ErrorPanel
          title="Payroll policy could not be loaded"
          message={describeApiError(
            resource.error,
            'Payroll policy settings are unavailable for your role.',
          )}
          onRetry={resource.reload}
        />
      ) : null}

      {resource.status === 'ready' ? (
        <PolicyPanel
          key={`${resource.data.policy.organizationId}:${resource.data.policy.updatedAt}`}
          policy={resource.data.policy}
          canManage={canManage}
          onSaved={resource.reload}
        />
      ) : null}
    </div>
  );
}

function PolicyPanel({
  policy,
  canManage,
  onSaved,
}: {
  policy: PayrollPolicy;
  canManage: boolean;
  onSaved: () => void;
}) {
  const { notify } = useToast();
  const [currency, setCurrency] = useState(policy.currency);
  const [currencyPrecision, setCurrencyPrecision] = useState(String(policy.currencyPrecision));
  const [roundingMode, setRoundingMode] = useState(policy.roundingMode);
  const [frequency, setFrequency] = useState(policy.frequency);
  const [payBasis, setPayBasis] = useState(policy.payBasis);
  const [fixedMonthDays, setFixedMonthDays] = useState(String(policy.fixedMonthDays));
  const [absenceDeductionEnabled, setAbsenceDeductionEnabled] = useState(
    policy.absenceDeductionEnabled,
  );
  const [lateDeductionEnabled, setLateDeductionEnabled] = useState(policy.lateDeductionEnabled);
  const [lateGraceMinutes, setLateGraceMinutes] = useState(String(policy.lateGraceMinutes));
  const [lateOccurrencesPerDay, setLateOccurrencesPerDay] = useState(
    String(policy.lateOccurrencesPerDay),
  );
  const [unpaidLeaveDeductionEnabled, setUnpaidLeaveDeductionEnabled] = useState(
    policy.unpaidLeaveDeductionEnabled,
  );
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const reset = () => {
    setCurrency(policy.currency);
    setCurrencyPrecision(String(policy.currencyPrecision));
    setRoundingMode(policy.roundingMode);
    setFrequency(policy.frequency);
    setPayBasis(policy.payBasis);
    setFixedMonthDays(String(policy.fixedMonthDays));
    setAbsenceDeductionEnabled(policy.absenceDeductionEnabled);
    setLateDeductionEnabled(policy.lateDeductionEnabled);
    setLateGraceMinutes(String(policy.lateGraceMinutes));
    setLateOccurrencesPerDay(String(policy.lateOccurrencesPerDay));
    setUnpaidLeaveDeductionEnabled(policy.unpaidLeaveDeductionEnabled);
    setFieldErrors({});
    setFormError(null);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving) {
      return;
    }
    setFieldErrors({});
    setFormError(null);

    const parsed = payrollPolicyUpdateInputSchema.safeParse({
      currency,
      currencyPrecision: Number(currencyPrecision),
      roundingMode,
      frequency,
      payBasis,
      fixedMonthDays: Number(fixedMonthDays),
      absenceDeductionEnabled,
      lateDeductionEnabled,
      lateGraceMinutes: Number(lateGraceMinutes),
      lateOccurrencesPerDay: Number(lateOccurrencesPerDay),
      unpaidLeaveDeductionEnabled,
    });

    if (!parsed.success) {
      setFieldErrors(fieldErrorsFromIssues(toValidationIssues(parsed.error)));
      setFormError('Check the highlighted policy fields before saving.');
      return;
    }

    setSaving(true);
    try {
      await updatePayrollPolicy(parsed.data);
      notify({
        tone: 'success',
        title: 'Payroll policy saved',
        description: 'New calculations use the updated policy. Finalized runs keep their snapshot.',
      });
      onSaved();
    } catch (error) {
      if (error instanceof ApiRequestError && error.issues.length > 0) {
        setFieldErrors(fieldErrorsFromIssues(error.issues));
      }
      setFormError(describeApiError(error, 'The payroll policy could not be saved.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1.35fr)_minmax(280px,0.65fr)]">
      <form
        className="space-y-5 border border-ink-900/15 bg-bone-50/70 p-6 sm:p-8"
        onSubmit={(event) => void handleSubmit(event)}
        noValidate
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="font-mono text-[8px] uppercase tracking-[0.22em] text-clay-600">
            Payroll policy
          </p>
          <Badge tone="outline">{policy.currency}</Badge>
        </div>

        {formError ? <FormAlert message={formError} /> : null}

        <fieldset disabled={!canManage || saving} className="space-y-5 border-0 p-0">
          <div className="grid gap-5 border-t border-ink-900/10 pt-5 sm:grid-cols-2 xl:grid-cols-3">
            <TextField
              id="payroll-currency"
              label="Currency code"
              value={currency}
              maxLength={3}
              onChange={(event) => setCurrency(event.target.value.toUpperCase())}
              error={fieldErrors.currency}
              hint="Three-letter ISO code, stored on every run and payslip."
              required
            />
            <SelectField
              id="payroll-precision"
              label="Currency precision"
              value={currencyPrecision}
              onChange={(event) => setCurrencyPrecision(event.target.value)}
              error={fieldErrors.currencyPrecision}
              hint="Decimal places used for all stored money."
            >
              {[0, 1, 2, 3, 4].map((value) => (
                <option key={value} value={value}>
                  {value} decimal {value === 1 ? 'place' : 'places'}
                </option>
              ))}
            </SelectField>
            <SelectField
              id="payroll-rounding"
              label="Rounding mode"
              value={roundingMode}
              onChange={(event) => setRoundingMode(event.target.value as typeof roundingMode)}
              error={fieldErrors.roundingMode}
            >
              <option value="HALF_UP">Half up (0.005 → 0.01)</option>
              <option value="HALF_EVEN">Half even (banker&apos;s rounding)</option>
              <option value="FLOOR">Floor (toward zero / down)</option>
              <option value="CEIL">Ceil (away from zero / up)</option>
            </SelectField>
            <SelectField
              id="payroll-frequency"
              label="Default pay frequency"
              value={frequency}
              onChange={(event) => setFrequency(event.target.value as typeof frequency)}
              error={fieldErrors.frequency}
            >
              <option value="MONTHLY">Monthly</option>
              <option value="BIWEEKLY">Biweekly</option>
              <option value="WEEKLY">Weekly</option>
            </SelectField>
            <SelectField
              id="payroll-pay-basis"
              label="Salary proration basis"
              value={payBasis}
              onChange={(event) => setPayBasis(event.target.value as typeof payBasis)}
              error={fieldErrors.payBasis}
              hint="Calendar days uses actual days in the period; fixed uses the configured month days."
            >
              <option value="CALENDAR_DAYS">Calendar days in period</option>
              <option value="FIXED_30_DAYS">Fixed month days</option>
            </SelectField>
            <TextField
              id="payroll-fixed-month-days"
              label="Fixed month days"
              type="number"
              min={1}
              max={31}
              value={fixedMonthDays}
              onChange={(event) => setFixedMonthDays(event.target.value)}
              error={fieldErrors.fixedMonthDays}
              hint="Used only when the pay basis is fixed month days."
              required
            />
          </div>

          <div className="grid gap-3 border-t border-ink-900/10 pt-5 sm:grid-cols-2">
            <label className="flex cursor-pointer items-start gap-3 border border-ink-900/12 bg-bone-200/35 px-4 py-3.5">
              <input
                type="checkbox"
                checked={absenceDeductionEnabled}
                onChange={(event) => setAbsenceDeductionEnabled(event.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0 accent-clay-600"
              />
              <span>
                <span className="block text-[11px] font-semibold text-ink-900">
                  Deduct absent and half-day attendance
                </span>
                <span className="mt-1 block text-[10px] leading-5 text-ink-500">
                  ABSENT reduces one payable day and HALF_DAY reduces half a day. Dates already
                  deducted by unpaid leave are never deducted twice.
                </span>
              </span>
            </label>
            <label className="flex cursor-pointer items-start gap-3 border border-ink-900/12 bg-bone-200/35 px-4 py-3.5">
              <input
                type="checkbox"
                checked={unpaidLeaveDeductionEnabled}
                onChange={(event) => setUnpaidLeaveDeductionEnabled(event.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0 accent-clay-600"
              />
              <span>
                <span className="block text-[11px] font-semibold text-ink-900">
                  Deduct approved unpaid leave
                </span>
                <span className="mt-1 block text-[10px] leading-5 text-ink-500">
                  Approved unpaid leave reduces payable days, while paid leave keeps the day
                  payable.
                </span>
              </span>
            </label>
          </div>

          <div className="border-t border-ink-900/10 pt-5">
            <label className="flex cursor-pointer items-start gap-3 border border-ink-900/12 bg-bone-200/35 px-4 py-3.5">
              <input
                type="checkbox"
                checked={lateDeductionEnabled}
                onChange={(event) => setLateDeductionEnabled(event.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0 accent-clay-600"
              />
              <span>
                <span className="block text-[11px] font-semibold text-ink-900">
                  Deduct late attendance in half-day blocks
                </span>
                <span className="mt-1 block text-[10px] leading-5 text-ink-500">
                  Qualifying late arrivals after the grace period are counted within the period.
                  Each completed block of occurrences reduces half a payable day; occurrences on
                  leave or already-deducted dates are ignored. If the threshold is not reached, no
                  late deduction applies and a calculation warning is recorded.
                </span>
              </span>
            </label>
            <div className="mt-4 grid gap-5 sm:grid-cols-2">
              <TextField
                id="payroll-late-grace"
                label="Late grace minutes"
                type="number"
                min={0}
                max={600}
                value={lateGraceMinutes}
                onChange={(event) => setLateGraceMinutes(event.target.value)}
                error={fieldErrors.lateGraceMinutes}
                required
              />
              <TextField
                id="payroll-late-occurrences"
                label="Qualifying late occurrences per half-day block"
                type="number"
                min={1}
                max={31}
                value={lateOccurrencesPerDay}
                onChange={(event) => setLateOccurrencesPerDay(event.target.value)}
                error={fieldErrors.lateOccurrencesPerDay}
                hint="A block is deducted only when the full count is reached."
                required
              />
            </div>
          </div>
        </fieldset>

        {canManage ? (
          <div className="flex flex-wrap items-center gap-3 border-t border-ink-900/10 pt-5">
            <Button type="submit" disabled={saving}>
              {saving ? 'Saving…' : 'Save policy'}
            </Button>
            <Button type="button" variant="ghost" disabled={saving} onClick={reset}>
              Reset
            </Button>
          </div>
        ) : (
          <p className="border-t border-ink-900/10 pt-4 text-[10px] leading-5 text-ink-600">
            Your role can view policy settings but not change them. Policy updates require the{' '}
            <span className="font-mono text-[9px]">payroll.manage</span> permission.
          </p>
        )}
      </form>

      <aside className="space-y-5">
        <section className="border border-ink-900/15 bg-bone-200/45 p-6">
          <p className="font-mono text-[8px] uppercase tracking-[0.22em] text-clay-600">
            How calculation works
          </p>
          <ul className="mt-4 space-y-3 text-[10px] leading-5 text-ink-700">
            <li className="flex gap-2.5">
              <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-clay-500" />
              Basic salary is the fixed earning marked as basic in the employee&apos;s effective
              salary structure.
            </li>
            <li className="flex gap-2.5">
              <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-clay-500" />
              Percentage earnings are calculated on basic salary; percentage deductions can use
              basic salary or gross earnings.
            </li>
            <li className="flex gap-2.5">
              <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-clay-500" />
              Partial months, salary revisions, unpaid leave, and attendance deductions reduce
              payable days. All arithmetic is performed in fixed-point decimal units and rounded
              once per component line with the configured mode.
            </li>
            <li className="flex gap-2.5">
              <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-clay-500" />
              Net pay is floored at zero when deductions exceed gross earnings, and the calculation
              records a warning for reviewers.
            </li>
          </ul>
        </section>

        <section className="border border-ink-900/15 bg-bone-50/60 p-6">
          <p className="font-mono text-[8px] uppercase tracking-[0.22em] text-clay-600">
            Statutory compliance notice
          </p>
          <p className="mt-3 text-[10px] leading-5 text-ink-600">
            PeopleCore does not hardcode statutory rates, wage ceilings, tax slabs, or filing rules
            for provident fund, professional tax, income tax/TDS, or other obligations. Configure
            components and percentages according to your jurisdiction&apos;s current rules and
            confirm treatment with a qualified payroll or tax professional. This software is not
            statutory, tax, or legal advice.
          </p>
        </section>
      </aside>
    </div>
  );
}
