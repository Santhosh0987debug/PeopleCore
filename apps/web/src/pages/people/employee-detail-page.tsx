import type { Employee } from '@peoplecore/shared';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useAuth } from '../../auth/auth-context';
import { Icon } from '../../components/icons';
import {
  EmploymentStatusBadge,
  EmploymentTypeBadge,
} from '../../components/people/employee-badges';
import { Badge } from '../../components/ui/badge';
import { Button, buttonClassName } from '../../components/ui/button';
import { ConfirmDialog } from '../../components/ui/confirm-dialog';
import { ErrorPanel } from '../../components/ui/error-panel';
import { LoadingPanel } from '../../components/ui/loading-panel';
import { useToast } from '../../components/ui/toast';
import { describeApiError } from '../../lib/api-errors';
import { formatDate } from '../../lib/format';
import {
  employeeInitials,
  employeeName,
  employmentTypeLabel,
  todayIsoDate,
} from '../../lib/people';
import { fetchEmployee, restoreEmployee, terminateEmployee } from '../../lib/people-api';
import { useAsyncData } from '../../lib/use-async-data';

function DetailItem({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="font-mono text-[7px] uppercase tracking-[0.14em] text-ink-400">{label}</dt>
      <dd className="mt-1 text-[11px] font-semibold leading-5 text-ink-800">{children}</dd>
    </div>
  );
}

export function EmployeeDetailPage() {
  const { employeeId } = useParams<{ employeeId: string }>();
  const { activeMembership } = useAuth();
  const organizationId = activeMembership?.organization.id ?? 'none';
  const resource = useAsyncData(
    `employee:${organizationId}:${employeeId ?? 'missing'}`,
    (signal) =>
      employeeId
        ? fetchEmployee(employeeId, signal)
        : Promise.reject(new Error('Employee identifier is missing.')),
  );

  if (resource.status === 'loading') {
    return <LoadingPanel label="Loading employee" />;
  }

  if (resource.status === 'error') {
    return (
      <div className="space-y-5">
        <ErrorPanel
          title="Employee unavailable"
          message={describeApiError(
            resource.error,
            'That employee could not be found in this organization.',
          )}
          onRetry={resource.reload}
        />
        <Link to="/people" className={buttonClassName({ variant: 'secondary', size: 'sm' })}>
          Back to directory
        </Link>
      </div>
    );
  }

  return (
    <EmployeeDetailView key={resource.data.employee.id} initialEmployee={resource.data.employee} />
  );
}

