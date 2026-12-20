import {
  LEAVE_REQUEST_STATUSES,
  type LeaveEmployee,
  type LeaveRequestListQuery,
  type LeaveRequestStatus,
} from '@peoplecore/shared';
import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/auth-context';
import { FormAlert } from '../../components/auth/form-alert';
import { TextField } from '../../components/auth/field';
import { Icon } from '../../components/icons';
import { LeavePageHeader } from '../../components/leave/leave-page-header';
import { LeavePagination } from '../../components/leave/leave-pagination';
import { LeaveRequestList } from '../../components/leave/leave-request-list';
import { ManagementLeaveRequestForm } from '../../components/leave/leave-request-form';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { EmptyState } from '../../components/ui/empty-state';
import { ErrorPanel } from '../../components/ui/error-panel';
import { LoadingPanel } from '../../components/ui/loading-panel';
import { SelectField } from '../../components/ui/select-field';
import { describeApiError } from '../../lib/api-errors';
import { fetchLeaveEmployees, fetchLeaveRequests, fetchLeaveTypes } from '../../lib/leave-api';
import { leaveRequestStatusLabel } from '../../lib/leave';
import { useAsyncData } from '../../lib/use-async-data';

type SortBy = 'submittedAt' | 'startDate' | 'employeeName' | 'status';
type SortDirection = 'asc' | 'desc';

interface InboxFilters {
  status: LeaveRequestStatus | '';
  employeeId: string;
  departmentId: string;
  leaveTypeId: string;
  from: string;
  to: string;
  search: string;
  sortBy: SortBy;
  sortDirection: SortDirection;
  pageSize: number;
}

const defaultFilters: InboxFilters = {
  status: '',
  employeeId: '',
  departmentId: '',
  leaveTypeId: '',
  from: '',
  to: '',
  search: '',
  sortBy: 'submittedAt',
  sortDirection: 'desc',
  pageSize: 20,
};

