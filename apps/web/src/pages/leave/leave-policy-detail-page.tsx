import {
  leavePolicyAssignmentCreateInputSchema,
  leavePolicyAssignmentEndInputSchema,
  toValidationIssues,
  type LeavePolicy,
  type LeavePolicyAssignment,
} from '@peoplecore/shared';
import { useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useAuth } from '../../auth/auth-context';
import { FormAlert } from '../../components/auth/form-alert';
import { TextField } from '../../components/auth/field';
import { Icon } from '../../components/icons';
import { LeavePageHeader } from '../../components/leave/leave-page-header';
import { LeavePolicyFormPanel } from '../../components/leave/leave-policy-form';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { ConfirmDialog } from '../../components/ui/confirm-dialog';
import { ErrorPanel } from '../../components/ui/error-panel';
import { LoadingPanel } from '../../components/ui/loading-panel';
import { SelectField } from '../../components/ui/select-field';
import { useToast } from '../../components/ui/toast';
import { ApiRequestError } from '../../lib/api';
import { describeApiError } from '../../lib/api-errors';
import { formatDateTimeInTimeZone, formatIsoDate, todayInTimeZone } from '../../lib/attendance';
import { fieldErrorsFromIssues } from '../../lib/auth-form';
import {
  assignLeavePolicy,
  endLeavePolicyAssignment,
  fetchLeaveEmployees,
  fetchLeavePolicy,
  fetchLeaveTypes,
  setLeavePolicyStatus,
} from '../../lib/leave-api';
import { formatDays, monthName } from '../../lib/leave';
import { employmentStatusLabel } from '../../lib/people';
import { useAsyncData } from '../../lib/use-async-data';

const grantMethodLabels = {
  MANUAL: 'Manual entry',
  ANNUAL_GRANT: 'Annual grant',
} as const;

