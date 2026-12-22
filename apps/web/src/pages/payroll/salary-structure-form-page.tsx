import {
  salaryStructureCreateInputSchema,
  salaryStructureUpdateInputSchema,
  toValidationIssues,
  type EmploymentType,
  type PayrollCalculationType,
  type PayrollComponentType,
  type PayrollPercentageBase,
  type SalaryStructure,
  type SalaryStructureComponent,
  type SalaryStructureComponentInput,
} from '@peoplecore/shared';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../../auth/auth-context';
import { FormAlert } from '../../components/auth/form-alert';
import { TextField } from '../../components/auth/field';
import { Icon } from '../../components/icons';
import { PayrollPageHeader } from '../../components/payroll/payroll-page-header';
import { Badge } from '../../components/ui/badge';
import { Button, buttonClassName } from '../../components/ui/button';
import { ErrorPanel } from '../../components/ui/error-panel';
import { LoadingPanel } from '../../components/ui/loading-panel';
import { SelectField } from '../../components/ui/select-field';
import { useToast } from '../../components/ui/toast';
import { ApiRequestError } from '../../lib/api';
import { describeApiError } from '../../lib/api-errors';
import { fieldErrorsFromIssues } from '../../lib/auth-form';
import { calculationTypeLabel, percentageBaseLabel, formatDecimal } from '../../lib/payroll';
import {
  createSalaryStructure,
  fetchSalaryStructure,
  updateSalaryStructure,
} from '../../lib/payroll-api';
import { EMPLOYMENT_TYPE_OPTIONS, employmentTypeLabel, todayIsoDate } from '../../lib/people';
import { useAsyncData } from '../../lib/use-async-data';

interface ComponentDraft {
  key: string;
  name: string;
  code: string;
  type: PayrollComponentType;
  calculationType: PayrollCalculationType;
  amount: string;
  percentage: string;
  percentageBase: PayrollPercentageBase | '';
  isBasic: boolean;
  prorationEligible: boolean;
  appliesToEmploymentTypes: EmploymentType[];
  sequence: string;
  isActive: boolean;
  notes: string;
}

let draftSequence = 0;
function nextDraftKey(): string {
  draftSequence += 1;
  return `component-draft-${draftSequence}`;
}

const ALL_EMPLOYMENT_TYPES: EmploymentType[] = EMPLOYMENT_TYPE_OPTIONS.map(
  (option) => option.value,
);

function draftFromComponent(component: SalaryStructureComponent): ComponentDraft {
  return {
    key: component.id,
    name: component.name,
    code: component.code,
    type: component.type,
    calculationType: component.calculationType,
    amount: String(component.amount),
    percentage: String(component.percentage),
    percentageBase: component.percentageBase ?? '',
    isBasic: component.isBasic,
    prorationEligible: component.prorationEligible,
    appliesToEmploymentTypes: component.appliesToEmploymentTypes,
    sequence: String(component.sequence),
    isActive: component.isActive,
    notes: component.notes ?? '',
  };
}

function newBasicDraft(): ComponentDraft {
  return {
    key: nextDraftKey(),
    name: 'Basic salary',
    code: 'BASIC',
    type: 'EARNING',
    calculationType: 'FIXED',
    amount: '',
    percentage: '0',
    percentageBase: '',
    isBasic: true,
    prorationEligible: true,
    appliesToEmploymentTypes: ALL_EMPLOYMENT_TYPES,
    sequence: '0',
    isActive: true,
    notes: '',
  };
}

function newComponentDraft(sequence: number): ComponentDraft {
  return {
    key: nextDraftKey(),
    name: '',
    code: '',
    type: 'EARNING',
    calculationType: 'FIXED',
    amount: '',
    percentage: '',
    percentageBase: '',
    isBasic: false,
    prorationEligible: true,
    appliesToEmploymentTypes: ALL_EMPLOYMENT_TYPES,
    sequence: String(sequence),
    isActive: true,
    notes: '',
  };
}

function parseDraftNumber(value: string): number {
  return value.trim() === '' ? Number.NaN : Number(value);
}