function EmployeeDetailView({ initialEmployee }: { initialEmployee: Employee }) {
  const { hasPermission, activeMembership } = useAuth();
  const { notify } = useToast();
  const canUpdate = hasPermission('employees.update');
  const canTerminate = hasPermission('employees.delete');

  const [employee, setEmployee] = useState<Employee>(initialEmployee);
  const [confirmTerminate, setConfirmTerminate] = useState(false);
  const [terminationDate, setTerminationDate] = useState(() =>
    employee.joiningDate > todayIsoDate() ? employee.joiningDate : todayIsoDate(),
  );
  const [terminating, setTerminating] = useState(false);
  const [terminateError, setTerminateError] = useState<string | null>(null);
  const [confirmRestore, setConfirmRestore] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [restoreError, setRestoreError] = useState<string | null>(null);

  const terminated = employee.status === 'TERMINATED';

  const handleTerminate = async () => {
    if (terminating) {
      return;
    }

    setTerminating(true);
    setTerminateError(null);
    try {
      const result = await terminateEmployee(employee.id, {
        employmentEndDate: terminationDate,
      });
      setEmployee(result.employee);
      setConfirmTerminate(false);
      notify({
        tone: 'success',
        title: 'Employee terminated',
        description: `${employeeName(result.employee)}’s record remains in the directory and can be restored.`,
      });
    } catch (error) {
      setTerminateError(describeApiError(error, 'The employee could not be terminated.'));
    } finally {
      setTerminating(false);
    }
  };

  const handleRestore = async () => {
    if (restoring) {
      return;
    }

    setRestoring(true);
    setRestoreError(null);
    try {
      const result = await restoreEmployee(employee.id);
      setEmployee(result.employee);
      setConfirmRestore(false);
      notify({
        tone: 'success',
        title: 'Employee restored',
        description: `${employeeName(result.employee)} is active again in ${activeMembership?.organization.name ?? 'this organization'}.`,
      });
    } catch (error) {
      setRestoreError(describeApiError(error, 'The employee could not be restored.'));
    } finally {
      setRestoring(false);
    }
  };

  return (
    <section className="space-y-6">
      <div className="flex flex-col gap-4 border-b border-ink-900/15 pb-5 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <Link
            to="/people"
            className="inline-flex items-center gap-1.5 font-mono text-[8px] uppercase tracking-[0.16em] text-ink-500 transition-colors hover:text-clay-600"
          >
            <Icon name="arrow-right" className="h-3 w-3 rotate-180" />
            All employees
          </Link>
          <div className="mt-3 flex items-center gap-4">
            {employee.profileImageUrl ? (
              <img
                src={employee.profileImageUrl}
                alt=""
                className="h-14 w-14 shrink-0 border border-ink-900/15 object-cover"
              />
            ) : (
              <span className="grid h-14 w-14 shrink-0 place-items-center border border-brass-500/35 bg-brass-400/10 font-display text-xl text-brass-600">
                {employeeInitials(employee)}
              </span>
            )}
            <div>
              <h2 className="font-display text-[34px] leading-none tracking-[-0.03em] text-ink-950">
                {employeeName(employee)}
              </h2>
              <p className="mt-2 font-mono text-[9px] tracking-[0.05em] text-ink-500">
                {employee.employeeNumber} · {employee.workEmail}
              </p>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <EmploymentStatusBadge status={employee.status} />
          <EmploymentTypeBadge type={employee.employmentType} />
          {canUpdate && !terminated ? (
            <Link
              to={`/people/${employee.id}/edit`}
              className={buttonClassName({ variant: 'secondary', size: 'sm' })}
            >
              Edit profile
            </Link>
          ) : null}
        </div>
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.25fr)_minmax(300px,0.75fr)]">
        <div className="space-y-5">
          <section className="border border-ink-900/15 bg-bone-50/70 p-6 sm:p-7">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="font-mono text-[8px] uppercase tracking-[0.22em] text-clay-600">
                Employment record
              </p>
              <Badge tone="neutral">{employee.status.toLowerCase()}</Badge>
            </div>
            <dl className="mt-5 grid gap-x-8 gap-y-4 border-t border-ink-900/10 pt-5 sm:grid-cols-2">
              <DetailItem label="Department">{employee.department.name}</DetailItem>
              <DetailItem label="Job title">
                {employee.jobTitle.title}
                <span className="ml-2 font-mono text-[8px] uppercase tracking-[0.1em] text-ink-400">
                  {employee.jobTitle.code}
                </span>
              </DetailItem>
              <DetailItem label="Reporting manager">
                {employee.manager ? (
                  <Link
                    to={`/people/${employee.manager.id}`}
                    className="transition-colors hover:text-clay-600"
                  >
                    {employee.manager.firstName} {employee.manager.lastName}
                    {employee.manager.status === 'TERMINATED' ? (
                      <span className="ml-2 font-mono text-[8px] uppercase tracking-[0.1em] text-clay-600">
                        terminated
                      </span>
                    ) : null}
                  </Link>
                ) : (
                  <span className="text-ink-500">No manager</span>
                )}
              </DetailItem>
              <DetailItem label="Employment type">
                {employmentTypeLabel(employee.employmentType)}
              </DetailItem>
              <DetailItem label="Work location">{employee.workLocation}</DetailItem>
              <DetailItem label="Joining date">{formatDate(employee.joiningDate)}</DetailItem>
              <DetailItem label="Employment end date">
                {employee.employmentEndDate ? (
                  formatDate(employee.employmentEndDate)
                ) : (
                  <span className="text-ink-500">No end date</span>
                )}
              </DetailItem>
              <DetailItem label="Status">{employee.status.toLowerCase()}</DetailItem>
            </dl>
          </section>

          <section className="border border-ink-900/15 bg-bone-50/70 p-6 sm:p-7">
            <p className="font-mono text-[8px] uppercase tracking-[0.22em] text-clay-600">
              Contact and access
            </p>
            <dl className="mt-5 grid gap-x-8 gap-y-4 border-t border-ink-900/10 pt-5 sm:grid-cols-2">
              <DetailItem label="Work email">
                <a
                  href={`mailto:${employee.workEmail}`}
                  className="transition-colors hover:text-clay-600"
                >
                  {employee.workEmail}
                </a>
              </DetailItem>
              <DetailItem label="Phone">
                {employee.phone ?? <span className="text-ink-500">Not provided</span>}
              </DetailItem>
              <DetailItem label="Profile image">
                {employee.profileImageUrl ? (
                  <a
                    href={employee.profileImageUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 transition-colors hover:text-clay-600"
                  >
                    Open image
                    <Icon name="arrow-up-right" className="h-3 w-3" />
                  </a>
                ) : (
                  <span className="text-ink-500">Not provided</span>
                )}
              </DetailItem>
              <DetailItem label="Linked login">
                {employee.user ? (
                  <span>
                    {employee.user.firstName} {employee.user.lastName}
                    <span className="mt-0.5 block font-mono text-[8px] font-normal tracking-[0.04em] text-ink-500">
                      {employee.user.email}
                    </span>
                  </span>
                ) : (
                  <span className="text-ink-500">No linked login</span>
                )}
              </DetailItem>
            </dl>
          </section>
        </div>

        <div className="space-y-5">
          <section
            className={`border p-6 ${
              terminated
                ? 'border-clay-500/35 bg-clay-500/[0.04]'
                : 'border-ink-900/15 bg-bone-200/45'
            }`}
          >
            <p className="font-mono text-[8px] uppercase tracking-[0.22em] text-clay-600">
              Lifecycle
            </p>
            {terminated ? (
              <>
                <h3 className="mt-2 font-display text-[25px] leading-tight tracking-[-0.025em] text-ink-950">
                  This record is terminated.
                </h3>
                <p className="mt-3 text-[10px] leading-5 text-ink-600">
                  Terminated records are read-only and remain in the directory with their history
                  intact. Restoring reactivates the employee; a terminated manager reference is
                  cleared automatically.
                </p>
                <p className="mt-3 font-mono text-[8px] uppercase tracking-[0.1em] text-ink-500">
                  End date{' '}
                  {employee.employmentEndDate
                    ? formatDate(employee.employmentEndDate)
                    : 'not recorded'}
                </p>
                {canUpdate ? (
                  <Button
                    size="sm"
                    className="mt-5"
                    onClick={() => {
                      setRestoreError(null);
                      setConfirmRestore(true);
                    }}
                  >
                    Restore employee
                  </Button>
                ) : (
                  <p className="mt-4 text-[9px] leading-4 text-ink-500">
                    employees.update is required to restore this employee.
                  </p>
                )}
              </>
            ) : (
              <>
                <h3 className="mt-2 font-display text-[25px] leading-tight tracking-[-0.025em] text-ink-950">
                  End employment, keep the record.
                </h3>
                <p className="mt-3 text-[10px] leading-5 text-ink-600">
                  Termination preserves the employee record and history. Reporting lines remain,
                  while any department-head role is released. The record becomes read-only until it
                  is restored.
                </p>
                {canTerminate ? (
                  <div className="mt-4 space-y-3">
                    <label
                      htmlFor="termination-date"
                      className="text-[11px] font-semibold text-ink-800"
                    >
                      Last working day
                    </label>
                    <input
                      id="termination-date"
                      type="date"
                      value={terminationDate}
                      min={employee.joiningDate}
                      onChange={(event) => {
                        setTerminationDate(event.target.value);
                      }}
                      className="h-11 w-full border border-ink-900/20 bg-bone-50 px-3.5 text-[12px] text-ink-900 transition-colors hover:border-ink-900/35 focus:border-ink-900"
                    />
                    <Button
                      variant="secondary"
                      size="sm"
                      className="border-clay-500/40 text-clay-700 hover:border-clay-600"
                      disabled={terminationDate === ''}
                      onClick={() => {
                        setTerminateError(null);
                        setConfirmTerminate(true);
                      }}
                    >
                      Terminate employee
                    </Button>
                  </div>
                ) : (
                  <p className="mt-4 text-[9px] leading-4 text-ink-500">
                    employees.delete is required to terminate this employee.
                  </p>
                )}
              </>
            )}
          </section>

          <section className="border border-ink-900/15 bg-bone-50/70 p-6">
            <p className="font-mono text-[8px] uppercase tracking-[0.22em] text-clay-600">Record</p>
            <dl className="mt-4 divide-y divide-ink-900/10 border-t border-ink-900/10">
              <div className="flex items-baseline justify-between gap-4 py-3">
                <dt className="font-mono text-[8px] uppercase tracking-[0.12em] text-ink-500">
                  Created by
                </dt>
                <dd className="text-right text-[10px] leading-5 text-ink-700">
                  {employee.createdBy
                    ? `${employee.createdBy.firstName} ${employee.createdBy.lastName}`
                    : 'System'}
                </dd>
              </div>
              <div className="flex items-baseline justify-between gap-4 py-3">
                <dt className="font-mono text-[8px] uppercase tracking-[0.12em] text-ink-500">
                  Updated by
                </dt>
                <dd className="text-right text-[10px] leading-5 text-ink-700">
                  {employee.updatedBy
                    ? `${employee.updatedBy.firstName} ${employee.updatedBy.lastName}`
                    : 'System'}
                </dd>
              </div>
              <div className="flex items-baseline justify-between gap-4 py-3">
                <dt className="font-mono text-[8px] uppercase tracking-[0.12em] text-ink-500">
                  Created
                </dt>
                <dd className="text-[10px] leading-5 text-ink-700">
                  {formatDate(employee.createdAt)}
                </dd>
              </div>
              <div className="flex items-baseline justify-between gap-4 py-3">
                <dt className="font-mono text-[8px] uppercase tracking-[0.12em] text-ink-500">
                  Updated
                </dt>
                <dd className="text-[10px] leading-5 text-ink-700">
                  {formatDate(employee.updatedAt)}
                </dd>
              </div>
            </dl>
            <p className="mt-2 break-all font-mono text-[8px] leading-4 text-ink-400">
              {employee.id}
            </p>
          </section>
        </div>
      </div>

      <ConfirmDialog
        open={confirmTerminate}
        title={`Terminate ${employeeName(employee)}?`}
        description={
          <>
            The employee record will be marked terminated with{' '}
            <strong className="font-semibold text-ink-900">{formatDate(terminationDate)}</strong> as
            the last working day. It stays in the directory and can be restored later.
          </>
        }
        confirmLabel="Terminate employee"
        busy={terminating}
        error={terminateError}
        onConfirm={() => {
          void handleTerminate();
        }}
        onCancel={() => {
          if (!terminating) {
            setConfirmTerminate(false);
          }
        }}
      />

      <ConfirmDialog
        open={confirmRestore}
        title={`Restore ${employeeName(employee)}?`}
        description="The employee becomes active again with no end date. Their department and job title must already be active; a terminated manager reference will be cleared."
        confirmLabel="Restore employee"
        busy={restoring}
        error={restoreError}
        onConfirm={() => {
          void handleRestore();
        }}
        onCancel={() => {
          if (!restoring) {
            setConfirmRestore(false);
          }
        }}
      />
    </section>
  );
}
