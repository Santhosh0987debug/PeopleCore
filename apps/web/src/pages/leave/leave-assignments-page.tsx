import {
  leavePolicyAssignmentEndInputSchema,
  type LeavePolicyAssignment,
  type LeavePolicyAssignmentListQuery,
} from '@peoplecore/shared';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../auth/auth-context';
import { FormAlert } from '../../components/auth/form-alert';
import { TextField } from '../../components/auth/field';
import { LeaveCheckbox } from '../../components/leave/leave-checkbox';
import { LeavePageHeader } from '../../components/leave/leave-page-header';
import { Badge } from '../../components/ui/badge';
import { Button, buttonClassName } from '../../components/ui/button';
import { EmptyState } from '../../components/ui/empty-state';
import { ErrorPanel } from '../../components/ui/error-panel';
import { LoadingPanel } from '../../components/ui/loading-panel';
import { SelectField } from '../../components/ui/select-field';
import { useToast } from '../../components/ui/toast';
import { describeApiError } from '../../lib/api-errors';
import { formatIsoDate, todayInTimeZone } from '../../lib/attendance';
import {
  endLeavePolicyAssignment,
  fetchLeaveEmployees,
  fetchLeavePolicyAssignments,
  fetchLeaveTypes,
} from '../../lib/leave-api';
import { employmentStatusLabel } from '../../lib/people';
import { useAsyncData } from '../../lib/use-async-data';

interface AssignmentFilters {
  employeeId: string;
  leaveTypeId: string;
  includeEnded: boolean;
}

const defaultFilters: AssignmentFilters = {
  employeeId: '',
  leaveTypeId: '',
  includeEnded: false,
};