function toComponentInput(draft: ComponentDraft): SalaryStructureComponentInput {
  return {
    name: draft.name,
    code: draft.code,
    type: draft.type,
    calculationType: draft.calculationType,
    amount: draft.calculationType === 'FIXED' ? parseDraftNumber(draft.amount) : 0,
    percentage: draft.calculationType === 'PERCENTAGE' ? parseDraftNumber(draft.percentage) : 0,
    percentageBase: draft.calculationType === 'PERCENTAGE' ? draft.percentageBase || null : null,
    isBasic: draft.isBasic,
    prorationEligible: draft.prorationEligible,
    appliesToEmploymentTypes: draft.appliesToEmploymentTypes,
    sequence: parseDraftNumber(draft.sequence),
    isActive: draft.isActive,
    notes: draft.notes.trim() === '' ? null : draft.notes,
  };
}

export function SalaryStructureFormPage() {
  const { structureId } = useParams<{ structureId?: string }>();
  const { activeMembership, hasPermission } = useAuth();
  const organizationId = activeMembership?.organization.id ?? 'none';
  const canManage = hasPermission('salary_structures.manage');

  const resource = useAsyncData(
    `salary-structure:${organizationId}:${structureId ?? 'new'}`,
    (signal) => (structureId ? fetchSalaryStructure(structureId, signal) : Promise.resolve(null)),
  );

  if (!structureId) {
    return <StructureForm key="new" structure={null} canManage={canManage} />;
  }

  if (resource.status === 'loading') {
    return <LoadingPanel label="Loading salary structure" />;
  }

  if (resource.status === 'error') {
    return (
      <ErrorPanel
        title="Salary structure could not be loaded"
        message={describeApiError(resource.error, 'The salary structure is unavailable.')}
        onRetry={resource.reload}
      />
    );
  }

  const structure = resource.status === 'ready' ? (resource.data?.structure ?? null) : null;
  if (!structure) {
    return <LoadingPanel label="Loading salary structure" />;
  }

  return (
    <StructureForm
      key={`${structure.id}:${structure.updatedAt}`}
      structure={structure}
      canManage={canManage}
    />
  );
}