export function LeavePolicyDetailPage() {
  const { policyId = '' } = useParams();
  const { activeMembership, permissions } = useAuth();
  const { notify } = useToast();
  const organizationId = activeMembership?.organization.id ?? 'none';
  const timezone = activeMembership?.organization.timezone ?? 'UTC';
  const today = todayInTimeZone(timezone);
  const canManage =
    permissions.includes('leave.policies.manage') || permissions.includes('leave.manage');

  const resource = useAsyncData(`leave-policy-detail:${organizationId}:${policyId}`, (signal) =>
    fetchLeavePolicy(policyId, signal),
  );
  const typesResource = useAsyncData(`leave-policy-detail-types:${organizationId}`, (signal) =>
    fetchLeaveTypes(signal),
  );
  const employeesResource = useAsyncData(
    `leave-policy-detail-employees:${organizationId}`,
    (signal) => fetchLeaveEmployees({ includeTerminated: true }, signal),
  );

  const [showEdit, setShowEdit] = useState(false);
  const [showAssign, setShowAssign] = useState(false);
  const [pendingDeactivation, setPendingDeactivation] = useState<LeavePolicy | null>(null);
  const [deactivating, setDeactivating] = useState(false);
  const [activating, setActivating] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);

  const [assignEmployeeId, setAssignEmployeeId] = useState('');
  const [assignFrom, setAssignFrom] = useState(today);
  const [assignTo, setAssignTo] = useState('');
  const [assignFieldErrors, setAssignFieldErrors] = useState<Record<string, string>>({});
  const [assignError, setAssignError] = useState<string | null>(null);
  const [assigning, setAssigning] = useState(false);

  const [endingId, setEndingId] = useState<string | null>(null);
  const [endDate, setEndDate] = useState(today);
  const [endError, setEndError] = useState<string | null>(null);
  const [ending, setEnding] = useState(false);

  const policy = resource.status === 'ready' ? resource.data.policy : null;
  const assignments = resource.status === 'ready' ? resource.data.assignments : [];
  const leaveTypes = typesResource.status === 'ready' ? typesResource.data.leaveTypes : [];
  const employees = employeesResource.status === 'ready' ? employeesResource.data.employees : [];

  const canAssign = canManage && policy !== null && policy.isActive;

  const activatePolicy = async () => {
    if (!policy || activating) {
      return;
    }
    setActivating(true);
    setStatusError(null);
    try {
      await setLeavePolicyStatus(policy.id, { isActive: true });
      resource.reload();
      notify({
        tone: 'success',
        title: 'Leave policy activated',
        description: `${policy.name} can be assigned to employees again.`,
      });
    } catch (error) {
      setStatusError(describeApiError(error, 'The leave policy could not be activated.'));
    } finally {
      setActivating(false);
    }
  };

  const deactivatePolicy = async () => {
    if (!pendingDeactivation || deactivating) {
      return;
    }
    setDeactivating(true);
    setStatusError(null);
    try {
      await setLeavePolicyStatus(pendingDeactivation.id, { isActive: false });
      notify({
        tone: 'success',
        title: 'Leave policy deactivated',
        description: `${pendingDeactivation.name} stays in history but cannot be used for new assignments or requests.`,
      });
      setPendingDeactivation(null);
      resource.reload();
    } catch (error) {
      setStatusError(describeApiError(error, 'The leave policy could not be deactivated.'));
    } finally {
      setDeactivating(false);
    }
  };

  const openAssign = () => {
    setShowAssign(true);
    setAssignError(null);
    setAssignFieldErrors({});
    setAssignFrom(today);
    setAssignTo('');
  };

  const submitAssignment = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!policy || assigning) {
      return;
    }
    setAssignError(null);
    setAssignFieldErrors({});

    if (assignEmployeeId === '') {
      setAssignFieldErrors({ employeeId: 'Select an employee.' });
      setAssignError('Check the highlighted fields before assigning the policy.');
      return;
    }

    const parsed = leavePolicyAssignmentCreateInputSchema.safeParse({
      employeeId: assignEmployeeId,
      effectiveFrom: assignFrom,
      effectiveTo: assignTo.trim() === '' ? null : assignTo,
    });
    if (!parsed.success) {
      setAssignFieldErrors(fieldErrorsFromIssues(toValidationIssues(parsed.error)));
      setAssignError('Check the highlighted fields before assigning the policy.');
      return;
    }

    setAssigning(true);
    try {
      const result = await assignLeavePolicy(policy.id, parsed.data);
      const employee = result.assignment.employee;
      notify({
        tone: 'success',
        title: 'Policy assigned',
        description: `${policy.name} assigned to ${employee.firstName} ${employee.lastName}.`,
      });
      setShowAssign(false);
      setAssignEmployeeId('');
      resource.reload();
    } catch (error) {
      if (error instanceof ApiRequestError && error.issues.length > 0) {
        setAssignFieldErrors(fieldErrorsFromIssues(error.issues));
      }
      setAssignError(describeApiError(error, 'The policy assignment could not be created.'));
    } finally {
      setAssigning(false);
    }
  };

  const startEnding = (assignment: LeavePolicyAssignment) => {
    setEndingId(assignment.id);
    setEndDate(today >= assignment.effectiveFrom ? today : assignment.effectiveFrom);
    setEndError(null);
  };

  const submitEndAssignment = async (assignment: LeavePolicyAssignment) => {
    if (ending) {
      return;
    }
    setEndError(null);
    const parsed = leavePolicyAssignmentEndInputSchema.safeParse({ effectiveTo: endDate });
    if (!parsed.success) {
      setEndError(parsed.error.issues[0]?.message ?? 'Enter an effective end date.');
      return;
    }
    setEnding(true);
    try {
      await endLeavePolicyAssignment(assignment.id, parsed.data);
      notify({
        tone: 'success',
        title: 'Assignment ended',
        description: `${assignment.policy.name} for ${assignment.employee.firstName} ${assignment.employee.lastName} now ends ${formatIsoDate(parsed.data.effectiveTo)}.`,
      });
      setEndingId(null);
      resource.reload();
    } catch (error) {
      setEndError(describeApiError(error, 'The assignment could not be ended.'));
    } finally {
      setEnding(false);
    }
  };

  if (resource.status === 'loading') {
    return (
      <div className="space-y-6">
        <LeavePageHeader
          eyebrow="Leave policy"
          title="Loading policy…"
          description="Fetching the policy rules and its employee assignments."
          backTo="/leave/policies"
          backLabel="Leave policies"
        />
        <LoadingPanel label="Loading leave policy" />
      </div>
    );
  }

  if (resource.status === 'error' || policy === null) {
    return (
      <div className="space-y-6">
        <LeavePageHeader
          eyebrow="Leave policy"
          title="Leave policy unavailable"
          description="The policy could not be loaded for the active organization."
          backTo="/leave/policies"
          backLabel="Leave policies"
        />
        <ErrorPanel
          title="This leave policy could not be loaded"
          message={
            resource.status === 'error'
              ? describeApiError(
                  resource.error,
                  'The policy may have been removed or belongs to another organization.',
                )
              : 'The policy is unavailable.'
          }
          {...(resource.status === 'error' ? { onRetry: resource.reload } : {})}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <LeavePageHeader
        eyebrow="Leave policy"
        title={policy.name}
        description="Review policy rules, update configuration, and manage the employees assigned to this policy."
        backTo="/leave/policies"
        backLabel="Leave policies"
        meta={
          <>
            <Badge tone={policy.isActive ? 'sage' : 'danger'}>
              {policy.isActive ? 'Active' : 'Inactive'}
            </Badge>
            <Badge tone="outline">
              {policy.leaveType.name} ({policy.leaveType.code})
            </Badge>
            <Badge tone="neutral">{timezone}</Badge>
          </>
        }
        actions={
          canManage ? (
            <>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => setShowEdit((current) => !current)}
              >
                {showEdit ? 'Close editor' : 'Edit policy'}
              </Button>
              {policy.isActive ? (
                <Button
                  size="sm"
                  variant="secondary"
                  className="border-clay-500/40 text-clay-700 hover:border-clay-600"
                  disabled={activating || deactivating}
                  onClick={() => {
                    setStatusError(null);
                    setPendingDeactivation(policy);
                  }}
                >
                  Deactivate
                </Button>
              ) : (
                <Button
                  size="sm"
                  disabled={activating || deactivating}
                  onClick={() => {
                    void activatePolicy();
                  }}
                >
                  {activating ? 'Activating…' : 'Activate policy'}
                </Button>
              )}
            </>
          ) : undefined
        }
      />

      {statusError && !pendingDeactivation ? <FormAlert message={statusError} /> : null}

      {showEdit && canManage ? (
        typesResource.status === 'ready' ? (
          <LeavePolicyFormPanel
            policy={policy}
            leaveTypes={leaveTypes}
            onSaved={(updated) => {
              setShowEdit(false);
              resource.reload();
              notify({
                tone: 'success',
                title: 'Leave policy updated',
                description: `${updated.name} · ${formatDays(updated.annualEntitlementDays)} entitlement`,
              });
            }}
            onCancel={() => setShowEdit(false)}
          />
        ) : typesResource.status === 'error' ? (
          <ErrorPanel
            title="Leave types could not be loaded"
            message={describeApiError(typesResource.error, 'Leave configuration is unavailable.')}
            onRetry={typesResource.reload}
          />
        ) : (
          <LoadingPanel label="Loading leave types" />
        )
      ) : null}

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.25fr)_minmax(300px,0.75fr)]">
        <section className="border border-ink-900/15 bg-bone-50/70 p-5 sm:p-6">
          <p className="font-mono text-[8px] uppercase tracking-[0.2em] text-clay-600">
            Policy rules
          </p>
          <h3 className="mt-2 font-display text-[26px] leading-tight tracking-[-0.025em] text-ink-950">
            {policy.leaveType.name} entitlement
          </h3>
          <p className="mt-2 max-w-2xl text-[10px] leading-5 text-ink-600">
            {policy.description ?? 'No description provided for this policy.'}
          </p>
          <dl className="mt-5 grid gap-4 border-t border-ink-900/10 pt-4 sm:grid-cols-2 lg:grid-cols-3">
            <PolicyFact
              label="Annual entitlement"
              value={formatDays(policy.annualEntitlementDays)}
            />
            <PolicyFact label="Leave year starts" value={monthName(policy.leaveYearStartMonth)} />
            <PolicyFact label="Grant method" value={grantMethodLabels[policy.grantMethod]} />
            <PolicyFact
              label="Max consecutive days"
              value={`${policy.maxConsecutiveDays} ${policy.maxConsecutiveDays === 1 ? 'day' : 'days'}`}
            />
            <PolicyFact
              label="Carry forward"
              value={
                policy.carryForwardAllowed
                  ? `Allowed up to ${formatDays(policy.maxCarryForwardDays)}`
                  : 'Not allowed'
              }
            />
            <PolicyFact
              label="Negative balance"
              value={policy.allowNegativeBalance ? 'Allowed' : 'Not allowed'}
            />
            <PolicyFact
              label="Cancellation approval"
              value={
                policy.requiresCancellationApproval ? 'Required for approved leave' : 'Not required'
              }
            />
            <PolicyFact label="Effective from" value={formatIsoDate(policy.effectiveFrom)} />
            <PolicyFact
              label="Effective to"
              value={policy.effectiveTo ? formatIsoDate(policy.effectiveTo) : 'Open-ended'}
            />
          </dl>
        </section>

        <section className="border border-ink-900/15 bg-bone-200/30 p-5 sm:p-6">
          <p className="font-mono text-[8px] uppercase tracking-[0.2em] text-clay-600">Summary</p>
          <dl className="mt-4 space-y-3">
            <div className="flex items-center justify-between gap-3 border-b border-ink-900/10 pb-2.5">
              <dt className="font-mono text-[8px] uppercase tracking-[0.1em] text-ink-500">
                Status
              </dt>
              <dd>
                <Badge tone={policy.isActive ? 'sage' : 'danger'}>
                  {policy.isActive ? 'Active' : 'Inactive'}
                </Badge>
              </dd>
            </div>
            <div className="flex items-center justify-between gap-3 border-b border-ink-900/10 pb-2.5">
              <dt className="font-mono text-[8px] uppercase tracking-[0.1em] text-ink-500">
                Leave type
              </dt>
              <dd className="text-[10px] font-semibold text-ink-800">{policy.leaveType.name}</dd>
            </div>
            <div className="flex items-center justify-between gap-3 border-b border-ink-900/10 pb-2.5">
              <dt className="font-mono text-[8px] uppercase tracking-[0.1em] text-ink-500">
                Assignments
              </dt>
              <dd className="font-mono text-[9px] text-ink-700">
                {policy.activeAssignmentCount} active · {policy.assignmentCount} total
              </dd>
            </div>
            <div className="flex items-center justify-between gap-3">
              <dt className="font-mono text-[8px] uppercase tracking-[0.1em] text-ink-500">
                Updated
              </dt>
              <dd className="font-mono text-[8px] text-ink-600">
                {formatDateTimeInTimeZone(policy.updatedAt, timezone)}
              </dd>
            </div>
          </dl>
          <p className="mt-4 border-t border-ink-900/10 pt-3 text-[10px] leading-5 text-ink-600">
            Requests keep a snapshot of the calculation and policy rules used at submission, so
            later policy changes do not rewrite existing request history.
          </p>
        </section>
      </div>

      <section className="space-y-4">
        <div className="flex flex-col gap-3 border-b border-ink-900/15 pb-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="font-mono text-[8px] uppercase tracking-[0.2em] text-clay-600">
              Employee assignments
            </p>
            <h3 className="mt-1.5 font-display text-[24px] leading-tight tracking-[-0.02em] text-ink-950">
              Assigned employees
            </h3>
            <p className="mt-1.5 max-w-2xl text-[10px] leading-5 text-ink-500">
              Each employee can have one open assignment per leave type. Assignments must fall
              within the policy effective range and the employee's employment dates.
            </p>
          </div>
          {canManage ? (
            <Button
              size="sm"
              variant={showAssign ? 'secondary' : 'primary'}
              disabled={!policy.isActive}
              title={
                policy.isActive
                  ? undefined
                  : 'Activate the policy before assigning it to employees.'
              }
              onClick={() => {
                if (showAssign) {
                  setShowAssign(false);
                } else {
                  openAssign();
                }
              }}
            >
              <Icon name={showAssign ? 'close' : 'plus'} className="h-3.5 w-3.5" />
              {showAssign ? 'Close assignment' : 'Assign employee'}
            </Button>
          ) : null}
        </div>

        {canManage && !policy.isActive ? (
          <p className="border border-ink-900/15 bg-bone-200/40 px-4 py-3 text-[10px] leading-5 text-ink-600">
            This policy is inactive. Activate it before creating new assignments; existing
            assignments remain visible for history.
          </p>
        ) : null}

        {showAssign && canAssign ? (
          <section className="border border-ink-900/20 bg-bone-200/35 p-5 sm:p-6">
            <p className="font-mono text-[8px] uppercase tracking-[0.2em] text-clay-600">
              New assignment
            </p>
            <h4 className="mt-2 font-display text-[24px] leading-tight tracking-[-0.02em] text-ink-950">
              Assign {policy.name}
            </h4>
            <form
              className="mt-4 space-y-4"
              onSubmit={(event) => void submitAssignment(event)}
              noValidate
            >
              {assignError ? <FormAlert message={assignError} /> : null}
              {employeesResource.status === 'error' ? (
                <FormAlert
                  message={describeApiError(
                    employeesResource.error,
                    'The employee directory could not be loaded.',
                  )}
                />
              ) : null}
              <div className="grid gap-4 sm:grid-cols-3">
                <SelectField
                  id="policy-assign-employee"
                  label="Employee"
                  value={assignEmployeeId}
                  onChange={(event) => setAssignEmployeeId(event.target.value)}
                  error={assignFieldErrors.employeeId}
                  hint="Active and terminated employees are listed"
                  required
                >
                  <option value="">Select an employee</option>
                  {employees.map((employee) => (
                    <option key={employee.id} value={employee.id}>
                      {employee.firstName} {employee.lastName} · {employee.employeeNumber} ·{' '}
                      {employee.department.name}
                      {employee.status === 'TERMINATED' ? ' (terminated)' : ''}
                    </option>
                  ))}
                </SelectField>
                <TextField
                  id="policy-assign-from"
                  label="Effective from"
                  type="date"
                  value={assignFrom}
                  onChange={(event) => setAssignFrom(event.target.value)}
                  error={assignFieldErrors.effectiveFrom}
                  hint={`Within policy range from ${formatIsoDate(policy.effectiveFrom)}`}
                  required
                />
                <TextField
                  id="policy-assign-to"
                  label="Effective to"
                  type="date"
                  value={assignTo}
                  min={assignFrom || undefined}
                  onChange={(event) => setAssignTo(event.target.value)}
                  error={assignFieldErrors.effectiveTo}
                  hint="Optional; leave empty for open-ended"
                />
              </div>
              <div className="flex flex-wrap items-center gap-3 border-t border-ink-900/10 pt-4">
                <Button type="submit" size="sm" disabled={assigning}>
                  {assigning ? 'Assigning…' : 'Assign policy'}
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={assigning}
                  onClick={() => {
                    setShowAssign(false);
                    setAssignError(null);
                    setAssignFieldErrors({});
                  }}
                >
                  Cancel
                </Button>
              </div>
            </form>
          </section>
        ) : null}

        {assignments.length === 0 ? (
          <div className="border border-ink-900/15 bg-bone-50/60 px-5 py-5">
            <p className="text-[11px] leading-6 text-ink-600">
              No employees are assigned to this policy yet. Employees need an effective assignment
              before they can submit requests under this policy.
            </p>
          </div>
        ) : (
          <ul className="border-t border-ink-900/15">
            {assignments.map((assignment) => {
              const ended = assignment.effectiveTo !== null && assignment.effectiveTo < today;
              const upcoming = assignment.effectiveFrom > today;
              const isEnding = endingId === assignment.id;
              return (
                <li key={assignment.id} className="border-b border-ink-900/15">
                  <div className="grid gap-3 bg-bone-50/50 px-4 py-4 sm:px-5 xl:grid-cols-[minmax(0,1.2fr)_minmax(220px,0.9fr)_150px_auto] xl:items-center">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-[11px] font-semibold text-ink-900">
                          {assignment.employee.firstName} {assignment.employee.lastName}
                        </p>
                        <span className="font-mono text-[8px] uppercase tracking-[0.08em] text-ink-400">
                          {assignment.employee.employeeNumber}
                        </span>
                      </div>
                      <p className="mt-1 font-mono text-[8px] uppercase tracking-[0.08em] text-ink-500">
                        {employmentStatusLabel(assignment.employee.status)}
                      </p>
                    </div>
                    <div>
                      <p className="font-mono text-[7px] uppercase tracking-[0.12em] text-ink-400">
                        Effective range
                      </p>
                      <p className="mt-1 font-mono text-[9px] text-ink-700">
                        {formatIsoDate(assignment.effectiveFrom)}
                        {assignment.effectiveTo
                          ? ` – ${formatIsoDate(assignment.effectiveTo)}`
                          : ' · open-ended'}
                      </p>
                    </div>
                    <div>
                      {ended ? (
                        <Badge tone="neutral">Ended</Badge>
                      ) : upcoming ? (
                        <Badge tone="brass">Upcoming</Badge>
                      ) : (
                        <Badge tone="sage">Active</Badge>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 xl:justify-end">
                      {canManage && assignment.effectiveTo === null && !isEnding ? (
                        <Button
                          size="sm"
                          variant="secondary"
                          className="border-clay-500/40 text-clay-700 hover:border-clay-600"
                          onClick={() => startEnding(assignment)}
                        >
                          End assignment
                        </Button>
                      ) : null}
                    </div>
                  </div>

                  {isEnding ? (
                    <div className="border-t border-ink-900/10 bg-bone-200/35 px-4 py-4 sm:px-5">
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                        <div className="w-full sm:w-52">
                          <TextField
                            id={`end-assignment-${assignment.id}`}
                            label="Effective end date"
                            type="date"
                            value={endDate}
                            min={assignment.effectiveFrom}
                            onChange={(event) => setEndDate(event.target.value)}
                            hint="Assignments and requests after this date no longer use this policy"
                            required
                          />
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <Button
                            size="sm"
                            disabled={ending}
                            onClick={() => {
                              void submitEndAssignment(assignment);
                            }}
                          >
                            {ending ? 'Ending…' : 'Confirm end date'}
                          </Button>
                          <Button
                            size="sm"
                            variant="secondary"
                            disabled={ending}
                            onClick={() => {
                              setEndingId(null);
                              setEndError(null);
                            }}
                          >
                            Cancel
                          </Button>
                        </div>
                      </div>
                      {endError ? (
                        <div className="mt-3">
                          <FormAlert message={endError} />
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <div className="flex flex-wrap items-center gap-3 border-t border-ink-900/15 pt-4">
        <Link
          to="/leave/assignments"
          className="font-mono text-[8px] uppercase tracking-[0.12em] text-clay-600 hover:text-ink-900"
        >
          View all assignments
        </Link>
        <span className="font-mono text-[8px] uppercase tracking-[0.12em] text-ink-400">
          {policy.leaveType.name} · {grantMethodLabels[policy.grantMethod]}
        </span>
      </div>

      <ConfirmDialog
        open={pendingDeactivation !== null}
        title={`Deactivate ${pendingDeactivation?.name ?? 'this policy'}?`}
        description="Existing assignments, balances, and requests keep the policy in history. It cannot be used for new assignments or new requests until it is activated again."
        confirmLabel="Deactivate policy"
        busy={deactivating}
        error={statusError}
        onConfirm={() => {
          void deactivatePolicy();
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

function PolicyFact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="font-mono text-[8px] uppercase tracking-[0.12em] text-ink-400">{label}</dt>
      <dd className="mt-1 text-[11px] font-semibold text-ink-800">{value}</dd>
    </div>
  );
}
