import { Link, useParams } from 'react-router-dom';
import { useAuth } from '../../auth/auth-context';
import { EmployeeFormScreen } from '../../components/people/employee-form-screen';
import { Icon } from '../../components/icons';
import { buttonClassName } from '../../components/ui/button';
import { ErrorPanel } from '../../components/ui/error-panel';
import { LoadingPanel } from '../../components/ui/loading-panel';
import { describeApiError } from '../../lib/api-errors';
import { employeeName } from '../../lib/people';
import { fetchEmployee } from '../../lib/people-api';
import { useAsyncData } from '../../lib/use-async-data';

export function EmployeeEditPage() {
  const { employeeId } = useParams<{ employeeId: string }>();
  const { activeMembership } = useAuth();
  const organizationId = activeMembership?.organization.id ?? 'none';
  const resource = useAsyncData(
    `employee-edit:${organizationId}:${employeeId ?? 'missing'}`,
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

  const { employee } = resource.data;

  if (employee.status === 'TERMINATED') {
    return (
      <section className="border border-clay-500/35 bg-clay-500/[0.05] p-7 sm:p-9">
        <span className="grid h-11 w-11 place-items-center border border-clay-500/35 bg-clay-500/10 text-clay-600">
          <Icon name="lock" className="h-5 w-5" />
        </span>
        <h1 className="mt-5 font-display text-[32px] leading-[1] tracking-[-0.03em] text-ink-950">
          This record is read-only.
        </h1>
        <p className="mt-3 max-w-xl text-[11px] leading-6 text-ink-600">
          {employeeName(employee)} is terminated. Restore the employee before editing their record.
        </p>
        <div className="mt-6 flex flex-wrap gap-2.5">
          <Link
            to={`/people/${employee.id}`}
            className={buttonClassName({ variant: 'secondary', size: 'sm' })}
          >
            Back to profile
          </Link>
        </div>
      </section>
    );
  }

  return <EmployeeFormScreen mode="edit" employee={employee} />;
}