export function LeaveInboxPage() {
  const navigate = useNavigate();
  const { activeMembership, permissions } = useAuth();
  const organizationId = activeMembership?.organization.id ?? 'none';
  const timezone = activeMembership?.organization.timezone ?? 'UTC';

  const canCreate =
    permissions.includes('leave.requests.create') || permissions.includes('leave.manage');
  const canApprove =
    permissions.includes('leave.requests.approve') || permissions.includes('leave.manage');

  const [draft, setDraft] = useState<InboxFilters>(defaultFilters);
  const [applied, setApplied] = useState<InboxFilters>(defaultFilters);
  const [page, setPage] = useState(1);
  const [filterError, setFilterError] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);

  const employeesResource = useAsyncData(`leave-inbox-employees:${organizationId}`, (signal) =>
    fetchLeaveEmployees({ includeTerminated: true }, signal),
  );
  const typesResource = useAsyncData(`leave-inbox-types:${organizationId}`, (signal) =>
    fetchLeaveTypes(signal),
  );

  const employees: LeaveEmployee[] =
    employeesResource.status === 'ready' ? employeesResource.data.employees : [];
  const leaveTypes = typesResource.status === 'ready' ? typesResource.data.leaveTypes : [];

  const departments = Array.from(
    new Map(employees.map((employee) => [employee.department.id, employee.department])).values(),
  ).sort((left, right) => left.name.localeCompare(right.name));

  const query: LeaveRequestListQuery = {
    page,
    pageSize: applied.pageSize,
    sortBy: applied.sortBy,
    sortDirection: applied.sortDirection,
    ...(applied.status ? { status: applied.status } : {}),
    ...(applied.employeeId ? { employeeId: applied.employeeId } : {}),
    ...(applied.departmentId ? { departmentId: applied.departmentId } : {}),
    ...(applied.leaveTypeId ? { leaveTypeId: applied.leaveTypeId } : {}),
    ...(applied.from ? { from: applied.from } : {}),
    ...(applied.to ? { to: applied.to } : {}),
    ...(applied.search.trim() !== '' ? { search: applied.search.trim() } : {}),
  };
  const queryKey = JSON.stringify(query);

  const resource = useAsyncData(`leave-inbox-requests:${organizationId}:${queryKey}`, (signal) =>
    fetchLeaveRequests(query, signal),
  );

  const data = resource.status === 'ready' ? resource.data : null;
  const hasActiveFilters =
    applied.status !== '' ||
    applied.employeeId !== '' ||
    applied.departmentId !== '' ||
    applied.leaveTypeId !== '' ||
    applied.from !== '' ||
    applied.to !== '' ||
    applied.search.trim() !== '';

  const applyFilters = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (draft.from && draft.to && draft.to < draft.from) {
      setFilterError('The end date cannot be before the start date.');
      return;
    }
    setFilterError(null);
    setApplied(draft);
    setPage(1);
  };

  const clearFilters = () => {
    setDraft(defaultFilters);
    setApplied(defaultFilters);
    setFilterError(null);
    setPage(1);
  };

  return (
    <div className="space-y-6">
      <LeavePageHeader
        eyebrow="Management"
        title="Leave inbox"
        description="Review every request in the organization, filter by employee, department, type, or date, and create requests on behalf of employees."
        meta={<Badge tone="neutral">{timezone}</Badge>}
        actions={
          canCreate ? (
            <Button size="sm" onClick={() => setShowCreate((current) => !current)}>
              <Icon name={showCreate ? 'close' : 'plus'} className="h-3.5 w-3.5" />
              {showCreate ? 'Close form' : 'New request'}
            </Button>
          ) : undefined
        }
      />

      {showCreate && canCreate ? (
        <section className="space-y-4 border border-ink-900/20 bg-bone-200/35 p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-ink-900/10 pb-4">
            <div>
              <p className="font-mono text-[8px] uppercase tracking-[0.2em] text-clay-600">
                Create on behalf
              </p>
              <h3 className="mt-2 font-display text-[26px] leading-tight tracking-[-0.025em] text-ink-950">
                New leave request
              </h3>
              <p className="mt-1.5 max-w-2xl text-[10px] leading-5 text-ink-500">
                Choose an employee, leave type, and dates. The preview uses the same calculation
                rules as self-service requests.
              </p>
            </div>
            <Button variant="ghost" size="sm" onClick={() => setShowCreate(false)}>
              Close
            </Button>
          </div>
          <ManagementLeaveRequestForm
            employees={employees}
            onCreated={(result) => {
              setShowCreate(false);
              void navigate(`/leave/requests/${result.request.id}`);
            }}
            onCancel={() => setShowCreate(false)}
          />
        </section>
      ) : null}

      <form
        className="space-y-4 border border-ink-900/15 bg-bone-200/35 p-4 sm:p-5"
        onSubmit={applyFilters}
        noValidate
      >
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <SelectField
            id="inbox-filter-status"
            label="Status"
            value={draft.status}
            onChange={(event) =>
              setDraft((current) => ({
                ...current,
                status: event.target.value as LeaveRequestStatus | '',
              }))
            }
          >
            <option value="">All statuses</option>
            {LEAVE_REQUEST_STATUSES.map((status) => (
              <option key={status} value={status}>
                {leaveRequestStatusLabel(status)}
              </option>
            ))}
          </SelectField>

          <SelectField
            id="inbox-filter-employee"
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
              </option>
            ))}
          </SelectField>

          <SelectField
            id="inbox-filter-department"
            label="Department"
            value={draft.departmentId}
            onChange={(event) =>
              setDraft((current) => ({
                ...current,
                departmentId: event.target.value,
                employeeId:
                  event.target.value && current.employeeId
                    ? (employees.find(
                        (employee) =>
                          employee.id === current.employeeId &&
                          employee.department.id === event.target.value,
                      )?.id ?? '')
                    : current.employeeId,
              }))
            }
          >
            <option value="">All departments</option>
            {departments.map((department) => (
              <option key={department.id} value={department.id}>
                {department.name}
              </option>
            ))}
          </SelectField>

          <SelectField
            id="inbox-filter-type"
            label="Leave type"
            value={draft.leaveTypeId}
            onChange={(event) =>
              setDraft((current) => ({ ...current, leaveTypeId: event.target.value }))
            }
          >
            <option value="">All leave types</option>
            {leaveTypes.map((type) => (
              <option key={type.id} value={type.id}>
                {type.name}
                {type.isActive ? '' : ' · inactive'}
              </option>
            ))}
          </SelectField>

          <TextField
            id="inbox-filter-search"
            label="Search reason"
            value={draft.search}
            onChange={(event) =>
              setDraft((current) => ({ ...current, search: event.target.value }))
            }
            placeholder="Search request reason or employee"
          />

          <TextField
            id="inbox-filter-from"
            label="From date"
            type="date"
            value={draft.from}
            onChange={(event) => setDraft((current) => ({ ...current, from: event.target.value }))}
          />

          <TextField
            id="inbox-filter-to"
            label="To date"
            type="date"
            value={draft.to}
            onChange={(event) => setDraft((current) => ({ ...current, to: event.target.value }))}
          />

          <div className="grid grid-cols-2 gap-3">
            <SelectField
              id="inbox-filter-sort"
              label="Sort by"
              value={draft.sortBy}
              onChange={(event) =>
                setDraft((current) => ({
                  ...current,
                  sortBy: event.target.value as SortBy,
                }))
              }
            >
              <option value="submittedAt">Submitted</option>
              <option value="startDate">Start date</option>
              <option value="employeeName">Employee</option>
              <option value="status">Status</option>
            </SelectField>
            <SelectField
              id="inbox-filter-direction"
              label="Order"
              value={draft.sortDirection}
              onChange={(event) =>
                setDraft((current) => ({
                  ...current,
                  sortDirection: event.target.value as SortDirection,
                }))
              }
            >
              <option value="desc">Descending</option>
              <option value="asc">Ascending</option>
            </SelectField>
          </div>
        </div>

        {filterError ? <FormAlert message={filterError} /> : null}

        <div className="flex flex-wrap items-end gap-3 border-t border-ink-900/10 pt-4">
          <Button type="submit" size="sm">
            Apply filters
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={clearFilters}
            disabled={!hasActiveFilters && draft === defaultFilters}
          >
            Clear filters
          </Button>
          <div className="ml-auto w-32">
            <SelectField
              id="inbox-filter-page-size"
              label="Per page"
              value={String(draft.pageSize)}
              onChange={(event) => {
                const pageSize = Number(event.target.value);
                setDraft((current) => ({ ...current, pageSize }));
                setApplied((current) => ({ ...current, pageSize }));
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
      </form>

      {resource.status === 'loading' ? <LoadingPanel label="Loading leave requests" /> : null}

      {resource.status === 'error' ? (
        <ErrorPanel
          title="Leave requests could not be loaded"
          message={describeApiError(resource.error, 'The leave inbox is unavailable.')}
          onRetry={resource.reload}
        />
      ) : null}

      {data ? (
        data.requests.length === 0 ? (
          hasActiveFilters ? (
            <div className="border border-ink-900/15 bg-bone-50/60 px-5 py-7">
              <h3 className="font-display text-[26px] leading-tight tracking-[-0.025em] text-ink-950">
                No leave requests match these filters.
              </h3>
              <p className="mt-2 text-[11px] leading-6 text-ink-600">
                Adjust the status, employee, department, type, or date range, then apply the filters
                again.
              </p>
            </div>
          ) : (
            <EmptyState
              icon="leave"
              title="No leave requests in this organization yet."
              description="Requests submitted through self-service or created on behalf of employees appear here with their review status."
              action={
                canCreate ? (
                  <Button size="sm" onClick={() => setShowCreate(true)}>
                    <Icon name="plus" className="h-3.5 w-3.5" />
                    New request
                  </Button>
                ) : undefined
              }
            />
          )
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-mono text-[8px] uppercase tracking-[0.12em] text-ink-500">
                {data.pagination.total} {data.pagination.total === 1 ? 'request' : 'requests'}
                {hasActiveFilters ? ' matching filters' : ''}
              </p>
              {canApprove ? (
                <Badge tone="sage">Reviewer actions available</Badge>
              ) : (
                <Badge tone="outline">Read only</Badge>
              )}
            </div>
            <LeaveRequestList
              requests={data.requests}
              timezone={timezone}
              showEmployee
              requestHref={(request) => `/leave/requests/${request.id}`}
            />
            <LeavePagination
              page={data.pagination.page}
              totalPages={data.pagination.totalPages}
              total={data.pagination.total}
              itemLabel={data.pagination.total === 1 ? 'request' : 'requests'}
              onPageChange={setPage}
            />
          </>
        )
      ) : null}
    </div>
  );
}
