import {
  departmentCreateInputSchema,
  departmentUpdateInputSchema,
  toValidationIssues,
  type Department,
  type Employee,
} from '@peoplecore/shared';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../auth/auth-context';
import { FormAlert } from '../../components/auth/form-alert';
import { TextField } from '../../components/auth/field';
import { Icon } from '../../components/icons';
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
import { employeeName } from '../../lib/people';
import {
  createDepartment,
  fetchDepartments,
  fetchEmployees,
  setDepartmentStatus,
  updateDepartment,
} from '../../lib/people-api';
import { useAsyncData } from '../../lib/use-async-data';

export function DepartmentsPage() {
  const { activeMembership, hasPermission } = useAuth();
  const canManage = hasPermission('departments.manage');
  const organizationId = activeMembership?.organization.id ?? 'none';
  const { notify } = useToast();
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Department | null>(null);
  const [pendingDeactivation, setPendingDeactivation] = useState<Department | null>(null);
  const [deactivating, setDeactivating] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const resource = useAsyncData(`departments:${organizationId}`, (signal) =>
    fetchDepartments(signal),
  );

  const employeesResource = useAsyncData(
    `department-heads:${organizationId}:${canManage ? 'manage' : 'read'}`,
    (signal) =>
      canManage
        ? fetchEmployees({ pageSize: 100, sortBy: 'name' }, signal)
        : Promise.resolve({ employees: [] as Employee[] }),
  );

  const departments = resource.status === 'ready' ? resource.data.departments : [];
  const headCandidates =
    employeesResource.status === 'ready'
      ? employeesResource.data.employees.filter((employee) => employee.status !== 'TERMINATED')
      : [];

  const openCreate = () => {
    setEditing(null);
    setShowForm(true);
  };

  const openEdit = (department: Department) => {
    setEditing(department);
    setShowForm(true);
  };

  const handleActivate = async (department: Department) => {
    setBusyId(department.id);
    setStatusError(null);
    try {
      await setDepartmentStatus(department.id, { isActive: true });
      resource.reload();
      notify({
        tone: 'success',
        title: 'Department activated',
        description: `${department.name} is available for employee assignments again.`,
      });
    } catch (error) {
      setStatusError(describeApiError(error, 'The department could not be activated.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleDeactivate = async () => {
    if (!pendingDeactivation || deactivating) {
      return;
    }

    setDeactivating(true);
    setStatusError(null);
    try {
      await setDepartmentStatus(pendingDeactivation.id, { isActive: false });
      notify({
        tone: 'success',
        title: 'Department deactivated',
        description: `${pendingDeactivation.name} remains in history but cannot receive new assignments.`,
      });
      setPendingDeactivation(null);
      resource.reload();
    } catch (error) {
      setStatusError(describeApiError(error, 'The department could not be deactivated.'));
    } finally {
      setDeactivating(false);
    }
  };

  return (
    <section className="space-y-5">
      <div className="flex flex-col gap-4 border-b border-ink-900/15 pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="font-mono text-[8px] uppercase tracking-[0.22em] text-clay-600">
            Organization structure
          </p>
          <h2 className="mt-2 font-display text-[32px] leading-none tracking-[-0.03em] text-ink-950">
            Departments
          </h2>
          <p className="mt-2 max-w-xl text-[10px] leading-5 text-ink-500">
            Departments organize employees and job titles. A department with active employees cannot
            be deactivated; historical references are preserved.
          </p>
        </div>
        {canManage ? (
          <Button size="sm" onClick={openCreate}>
            <Icon name="plus" className="h-3.5 w-3.5" />
            New department
          </Button>
        ) : null}
      </div>

      {showForm && canManage ? (
        <DepartmentFormPanel
          key={editing?.id ?? 'new'}
          {...(editing ? { department: editing } : {})}
          headCandidates={headCandidates}
          onSaved={(department) => {
            setShowForm(false);
            setEditing(null);
            resource.reload();
            notify({
              tone: 'success',
              title: editing ? 'Department updated' : 'Department created',
              description: `${department.name} · ${department.code}`,
            });
          }}
          onCancel={() => {
            setShowForm(false);
            setEditing(null);
          }}
        />
      ) : null}

      {statusError && !pendingDeactivation ? <FormAlert message={statusError} /> : null}

      {resource.status === 'loading' ? <LoadingPanel label="Loading departments" /> : null}

      {resource.status === 'error' ? (
        <ErrorPanel
          title="Departments could not be loaded"
          message={describeApiError(resource.error, 'The department directory is unavailable.')}
          onRetry={resource.reload}
        />
      ) : null}

      {resource.status === 'ready' ? (
        departments.length === 0 ? (
          <EmptyState
            icon="building"
            title="No departments yet."
            description="Departments are required before employees can be added. Create the first one to start shaping the organization."
            action={
              canManage ? (
                <Button size="sm" onClick={openCreate}>
                  <Icon name="plus" className="h-3.5 w-3.5" />
                  Create a department
                </Button>
              ) : undefined
            }
          />
        ) : (
          <ul className="border-t border-ink-900/15">
            {departments.map((department) => (
              <li key={department.id} className="border-b border-ink-900/15">
                <div className="grid gap-4 bg-bone-50/50 px-4 py-4 sm:grid-cols-[minmax(0,1.5fr)_minmax(140px,0.8fr)_150px_110px_auto] sm:items-center sm:px-5">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-[11px] font-semibold text-ink-900">{department.name}</p>
                      <span className="font-mono text-[8px] uppercase tracking-[0.1em] text-ink-400">
                        {department.code}
                      </span>
                    </div>
                    <p className="mt-1 line-clamp-2 text-[9px] leading-4 text-ink-500">
                      {department.description ?? 'No description provided.'}
                    </p>
                  </div>

                  <div>
                    <p className="font-mono text-[7px] uppercase tracking-[0.12em] text-ink-400 sm:hidden">
                      Head
                    </p>
                    <p className="truncate text-[10px] font-semibold text-ink-800">
                      {department.headEmployee
                        ? `${department.headEmployee.firstName} ${department.headEmployee.lastName}`
                        : 'No head'}
                    </p>
                  </div>

                  <div>
                    <p className="font-mono text-[7px] uppercase tracking-[0.12em] text-ink-400 sm:hidden">
                      Employees
                    </p>
                    <p className="font-mono text-[8px] uppercase tracking-[0.1em] text-ink-600">
                      {department.activeEmployeeCount} active · {department.employeeCount} total
                    </p>
                    <p className="mt-1 text-[9px] text-ink-500">
                      {department.jobTitleCount}{' '}
                      {department.jobTitleCount === 1 ? 'job title' : 'job titles'}
                    </p>
                  </div>

                  <div>
                    <Badge tone={department.isActive ? 'sage' : 'danger'}>
                      {department.isActive ? 'Active' : 'Inactive'}
                    </Badge>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                    {canManage ? (
                      <>
                        <Button size="sm" variant="secondary" onClick={() => openEdit(department)}>
                          Edit
                        </Button>
                        {department.isActive ? (
                          <Button
                            size="sm"
                            variant="secondary"
                            className="border-clay-500/40 text-clay-700 hover:border-clay-600"
                            disabled={
                              department.activeEmployeeCount > 0 || busyId === department.id
                            }
                            title={
                              department.activeEmployeeCount > 0
                                ? 'Reassign or terminate active employees before deactivating this department.'
                                : 'Deactivate this department'
                            }
                            onClick={() => {
                              setStatusError(null);
                              setPendingDeactivation(department);
                            }}
                          >
                            Deactivate
                          </Button>
                        ) : (
                          <Button
                            size="sm"
                            variant="secondary"
                            disabled={busyId === department.id}
                            onClick={() => {
                              void handleActivate(department);
                            }}
                          >
                            {busyId === department.id ? 'Activating…' : 'Activate'}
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
            Your role can view departments but not change them. The departments.manage permission is
            required for structural changes.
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
        title={`Deactivate ${pendingDeactivation?.name ?? 'this department'}?`}
        description="The department stays in history and existing records keep their reference. New employees and job titles cannot use it until it is activated again."
        confirmLabel="Deactivate department"
        busy={deactivating}
        error={statusError}
        onConfirm={() => {
          void handleDeactivate();
        }}
        onCancel={() => {
          if (!deactivating) {
            setPendingDeactivation(null);
            setStatusError(null);
          }
        }}
      />
    </section>
  );
}

interface DepartmentFormPanelProps {
  department?: Department;
  headCandidates: Employee[];
  onSaved: (department: Department) => void;
  onCancel: () => void;
}

function DepartmentFormPanel({
  department,
  headCandidates,
  onSaved,
  onCancel,
}: DepartmentFormPanelProps) {
  const [name, setName] = useState(department?.name ?? '');
  const [code, setCode] = useState(department?.code ?? '');
  const [description, setDescription] = useState(department?.description ?? '');
  const [headEmployeeId, setHeadEmployeeId] = useState(department?.headEmployee?.id ?? '');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (saving) {
      return;
    }

    const payload = {
      name,
      code,
      description: description.trim() === '' ? null : description,
      headEmployeeId: headEmployeeId === '' ? null : headEmployeeId,
    };

    setFieldErrors({});
    setFormError(null);

    setSaving(true);
    try {
      if (department) {
        const parsed = departmentUpdateInputSchema.safeParse(payload);
        if (!parsed.success) {
          setFieldErrors(fieldErrorsFromIssues(toValidationIssues(parsed.error)));
          return;
        }

        const result = await updateDepartment(department.id, parsed.data);
        onSaved(result.department);
      } else {
        const parsed = departmentCreateInputSchema.safeParse(payload);
        if (!parsed.success) {
          setFieldErrors(fieldErrorsFromIssues(toValidationIssues(parsed.error)));
          return;
        }

        const result = await createDepartment(parsed.data);
        onSaved(result.department);
      }
    } catch (error) {
      if (error instanceof ApiRequestError && error.issues.length > 0) {
        setFieldErrors(fieldErrorsFromIssues(error.issues));
      } else if (error instanceof ApiRequestError && error.code === 'DEPARTMENT_CODE_IN_USE') {
        setFieldErrors({ code: error.message });
      } else {
        setFormError(describeApiError(error, 'The department could not be saved.'));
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
            {department ? 'Edit department' : 'New department'}
          </p>
          <h3 className="mt-2 font-display text-[26px] leading-tight tracking-[-0.025em] text-ink-950">
            {department ? department.name : 'Define the structure.'}
          </h3>
        </div>
        <Badge tone="outline">{department ? 'Updating' : 'Draft'}</Badge>
      </div>

      <form className="mt-5 space-y-4" onSubmit={(event) => void handleSubmit(event)} noValidate>
        {formError ? <FormAlert message={formError} /> : null}

        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            id="department-name"
            label="Name"
            value={name}
            onChange={(event) => {
              setName(event.target.value);
            }}
            error={fieldErrors.name}
            required
          />
          <TextField
            id="department-code"
            label="Code"
            value={code}
            onChange={(event) => {
              setCode(event.target.value);
            }}
            error={fieldErrors.code}
            hint="Unique per organization; stored uppercase"
            required
          />
          <TextField
            id="department-description"
            label="Description"
            value={description}
            onChange={(event) => {
              setDescription(event.target.value);
            }}
            error={fieldErrors.description}
            hint="Optional"
          />
          <SelectField
            id="department-head"
            label="Department head"
            value={headEmployeeId}
            onChange={(event) => {
              setHeadEmployeeId(event.target.value);
            }}
            error={fieldErrors.headEmployeeId}
            hint="Optional; terminated employees cannot lead a department"
          >
            <option value="">No head</option>
            {headCandidates.map((employee) => (
              <option key={employee.id} value={employee.id}>
                {employeeName(employee)} · {employee.employeeNumber}
              </option>
            ))}
          </SelectField>
        </div>

        <div className="flex flex-wrap items-center gap-3 border-t border-ink-900/10 pt-4">
          <Button type="submit" size="sm" disabled={saving}>
            {saving ? 'Saving…' : department ? 'Save department' : 'Create department'}
          </Button>
          <Button type="button" variant="secondary" size="sm" onClick={onCancel} disabled={saving}>
            Cancel
          </Button>
        </div>
      </form>
    </section>
  );
}