function StructureForm({
  structure,
  canManage,
}: {
  structure: SalaryStructure | null;
  canManage: boolean;
}) {
  const navigate = useNavigate();
  const { notify } = useToast();
  const isEditing = structure !== null;
  const componentsLocked = structure !== null && structure.compensationCount > 0;
  const readOnly = !canManage;

  const [name, setName] = useState(structure?.name ?? '');
  const [code, setCode] = useState(structure?.code ?? '');
  const [description, setDescription] = useState(structure?.description ?? '');
  const [effectiveFrom, setEffectiveFrom] = useState(structure?.effectiveFrom ?? todayIsoDate());
  const [effectiveTo, setEffectiveTo] = useState(structure?.effectiveTo ?? '');
  const [components, setComponents] = useState<ComponentDraft[]>(() =>
    structure ? structure.components.map(draftFromComponent) : [newBasicDraft()],
  );

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [componentErrors, setComponentErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const updateComponent = (index: number, patch: Partial<ComponentDraft>) => {
    setComponents((current) =>
      current.map((entry, entryIndex) => (entryIndex === index ? { ...entry, ...patch } : entry)),
    );
  };

  const handleBasicToggle = (index: number, checked: boolean) => {
    setComponents((current) =>
      current.map((entry, entryIndex) => {
        if (entryIndex === index) {
          if (checked) {
            return {
              ...entry,
              isBasic: true,
              type: 'EARNING',
              calculationType: 'FIXED',
              percentageBase: '',
            };
          }
          return { ...entry, isBasic: false };
        }
        return checked ? { ...entry, isBasic: false } : entry;
      }),
    );
  };

  const handleTypeChange = (index: number, type: PayrollComponentType) => {
    const entry = components[index];
    if (!entry) {
      return;
    }
    const nextBase: PayrollPercentageBase | '' =
      type === 'EARNING' && entry.percentageBase === 'GROSS_EARNINGS'
        ? 'BASIC'
        : entry.percentageBase;
    updateComponent(index, {
      type,
      isBasic: type === 'EARNING' ? entry.isBasic : false,
      percentageBase: nextBase,
    });
  };

  const handleCalculationTypeChange = (index: number, calculationType: PayrollCalculationType) => {
    const entry = components[index];
    if (!entry) {
      return;
    }
    updateComponent(index, {
      calculationType,
      isBasic: calculationType === 'FIXED' ? entry.isBasic : false,
      percentageBase: calculationType === 'PERCENTAGE' ? entry.percentageBase || 'BASIC' : '',
    });
  };

  const handlePercentageBaseChange = (index: number, base: PayrollPercentageBase | '') => {
    updateComponent(index, { percentageBase: base });
  };

  const toggleEmploymentType = (index: number, type: EmploymentType, checked: boolean) => {
    const entry = components[index];
    if (!entry) {
      return;
    }
    const next = checked
      ? entry.appliesToEmploymentTypes.includes(type)
        ? entry.appliesToEmploymentTypes
        : [...entry.appliesToEmploymentTypes, type]
      : entry.appliesToEmploymentTypes.filter((value) => value !== type);
    updateComponent(index, { appliesToEmploymentTypes: next });
  };

  const addComponent = () => {
    const nextSequence =
      components.reduce((max, entry) => {
        const parsed = Number(entry.sequence);
        return Number.isFinite(parsed) ? Math.max(max, parsed) : max;
      }, -1) + 1;
    setComponents((current) => [...current, newComponentDraft(nextSequence)]);
  };

  const removeComponent = (index: number) => {
    setComponents((current) =>
      current.length <= 1 ? current : current.filter((_, entryIndex) => entryIndex !== index),
    );
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving || readOnly) {
      return;
    }
    setFieldErrors({});
    setComponentErrors({});
    setFormError(null);

    const builtComponents = componentsLocked
      ? undefined
      : components.map((draft) => toComponentInput(draft));

    if (isEditing && structure) {
      const payload = {
        name,
        description: description.trim() === '' ? null : description,
        effectiveFrom,
        effectiveTo: effectiveTo.trim() === '' ? null : effectiveTo,
        ...(builtComponents ? { components: builtComponents } : {}),
      };
      const parsed = salaryStructureUpdateInputSchema.safeParse(payload);
      if (!parsed.success) {
        collectIssues(
          parsed.error.issues.map((issue) => ({
            path: issue.path,
            message: issue.message,
          })),
          setFieldErrors,
          setComponentErrors,
        );
        setFormError(
          parsed.error.issues[0]?.message ?? 'Check the highlighted fields before saving.',
        );
        return;
      }
      setSaving(true);
      try {
        const result = await updateSalaryStructure(structure.id, parsed.data);
        notify({
          tone: 'success',
          title: 'Salary structure updated',
          description: `${result.structure.name} · ${result.structure.code}`,
        });
        void navigate('/payroll/salary-structures');
      } catch (error) {
        handleApiError(error, setFieldErrors, setComponentErrors, setFormError);
      } finally {
        setSaving(false);
      }
      return;
    }

    const payload = {
      name,
      code,
      description: description.trim() === '' ? null : description,
      effectiveFrom,
      effectiveTo: effectiveTo.trim() === '' ? null : effectiveTo,
      components: builtComponents ?? [],
    };
    const parsed = salaryStructureCreateInputSchema.safeParse(payload);
    if (!parsed.success) {
      collectIssues(toValidationIssues(parsed.error), setFieldErrors, setComponentErrors);
      setFormError(
        parsed.error.issues[0]?.message ?? 'Check the highlighted fields before saving.',
      );
      return;
    }
    setSaving(true);
    try {
      const result = await createSalaryStructure(parsed.data);
      notify({
        tone: 'success',
        title: 'Salary structure created',
        description: `${result.structure.name} · ${result.structure.code}`,
      });
      void navigate(`/payroll/salary-structures/${result.structure.id}`);
    } catch (error) {
      handleApiError(error, setFieldErrors, setComponentErrors, setFormError);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <PayrollPageHeader
        eyebrow={isEditing ? 'Salary structure' : 'New salary structure'}
        title={
          isEditing
            ? readOnly
              ? structure.name
              : `Edit ${structure.name}`
            : 'Create a salary structure'
        }
        description="Configure effective-dated earnings and deductions. Exactly one fixed earning must be marked as basic; percentage components calculate from the selected base using fixed-point arithmetic."
        backTo="/payroll/salary-structures"
        backLabel="Salary structures"
        meta={
          <>
            {structure?.isActive ? <Badge tone="sage">Active</Badge> : null}
            {structure && !structure.isActive ? <Badge tone="danger">Inactive</Badge> : null}
            {readOnly ? <Badge tone="outline">Read only</Badge> : null}
          </>
        }
        actions={
          readOnly ? (
            <Link
              to="/payroll/salary-structures"
              className={buttonClassName({ variant: 'secondary', size: 'sm' })}
            >
              Back to directory
            </Link>
          ) : undefined
        }
      />

      <form className="space-y-6" onSubmit={(event) => void handleSubmit(event)} noValidate>
        {formError ? <FormAlert message={formError} /> : null}

        <fieldset disabled={readOnly || saving} className="space-y-6 border-0 p-0">
          <section className="border border-ink-900/15 bg-bone-50/70 p-6 sm:p-7">
            <p className="font-mono text-[8px] uppercase tracking-[0.22em] text-clay-600">
              Structure identity & effective dates
            </p>
            <div className="mt-5 grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
              <TextField
                id="structure-name"
                label="Structure name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                error={fieldErrors.name}
                hint="Shown on compensation records and calculation snapshots."
                required
              />
              <TextField
                id="structure-code"
                label="Structure code"
                value={code}
                onChange={(event) => setCode(event.target.value.toUpperCase())}
                error={fieldErrors.code}
                hint={
                  isEditing
                    ? 'Codes are immutable after creation.'
                    : 'Unique short code, e.g. STD-2026.'
                }
                disabled={isEditing}
                required
              />
              <TextField
                id="structure-effective-from"
                label="Effective from"
                type="date"
                value={effectiveFrom}
                onChange={(event) => setEffectiveFrom(event.target.value)}
                error={fieldErrors.effectiveFrom}
                required
              />
              <TextField
                id="structure-effective-to"
                label="Effective to (optional)"
                type="date"
                value={effectiveTo}
                min={effectiveFrom || undefined}
                onChange={(event) => setEffectiveTo(event.target.value)}
                error={fieldErrors.effectiveTo}
                hint="Leave empty for an open-ended structure."
              />
            </div>
            <div className="mt-5">
              <TextField
                id="structure-description"
                label="Description (optional)"
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                error={fieldErrors.description}
                hint="Explain who this structure applies to or what changed in this version."
              />
            </div>
          </section>

          <section className="space-y-4">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="font-mono text-[8px] uppercase tracking-[0.22em] text-clay-600">
                  Component editor
                </p>
                <h3 className="mt-1.5 font-display text-[26px] leading-tight tracking-[-0.025em] text-ink-950">
                  Earnings & deductions
                </h3>
                <p className="mt-1.5 max-w-2xl text-[10px] leading-5 text-ink-500">
                  Fixed components use an amount in the organization currency; percentage components
                  use a 0–100 rate on basic salary or gross earnings. Static values are configured
                  by the organization — no statutory rates or slabs are embedded.
                </p>
              </div>
              {!readOnly && !componentsLocked ? (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={addComponent}
                  disabled={components.length >= 40}
                >
                  <Icon name="plus" className="h-3.5 w-3.5" />
                  Add component
                </Button>
              ) : null}
            </div>

            {fieldErrors.components ? (
              <p role="alert" className="text-[10px] leading-5 text-clay-600">
                {fieldErrors.components}
              </p>
            ) : null}

            {componentsLocked ? (
              <div className="space-y-3">
                <p className="border border-brass-500/35 bg-brass-400/[0.07] px-4 py-3 text-[10px] leading-5 text-ink-700">
                  Components are locked because compensation records already reference this
                  structure. Historical calculations depend on the exact component definitions, so
                  create a new salary structure version for future assignments. Name, description,
                  and effective dates can still be maintained below.
                </p>
                <div className="overflow-x-auto border border-ink-900/15 bg-bone-50/70">
                  <table className="w-full min-w-[760px] text-left">
                    <thead className="bg-bone-200/50">
                      <tr className="font-mono text-[8px] uppercase tracking-[0.1em] text-ink-500">
                        <th className="px-4 py-3 font-medium">Component</th>
                        <th className="px-4 py-3 font-medium">Type</th>
                        <th className="px-4 py-3 font-medium">Method</th>
                        <th className="px-4 py-3 text-right font-medium">Amount / rate</th>
                        <th className="px-4 py-3 font-medium">Applies to</th>
                        <th className="px-4 py-3 font-medium">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-ink-900/10">
                      {structure.components.map((component) => (
                        <tr key={component.id}>
                          <td className="px-4 py-3">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-[10px] font-semibold text-ink-900">
                                {component.name}
                              </span>
                              <span className="font-mono text-[8px] text-ink-400">
                                {component.code}
                              </span>
                              {component.isBasic ? <Badge tone="outline">Basic</Badge> : null}
                              {component.prorationEligible ? (
                                <Badge tone="brass">Prorates</Badge>
                              ) : null}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-[10px] text-ink-600">
                            {component.type === 'EARNING' ? 'Earning' : 'Deduction'}
                          </td>
                          <td className="px-4 py-3 text-[10px] text-ink-600">
                            {calculationTypeLabel(component.calculationType)}
                          </td>
                          <td className="px-4 py-3 text-right font-mono text-[10px] text-ink-800">
                            {component.calculationType === 'PERCENTAGE'
                              ? `${formatDecimal(component.percentage)}% of ${percentageBaseLabel(
                                  component.percentageBase ?? 'BASIC',
                                )}`
                              : formatDecimal(component.amount)}
                          </td>
                          <td className="px-4 py-3 text-[9px] text-ink-500">
                            {component.appliesToEmploymentTypes
                              .map((entry) => employmentTypeLabel(entry))
                              .join(' · ')}
                          </td>
                          <td className="px-4 py-3">
                            {component.isActive ? (
                              <Badge tone="sage">Active</Badge>
                            ) : (
                              <Badge tone="neutral">Inactive</Badge>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : (
              <ol className="space-y-4">
                {components.map((draft, index) => {
                  const errorFor = (field: string) => componentErrors[`${index}.${field}`];
                  return (
                    <li
                      key={draft.key}
                      className="border border-ink-900/15 bg-bone-50/70 p-5 sm:p-6"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ink-900/10 pb-4">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="grid h-6 w-6 place-items-center border border-ink-900/15 bg-bone-200/50 font-mono text-[9px] text-ink-600">
                            {index + 1}
                          </span>
                          <p className="text-[11px] font-semibold text-ink-900">
                            {draft.name.trim() || 'Untitled component'}
                          </p>
                          {draft.isBasic ? <Badge tone="brass">Basic earning</Badge> : null}
                          {draft.type === 'EARNING' ? (
                            <Badge tone="sage">Earning</Badge>
                          ) : (
                            <Badge tone="clay">Deduction</Badge>
                          )}
                          {!draft.isActive ? <Badge tone="neutral">Inactive</Badge> : null}
                        </div>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled={components.length <= 1}
                          onClick={() => removeComponent(index)}
                          className="text-clay-700 hover:bg-clay-500/10"
                        >
                          Remove
                        </Button>
                      </div>

                      {componentErrors[`${index}.root`] ? (
                        <p role="alert" className="mt-3 text-[10px] leading-5 text-clay-600">
                          {componentErrors[`${index}.root`]}
                        </p>
                      ) : null}

                      <div className="mt-4 grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
                        <TextField
                          id={`component-${draft.key}-name`}
                          label="Name"
                          value={draft.name}
                          onChange={(event) => updateComponent(index, { name: event.target.value })}
                          error={errorFor('name')}
                          required
                        />
                        <TextField
                          id={`component-${draft.key}-code`}
                          label="Code"
                          value={draft.code}
                          onChange={(event) =>
                            updateComponent(index, { code: event.target.value.toUpperCase() })
                          }
                          error={errorFor('code')}
                          hint="Unique within this structure."
                          required
                        />
                        <SelectField
                          id={`component-${draft.key}-type`}
                          label="Type"
                          value={draft.type}
                          onChange={(event) =>
                            handleTypeChange(index, event.target.value as PayrollComponentType)
                          }
                          error={errorFor('type')}
                        >
                          <option value="EARNING">Earning</option>
                          <option value="DEDUCTION">Deduction</option>
                        </SelectField>
                        <SelectField
                          id={`component-${draft.key}-calculation`}
                          label="Calculation"
                          value={draft.calculationType}
                          onChange={(event) =>
                            handleCalculationTypeChange(
                              index,
                              event.target.value as PayrollCalculationType,
                            )
                          }
                          error={errorFor('calculationType')}
                        >
                          <option value="FIXED">Fixed amount</option>
                          <option value="PERCENTAGE">Percentage</option>
                        </SelectField>

                        {draft.calculationType === 'FIXED' ? (
                          <TextField
                            id={`component-${draft.key}-amount`}
                            label="Fixed amount"
                            type="number"
                            min={0}
                            step="0.0001"
                            value={draft.amount}
                            onChange={(event) =>
                              updateComponent(index, { amount: event.target.value })
                            }
                            error={errorFor('amount')}
                            hint="Amount in the organization payroll currency."
                            required
                          />
                        ) : (
                          <>
                            <TextField
                              id={`component-${draft.key}-percentage`}
                              label="Percentage"
                              type="number"
                              min={0}
                              max={100}
                              step="0.0001"
                              value={draft.percentage}
                              onChange={(event) =>
                                updateComponent(index, { percentage: event.target.value })
                              }
                              error={errorFor('percentage')}
                              hint="Applied to the selected percentage base."
                              required
                            />
                            <SelectField
                              id={`component-${draft.key}-base`}
                              label="Percentage base"
                              value={draft.percentageBase}
                              onChange={(event) =>
                                handlePercentageBaseChange(
                                  index,
                                  event.target.value as PayrollPercentageBase | '',
                                )
                              }
                              error={errorFor('percentageBase')}
                            >
                              <option value="BASIC">Basic salary</option>
                              {draft.type === 'DEDUCTION' ? (
                                <option value="GROSS_EARNINGS">Gross earnings</option>
                              ) : null}
                            </SelectField>
                          </>
                        )}

                        <TextField
                          id={`component-${draft.key}-sequence`}
                          label="Sequence"
                          type="number"
                          min={0}
                          max={999}
                          value={draft.sequence}
                          onChange={(event) =>
                            updateComponent(index, { sequence: event.target.value })
                          }
                          error={errorFor('sequence')}
                          hint="Lower numbers display and calculate first."
                          required
                        />
                        <TextField
                          id={`component-${draft.key}-notes`}
                          label="Notes (optional)"
                          value={draft.notes}
                          onChange={(event) =>
                            updateComponent(index, { notes: event.target.value })
                          }
                          error={errorFor('notes')}
                        />
                      </div>

                      <div className="mt-5 grid gap-4 border-t border-ink-900/10 pt-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
                        <div className="space-y-2.5">
                          <label className="flex cursor-pointer items-start gap-2.5 text-[10px] leading-5 text-ink-700">
                            <input
                              type="checkbox"
                              checked={draft.isBasic}
                              disabled={draft.type !== 'EARNING'}
                              onChange={(event) => handleBasicToggle(index, event.target.checked)}
                              className="mt-0.5 h-4 w-4 shrink-0 accent-clay-600"
                            />
                            <span>
                              <span className="block font-semibold text-ink-900">
                                Basic salary component
                              </span>
                              Must be a fixed earning; exactly one per structure. Basic salary is
                              the base for percentage earnings.
                            </span>
                          </label>
                          <label className="flex cursor-pointer items-start gap-2.5 text-[10px] leading-5 text-ink-700">
                            <input
                              type="checkbox"
                              checked={draft.prorationEligible}
                              onChange={(event) =>
                                updateComponent(index, { prorationEligible: event.target.checked })
                              }
                              className="mt-0.5 h-4 w-4 shrink-0 accent-clay-600"
                            />
                            <span>
                              <span className="block font-semibold text-ink-900">
                                Proration eligible
                              </span>
                              Fixed amounts scale with payable days for partial months and unpaid
                              absence. Unchecked fixed components stay full amount.
                            </span>
                          </label>
                          <label className="flex cursor-pointer items-start gap-2.5 text-[10px] leading-5 text-ink-700">
                            <input
                              type="checkbox"
                              checked={draft.isActive}
                              onChange={(event) =>
                                updateComponent(index, { isActive: event.target.checked })
                              }
                              className="mt-0.5 h-4 w-4 shrink-0 accent-clay-600"
                            />
                            <span>
                              <span className="block font-semibold text-ink-900">
                                Active component
                              </span>
                              Inactive components remain in configuration but are skipped during
                              calculation.
                            </span>
                          </label>
                          {errorFor('isBasic') ? (
                            <p role="alert" className="text-[10px] text-clay-600">
                              {errorFor('isBasic')}
                            </p>
                          ) : null}
                        </div>

                        <div>
                          <p className="font-mono text-[8px] uppercase tracking-[0.16em] text-ink-400">
                            Applies to employment types
                          </p>
                          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-2">
                            {EMPLOYMENT_TYPE_OPTIONS.map((option) => (
                              <label
                                key={option.value}
                                className="flex cursor-pointer items-center gap-2 text-[10px] text-ink-700"
                              >
                                <input
                                  type="checkbox"
                                  checked={draft.appliesToEmploymentTypes.includes(option.value)}
                                  onChange={(event) =>
                                    toggleEmploymentType(index, option.value, event.target.checked)
                                  }
                                  className="h-3.5 w-3.5 accent-clay-600"
                                />
                                {option.label}
                              </label>
                            ))}
                          </div>
                          {errorFor('appliesToEmploymentTypes') ? (
                            <p role="alert" className="mt-1.5 text-[10px] text-clay-600">
                              {errorFor('appliesToEmploymentTypes')}
                            </p>
                          ) : null}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
          </section>
        </fieldset>

        {!readOnly ? (
          <div className="flex flex-wrap items-center gap-3 border-t border-ink-900/15 pt-5">
            <Button type="submit" disabled={saving}>
              {saving ? 'Saving…' : isEditing ? 'Save changes' : 'Create salary structure'}
            </Button>
            <Link
              to="/payroll/salary-structures"
              className={buttonClassName({ variant: 'secondary', size: 'md' })}
            >
              Cancel
            </Link>
          </div>
        ) : null}
      </form>
    </div>
  );
}

function collectIssues(
  issues: ReadonlyArray<{ path: readonly PropertyKey[]; message: string }>,
  setFieldErrors: (errors: Record<string, string>) => void,
  setComponentErrors: (errors: Record<string, string>) => void,
): void {
  const fields: Record<string, string> = {};
  const componentMap: Record<string, string> = {};

  for (const issue of issues) {
    const path = issue.path;
    if (path[0] === 'components' && typeof path[1] === 'number') {
      const field = typeof path[2] === 'string' ? path[2] : 'root';
      const key = `${path[1]}.${field}`;
      if (componentMap[key] === undefined) {
        componentMap[key] = issue.message;
      }
      continue;
    }
    if (typeof path[0] === 'string' && fields[path[0]] === undefined) {
      fields[path[0]] = issue.message;
    }
  }

  setFieldErrors(fields);
  setComponentErrors(componentMap);
}

function handleApiError(
  error: unknown,
  setFieldErrors: (errors: Record<string, string>) => void,
  setComponentErrors: (errors: Record<string, string>) => void,
  setFormError: (message: string | null) => void,
): void {
  if (error instanceof ApiRequestError) {
    if (error.code === 'SALARY_STRUCTURE_NAME_IN_USE') {
      setFieldErrors({ name: error.message });
      setFormError('A salary structure with this name already exists.');
      return;
    }
    if (error.code === 'SALARY_STRUCTURE_CODE_IN_USE') {
      setFieldErrors({ code: error.message });
      setFormError('A salary structure with this code already exists.');
      return;
    }
    if (error.issues.length > 0) {
      collectIssues(error.issues, setFieldErrors, setComponentErrors);
      setFormError(fieldErrorsFromIssues(error.issues).components ?? error.message);
      return;
    }
  }
  setFormError(describeApiError(error, 'The salary structure could not be saved.'));
}