export function LeaveAssignmentsPage() {
  const { activeMembership, permissions } = useAuth();
  const { notify } = useToast();
  const organizationId = activeMembership?.organization.id ?? 'none';
  const timezone = activeMembership?.organization.timezone ?? 'UTC';
  const today = todayInTimeZone(timezone);
  const canManage =
    permissions.includes('leave.policies.manage') || permissions.includes('leave.manage');

  const [draft, setDraft] = useState<AssignmentFilters>(defaultFilters);
  const [applied, setApplied] = useState<AssignmentFilters>(defaultFilters);
  const [endingId, setEndingId] = useState<string | null>(null);
  const [endDate, setEndDate] = useState(today);
  const [endError, setEndError] = useState<string | null>(null);
  const [ending, setEnding] = useState(false);

  const employeesResource = useAsyncData(
    `leave-assignments-employees:${organizationId}`,
    (signal) => fetchLeaveEmployees({ includeTerminated: true }, signal),
  );
  const typesResource = useAsyncData(`leave-assignments-types:${organizationId}`, (signal) =>
    fetchLeaveTypes(signal),
  );

  const employees = employeesResource.status === 'ready' ? employeesResource.data.employees : [];
  const leaveTypes = typesResource.status === 'ready' ? typesResource.data.leaveTypes : [];

  const query: LeavePolicyAssignmentListQuery = {
    includeEnded: applied.includeEnded,
    ...(applied.employeeId !== '' ? { employeeId: applied.employeeId } : {}),
    ...(applied.leaveTypeId !== '' ? { leaveTypeId: applied.leaveTypeId } : {}),
  };

  const resource = useAsyncData(
    `leave-assignments:${organizationId}:${JSON.stringify(query)}`,
    (signal) => fetchLeavePolicyAssignments(query, signal),
  );

  const assignments = resource.status === 'ready' ? resource.data.assignments : [];
  const hasActiveFilters =
    applied.employeeId !== '' || applied.leaveTypeId !== '' || applied.includeEnded;

  const applyFilters = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setApplied(draft);
    setEndingId(null);
    setEndError(null);
  };

  const clearFilters = () => {
    setDraft(defaultFilters);
    setApplied(defaultFilters);
    setEndingId(null);
    setEndError(null);
  };

  const startEnding = (assignment: LeavePolicyAssignment) => {
    setEndingId(assignment.id);
    setEndDate(today >= assignment.effectiveFrom ? today : assignment.effectiveFrom);
    setEndError(null);
  };

  const submitEnd = async (assignment: LeavePolicyAssignment) => {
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
        description: `${assignment.policy.name} for ${assignment.employee.firstName} ${assignment.employee.lastName} ends ${formatIsoDate(parsed.data.effectiveTo)}.`,
      });
      setEndingId(null);
      resource.reload();
    } catch (error) {
      setEndError(describeApiError(error, 'The assignment could not be ended.'));
    } finally {
      setEnding(false);
    }
  };

  return (
    <div className="space-y-6">
      <LeavePageHeader
        eyebrow="Leave configuration"
        title="Leave assignments"
        description="Effective-dated policy assignments across the organization. Each employee keeps one open assignment per leave type, and ended assignments remain in history."
        meta={<Badge tone="neutral">{timezone}</Badge>}
        actions={
          <Link
            to="/leave/policies"
            className={buttonClassName({ variant: 'secondary', size: 'sm' })}
          >
            Leave policies
          </Link>
        }
      />

      <form
        className="space-y-4 border border-ink-900/15 bg-bone-200/35 p-4 sm:p-5"
        onSubmit={applyFilters}
        noValidate
      >
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <SelectField
            id="assignments-filter-employee"
            label="Employee"
            value={draft.employeeId}
            onChange={(event) =>
              setDraft((current) => ({ ...current, employeeId: event.target.value }))
            }
          >
            <option value="">All employees</option>
            {employees.map((employee) => (
              <option key={employee.id} value={employee.id}>
                {employee.firstName} {employee.lastName} · {employee.employeeNumber}
                {employee.status === 'TERMINATED' ? ' (terminated)' : ''}
              </option>
            ))}
          </SelectField>
          <SelectField
            id="assignments-filter-type"
            label="Leave type"
            value={draft.leaveTypeId}
            onChange={(event) =>
              setDraft((current) => ({ ...current, leaveTypeId: event.target.value }))
            }
          >
            <option value="">All leave types</option>
            {leaveTypes.map((type) => (
              <option key={type.id} value={type.id}>
                {type.name} ({type.code}){type.isActive ? '' : ' · inactive'}
              </option>
            ))}
          </SelectField>
          <div className="flex items-end">
            <div className="w-full">
              <LeaveCheckbox
                id="assignments-filter-ended"
                checked={draft.includeEnded}
                onChange={(checked) =>
                  setDraft((current) => ({ ...current, includeEnded: checked }))
                }
                label="Include ended assignments"
                description="Show assignments with an effective end date."
              />
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3 border-t border-ink-900/10 pt-4">
          <Button type="submit" size="sm">
            Apply filters
          </Button>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={clearFilters}
            disabled={!hasActiveFilters && draft.employeeId === '' && draft.leaveTypeId === ''}
          >
            Clear filters
          </Button>
          {resource.status === 'ready' ? (
            <Badge tone="outline" className="ml-auto">
              {assignments.length} {assignments.length === 1 ? 'assignment' : 'assignments'}
            </Badge>
          ) : null}
        </div>
      </form>

      {resource.status === 'loading' ? <LoadingPanel label="Loading leave assignments" /> : null}

      {resource.status === 'error' ? (
        <ErrorPanel
          title="Leave assignments could not be loaded"
          message={describeApiError(resource.error, 'Leave assignments are unavailable.')}
          onRetry={resource.reload}
        />
      ) : null}

      {resource.status === 'ready' ? (
        assignments.length === 0 ? (
          hasActiveFilters ? (
            <div className="border border-ink-900/15 bg-bone-50/60 px-5 py-7">
              <h3 className="font-display text-[26px] leading-tight tracking-[-0.025em] text-ink-950">
                No assignments match these filters.
              </h3>
              <p className="mt-2 text-[11px] leading-6 text-ink-600">
                Clear or adjust the employee, leave type, and ended-assignment filters.
              </p>
            </div>
          ) : (
            <EmptyState
              icon="leave"
              title="No policy assignments yet."
              description="Open a leave policy and assign it to employees. Assignments must fall within the policy effective range and each employee's employment dates."
              action={
                <Link
                  to="/leave/policies"
                  className={buttonClassName({ variant: 'primary', size: 'sm' })}
                >
                  Open leave policies
                </Link>
              }
            />
          )
        ) : (
          <ul className="border-t border-ink-900/15">
            {assignments.map((assignment) => {
              const ended = assignment.effectiveTo !== null && assignment.effectiveTo < today;
              const upcoming = assignment.effectiveFrom > today;
              const isEnding = endingId === assignment.id;
              return (
                <li key={assignment.id} className="border-b border-ink-900/15">
                  <div className="grid gap-3 bg-bone-50/50 px-4 py-4 sm:px-5 xl:grid-cols-[minmax(0,1.2fr)_minmax(200px,1fr)_160px_140px_auto] xl:items-center">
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
                        Policy
                      </p>
                      <Link
                        to={`/leave/policies/${assignment.policy.id}`}
                        className="mt-1 inline-block text-[10px] font-semibold text-ink-800 underline decoration-ink-900/20 underline-offset-2 transition-colors hover:text-clay-600"
                      >
                        {assignment.policy.name}
                      </Link>
                      <p className="mt-0.5 font-mono text-[8px] uppercase tracking-[0.06em] text-ink-500">
                        {assignment.policy.leaveType.name} ({assignment.policy.leaveType.code})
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

                    <div className="flex xl:justify-end">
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
                            id={`assignments-end-date-${assignment.id}`}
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
                              void submitEnd(assignment);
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
        )
      ) : null}

      {!canManage ? (
        <div className="border border-ink-900/15 bg-bone-200/40 px-4 py-3 text-[10px] leading-5 text-ink-600">
          Your role can view leave assignments but not end them. Managing assignments requires the
          leave.policies.manage or leave.manage permission.
        </div>
      ) : null}
    </div>
  );
}
