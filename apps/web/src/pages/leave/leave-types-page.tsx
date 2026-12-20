import {
  leaveTypeCreateInputSchema,
  leaveTypeUpdateInputSchema,
  toValidationIssues,
  type EmploymentType,
  type LeaveType,
} from '@peoplecore/shared';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../auth/auth-context';
import { FormAlert } from '../../components/auth/form-alert';
import { TextField } from '../../components/auth/field';
import { Icon } from '../../components/icons';
import { LeavePageHeader } from '../../components/leave/leave-page-header';
import { Badge } from '../../components/ui/badge';
import { Button, buttonClassName } from '../../components/ui/button';
import { ConfirmDialog } from '../../components/ui/confirm-dialog';
import { EmptyState } from '../../components/ui/empty-state';
import { ErrorPanel } from '../../components/ui/error-panel';
import { LoadingPanel } from '../../components/ui/loading-panel';
import { useToast } from '../../components/ui/toast';
import { ApiRequestError } from '../../lib/api';
import { describeApiError } from '../../lib/api-errors';
import { fieldErrorsFromIssues } from '../../lib/auth-form';
import {
  createLeaveType,
  fetchLeaveTypes,
  setLeaveTypeStatus,
  updateLeaveType,
} from '../../lib/leave-api';
import { EMPLOYMENT_TYPE_OPTIONS, employmentTypeLabel } from '../../lib/people';
import { useAsyncData } from '../../lib/use-async-data';

