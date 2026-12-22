import {
  employeeCompensationCreateInputSchema,
  employeeCompensationEndInputSchema,
  toValidationIssues,
  type EmployeeCompensation,
  type SalaryStructure,
} from '@peoplecore/shared';
import { useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../auth/auth-context';
import { FormAlert } from '../../components/auth/form-alert';
import { TextField } from '../../components/auth/field';
import { Icon } from '../../components/icons';
import { PayrollPageHeader } from '../../components/payroll/payroll-page-header';
import { Badge } from '../../components/ui/badge';
import { Button, buttonClassName } from '../../components/ui/button';
import { ConfirmDialog } from '../../components/ui/confirm-dialog';
import { EmptyState } from '../../components/ui/empty-state';
import { ErrorPanel } from '../../components/ui/error-panel';
import { LoadingPanel } from '../../components/ui/loading-panel';
import { SelectField } from '../../components/ui/select-field';
import { useToast } from '../../components/ui/toast';
import { ApiRequestError } from '../../lib/api';
import { describeApiError } from '../../lib/api-errors';
import { fieldErrorsFromIssues } from '../../lib/auth-form';
import { todayIsoDate } from '../../lib/people';
import {
  calculationTypeLabel,
  componentTypeLabel,
  employeeFullName,
  formatDecimal,
  formatMoney,
  percentageBaseLabel,
} from '../../lib/payroll';
import {
  createEmployeeCompensation,
  endEmployeeCompensation,
  fetchCompensationEmployees,
  fetchEmployeeCompensations,
  fetchPayrollPolicy,
  fetchSalaryStructure,
  fetchSalaryStructures,
} from '../../lib/payroll-api';
import { useAsyncData } from '../../lib/use-async-data';

interface AssignFormState {
  employeeId: string;
  salaryStructureId: string;
  monthlySalary: string;
  effectiveFrom: string;
  effectiveTo: string;
  changeReason: string;
  notes: string;
}

function emptyAssignForm(): AssignFormState {
  return {
    employeeId: '',
    salaryStructureId: '',
    monthlySalary: '',
    effectiveFrom: todayIsoDate(),
    effectiveTo: '',
    changeReason: '',
    notes: '',
  };
}

export function CompensationsPage() {
  const { activeMembership, hasPermission } = useAuth();
  const { notify } = useToast();
  const organizationId = activeMembership?.organization.id ?? 'none';
  const canManage = hasPermission('employee_compensation.manage');

  const [showEnded, setShowEnded] = useState(true);
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState<AssignFormState>(() => emptyAssignForm());
  const [formMode, setFormMode] = useState<'assign' | 'revise'>('assign');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [pendingEnd, setPendingEnd] = useState<EmployeeCompensation | null>(null);
  const [endDate, setEndDate] = useState('');
  const [endError, setEndError] = useState<string | null>(null);
  const [ending, setEnding] = useState(false);

  const listResource = useAsyncData(
    `employee-compensations:${organizationId}:${showEnded ? 'all' : 'open'}`,
    (signal) => fetchEmployeeCompensations({ includeEnded: showEnded }, signal),
  );
  const employeesResource = useAsyncData(`compensation-employees:${organizationId}`, (signal) =>
    fetchCompensationEmployees(signal),
  );
  const structuresResource = useAsyncData(`compensation-structures:${organizationId}`, (signal) =>
    fetchSalaryStructures(signal),
  );
  const policyResource = useAsyncData(`compensation-policy:${organizationId}`, (signal) =>
    fetchPayrollPolicy(signal),
  );

  const compensations = useMemo(
    () => (listResource.status === 'ready' ? listResource.data.compensations : []),
    [listResource.status, listResource.data],
  );
  const employees = employeesResource.status === 'ready' ? employeesResource.data.employees : [];
  const structures =
    structuresResource.status === 'ready' ? structuresResource.data.structures : [];
  const precision =
    policyResource.status === 'ready' ? policyResource.data.policy.currencyPrecision : 2;

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase();
    if (!needle) {
      return compensations;
    }
    return compensations.filter((entry) =>
      [
        employeeFullName(entry.employee),
        entry.employee.employeeNumber,
        entry.employee.department.name,
        entry.salaryStructure.name,
        entry.salaryStructure.code,
      ]
        .join(' ')
        .toLowerCase()
        .includes(needle),
    );
  }, [compensations, search]);

  const selected = useMemo(() => {
    if (filtered.length === 0) {
      return null;
    }
    return filtered.find((entry) => entry.id === selectedId) ?? filtered[0] ?? null;
  }, [filtered, selectedId]);

  const selectedStructureId = selected?.salaryStructure.id ?? null;
  const structureResource = useAsyncData(
    `compensation-structure-detail:${organizationId}:${selectedStructureId ?? 'none'}`,
    (signal) =>
      selectedStructureId
        ? fetchSalaryStructure(selectedStructureId, signal)
        : Promise.resolve(null),
  );

  const selectedEmployeeId = selected?.employee.id ?? null;
  const employeeHistoryResource = useAsyncData(
    `compensation-history:${organizationId}:${selectedEmployeeId ?? 'none'}`,
    (signal) =>
      selectedEmployeeId
        ? fetchEmployeeCompensations({ employeeId: selectedEmployeeId, includeEnded: true }, signal)
        : Promise.resolve(null),
  );

  const openAssign = (target?: EmployeeCompensation) => {
    setFieldErrors({});
    setFormError(null);
    if (target) {
      setFormMode('revise');
      setForm({
        employeeId: target.employee.id,
        salaryStructureId: target.salaryStructure.id,
        monthlySalary: String(target.monthlySalary),
        effectiveFrom: todayIsoDate(),
        effectiveTo: '',
        changeReason: '',
        notes: '',
      });
    } else {
      setFormMode('assign');
      setForm({ ...emptyAssignForm(), effectiveFrom: todayIsoDate() });
    }
    setFormOpen(true);
  };

  const activeStructures = structures.filter((structure) => structure.isActive);

  const employeeLocked = formMode === 'revise';

  const submitForm = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving) {
      return;
    }
    setFieldErrors({});
    setFormError(null);

    const parsed = employeeCompensationCreateInputSchema.safeParse({
      employeeId: form.employeeId,
      salaryStructureId: form.salaryStructureId,
      monthlySalary: form.monthlySalary.trim() === '' ? Number.NaN : Number(form.monthlySalary),
      effectiveFrom: form.effectiveFrom,
      effectiveTo: form.effectiveTo.trim() === '' ? null : form.effectiveTo,
      changeReason: form.changeReason.trim() === '' ? undefined : form.changeReason.trim(),
      notes: form.notes.trim() === '' ? null : form.notes.trim(),
    });

    if (!parsed.success) {
      setFieldErrors(fieldErrorsFromIssues(toValidationIssues(parsed.error)));
      setFormError(
        parsed.error.issues[0]?.message ?? 'Check the highlighted fields before saving.',
      );
      return;
    }

    setSaving(true);
    try {
      const result = await createEmployeeCompensation(parsed.data);
      notify({
        tone: 'success',
        title: `Compensation assigned · revision ${result.compensation.revisionNumber}`,
        description: `${employeeFullName(result.compensation.employee)} · ${formatMoney(
          result.compensation.monthlySalary,
          result.compensation.currency,
          precision,
        )} monthly from ${result.compensation.effectiveFrom}`,
      });
      setSelectedId(result.compensation.id);
      setFormOpen(false);
      listResource.reload();
      if (selectedEmployeeId === result.compensation.employee.id) {
        employeeHistoryResource.reload();
      }
    } catch (error) {
      if (error instanceof ApiRequestError) {
        if (error.issues.length > 0) {
          setFieldErrors(fieldErrorsFromIssues(error.issues));
        } else if (error.code === 'EMPLOYEE_COMPENSATION_OVERLAP') {
          setFieldErrors({ effectiveFrom: error.message });
        } else if (error.code === 'SALARY_STRUCTURE_NOT_EFFECTIVE') {
          setFieldErrors({ effectiveFrom: error.message });
        } else if (error.code === 'EMPLOYEE_COMPENSATION_OUTSIDE_EMPLOYMENT') {
          setFieldErrors({ effectiveFrom: error.message });
        }
      }
      setFormError(describeApiError(error, 'The compensation record could not be saved.'));
    } finally {
      setSaving(false);
    }
  };

  const startEnd = (compensation: EmployeeCompensation) => {
    setPendingEnd(compensation);
    setEndDate(
      compensation.effectiveTo ??
        (compensation.effectiveFrom > todayIsoDate() ? compensation.effectiveFrom : todayIsoDate()),
    );
    setEndError(null);
  };

  const confirmEnd = async () => {
    if (!pendingEnd || ending) {
      return;
    }
    setEndError(null);
    const parsed = employeeCompensationEndInputSchema.safeParse({ effectiveTo: endDate });
    if (!parsed.success) {
      setEndError(
        parsed.error.issues[0]?.message ?? 'Choose a valid effective end date before confirming.',
      );
      return;
    }
    setEnding(true);
    try {
      await endEmployeeCompensation(pendingEnd.id, parsed.data);
      notify({
        tone: 'success',
        title: 'Compensation ended',
        description: `${employeeFullName(pendingEnd.employee)} compensation ends ${parsed.data.effectiveTo}.`,
      });
      setPendingEnd(null);
      listResource.reload();
      employeeHistoryResource.reload();
    } catch (error) {
      setEndError(describeApiError(error, 'The compensation could not be ended.'));
    } finally {
      setEnding(false);
    }
  };

  const structureDetail = structureResource.status === 'ready' ? structureResource.data : null;
  const history =
    employeeHistoryResource.status === 'ready'
      ? (employeeHistoryResource.data?.compensations ?? [])
      : [];
  const structure =
    structureDetail?.structure ??
    (selected
      ? (structures.find((entry) => entry.id === selected.salaryStructure.id) ?? null)
      : null);

  return (
    <div className="space-y-6">
      <PayrollPageHeader
        eyebrow="Payroll configuration"
        title="Employee compensation"
        description="Assign effective-dated monthly compensation against active salary structures. Revisions automatically close the previous open assignment the day before the new one starts while keeping full history."
        meta={
          <>
            <Badge tone="outline">{compensations.length} records</Badge>
            {!canManage ? <Badge tone="neutral">Read only</Badge> : null}
          </>
        }
        actions={
          canManage ? (
            <Button size="sm" onClick={() => openAssign()}>
              <Icon name="plus" className="h-3.5 w-3.5" />
              Assign compensation
            </Button>
          ) : undefined
        }
      />

      {!canManage ? (
        <p className="border border-ink-900/15 bg-bone-200/40 px-4 py-3 text-[10px] leading-5 text-ink-600">
          Your role can view employee compensation but not modify it. Assigning, revising, or ending
          compensation requires{' '}
          <span className="font-mono text-[9px]">employee_compensation.manage</span>.
        </p>
      ) : null}

      {formOpen && canManage ? (
        <form
          className="space-y-5 border border-ink-900/15 bg-bone-50/70 p-6 sm:p-7"
          onSubmit={(event) => void submitForm(event)}
          noValidate
        >
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-ink-900/10 pb-4">
            <div>
              <p className="font-mono text-[8px] uppercase tracking-[0.22em] text-clay-600">
                {formMode === 'revise'
                  ? 'New compensation revision'
                  : 'New compensation assignment'}
              </p>
              <h3 className="mt-1.5 font-display text-[26px] leading-tight tracking-[-0.025em] text-ink-950">
                {formMode === 'revise'
                  ? 'Revise salary or structure'
                  : 'Assign monthly compensation'}
              </h3>
              <p className="mt-1.5 max-w-2xl text-[10px] leading-5 text-ink-500">
                Effective dates cannot overlap existing revisions. A new revision starting after the
                current open assignment closes that assignment automatically the day before.
                Starting salary must fall on or after the employee joining date and within both the
                employment and salary structure effective ranges.
              </p>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setFormOpen(false);
                setFormError(null);
                setFieldErrors({});
              }}
            >
              Close
            </Button>
          </div>

          {formError ? <FormAlert message={formError} /> : null}

          <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
            <SelectField
              id="compensation-employee"
              label="Employee"
              value={form.employeeId}
              disabled={employeeLocked || saving}
              onChange={(event) => {
                const employeeId = event.target.value;
                setForm((current) => {
                  const employee = employees.find((entry) => entry.id === employeeId);
                  return {
                    ...current,
                    employeeId,
                    effectiveFrom:
                      employee && current.effectiveFrom < employee.joiningDate
                        ? employee.joiningDate
                        : current.effectiveFrom,
                  };
                });
              }}
              error={fieldErrors.employeeId}
              hint={
                employeeLocked
                  ? 'The employee is fixed while creating a revision for this person.'
                  : 'Only active, non-terminated employees are listed.'
              }
            >
              <option value="">Select an employee</option>
              {employees.map((employee) => (
                <option key={employee.id} value={employee.id}>
                  {employeeFullName(employee)} · {employee.employeeNumber} ·{' '}
                  {employee.department.name}
                </option>
              ))}
            </SelectField>

            <SelectField
              id="compensation-structure"
              label="Salary structure"
              value={form.salaryStructureId}
              disabled={saving}
              onChange={(event) =>
                setForm((current) => ({ ...current, salaryStructureId: event.target.value }))
              }
              error={fieldErrors.salaryStructureId}
              hint="Only active structures are selectable; effective dates must fit the structure range."
            >
              <option value="">Select a salary structure</option>
              {activeStructures.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.name} ({entry.code}) · effective {entry.effectiveFrom}
                  {entry.effectiveTo ? ` → ${entry.effectiveTo}` : ' onward'}
                </option>
              ))}
            </SelectField>

            <TextField
              id="compensation-monthly-salary"
              label="Monthly salary"
              type="number"
              min={0}
              step="0.0001"
              value={form.monthlySalary}
              disabled={saving}
              onChange={(event) =>
                setForm((current) => ({ ...current, monthlySalary: event.target.value }))
              }
              error={fieldErrors.monthlySalary}
              hint={`Stored in ${policyResource.status === 'ready' ? policyResource.data.policy.currency : 'the organization payroll currency'}, up to four decimal places.`}
              required
            />

            <TextField
              id="compensation-effective-from"
              label="Effective from"
              type="date"
              value={form.effectiveFrom}
              disabled={saving}
              onChange={(event) =>
                setForm((current) => ({ ...current, effectiveFrom: event.target.value }))
              }
              error={fieldErrors.effectiveFrom}
              required
            />

            <TextField
              id="compensation-effective-to"
              label="Effective to (optional)"
              type="date"
              min={form.effectiveFrom || undefined}
              value={form.effectiveTo}
              disabled={saving}
              onChange={(event) =>
                setForm((current) => ({ ...current, effectiveTo: event.target.value }))
              }
              error={fieldErrors.effectiveTo}
              hint="Leave empty for open-ended compensation until revised or ended."
            />

            <TextField
              id="compensation-reason"
              label="Revision reason (optional)"
              value={form.changeReason}
              maxLength={500}
              disabled={saving}
              onChange={(event) =>
                setForm((current) => ({ ...current, changeReason: event.target.value }))
              }
              error={fieldErrors.changeReason}
              hint="E.g. annual revision, role change, or structure migration."
            />
          </div>

          <div>
            <TextField
              id="compensation-notes"
              label="Notes (optional)"
              value={form.notes}
              maxLength={1000}
              disabled={saving}
              onChange={(event) =>
                setForm((current) => ({ ...current, notes: event.target.value }))
              }
              error={fieldErrors.notes}
            />
          </div>

          <div className="flex flex-wrap items-center gap-3 border-t border-ink-900/10 pt-5">
            <Button type="submit" disabled={saving}>
              {saving ? 'Saving…' : formMode === 'revise' ? 'Save revision' : 'Assign compensation'}
            </Button>
            <Button
              type="button"
              variant="ghost"
              disabled={saving}
              onClick={() => {
                setFormOpen(false);
                setFormError(null);
                setFieldErrors({});
              }}
            >
              Cancel
            </Button>
            {formMode === 'revise' ? (
              <p className="text-[10px] leading-5 text-ink-500">
                Previous revisions are preserved; final payroll runs use the revision effective in
                each period.
              </p>
            ) : null}
          </div>
        </form>
      ) : null}

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.35fr)_minmax(300px,0.65fr)]">
        <section className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3 border border-ink-900/15 bg-bone-200/35 p-4">
            <div className="min-w-[200px] flex-1">
              <label
                htmlFor="compensation-search"
                className="font-mono text-[8px] uppercase tracking-[0.16em] text-ink-500"
              >
                Search compensation
              </label>
              <input
                id="compensation-search"
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Employee, department, structure…"
                className="mt-2 h-10 w-full border border-ink-900/20 bg-bone-50 px-3 text-[11px] text-ink-900 placeholder:text-ink-400 focus:border-ink-900"
              />
            </div>
            <label className="flex cursor-pointer items-center gap-2 pb-2.5 text-[10px] font-semibold text-ink-700">
              <input
                type="checkbox"
                checked={showEnded}
                onChange={(event) => setShowEnded(event.target.checked)}
                className="h-4 w-4 accent-clay-600"
              />
              Include ended revisions
            </label>
          </div>

          {listResource.status === 'loading' ? (
            <LoadingPanel label="Loading employee compensation" />
          ) : null}
          {listResource.status === 'error' ? (
            <ErrorPanel
              title="Employee compensation could not be loaded"
              message={describeApiError(
                listResource.error,
                'Compensation records are unavailable for your role.',
              )}
              onRetry={listResource.reload}
            />
          ) : null}
          {listResource.status === 'ready' ? (
            filtered.length === 0 ? (
              <EmptyState
                icon="briefcase"
                title={compensations.length === 0 ? 'No compensation assigned yet.' : 'No matches.'}
                description={
                  compensations.length === 0
                    ? 'Assign an employee to an active salary structure with a monthly salary and effective date. Compensation is a prerequisite for payroll calculations.'
                    : 'Adjust the search text or include ended revisions to see more records.'
                }
                action={
                  canManage && compensations.length === 0 ? (
                    <Button size="sm" onClick={() => openAssign()}>
                      <Icon name="plus" className="h-3.5 w-3.5" />
                      Assign compensation
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <div className="overflow-x-auto border border-ink-900/15 bg-bone-50/70">
                <table className="w-full min-w-[820px] text-left">
                  <thead className="bg-bone-200/50">
                    <tr className="font-mono text-[8px] uppercase tracking-[0.1em] text-ink-500">
                      <th className="px-4 py-3 font-medium">Employee</th>
                      <th className="px-4 py-3 font-medium">Structure</th>
                      <th className="px-4 py-3 text-right font-medium">Monthly salary</th>
                      <th className="px-4 py-3 font-medium">Effective range</th>
                      <th className="px-4 py-3 font-medium">Rev</th>
                      <th className="px-4 py-3 font-medium">Status</th>
                      <th className="px-4 py-3 text-right font-medium">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-ink-900/10">
                    {filtered.map((entry) => {
                      const isSelected = selected?.id === entry.id;
                      const isOpen = entry.effectiveTo === null;
                      return (
                        <tr
                          key={entry.id}
                          className={isSelected ? 'bg-clay-500/[0.05]' : undefined}
                        >
                          <td className="px-4 py-3">
                            <button
                              type="button"
                              onClick={() => setSelectedId(entry.id)}
                              className="text-left"
                            >
                              <span className="block text-[11px] font-semibold text-ink-900 hover:text-clay-600">
                                {employeeFullName(entry.employee)}
                              </span>
                              <span className="mt-0.5 block font-mono text-[8px] uppercase tracking-[0.08em] text-ink-400">
                                {entry.employee.employeeNumber} · {entry.employee.department.name}
                              </span>
                            </button>
                          </td>
                          <td className="px-4 py-3">
                            <span className="block text-[10px] font-semibold text-ink-800">
                              {entry.salaryStructure.name}
                            </span>
                            <span className="mt-0.5 block font-mono text-[8px] uppercase tracking-[0.08em] text-ink-400">
                              {entry.salaryStructure.code}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right font-mono text-[10px] font-semibold text-ink-900">
                            {formatMoney(entry.monthlySalary, entry.currency, precision)}
                          </td>
                          <td className="px-4 py-3 font-mono text-[9px] text-ink-600">
                            {entry.effectiveFrom}
                            <span className="text-ink-400"> → </span>
                            {entry.effectiveTo ?? 'open'}
                          </td>
                          <td className="px-4 py-3 font-mono text-[10px] text-ink-600">
                            v{entry.revisionNumber}
                          </td>
                          <td className="px-4 py-3">
                            {isOpen ? (
                              <Badge tone="sage">Open</Badge>
                            ) : (
                              <Badge tone="neutral">Ended</Badge>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex flex-wrap justify-end gap-1.5">
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => setSelectedId(entry.id)}
                              >
                                Details
                              </Button>
                              {canManage && isOpen ? (
                                <>
                                  <Button
                                    size="sm"
                                    variant="secondary"
                                    onClick={() => openAssign(entry)}
                                  >
                                    Revise
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="secondary"
                                    onClick={() => startEnd(entry)}
                                  >
                                    End
                                  </Button>
                                </>
                              ) : null}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )
          ) : null}
        </section>

        <aside className="space-y-4">
          {selected ? (
            <>
              <section className="border border-ink-900/15 bg-bone-50/70 p-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-mono text-[8px] uppercase tracking-[0.2em] text-clay-600">
                      Selected compensation
                    </p>
                    <h3 className="mt-1.5 font-display text-[24px] leading-tight tracking-[-0.02em] text-ink-950">
                      {employeeFullName(selected.employee)}
                    </h3>
                    <p className="mt-1 font-mono text-[8px] uppercase tracking-[0.1em] text-ink-400">
                      {selected.employee.employeeNumber} · {selected.employee.department.name} ·{' '}
                      {selected.employee.status}
                    </p>
                  </div>
                  <Badge tone={selected.effectiveTo === null ? 'sage' : 'neutral'}>
                    {selected.effectiveTo === null ? 'Open' : 'Ended'}
                  </Badge>
                </div>

                <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-ink-900/10 pt-4 text-[10px]">
                  <div>
                    <dt className="font-mono text-[7px] uppercase tracking-[0.12em] text-ink-400">
                      Monthly salary
                    </dt>
                    <dd className="mt-1 font-mono text-[12px] font-semibold text-ink-950">
                      {formatMoney(selected.monthlySalary, selected.currency, precision)}
                    </dd>
                  </div>
                  <div>
                    <dt className="font-mono text-[7px] uppercase tracking-[0.12em] text-ink-400">
                      Revision
                    </dt>
                    <dd className="mt-1 font-mono text-[12px] font-semibold text-ink-950">
                      v{selected.revisionNumber}
                    </dd>
                  </div>
                  <div>
                    <dt className="font-mono text-[7px] uppercase tracking-[0.12em] text-ink-400">
                      Effective range
                    </dt>
                    <dd className="mt-1 font-mono text-[9px] text-ink-700">
                      {selected.effectiveFrom} → {selected.effectiveTo ?? 'open'}
                    </dd>
                  </div>
                  <div>
                    <dt className="font-mono text-[7px] uppercase tracking-[0.12em] text-ink-400">
                      Structure
                    </dt>
                    <dd className="mt-1 text-[10px] font-semibold text-ink-800">
                      {selected.salaryStructure.name}{' '}
                      <span className="font-mono text-[8px] text-ink-400">
                        ({selected.salaryStructure.code})
                      </span>
                    </dd>
                  </div>
                </dl>

                {selected.changeReason ? (
                  <p className="mt-4 border-t border-ink-900/10 pt-3 text-[10px] leading-5 text-ink-600">
                    <span className="font-semibold text-ink-800">Revision reason:</span>{' '}
                    {selected.changeReason}
                  </p>
                ) : null}

                <div className="mt-4 border-t border-ink-900/10 pt-4">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-mono text-[8px] uppercase tracking-[0.16em] text-ink-500">
                      Structure components
                    </p>
                    <Link
                      to={`/payroll/salary-structures/${selected.salaryStructure.id}`}
                      className="font-mono text-[8px] uppercase tracking-[0.08em] text-clay-600 hover:underline"
                    >
                      Open structure
                    </Link>
                  </div>
                  {structureResource.status === 'loading' ? (
                    <div className="mt-3">
                      <LoadingPanel label="Loading component definitions" />
                    </div>
                  ) : null}
                  {structureResource.status === 'error' ? (
                    <p className="mt-3 text-[10px] leading-5 text-ink-500">
                      {describeApiError(
                        structureResource.error,
                        'Component definitions could not be loaded.',
                      )}
                    </p>
                  ) : null}
                  {structure ? <ComponentBreakdown structure={structure} /> : null}
                  <p className="mt-3 text-[9px] leading-4 text-ink-500">
                    Monthly salary is the fixed basic earning. Percentage components apply to basic
                    salary or gross earnings during payroll calculation; final amounts are rounded
                    and prorated by the run policy, attendance, and approved leave.
                  </p>
                </div>

                {selected.employee.status === 'TERMINATED' ? (
                  <p className="mt-4 border border-brass-500/35 bg-brass-400/[0.07] px-3 py-2.5 text-[9px] leading-4 text-ink-700">
                    This employee is terminated. New compensation cannot be assigned; historical
                    records remain available for payroll and audit purposes.
                  </p>
                ) : null}
              </section>

              <section className="border border-ink-900/15 bg-bone-50/70 p-5">
                <p className="font-mono text-[8px] uppercase tracking-[0.2em] text-clay-600">
                  Revision history
                </p>
                {employeeHistoryResource.status === 'loading' ? (
                  <div className="mt-3">
                    <LoadingPanel label="Loading revision history" />
                  </div>
                ) : null}
                {employeeHistoryResource.status === 'error' ? (
                  <p className="mt-3 text-[10px] leading-5 text-ink-500">
                    {describeApiError(
                      employeeHistoryResource.error,
                      'Revision history could not be loaded.',
                    )}
                  </p>
                ) : null}
                {employeeHistoryResource.status === 'ready' ? (
                  history.length === 0 ? (
                    <p className="mt-3 text-[10px] leading-5 text-ink-500">
                      No revisions recorded for this employee.
                    </p>
                  ) : (
                    <ol className="mt-3 space-y-2.5">
                      {history.map((entry) => (
                        <li
                          key={entry.id}
                          className={`border px-3 py-2.5 text-[10px] ${
                            entry.id === selected.id
                              ? 'border-clay-500/40 bg-clay-500/[0.05]'
                              : 'border-ink-900/10 bg-bone-200/25'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-semibold text-ink-900">
                              v{entry.revisionNumber} · {entry.salaryStructure.code}
                            </span>
                            <span className="font-mono text-[9px] font-semibold text-ink-800">
                              {formatMoney(entry.monthlySalary, entry.currency, precision)}
                            </span>
                          </div>
                          <p className="mt-1 font-mono text-[8px] text-ink-500">
                            {entry.effectiveFrom} → {entry.effectiveTo ?? 'open'}
                          </p>
                          {entry.changeReason ? (
                            <p className="mt-1 text-[9px] leading-4 text-ink-600">
                              {entry.changeReason}
                            </p>
                          ) : null}
                        </li>
                      ))}
                    </ol>
                  )
                ) : null}
              </section>
            </>
          ) : (
            <section className="border border-ink-900/15 bg-bone-200/35 p-6">
              <p className="font-mono text-[8px] uppercase tracking-[0.2em] text-clay-600">
                Compensation details
              </p>
              <p className="mt-3 text-[10px] leading-5 text-ink-600">
                Select a compensation record to review its component breakdown and full revision
                history for that employee.
              </p>
            </section>
          )}
        </aside>
      </div>

      <p className="text-[9px] leading-5 text-ink-500">
        Compensation details are restricted to roles with employee compensation permissions. Payroll
        totals are calculated from effective-dated revisions; corrections after approval require
        explicit audited adjustments or reversals.{' '}
        <Link
          to="/payroll/salary-structures"
          className={buttonClassName({ variant: 'ghost', size: 'sm' })}
        >
          Manage salary structures
        </Link>
      </p>

      <ConfirmDialog
        open={pendingEnd !== null}
        title={`End compensation for ${pendingEnd ? employeeFullName(pendingEnd.employee) : 'employee'}?`}
        description={
          <div className="space-y-3">
            <p>
              Choose the last day this compensation revision stays effective. Payroll runs that
              include this period use the compensation effective on each date. This does not delete
              the record or alter finalized payroll.
            </p>
            {pendingEnd ? (
              <>
                <p className="font-mono text-[9px] text-ink-500">
                  Current range: {pendingEnd.effectiveFrom} → {pendingEnd.effectiveTo ?? 'open'} ·{' '}
                  {formatMoney(pendingEnd.monthlySalary, pendingEnd.currency, precision)}
                </p>
                <div>
                  <label
                    htmlFor="compensation-end-date"
                    className="text-[11px] font-semibold text-ink-800"
                  >
                    Effective end date
                  </label>
                  <input
                    id="compensation-end-date"
                    type="date"
                    min={pendingEnd.effectiveFrom}
                    value={endDate}
                    onChange={(event) => setEndDate(event.target.value)}
                    className="mt-1.5 h-10 w-full border border-ink-900/20 bg-bone-50 px-3 text-[11px] text-ink-900 focus:border-ink-900"
                  />
                </div>
              </>
            ) : null}
          </div>
        }
        confirmLabel="End compensation"
        busy={ending}
        error={endError}
        onConfirm={() => {
          void confirmEnd();
        }}
        onCancel={() => {
          if (!ending) {
            setPendingEnd(null);
            setEndError(null);
          }
        }}
      />
    </div>
  );
}

function ComponentBreakdown({ structure }: { structure: SalaryStructure }) {
  const earnings = structure.components.filter((entry) => entry.type === 'EARNING');
  const deductions = structure.components.filter((entry) => entry.type === 'DEDUCTION');

  return (
    <div className="mt-3 space-y-3">
      <StructureComponentGroup label="Earnings" components={earnings} />
      <StructureComponentGroup label="Deductions" components={deductions} />
    </div>
  );
}

function StructureComponentGroup({
  label,
  components,
}: {
  label: string;
  components: SalaryStructure['components'];
}) {
  return (
    <div>
      <p className="font-mono text-[7px] uppercase tracking-[0.12em] text-ink-400">{label}</p>
      {components.length === 0 ? (
        <p className="mt-1 text-[9px] text-ink-500">None configured.</p>
      ) : (
        <ul className="mt-1.5 space-y-1.5">
          {components.map((component) => (
            <li key={component.id} className="flex items-start justify-between gap-2 text-[10px]">
              <span className="min-w-0">
                <span className="block truncate font-semibold text-ink-800">
                  {component.name}
                  {component.isBasic ? ' · Basic salary' : ''}
                </span>
                <span className="block font-mono text-[8px] uppercase tracking-[0.06em] text-ink-400">
                  {component.code} · {componentTypeLabel(component.type)} ·{' '}
                  {component.isActive ? 'Active' : 'Inactive'}
                </span>
              </span>
              <span className="shrink-0 text-right font-mono text-[9px] text-ink-700">
                {component.calculationType === 'FIXED'
                  ? `Fixed ${formatDecimal(component.amount)}`
                  : `${formatDecimal(component.percentage)}% of ${percentageBaseLabel(
                      component.percentageBase ?? 'BASIC',
                    ).toLowerCase()}`}
                <span className="block text-[8px] text-ink-400">
                  {component.calculationType === 'FIXED'
                    ? component.prorationEligible
                      ? 'Prorates'
                      : 'Full amount'
                    : calculationTypeLabel(component.calculationType)}
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
