import type { EmploymentStatus, EmploymentType } from '@peoplecore/shared';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../auth/auth-context';
import { Icon } from '../../components/icons';
import {
  EmploymentStatusBadge,
  EmploymentTypeBadge,
} from '../../components/people/employee-badges';
import { Badge } from '../../components/ui/badge';
import { Button, buttonClassName } from '../../components/ui/button';
import { EmptyState } from '../../components/ui/empty-state';
import { ErrorPanel } from '../../components/ui/error-panel';
import { LoadingPanel } from '../../components/ui/loading-panel';
import { SelectField } from '../../components/ui/select-field';
import { describeApiError } from '../../lib/api-errors';
import { formatDate } from '../../lib/format';
import {
  EMPLOYMENT_STATUS_OPTIONS,
  EMPLOYMENT_TYPE_OPTIONS,
  employeeInitials,
  employeeName,
} from '../../lib/people';
import { fetchDepartments, fetchEmployees, fetchJobTitles } from '../../lib/people-api';
import { useAsyncData } from '../../lib/use-async-data';

interface DirectoryFilters {
  search: string;
  departmentId: string;
  jobTitleId: string;
  employmentType: EmploymentType | '';
  status: EmploymentStatus | '';
  sort: string;
}

const initialFilters: DirectoryFilters = {
  search: '',
  departmentId: '',
  jobTitleId: '',
  employmentType: '',
  status: '',
  sort: 'name:asc',
};

const sortOptions = [
  { value: 'name:asc', label: 'Name A–Z' },
  { value: 'name:desc', label: 'Name Z–A' },
  { value: 'employeeNumber:asc', label: 'Employee number' },
  { value: 'joiningDate:desc', label: 'Newest joiners' },
  { value: 'joiningDate:asc', label: 'Longest tenure' },
  { value: 'updatedAt:desc', label: 'Recently updated' },
  { value: 'status:asc', label: 'Status' },
];