export function LeaveTypesPage() {
  const { activeMembership, permissions } = useAuth();
  const { notify } = useToast();
  const organizationId = activeMembership?.organization.id ?? 'none';
  const canManage =
    permissions.includes('leave.types.manage') || permissions.includes('leave.manage');

  const resource = useAsyncData(`leave-types:${organizationId}`, (signal) =>
    fetchLeaveTypes(signal),
  );

  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<LeaveType | null>(null);
  const [pendingDeactivation, setPendingDeactivation] = useState<LeaveType | null>(null);
  const [deactivating, setDeactivating] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const leaveTypes = resource.status === 'ready' ? resource.data.leaveTypes : [];

  const openCreate = () => {
    setEditing(null);
    setShowForm(true);
  };

  const openEdit = (leaveType: LeaveType) => {
    setEditing(leaveType);
    setShowForm(true);
  };

  const activate = async (leaveType: LeaveType) => {
    setBusyId(leaveType.id);
    setStatusError(null);
    try {
      await setLeaveTypeStatus(leaveType.id, { isActive: true });
      resource.reload();
      notify({
        tone: 'success',
        title: 'Leave type activated',
        description: `${leaveType.name} can be selected for new policies and requests again.`,
      });
    } catch (error) {
      setStatusError(describeApiError(error, 'The leave type could not be activated.'));
    } finally {
      setBusyId(null);
    }
  };

  const deactivate = async () => {
    if (!pendingDeactivation || deactivating) {
      return;
    }
    setDeactivating(true);
    setStatusError(null);
    try {
      await setLeaveTypeStatus(pendingDeactivation.id, { isActive: false });
      notify({
        tone: 'success',
        title: 'Leave type deactivated',
        description: `${pendingDeactivation.name} stays in history but cannot be used for new policies or requests.`,
      });
      setPendingDeactivation(null);
      resource.reload();
    } catch (error) {
      setStatusError(describeApiError(error, 'The leave type could not be deactivated.'));
    } finally {
      setDeactivating(false);
    }
  };

  return (
    <div className="space-y-6">
      <LeavePageHeader
        eyebrow="Leave configuration"
        title="Leave types"
        description="Define paid or unpaid leave categories, whether half days and approval are allowed, and which employment types they apply to."
        actions={
          canManage ? (
            <Button size="sm" onClick={openCreate}>
              <Icon name="plus" className="h-3.5 w-3.5" />
              New leave type
            </Button>
          ) : undefined
        }
      />

      {showForm && canManage ? (
        <LeaveTypeFormPanel
          key={editing?.id ?? 'new'}
          {...(editing ? { leaveType: editing } : {})}
          onSaved={(leaveType) => {
            const wasEditing = editing !== null;
            setShowForm(false);
            setEditing(null);
            resource.reload();
            notify({
              tone: 'success',
              title: wasEditing ? 'Leave type updated' : 'Leave type created',
              description: `${leaveType.name} · ${leaveType.code}`,
            });
          }}
          onCancel={() => {
            setShowForm(false);
            setEditing(null);
          }}
        />
      ) : null}

      {statusError && !pendingDeactivation ? <FormAlert message={statusError} /> : null}

      {resource.status === 'loading' ? <LoadingPanel label="Loading leave types" /> : null}

      {resource.status === 'error' ? (
        <ErrorPanel
          title="Leave types could not be loaded"
          message={describeApiError(resource.error, 'Leave configuration is unavailable.')}
          onRetry={resource.reload}
        />
      ) : null}

      {resource.status === 'ready' ? (
        leaveTypes.length === 0 ? (
          <EmptyState
            icon="leave"
            title="No leave types yet."
            description="Create a leave type before adding policies, assigning employees, and accepting requests."
            action={
              canManage ? (
                <Button size="sm" onClick={openCreate}>
                  <Icon name="plus" className="h-3.5 w-3.5" />
                  Create a leave type
                </Button>
              ) : undefined
            }
          />
        ) : (
          <ul className="border-t border-ink-900/15">
            {leaveTypes.map((leaveType) => (
              <li key={leaveType.id} className="border-b border-ink-900/15">
                <div className="grid gap-4 bg-bone-50/50 px-4 py-4 xl:grid-cols-[minmax(0,1.5fr)_minmax(210px,0.9fr)_170px_auto] xl:items-center xl:px-5">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-[11px] font-semibold text-ink-900">{leaveType.name}</p>
                      <span className="font-mono text-[8px] uppercase tracking-[0.1em] text-ink-400">
                        {leaveType.code}
                      </span>
                      {leaveType.isActive ? (
                        <Badge tone="sage">Active</Badge>
                      ) : (
                        <Badge tone="danger">Inactive</Badge>
                      )}
                    </div>
                    <p className="mt-1 line-clamp-2 text-[9px] leading-4 text-ink-500">
                      {leaveType.description ?? 'No description provided.'}
                    </p>
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      <Badge tone={leaveType.isPaid ? 'sage' : 'neutral'}>
                        {leaveType.isPaid ? 'Paid' : 'Unpaid'}
                      </Badge>
                      <Badge tone={leaveType.allowHalfDay ? 'outline' : 'neutral'}>
                        {leaveType.allowHalfDay ? 'Half days' : 'Full days only'}
                      </Badge>
                      <Badge tone={leaveType.requiresApproval ? 'brass' : 'outline'}>
                        {leaveType.requiresApproval ? 'Approval required' : 'Auto-approved'}
                      </Badge>
                    </div>
                  </div>

                  <div>
                    <p className="font-mono text-[7px] uppercase tracking-[0.12em] text-ink-400">
                      Applicable employment types
                    </p>
                    <p className="mt-1 text-[9px] leading-4 text-ink-700">
                      {leaveType.applicableEmploymentTypes
                        .map((type) => employmentTypeLabel(type))
                        .join(' · ')}
                    </p>
                  </div>

                  <div>
                    <p className="font-mono text-[7px] uppercase tracking-[0.12em] text-ink-400">
                      Policies
                    </p>
                    <p className="mt-1 font-mono text-[8px] uppercase tracking-[0.1em] text-ink-600">
                      {leaveType.activePolicyCount} active · {leaveType.policyCount} total
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 xl:justify-end">
                    {canManage ? (
                      <>
                        <Button size="sm" variant="secondary" onClick={() => openEdit(leaveType)}>
                          Edit
                        </Button>
                        {leaveType.isActive ? (
                          <Button
                            size="sm"
                            variant="secondary"
                            className="border-clay-500/40 text-clay-700 hover:border-clay-600"
                            disabled={busyId === leaveType.id}
                            onClick={() => {
                              setStatusError(null);
                              setPendingDeactivation(leaveType);
                            }}
                          >
                            Deactivate
                          </Button>
                        ) : (
                          <Button
                            size="sm"
                            variant="secondary"
                            disabled={busyId === leaveType.id}
                            onClick={() => {
                              void activate(leaveType);
                            }}
                          >
                            {busyId === leaveType.id ? 'Activating…' : 'Activate'}
                          </Button>
                        )}
                      </>
                    ) : (
                      <span className="font-mono text-[8px] uppercase tracking-[0.1em] text-ink-400">
                        Read only
                      </span>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )
      ) : null}

      {!canManage ? (
        <div className="flex flex-wrap items-center gap-3 border border-ink-900/15 bg-bone-200/40 px-4 py-3">
          <p className="text-[10px] leading-5 text-ink-600">
            Your role can view leave types but not change them. Leave configuration requires the
            leave.types.manage or leave.manage permission.
          </p>
          <Link
            to="/organization/roles"
            className={buttonClassName({ variant: 'secondary', size: 'sm', className: 'ml-auto' })}
          >
            View roles
          </Link>
        </div>
      ) : null}

      <ConfirmDialog
        open={pendingDeactivation !== null}
        title={`Deactivate ${pendingDeactivation?.name ?? 'this leave type'}?`}
        description="Existing policies, assignments, balances, and requests keep the leave type in history. It cannot be selected for new policies or requests until it is activated again."
        confirmLabel="Deactivate leave type"
        busy={deactivating}
        error={statusError}
        onConfirm={() => {
          void deactivate();
        }}
        onCancel={() => {
          if (!deactivating) {
            setPendingDeactivation(null);
            setStatusError(null);
          }
        }}
      />
    </div>
  );
}

function LeaveTypeFormPanel({
  leaveType,
  onSaved,
  onCancel,
}: {
  leaveType?: LeaveType;
  onSaved: (leaveType: LeaveType) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(leaveType?.name ?? '');
  const [code, setCode] = useState(leaveType?.code ?? '');
  const [description, setDescription] = useState(leaveType?.description ?? '');
  const [isPaid, setIsPaid] = useState(leaveType?.isPaid ?? true);
  const [allowHalfDay, setAllowHalfDay] = useState(leaveType?.allowHalfDay ?? true);
  const [requiresApproval, setRequiresApproval] = useState(leaveType?.requiresApproval ?? true);
  const [applicableEmploymentTypes, setApplicableEmploymentTypes] = useState<EmploymentType[]>(
    leaveType?.applicableEmploymentTypes ?? EMPLOYMENT_TYPE_OPTIONS.map((option) => option.value),
  );
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const toggleEmploymentType = (type: EmploymentType, checked: boolean) => {
    setApplicableEmploymentTypes((current) => {
      if (checked) {
        return current.includes(type) ? current : [...current, type];
      }
      return current.filter((entry) => entry !== type);
    });
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving) {
      return;
    }

    setFieldErrors({});
    setFormError(null);

    const payload = {
      name,
      code,
      description: description.trim() === '' ? null : description,
      isPaid,
      allowHalfDay,
      requiresApproval,
      applicableEmploymentTypes,
    };

    setSaving(true);
    try {
      if (leaveType) {
        const parsed = leaveTypeUpdateInputSchema.safeParse(payload);
        if (!parsed.success) {
          setFieldErrors(fieldErrorsFromIssues(toValidationIssues(parsed.error)));
          setFormError('Check the highlighted fields before saving the leave type.');
          return;
        }
        const result = await updateLeaveType(leaveType.id, parsed.data);
        onSaved(result.leaveType);
      } else {
        const parsed = leaveTypeCreateInputSchema.safeParse(payload);
        if (!parsed.success) {
          setFieldErrors(fieldErrorsFromIssues(toValidationIssues(parsed.error)));
          setFormError('Check the highlighted fields before saving the leave type.');
          return;
        }
        const result = await createLeaveType(parsed.data);
        onSaved(result.leaveType);
      }
    } catch (error) {
      if (error instanceof ApiRequestError && error.issues.length > 0) {
        setFieldErrors(fieldErrorsFromIssues(error.issues));
        setFormError('Check the highlighted fields before saving the leave type.');
      } else if (error instanceof ApiRequestError && error.code === 'LEAVE_TYPE_CODE_IN_USE') {
        setFieldErrors({ code: error.message });
        setFormError('A leave type with this code already exists.');
      } else {
        setFormError(describeApiError(error, 'The leave type could not be saved.'));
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
            {leaveType ? 'Edit leave type' : 'New leave type'}
          </p>
          <h3 className="mt-2 font-display text-[26px] leading-tight tracking-[-0.025em] text-ink-950">
            {leaveType ? leaveType.name : 'Define a leave category.'}
          </h3>
        </div>
        <Badge tone="outline">{leaveType ? 'Updating' : 'Draft'}</Badge>
      </div>

      <form className="mt-5 space-y-4" onSubmit={(event) => void handleSubmit(event)} noValidate>
        {formError ? <FormAlert message={formError} /> : null}

        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            id="leave-type-name"
            label="Name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            error={fieldErrors.name}
            placeholder="e.g. Annual leave"
            required
          />
          <TextField
            id="leave-type-code"
            label="Code"
            value={code}
            onChange={(event) => setCode(event.target.value)}
            error={fieldErrors.code}
            hint="Unique per organization; stored uppercase"
            placeholder="e.g. AL"
            required
          />
          <div className="sm:col-span-2">
            <label
              htmlFor="leave-type-description"
              className="text-[11px] font-semibold tracking-[-0.005em] text-ink-800"
            >
              Description
            </label>
            <textarea
              id="leave-type-description"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              rows={2}
              maxLength={500}
              placeholder="Optional context shown to employees and administrators"
              aria-invalid={fieldErrors.description ? true : undefined}
              aria-describedby={
                fieldErrors.description ? 'leave-type-description-error' : undefined
              }
              className={`mt-2 w-full border bg-bone-50 px-3 py-2.5 text-[12px] text-ink-900 transition-colors placeholder:text-ink-400 hover:border-ink-900/35 focus:border-ink-900 ${
                fieldErrors.description ? 'border-clay-500' : 'border-ink-900/20'
              }`}
            />
            {fieldErrors.description ? (
              <p
                id="leave-type-description-error"
                role="alert"
                className="mt-1.5 text-[10px] leading-4 text-clay-600"
              >
                {fieldErrors.description}
              </p>
            ) : null}
          </div>
        </div>

        <div className="grid gap-3 md:grid-cols-3">
          <label className="flex cursor-pointer items-start gap-3 border border-ink-900/15 bg-bone-50/70 px-4 py-3.5">
            <input
              type="checkbox"
              checked={isPaid}
              onChange={(event) => setIsPaid(event.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 accent-clay-600"
            />
            <span>
              <span className="block text-[11px] font-semibold text-ink-900">Paid leave</span>
              <span className="mt-1 block text-[10px] leading-5 text-ink-500">
                Unpaid leave still records ledger usage but skips balance sufficiency checks.
              </span>
            </span>
          </label>
          <label className="flex cursor-pointer items-start gap-3 border border-ink-900/15 bg-bone-50/70 px-4 py-3.5">
            <input
              type="checkbox"
              checked={allowHalfDay}
              onChange={(event) => setAllowHalfDay(event.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 accent-clay-600"
            />
            <span>
              <span className="block text-[11px] font-semibold text-ink-900">Allow half days</span>
              <span className="mt-1 block text-[10px] leading-5 text-ink-500">
                Half-day requests use a single date and count as 0.5 day.
              </span>
            </span>
          </label>
          <label className="flex cursor-pointer items-start gap-3 border border-ink-900/15 bg-bone-50/70 px-4 py-3.5">
            <input
              type="checkbox"
              checked={requiresApproval}
              onChange={(event) => setRequiresApproval(event.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 accent-clay-600"
            />
            <span>
              <span className="block text-[11px] font-semibold text-ink-900">
                Requires approval
              </span>
              <span className="mt-1 block text-[10px] leading-5 text-ink-500">
                When off, submitted requests are approved automatically.
              </span>
            </span>
          </label>
        </div>

        <fieldset>
          <legend className="text-[11px] font-semibold tracking-[-0.005em] text-ink-800">
            Applicable employment types
          </legend>
          <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {EMPLOYMENT_TYPE_OPTIONS.map((option) => {
              const checked = applicableEmploymentTypes.includes(option.value);
              return (
                <label
                  key={option.value}
                  htmlFor={`leave-type-employment-${option.value}`}
                  className={`flex cursor-pointer items-center gap-2.5 border px-3.5 py-3 text-[11px] font-semibold transition-colors ${
                    checked
                      ? 'border-ink-900/40 bg-bone-50 text-ink-900'
                      : 'border-ink-900/15 bg-bone-50/50 text-ink-600'
                  }`}
                >
                  <input
                    id={`leave-type-employment-${option.value}`}
                    type="checkbox"
                    checked={checked}
                    onChange={(event) => toggleEmploymentType(option.value, event.target.checked)}
                    className="h-4 w-4 shrink-0 accent-clay-600"
                  />
                  {option.label}
                </label>
              );
            })}
          </div>
          {fieldErrors.applicableEmploymentTypes ? (
            <p role="alert" className="mt-1.5 text-[10px] leading-4 text-clay-600">
              {fieldErrors.applicableEmploymentTypes}
            </p>
          ) : null}
        </fieldset>

        <div className="flex flex-wrap items-center gap-3 border-t border-ink-900/10 pt-4">
          <Button type="submit" size="sm" disabled={saving}>
            {saving ? 'Saving…' : leaveType ? 'Save leave type' : 'Create leave type'}
          </Button>
          <Button type="button" variant="secondary" size="sm" onClick={onCancel} disabled={saving}>
            Cancel
          </Button>
        </div>
      </form>
    </section>
  );
}
