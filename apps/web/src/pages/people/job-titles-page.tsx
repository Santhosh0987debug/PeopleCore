import {
  jobTitleCreateInputSchema,
  jobTitleUpdateInputSchema,
  toValidationIssues,
  type Department,
  type JobTitle,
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
import {
  createJobTitle,
  fetchDepartments,
  fetchJobTitles,
  setJobTitleStatus,
  updateJobTitle,
} from '../../lib/people-api';
import { useAsyncData } from '../../lib/use-async-data';

export function JobTitlesPage() {
  const { activeMembership, hasPermission } = useAuth();
  const canManage = hasPermission('job_titles.manage');
  const organizationId = activeMembership?.organization.id ?? 'none';
  const { notify } = useToast();
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<JobTitle | null>(null);
  const [pendingDeactivation, setPendingDeactivation] = useState<JobTitle | null>(null);
  const [deactivating, setDeactivating] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const resource = useAsyncData(`job-titles:${organizationId}`, (signal) => fetchJobTitles(signal));

  const departmentsResource = useAsyncData(`job-title-departments:${organizationId}`, (signal) =>
    fetchDepartments(signal),
  );

  const jobTitles = resource.status === 'ready' ? resource.data.jobTitles : [];
  const departments =
    departmentsResource.status === 'ready' ? departmentsResource.data.departments : [];

  const openCreate = () => {
    setEditing(null);
    setShowForm(true);
  };

  const openEdit = (jobTitle: JobTitle) => {
    setEditing(jobTitle);
    setShowForm(true);
  };

  const handleActivate = async (jobTitle: JobTitle) => {
    setBusyId(jobTitle.id);
    setStatusError(null);
    try {
      await setJobTitleStatus(jobTitle.id, { isActive: true });
      resource.reload();
      notify({
        tone: 'success',
        title: 'Job title activated',
        description: `${jobTitle.title} is available for employee assignments again.`,
      });
    } catch (error) {
      setStatusError(describeApiError(error, 'The job title could not be activated.'));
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
      await setJobTitleStatus(pendingDeactivation.id, { isActive: false });
      notify({
        tone: 'success',
        title: 'Job title deactivated',
        description: `${pendingDeactivation.title} remains in history but cannot receive new assignments.`,
      });
      setPendingDeactivation(null);
      resource.reload();
    } catch (error) {
      setStatusError(describeApiError(error, 'The job title could not be deactivated.'));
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
            Job titles
          </h2>
          <p className="mt-2 max-w-xl text-[10px] leading-5 text-ink-500">
            Job titles describe the work itself and may belong to a department or apply across the
            organization. Active employees block deactivation; history is preserved.
          </p>
        </div>
        {canManage ? (
          <Button size="sm" onClick={openCreate}>
            <Icon name="plus" className="h-3.5 w-3.5" />
            New job title
          </Button>
        ) : null}
      </div>

      {showForm && canManage ? (
        <JobTitleFormPanel
          key={editing?.id ?? 'new'}
          {...(editing ? { jobTitle: editing } : {})}
          departments={departments}
          onSaved={(jobTitle) => {
            setShowForm(false);
            setEditing(null);
            resource.reload();
            notify({
              tone: 'success',
              title: editing ? 'Job title updated' : 'Job title created',
              description: `${jobTitle.title} · ${jobTitle.code}`,
            });
          }}
          onCancel={() => {
            setShowForm(false);
            setEditing(null);
          }}
        />
      ) : null}

      {statusError && !pendingDeactivation ? <FormAlert message={statusError} /> : null}

      {resource.status === 'loading' ? <LoadingPanel label="Loading job titles" /> : null}

      {resource.status === 'error' ? (
        <ErrorPanel
          title="Job titles could not be loaded"
          message={describeApiError(resource.error, 'The job-title directory is unavailable.')}
          onRetry={resource.reload}
        />
      ) : null}

      {resource.status === 'ready' ? (
        jobTitles.length === 0 ? (
          <EmptyState
            icon="briefcase"
            title="No job titles yet."
            description="Every employee needs an active job title. Create the first one before adding employees."
            action={
              canManage ? (
                <Button size="sm" onClick={openCreate}>
                  <Icon name="plus" className="h-3.5 w-3.5" />
                  Create a job title
                </Button>
              ) : undefined
            }
          />
        ) : (
          <ul className="border-t border-ink-900/15">
            {jobTitles.map((jobTitle) => (
              <li key={jobTitle.id} className="border-b border-ink-900/15">
                <div className="grid gap-4 bg-bone-50/50 px-4 py-4 sm:grid-cols-[minmax(0,1.5fr)_minmax(150px,0.8fr)_150px_110px_auto] sm:items-center sm:px-5">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-[11px] font-semibold text-ink-900">{jobTitle.title}</p>
                      <span className="font-mono text-[8px] uppercase tracking-[0.1em] text-ink-400">
                        {jobTitle.code}
                      </span>
                    </div>
                    <p className="mt-1 line-clamp-2 text-[9px] leading-4 text-ink-500">
                      {jobTitle.description ?? 'No description provided.'}
                    </p>
                  </div>

                  <div>
                    <p className="font-mono text-[7px] uppercase tracking-[0.12em] text-ink-400 sm:hidden">
                      Department
                    </p>
                    <p className="truncate text-[10px] font-semibold text-ink-800">
                      {jobTitle.department ? jobTitle.department.name : 'Organization-wide'}
                    </p>
                  </div>

                  <div>
                    <p className="font-mono text-[7px] uppercase tracking-[0.12em] text-ink-400 sm:hidden">
                      Employees
                    </p>
                    <p className="font-mono text-[8px] uppercase tracking-[0.1em] text-ink-600">
                      {jobTitle.activeEmployeeCount} active · {jobTitle.employeeCount} total
                    </p>
                  </div>

                  <div>
                    <Badge tone={jobTitle.isActive ? 'sage' : 'danger'}>
                      {jobTitle.isActive ? 'Active' : 'Inactive'}
                    </Badge>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                    {canManage ? (
                      <>
                        <Button size="sm" variant="secondary" onClick={() => openEdit(jobTitle)}>
                          Edit
                        </Button>
                        {jobTitle.isActive ? (
                          <Button
                            size="sm"
                            variant="secondary"
                            className="border-clay-500/40 text-clay-700 hover:border-clay-600"
                            disabled={jobTitle.activeEmployeeCount > 0 || busyId === jobTitle.id}
                            title={
                              jobTitle.activeEmployeeCount > 0
                                ? 'Reassign or terminate active employees before deactivating this job title.'
                                : 'Deactivate this job title'
                            }
                            onClick={() => {
                              setStatusError(null);
                              setPendingDeactivation(jobTitle);
                            }}
                          >
                            Deactivate
                          </Button>
                        ) : (
                          <Button
                            size="sm"
                            variant="secondary"
                            disabled={busyId === jobTitle.id}
                            onClick={() => {
                              void handleActivate(jobTitle);
                            }}
                          >
                            {busyId === jobTitle.id ? 'Activating…' : 'Activate'}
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
            Your role can view job titles but not change them. The job_titles.manage permission is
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
        title={`Deactivate ${pendingDeactivation?.title ?? 'this job title'}?`}
        description="The job title stays in history and existing records keep their reference. New employees cannot use it until it is activated again."
        confirmLabel="Deactivate job title"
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

interface JobTitleFormPanelProps {
  jobTitle?: JobTitle;
  departments: Department[];
  onSaved: (jobTitle: JobTitle) => void;
  onCancel: () => void;
}

function JobTitleFormPanel({ jobTitle, departments, onSaved, onCancel }: JobTitleFormPanelProps) {
  const [title, setTitle] = useState(jobTitle?.title ?? '');
  const [code, setCode] = useState(jobTitle?.code ?? '');
  const [description, setDescription] = useState(jobTitle?.description ?? '');
  const [departmentId, setDepartmentId] = useState(jobTitle?.department?.id ?? '');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const selectableDepartments = departments.filter(
    (department) => department.isActive || department.id === jobTitle?.department?.id,
  );

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (saving) {
      return;
    }

    const payload = {
      title,
      code,
      description: description.trim() === '' ? null : description,
      departmentId: departmentId === '' ? null : departmentId,
    };

    setFieldErrors({});
    setFormError(null);

    setSaving(true);
    try {
      if (jobTitle) {
        const parsed = jobTitleUpdateInputSchema.safeParse(payload);
        if (!parsed.success) {
          setFieldErrors(fieldErrorsFromIssues(toValidationIssues(parsed.error)));
          return;
        }

        const result = await updateJobTitle(jobTitle.id, parsed.data);
        onSaved(result.jobTitle);
      } else {
        const parsed = jobTitleCreateInputSchema.safeParse(payload);
        if (!parsed.success) {
          setFieldErrors(fieldErrorsFromIssues(toValidationIssues(parsed.error)));
          return;
        }

        const result = await createJobTitle(parsed.data);
        onSaved(result.jobTitle);
      }
    } catch (error) {
      if (error instanceof ApiRequestError && error.issues.length > 0) {
        setFieldErrors(fieldErrorsFromIssues(error.issues));
      } else if (error instanceof ApiRequestError && error.code === 'JOB_TITLE_CODE_IN_USE') {
        setFieldErrors({ code: error.message });
      } else {
        setFormError(describeApiError(error, 'The job title could not be saved.'));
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
            {jobTitle ? 'Edit job title' : 'New job title'}
          </p>
          <h3 className="mt-2 font-display text-[26px] leading-tight tracking-[-0.025em] text-ink-950">
            {jobTitle ? jobTitle.title : 'Name the work.'}
          </h3>
        </div>
        <Badge tone="outline">{jobTitle ? 'Updating' : 'Draft'}</Badge>
      </div>

      <form className="mt-5 space-y-4" onSubmit={(event) => void handleSubmit(event)} noValidate>
        {formError ? <FormAlert message={formError} /> : null}

        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            id="job-title-name"
            label="Title"
            value={title}
            onChange={(event) => {
              setTitle(event.target.value);
            }}
            error={fieldErrors.title}
            required
          />
          <TextField
            id="job-title-code"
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
            id="job-title-description"
            label="Description"
            value={description}
            onChange={(event) => {
              setDescription(event.target.value);
            }}
            error={fieldErrors.description}
            hint="Optional"
          />
          <SelectField
            id="job-title-department"
            label="Department"
            value={departmentId}
            onChange={(event) => {
              setDepartmentId(event.target.value);
            }}
            error={fieldErrors.departmentId}
            hint="Optional; organization-wide titles leave this empty"
          >
            <option value="">Organization-wide</option>
            {selectableDepartments.map((department) => (
              <option key={department.id} value={department.id}>
                {department.name} · {department.code}
              </option>
            ))}
          </SelectField>
        </div>

        <div className="flex flex-wrap items-center gap-3 border-t border-ink-900/10 pt-4">
          <Button type="submit" size="sm" disabled={saving}>
            {saving ? 'Saving…' : jobTitle ? 'Save job title' : 'Create job title'}
          </Button>
          <Button type="button" variant="secondary" size="sm" onClick={onCancel} disabled={saving}>
            Cancel
          </Button>
        </div>
      </form>
    </section>
  );
}