export function EmployeesPage() {
  const { activeMembership, hasPermission } = useAuth();
  const canCreate = hasPermission('employees.create');
  const organizationId = activeMembership?.organization.id ?? 'none';
  const [filters, setFilters] = useState<DirectoryFilters>(initialFilters);
  const [searchDraft, setSearchDraft] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  const structure = useAsyncData(`directory-structure:${organizationId}`, async (signal) => {
    const [departments, jobTitles] = await Promise.all([
      fetchDepartments(signal),
      fetchJobTitles(signal),
    ]);
    return {
      departments: departments.departments,
      jobTitles: jobTitles.jobTitles,
    };
  });

  const directory = useAsyncData(
    `directory:${organizationId}:${JSON.stringify(filters)}:${page}:${pageSize}`,
    (signal) => {
      const [sortBy, sortDirection] = filters.sort.split(':') as [
        'name' | 'employeeNumber' | 'joiningDate' | 'status' | 'updatedAt',
        'asc' | 'desc',
      ];

      return fetchEmployees(
        {
          search: filters.search || undefined,
          departmentId: filters.departmentId || undefined,
          jobTitleId: filters.jobTitleId || undefined,
          employmentType: filters.employmentType || undefined,
          status: filters.status || undefined,
          sortBy,
          sortDirection,
          page,
          pageSize,
        },
        signal,
      );
    },
  );

  const departments = structure.status === 'ready' ? structure.data.departments : [];
  const jobTitles = structure.status === 'ready' ? structure.data.jobTitles : [];
  const hasActiveFilters =
    filters.search !== '' ||
    filters.departmentId !== '' ||
    filters.jobTitleId !== '' ||
    filters.employmentType !== '' ||
    filters.status !== '';

  const updateFilters = (patch: Partial<DirectoryFilters>) => {
    setFilters((current) => ({ ...current, ...patch }));
    setPage(1);
  };

  const resetFilters = () => {
    setFilters(initialFilters);
    setSearchDraft('');
    setPage(1);
  };

  const handleSearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    updateFilters({ search: searchDraft.trim() });
  };

  const total = directory.status === 'ready' ? directory.data.pagination.total : 0;
  const totalPages = directory.status === 'ready' ? directory.data.pagination.totalPages : 0;

  return (
    <section className="space-y-5">
      <div className="flex flex-col gap-4 border-b border-ink-900/15 pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="font-mono text-[8px] uppercase tracking-[0.22em] text-clay-600">
            Employee directory
          </p>
          <h2 className="mt-2 font-display text-[32px] leading-none tracking-[-0.03em] text-ink-950">
            Employees
          </h2>
          <p className="mt-2 max-w-xl text-[10px] leading-5 text-ink-500">
            Search the tenant-scoped directory, narrow by structure or lifecycle, and open an
            employee record to manage it.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge tone="neutral">
            {directory.status === 'ready' ? total : 0} {total === 1 ? 'person' : 'people'}
          </Badge>
          {canCreate ? (
            <Link to="/people/new" className={buttonClassName({ size: 'sm' })}>
              <Icon name="plus" className="h-3.5 w-3.5" />
              New employee
            </Link>
          ) : null}
        </div>
      </div>

      <form className="border border-ink-900/15 bg-bone-200/35 p-4 sm:p-5" onSubmit={handleSearch}>
        <div className="flex flex-col gap-3 sm:flex-row">
          <div className="flex-1">
            <label
              htmlFor="employee-search"
              className="text-[11px] font-semibold tracking-[-0.005em] text-ink-800"
            >
              Search
            </label>
            <div className="relative mt-2">
              <Icon
                name="search"
                className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-400"
              />
              <input
                id="employee-search"
                type="search"
                value={searchDraft}
                onChange={(event) => {
                  setSearchDraft(event.target.value);
                }}
                placeholder="Name, email, employee number, department, or title"
                className="h-11 w-full border border-ink-900/20 bg-bone-50 pl-9 pr-3 text-[12px] text-ink-900 transition-colors placeholder:text-ink-400 hover:border-ink-900/35 focus:border-ink-900"
              />
            </div>
          </div>
          <div className="flex items-end gap-2">
            <Button type="submit" size="sm">
              Search
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={resetFilters}
              disabled={!hasActiveFilters && searchDraft === ''}
            >
              Reset
            </Button>
          </div>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <SelectField
            id="filter-department"
            label="Department"
            value={filters.departmentId}
            onChange={(event) => {
              updateFilters({ departmentId: event.target.value });
            }}
          >
            <option value="">All departments</option>
            {departments.map((department) => (
              <option key={department.id} value={department.id}>
                {department.name}
                {department.isActive ? '' : ' · inactive'}
              </option>
            ))}
          </SelectField>
          <SelectField
            id="filter-job-title"
            label="Job title"
            value={filters.jobTitleId}
            onChange={(event) => {
              updateFilters({ jobTitleId: event.target.value });
            }}
          >
            <option value="">All job titles</option>
            {jobTitles.map((jobTitle) => (
              <option key={jobTitle.id} value={jobTitle.id}>
                {jobTitle.title}
                {jobTitle.isActive ? '' : ' · inactive'}
              </option>
            ))}
          </SelectField>
          <SelectField
            id="filter-employment-type"
            label="Employment type"
            value={filters.employmentType}
            onChange={(event) => {
              updateFilters({
                employmentType: event.target.value as EmploymentType | '',
              });
            }}
          >
            <option value="">All types</option>
            {EMPLOYMENT_TYPE_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </SelectField>
          <SelectField
            id="filter-status"
            label="Status"
            value={filters.status}
            onChange={(event) => {
              updateFilters({ status: event.target.value as EmploymentStatus | '' });
            }}
          >
            <option value="">All statuses</option>
            {EMPLOYMENT_STATUS_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </SelectField>
        </div>

        <div className="mt-3 flex flex-col gap-3 border-t border-ink-900/10 pt-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex flex-wrap items-end gap-3">
            <div className="w-48">
              <SelectField
                id="filter-sort"
                label="Sort"
                value={filters.sort}
                onChange={(event) => {
                  updateFilters({ sort: event.target.value });
                }}
              >
                {sortOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </SelectField>
            </div>
            <div className="w-28">
              <SelectField
                id="filter-page-size"
                label="Per page"
                value={String(pageSize)}
                onChange={(event) => {
                  setPageSize(Number(event.target.value));
                  setPage(1);
                }}
              >
                {[10, 20, 50, 100].map((size) => (
                  <option key={size} value={size}>
                    {size}
                  </option>
                ))}
              </SelectField>
            </div>
          </div>
          {hasActiveFilters ? (
            <p className="font-mono text-[8px] uppercase tracking-[0.12em] text-ink-500">
              Filters applied
            </p>
          ) : null}
        </div>
      </form>

      {directory.status === 'loading' ? <LoadingPanel label="Loading employees" /> : null}

      {directory.status === 'error' ? (
        <ErrorPanel
          title="Employees could not be loaded"
          message={describeApiError(directory.error, 'The employee directory is unavailable.')}
          onRetry={directory.reload}
        />
      ) : null}

      {directory.status === 'ready' ? (
        directory.data.employees.length === 0 ? (
          hasActiveFilters ? (
            <div className="border border-ink-900/15 bg-bone-50/60 px-5 py-7">
              <h3 className="font-display text-[26px] leading-tight tracking-[-0.025em] text-ink-950">
                No employees match these filters.
              </h3>
              <p className="mt-2 text-[11px] leading-6 text-ink-600">
                Adjust the search or clear the filters to see the full directory.
              </p>
              <Button variant="secondary" size="sm" className="mt-4" onClick={resetFilters}>
                Clear filters
              </Button>
            </div>
          ) : (
            <EmptyState
              icon="people"
              title="No employees yet."
              description="Create departments and job titles first, then add the first employee record. Numbers are generated automatically."
              action={
                canCreate ? (
                  <Link to="/people/new" className={buttonClassName({ size: 'sm' })}>
                    <Icon name="plus" className="h-3.5 w-3.5" />
                    Add the first employee
                  </Link>
                ) : undefined
              }
            />
          )
        ) : (
          <div>
            <div className="hidden border-b border-ink-900/15 bg-bone-200/30 px-5 py-2.5 font-mono text-[7px] uppercase tracking-[0.14em] text-ink-500 sm:grid sm:grid-cols-[minmax(0,1.6fr)_minmax(170px,1fr)_110px_110px_100px_16px] sm:gap-3">
              <span>Employee</span>
              <span>Position</span>
              <span>Type</span>
              <span>Status</span>
              <span>Joined</span>
              <span />
            </div>
            <ul className="border-t border-ink-900/15">
              {directory.data.employees.map((employee) => (
                <li key={employee.id} className="border-b border-ink-900/15">
                  <Link
                    to={`/people/${employee.id}`}
                    className="group grid gap-3 bg-bone-50/50 px-4 py-4 transition-colors hover:bg-bone-50 sm:grid-cols-[minmax(0,1.6fr)_minmax(170px,1fr)_110px_110px_100px_16px] sm:items-center sm:px-5"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      {employee.profileImageUrl ? (
                        <img
                          src={employee.profileImageUrl}
                          alt=""
                          className="h-9 w-9 shrink-0 border border-ink-900/15 object-cover"
                        />
                      ) : (
                        <span className="grid h-9 w-9 shrink-0 place-items-center border border-brass-500/30 bg-brass-400/10 font-display text-sm text-brass-600">
                          {employeeInitials(employee)}
                        </span>
                      )}
                      <div className="min-w-0">
                        <p className="truncate text-[11px] font-semibold text-ink-900">
                          {employeeName(employee)}
                        </p>
                        <p className="truncate font-mono text-[8px] tracking-[0.04em] text-ink-500">
                          {employee.employeeNumber} · {employee.workEmail}
                        </p>
                      </div>
                    </div>

                    <div className="min-w-0">
                      <p className="truncate text-[10px] font-semibold text-ink-800">
                        {employee.jobTitle.title}
                      </p>
                      <p className="truncate text-[9px] text-ink-500">{employee.department.name}</p>
                    </div>

                    <div className="flex items-center gap-2 sm:block">
                      <span className="font-mono text-[7px] uppercase tracking-[0.12em] text-ink-400 sm:hidden">
                        Type
                      </span>
                      <EmploymentTypeBadge type={employee.employmentType} />
                    </div>

                    <div className="flex items-center gap-2 sm:block">
                      <span className="font-mono text-[7px] uppercase tracking-[0.12em] text-ink-400 sm:hidden">
                        Status
                      </span>
                      <EmploymentStatusBadge status={employee.status} />
                    </div>

                    <div className="flex items-center gap-2 sm:block">
                      <span className="font-mono text-[7px] uppercase tracking-[0.12em] text-ink-400 sm:hidden">
                        Joined
                      </span>
                      <span className="text-[10px] text-ink-600">
                        {formatDate(employee.joiningDate)}
                      </span>
                    </div>

                    <Icon
                      name="arrow-right"
                      className="hidden h-3.5 w-3.5 text-ink-400 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:text-clay-600 sm:block"
                    />
                  </Link>
                </li>
              ))}
            </ul>

            <div className="flex flex-col gap-3 border border-t-0 border-ink-900/15 bg-bone-200/35 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
              <p className="font-mono text-[8px] uppercase tracking-[0.12em] text-ink-500">
                Page {page} of {Math.max(totalPages, 1)} · {total}{' '}
                {total === 1 ? 'employee' : 'employees'}
              </p>
              <div className="flex gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={page <= 1}
                  onClick={() => {
                    setPage((current) => Math.max(1, current - 1));
                  }}
                >
                  Previous
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={page >= totalPages}
                  onClick={() => {
                    setPage((current) => current + 1);
                  }}
                >
                  Next
                </Button>
              </div>
            </div>
          </div>
        )
      ) : null}
    </section>
  );
}
