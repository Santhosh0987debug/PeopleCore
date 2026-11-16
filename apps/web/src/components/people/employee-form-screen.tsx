import {
  employeeCreateInputSchema,
  employeeUpdateInputSchema,
  toValidationIssues,
  type Department,
  type Employee,
  type EmployeeUpdateInput,
  type EmploymentType,
  type JobTitle,
  type OrganizationMember,
} from '@peoplecore/shared';
import { useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/auth-context';
import { FormAlert } from '../auth/form-alert';
import { TextField } from '../auth/field';
import { Icon } from '../icons';
import { Badge } from '../ui/badge';
import { Button, buttonClassName } from '../ui/button';
import { ErrorPanel } from '../ui/error-panel';
import { LoadingPanel } from '../ui/loading-panel';
import { SelectField } from '../ui/select-field';
import { useToast } from '../ui/toast';
import { ApiRequestError } from '../../lib/api';
import { describeApiError } from '../../lib/api-errors';
import { fieldErrorsFromIssues } from '../../lib/auth-form';
import { formatDate } from '../../lib/format';
import {
  EMPLOYMENT_TYPE_OPTIONS,
  employeeName,
  employmentStatusLabel,
  todayIsoDate,
} from '../../lib/people';
import {
  createEmployee,
  fetchDepartments,
  fetchEmployees,
  fetchJobTitles,
  updateEmployee,
} from '../../lib/people-api';
import { fetchOrganizationMembers } from '../../lib/organization-api';
import { useAsyncData } from '../../lib/use-async-data';

interface EmployeeFormScreenProps {
  mode: 'create' | 'edit';
  employee?: Employee;
}

interface FormValues {
  firstName: string;
  lastName: string;
  workEmail: string;
  phone: string;
  profileImageUrl: string;
  departmentId: string;
  jobTitleId: string;
  managerId: string;
  employmentType: EmploymentType;
  joiningDate: string;
  employmentEndDate: string;
  workLocation: string;
  status: 'ACTIVE' | 'ON_LEAVE';
  userId: string;
}

function initialValues(employee: Employee | undefined): FormValues {
  return {
    firstName: employee?.firstName ?? '',
    lastName: employee?.lastName ?? '',
    workEmail: employee?.workEmail ?? '',
    phone: employee?.phone ?? '',
    profileImageUrl: employee?.profileImageUrl ?? '',
    departmentId: employee?.department.id ?? '',
    jobTitleId: employee?.jobTitle.id ?? '',
    managerId: employee?.manager?.id ?? '',
    employmentType: employee?.employmentType ?? 'FULL_TIME',
    joiningDate: employee?.joiningDate ?? todayIsoDate(),
    employmentEndDate: employee?.employmentEndDate ?? '',
    workLocation: employee?.workLocation ?? '',
    status: employee?.status === 'ON_LEAVE' ? 'ON_LEAVE' : 'ACTIVE',
    userId: employee?.user?.id ?? '',
  };
}

function FormSection({
  eyebrow,
  title,
  description,
  children,
}: {
  eyebrow: string;
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <section className="border border-ink-900/15 bg-bone-50/70 p-6 sm:p-7">
      <p className="font-mono text-[8px] uppercase tracking-[0.22em] text-clay-600">{eyebrow}</p>
      <h2 className="mt-2 font-display text-[26px] leading-tight tracking-[-0.025em] text-ink-950">
        {title}
      </h2>
      <p className="mt-2 max-w-xl text-[10px] leading-5 text-ink-500">{description}</p>
      <div className="mt-6 grid gap-5 border-t border-ink-900/10 pt-6 sm:grid-cols-2">
        {children}
      </div>
    </section>
  );
}

export function EmployeeFormScreen({ mode, employee }: EmployeeFormScreenProps) {
  const { activeMembership, hasPermission } = useAuth();
  const canLinkMembers = hasPermission('members.view');
  const organizationId = activeMembership?.organization.id ?? 'none';

  const resource = useAsyncData(
    `people-form:${organizationId}:${employee?.id ?? 'new'}:${canLinkMembers ? 'members' : 'no-members'}`,
    async (signal) => {
      const [departments, jobTitles, employees, members] = await Promise.all([
        fetchDepartments(signal),
        fetchJobTitles(signal),
        fetchEmployees({ pageSize: 100, sortBy: 'name' }, signal),
        canLinkMembers
          ? fetchOrganizationMembers(signal)
          : Promise.resolve({ members: [] as OrganizationMember[] }),
      ]);

      return {
        departments: departments.departments,
        jobTitles: jobTitles.jobTitles,
        managers: employees.employees.filter(
          (candidate) =>
            candidate.id !== employee?.id &&
            (candidate.status !== 'TERMINATED' || candidate.id === employee?.manager?.id),
        ),
        members: members.members,
      };
    },
  );

  if (resource.status === 'loading') {
    return <LoadingPanel label="Loading employee form" />;
  }

  if (resource.status === 'error') {
    return (
      <ErrorPanel
        title="The employee form could not be prepared"
        message={describeApiError(
          resource.error,
          'Departments, job titles, and managers could not be loaded.',
        )}
        onRetry={resource.reload}
      />
    );
  }

  return (
    <EmployeeForm
      key={employee?.id ?? 'new'}
      mode={mode}
      {...(employee ? { employee } : {})}
      departments={resource.data.departments}
      jobTitles={resource.data.jobTitles}
      managers={resource.data.managers}
      members={resource.data.members}
      canLinkMembers={canLinkMembers}
    />
  );
}

interface EmployeeFormProps {
  mode: 'create' | 'edit';
  employee?: Employee;
  departments: Department[];
  jobTitles: JobTitle[];
  managers: Employee[];
  members: OrganizationMember[];
  canLinkMembers: boolean;
}

function EmployeeForm({
  mode,
  employee,
  departments,
  jobTitles,
  managers,
  members,
  canLinkMembers,
}: EmployeeFormProps) {
  const navigate = useNavigate();
  const { notify } = useToast();
  const [values, setValues] = useState<FormValues>(() => initialValues(employee));
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const setValue = <Key extends keyof FormValues>(key: Key, value: FormValues[Key]) => {
    setValues((current) => ({ ...current, [key]: value }));
  };

  const activeDepartments = departments.filter(
    (department) => department.isActive || department.id === employee?.department.id,
  );
  const activeJobTitles = jobTitles.filter(
    (jobTitle) => jobTitle.isActive || jobTitle.id === employee?.jobTitle.id,
  );

  if (activeDepartments.length === 0 || activeJobTitles.length === 0) {
    return (
      <section className="border border-ink-900/15 bg-bone-50/70 p-7 sm:p-9">
        <span className="grid h-11 w-11 place-items-center border border-ink-900/15 bg-bone-200/50 text-ink-600">
          <Icon name="organization" className="h-5 w-5" />
        </span>
        <h1 className="mt-5 font-display text-[32px] leading-[1] tracking-[-0.03em] text-ink-950">
          Set up the structure first.
        </h1>
        <p className="mt-3 max-w-xl text-[11px] leading-6 text-ink-600">
          Every employee needs an active department and job title. Add both, then return to create
          the employee record.
        </p>
        <div className="mt-6 flex flex-wrap gap-2.5">
          <Link to="/people/departments" className={buttonClassName({ size: 'sm' })}>
            <Icon name="building" className="h-3.5 w-3.5" />
            Departments
          </Link>
          <Link
            to="/people/job-titles"
            className={buttonClassName({ variant: 'secondary', size: 'sm' })}
          >
            <Icon name="briefcase" className="h-3.5 w-3.5" />
            Job titles
          </Link>
        </div>
      </section>
    );
  }

  const handleError = (error: unknown, fallback: string) => {
    if (error instanceof ApiRequestError && error.issues.length > 0) {
      setFieldErrors(fieldErrorsFromIssues(error.issues));
      setFormError(null);
      return;
    }

    setFormError(describeApiError(error, fallback));
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (saving) {
      return;
    }

    const payload = {
      firstName: values.firstName,
      lastName: values.lastName,
      workEmail: values.workEmail,
      phone: values.phone.trim() === '' ? null : values.phone,
      profileImageUrl: values.profileImageUrl.trim() === '' ? null : values.profileImageUrl,
      departmentId: values.departmentId,
      jobTitleId: values.jobTitleId,
      managerId: values.managerId === '' ? null : values.managerId,
      employmentType: values.employmentType,
      joiningDate: values.joiningDate,
      employmentEndDate: values.employmentEndDate === '' ? null : values.employmentEndDate,
      workLocation: values.workLocation,
      userId: values.userId === '' ? null : values.userId,
    };

    setFieldErrors({});
    setFormError(null);

    if (mode === 'create') {
      const parsed = employeeCreateInputSchema.safeParse(payload);
      if (!parsed.success) {
        setFieldErrors(fieldErrorsFromIssues(toValidationIssues(parsed.error)));
        return;
      }

      setSaving(true);
      try {
        const result = await createEmployee(parsed.data);
        notify({
          tone: 'success',
          title: 'Employee created',
          description: `${result.employee.firstName} ${result.employee.lastName} was added as ${result.employee.employeeNumber}.`,
        });
        void navigate(`/people/${result.employee.id}`);
      } catch (error) {
        handleError(error, 'The employee could not be created.');
      } finally {
        setSaving(false);
      }
      return;
    }

    if (!employee) {
      setFormError('The employee record is missing.');
      return;
    }

    const updateInput: EmployeeUpdateInput = {
      ...payload,
      status: values.status,
      ...(canLinkMembers ? {} : { userId: undefined }),
    };

    const parsed = employeeUpdateInputSchema.safeParse(updateInput);
    if (!parsed.success) {
      setFieldErrors(fieldErrorsFromIssues(toValidationIssues(parsed.error)));
      return;
    }

    setSaving(true);
    try {
      const result = await updateEmployee(employee.id, parsed.data);
      notify({
        tone: 'success',
        title: 'Employee updated',
        description: `${employeeName(result.employee)}’s record was saved.`,
      });
      void navigate(`/people/${employee.id}`);
    } catch (error) {
      handleError(error, 'The employee could not be updated.');
    } finally {
      setSaving(false);
    }
  };

  const cancelTo = employee ? `/people/${employee.id}` : '/people';

  return (
    <form className="space-y-5" onSubmit={(event) => void handleSubmit(event)} noValidate>
      <div className="flex flex-col gap-3 border-b border-ink-900/15 pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <Link
            to={cancelTo}
            className="inline-flex items-center gap-1.5 font-mono text-[8px] uppercase tracking-[0.16em] text-ink-500 transition-colors hover:text-clay-600"
          >
            <Icon name="arrow-right" className="h-3 w-3 rotate-180" />
            {employee ? 'Back to profile' : 'All employees'}
          </Link>
          <h1 className="mt-3 font-display text-[34px] leading-none tracking-[-0.03em] text-ink-950">
            {mode === 'create'
              ? 'Add an employee'
              : employee
                ? `Edit ${employeeName(employee)}`
                : 'Edit employee'}
          </h1>
          <p className="mt-2 max-w-xl text-[10px] leading-5 text-ink-500">
            {mode === 'create'
              ? 'Employee numbers are generated automatically. The work email identifies the person within this organization.'
              : 'Changes are recorded in the audit log with before and after values.'}
          </p>
        </div>
        {employee ? <Badge tone="brass">{employee.employeeNumber}</Badge> : null}
      </div>

      {formError ? <FormAlert message={formError} /> : null}

      <FormSection
        eyebrow="Identity"
        title="Who is this person?"
        description="Names and contact details appear in the directory and on the employee profile."
      >
        <TextField
          id="employee-first-name"
          label="First name"
          value={values.firstName}
          onChange={(event) => {
            setValue('firstName', event.target.value);
          }}
          error={fieldErrors.firstName}
          autoComplete="given-name"
          required
        />
        <TextField
          id="employee-last-name"
          label="Last name"
          value={values.lastName}
          onChange={(event) => {
            setValue('lastName', event.target.value);
          }}
          error={fieldErrors.lastName}
          autoComplete="family-name"
          required
        />
        <TextField
          id="employee-work-email"
          label="Work email"
          type="email"
          value={values.workEmail}
          onChange={(event) => {
            setValue('workEmail', event.target.value);
          }}
          error={fieldErrors.workEmail}
          hint="Unique within this organization"
          autoComplete="email"
          required
        />
        <TextField
          id="employee-phone"
          label="Phone"
          type="tel"
          value={values.phone}
          onChange={(event) => {
            setValue('phone', event.target.value);
          }}
          error={fieldErrors.phone}
          hint="Optional"
          autoComplete="tel"
        />
        <TextField
          id="employee-work-location"
          label="Work location"
          value={values.workLocation}
          onChange={(event) => {
            setValue('workLocation', event.target.value);
          }}
          error={fieldErrors.workLocation}
          placeholder="London, remote, or a site name"
          required
        />
        <TextField
          id="employee-profile-image"
          label="Profile image URL"
          value={values.profileImageUrl}
          onChange={(event) => {
            setValue('profileImageUrl', event.target.value);
          }}
          error={fieldErrors.profileImageUrl}
          hint="Optional"
          placeholder="https://…"
        />
      </FormSection>

      <FormSection
        eyebrow="Position"
        title="Where do they sit?"
        description="Department and job title are required. Reporting lines are optional but cannot contain cycles."
      >
        <SelectField
          id="employee-department"
          label="Department"
          value={values.departmentId}
          onChange={(event) => {
            setValue('departmentId', event.target.value);
          }}
          error={fieldErrors.departmentId}
          required
        >
          <option value="">Select a department</option>
          {activeDepartments.map((department) => (
            <option key={department.id} value={department.id}>
              {department.name} · {department.code}
            </option>
          ))}
        </SelectField>
        <SelectField
          id="employee-job-title"
          label="Job title"
          value={values.jobTitleId}
          onChange={(event) => {
            setValue('jobTitleId', event.target.value);
          }}
          error={fieldErrors.jobTitleId}
          hint="Titles may be organization-wide"
          required
        >
          <option value="">Select a job title</option>
          {activeJobTitles.map((jobTitle) => (
            <option key={jobTitle.id} value={jobTitle.id}>
              {jobTitle.title} · {jobTitle.code}
            </option>
          ))}
        </SelectField>
        <SelectField
          id="employee-manager"
          label="Reporting manager"
          value={values.managerId}
          onChange={(event) => {
            setValue('managerId', event.target.value);
          }}
          error={fieldErrors.managerId}
          hint="Optional"
        >
          <option value="">No manager</option>
          {managers.map((manager) => (
            <option key={manager.id} value={manager.id}>
              {employeeName(manager)} · {manager.employeeNumber}
              {manager.status === 'TERMINATED' ? ' · terminated' : ''}
            </option>
          ))}
        </SelectField>
        <SelectField
          id="employee-employment-type"
          label="Employment type"
          value={values.employmentType}
          onChange={(event) => {
            setValue('employmentType', event.target.value as EmploymentType);
          }}
          error={fieldErrors.employmentType}
          required
        >
          {EMPLOYMENT_TYPE_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </SelectField>
        {mode === 'edit' ? (
          <SelectField
            id="employee-status"
            label="Employment status"
            value={values.status}
            onChange={(event) => {
              setValue('status', event.target.value as 'ACTIVE' | 'ON_LEAVE');
            }}
            error={fieldErrors.status}
            hint="Termination uses the lifecycle action on the profile"
          >
            <option value="ACTIVE">Active</option>
            <option value="ON_LEAVE">On leave</option>
          </SelectField>
        ) : null}
      </FormSection>

      <FormSection
        eyebrow="Dates"
        title="When does the record apply?"
        description="The joining date is required. An end date is optional and can also be set when the employee is terminated."
      >
        <TextField
          id="employee-joining-date"
          label="Joining date"
          type="date"
          value={values.joiningDate}
          onChange={(event) => {
            setValue('joiningDate', event.target.value);
          }}
          error={fieldErrors.joiningDate}
          required
        />
        <TextField
          id="employee-end-date"
          label="Employment end date"
          type="date"
          value={values.employmentEndDate}
          onChange={(event) => {
            setValue('employmentEndDate', event.target.value);
          }}
          error={fieldErrors.employmentEndDate}
          hint="Optional"
        />
        {employee?.joiningDate ? (
          <p className="text-[9px] leading-5 text-ink-500 sm:col-span-2">
            Currently joined {formatDate(employee.joiningDate)}.
          </p>
        ) : null}
      </FormSection>

      {canLinkMembers ? (
        <FormSection
          eyebrow="Access"
          title="Link a login"
          description="A login is optional. Only people with an active membership in this organization can be linked, and one login belongs to one employee."
        >
          <SelectField
            id="employee-user"
            label="Linked user"
            value={values.userId}
            onChange={(event) => {
              setValue('userId', event.target.value);
            }}
            error={fieldErrors.userId}
            hint="Optional"
          >
            <option value="">No linked login</option>
            {members.map((member) => (
              <option key={member.id} value={member.user.id}>
                {member.user.firstName} {member.user.lastName} · {member.user.email}
              </option>
            ))}
          </SelectField>
        </FormSection>
      ) : null}

      <div className="flex flex-wrap items-center gap-3 border-t border-ink-900/15 pt-5">
        <Button type="submit" size="sm" disabled={saving}>
          {saving ? 'Saving…' : mode === 'create' ? 'Create employee' : 'Save changes'}
        </Button>
        <Link to={cancelTo} className={buttonClassName({ variant: 'secondary', size: 'sm' })}>
          Cancel
        </Link>
        {mode === 'edit' && employee ? (
          <p className="font-mono text-[8px] uppercase tracking-[0.1em] text-ink-400">
            {employee.status === 'ON_LEAVE'
              ? `Status: ${employmentStatusLabel(employee.status)}`
              : `Employee ${employee.employeeNumber}`}
          </p>
        ) : null}
      </div>
    </form>
  );
}
