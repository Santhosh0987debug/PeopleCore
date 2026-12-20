import {
  leaveReportQuerySchema,
  toValidationIssues,
  type LeaveDepartmentReportData,
  type LeaveEmployeeReportData,
  type LeavePendingReportData,
  type LeaveReportQuery,
  type LeaveUtilizationReportData,
} from '@peoplecore/shared';
import { useState, type FormEvent } from 'react';
import { useAuth } from '../../auth/auth-context';
import { FormAlert } from '../../components/auth/form-alert';
import { TextField } from '../../components/auth/field';
import { LeavePageHeader } from '../../components/leave/leave-page-header';
import { LeaveRequestList } from '../../components/leave/leave-request-list';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { EmptyState } from '../../components/ui/empty-state';
import { ErrorPanel } from '../../components/ui/error-panel';
import { LoadingPanel } from '../../components/ui/loading-panel';
import { SelectField } from '../../components/ui/select-field';
import { describeApiError } from '../../lib/api-errors';
import { formatIsoDate, todayInTimeZone } from '../../lib/attendance';
import { fieldErrorsFromIssues } from '../../lib/auth-form';
import {
  fetchLeaveDepartmentReport,
  fetchLeaveEmployeeReport,
  fetchLeaveEmployees,
  fetchLeavePendingReport,
  fetchLeaveTypes,
  fetchLeaveUtilizationReport,
} from '../../lib/leave-api';
import { formatDays } from '../../lib/leave';
import { useAsyncData } from '../../lib/use-async-data';

type ReportTab = 'pending' | 'employees' | 'departments' | 'utilization';

type ReportResult =
  | { kind: 'pending'; data: LeavePendingReportData }
  | { kind: 'employees'; data: LeaveEmployeeReportData }
  | { kind: 'departments'; data: LeaveDepartmentReportData }
  | { kind: 'utilization'; data: LeaveUtilizationReportData };

interface ReportFilters {
  from: string;
  to: string;
  departmentId: string;
  leaveTypeId: string;
}

const reportTabs: Array<{ id: ReportTab; label: string; description: string }> = [
  {
    id: 'pending',
    label: 'Pending',
    description: 'Requests waiting for a reviewer with totals by leave type and department.',
  },
  {
    id: 'employees',
    label: 'Employees',
    description: 'Approved and pending leave days within the selected range, grouped by employee.',
  },
  {
    id: 'departments',
    label: 'Departments',
    description:
      'Approved and pending leave days within the selected range, grouped by department.',
  },
  {
    id: 'utilization',
    label: 'Utilization',
    description: 'Approved leave days and request counts per leave type for the selected range.',
  },
];

export function LeaveReportsPage() {
  const { activeMembership } = useAuth();
  const organizationId = activeMembership?.organization.id ?? 'none';
  const timezone = activeMembership?.organization.timezone ?? 'UTC';
  const today = todayInTimeZone(timezone);
  const defaultFrom = `${today.slice(0, 4)}-01-01`;

  const [activeTab, setActiveTab] = useState<ReportTab>('pending');
  const [appliedQuery, setAppliedQuery] = useState<LeaveReportQuery>(() => ({
    from: defaultFrom,
    to: today,
  }));
  const [draft, setDraft] = useState<ReportFilters>(() => ({
    from: defaultFrom,
    to: today,
    departmentId: '',
    leaveTypeId: '',
  }));
  const [filterError, setFilterError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const employeesResource = useAsyncData(`leave-reports-employees:${organizationId}`, (signal) =>
    fetchLeaveEmployees({ includeTerminated: true }, signal),
  );
  const typesResource = useAsyncData(`leave-reports-types:${organizationId}`, (signal) =>
    fetchLeaveTypes(signal),
  );

  const employees = employeesResource.status === 'ready' ? employeesResource.data.employees : [];
  const leaveTypes = typesResource.status === 'ready' ? typesResource.data.leaveTypes : [];
  const departments = Array.from(
    new Map(employees.map((employee) => [employee.department.id, employee.department])).values(),
  ).sort((left, right) => left.name.localeCompare(right.name));

  const queryKey =
    activeTab === 'pending'
      ? 'pending'
      : JSON.stringify({
          from: appliedQuery.from,
          to: appliedQuery.to,
          ...(appliedQuery.departmentId ? { departmentId: appliedQuery.departmentId } : {}),
          ...(appliedQuery.leaveTypeId ? { leaveTypeId: appliedQuery.leaveTypeId } : {}),
        });

  const reportResource = useAsyncData(
    `leave-reports:${organizationId}:${activeTab}:${queryKey}`,
    (signal): Promise<ReportResult> => {
      if (activeTab === 'pending') {
        return fetchLeavePendingReport(signal).then((data) => ({ kind: 'pending', data }));
      }
      if (activeTab === 'employees') {
        return fetchLeaveEmployeeReport(appliedQuery, signal).then((data) => ({
          kind: 'employees',
          data,
        }));
      }
      if (activeTab === 'departments') {
        return fetchLeaveDepartmentReport(appliedQuery, signal).then((data) => ({
          kind: 'departments',
          data,
        }));
      }
      return fetchLeaveUtilizationReport(appliedQuery, signal).then((data) => ({
        kind: 'utilization',
        data,
      }));
    },
  );

  const result = reportResource.status === 'ready' ? reportResource.data : null;
  const activeTabDefinition = reportTabs.find((tab) => tab.id === activeTab) ?? {
    id: activeTab,
    label: 'Leave',
    description: '',
  };

  const applyFilters = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFieldErrors({});
    setFilterError(null);

    const parsed = leaveReportQuerySchema.safeParse({
      from: draft.from,
      to: draft.to,
      ...(draft.departmentId ? { departmentId: draft.departmentId } : {}),
      ...(draft.leaveTypeId ? { leaveTypeId: draft.leaveTypeId } : {}),
    });

    if (!parsed.success) {
      setFieldErrors(fieldErrorsFromIssues(toValidationIssues(parsed.error)));
      setFilterError(
        parsed.error.issues[0]?.message ?? 'Check the date range and filters before applying.',
      );
      return;
    }

    setAppliedQuery(parsed.data);
  };

  return (
    <div className="space-y-6">
      <LeavePageHeader
        eyebrow="Management"
        title="Leave reports"
        description="Review pending queues, employee and department usage, and leave-type utilization for date ranges. Reports use date-only organization calendar values and approved or pending request calculations."
        meta={<Badge tone="neutral">{timezone}</Badge>}
      />

      <nav
        aria-label="Leave report sections"
        className="overflow-x-auto border-b border-ink-900/15"
      >
        <ul className="flex min-w-max gap-1">
          {reportTabs.map((tab) => {
            const selected = tab.id === activeTab;
            return (
              <li key={tab.id}>
                <button
                  type="button"
                  aria-pressed={selected}
                  onClick={() => {
                    setActiveTab(tab.id);
                  }}
                  className={`border-b-2 px-3.5 py-3 text-[11px] font-semibold transition-colors ${
                    selected
                      ? 'border-clay-500 text-ink-950'
                      : 'border-transparent text-ink-500 hover:border-ink-900/20 hover:text-ink-900'
                  }`}
                >
                  {tab.label}
                </button>
              </li>
            );
          })}
        </ul>
      </nav>

      <div>
        <h3 className="font-display text-[24px] leading-tight tracking-[-0.02em] text-ink-950">
          {activeTabDefinition.label} report
        </h3>
        <p className="mt-1.5 max-w-2xl text-[10px] leading-5 text-ink-500">
          {activeTabDefinition.description}
        </p>
      </div>

      {activeTab !== 'pending' ? (
        <form
          className="space-y-4 border border-ink-900/15 bg-bone-200/35 p-4 sm:p-5"
          onSubmit={applyFilters}
          noValidate
        >
          {filterError ? <FormAlert message={filterError} /> : null}
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <TextField
              id="leave-report-from"
              label="From date"
              type="date"
              value={draft.from}
              max={draft.to || undefined}
              onChange={(event) =>
                setDraft((current) => ({ ...current, from: event.target.value }))
              }
              error={fieldErrors.from}
              required
            />
            <TextField
              id="leave-report-to"
              label="To date"
              type="date"
              value={draft.to}
              min={draft.from || undefined}
              onChange={(event) => setDraft((current) => ({ ...current, to: event.target.value }))}
              error={fieldErrors.to}
              required
            />
            <SelectField
              id="leave-report-department"
              label="Department"
              value={draft.departmentId}
              onChange={(event) =>
                setDraft((current) => ({ ...current, departmentId: event.target.value }))
              }
              error={fieldErrors.departmentId}
              hint={
                employeesResource.status === 'error'
                  ? 'Department options could not be loaded; the report still works without this filter.'
                  : undefined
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
              id="leave-report-type"
              label="Leave type"
              value={draft.leaveTypeId}
              onChange={(event) =>
                setDraft((current) => ({ ...current, leaveTypeId: event.target.value }))
              }
              error={fieldErrors.leaveTypeId}
              hint={
                typesResource.status === 'error'
                  ? 'Leave type options need leave.view or leave.manage; the report still works without this filter.'
                  : undefined
              }
            >
              <option value="">All leave types</option>
              {leaveTypes.map((type) => (
                <option key={type.id} value={type.id}>
                  {type.name} ({type.code}){type.isActive ? '' : ' · inactive'}
                </option>
              ))}
            </SelectField>
          </div>
          <div className="flex flex-wrap items-center gap-3 border-t border-ink-900/10 pt-4">
            <Button type="submit" size="sm">
              Apply report filters
            </Button>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => {
                const reset: ReportFilters = {
                  from: defaultFrom,
                  to: today,
                  departmentId: '',
                  leaveTypeId: '',
                };
                setDraft(reset);
                setAppliedQuery({ from: defaultFrom, to: today });
                setFieldErrors({});
                setFilterError(null);
              }}
            >
              Reset range
            </Button>
            <p className="ml-auto font-mono text-[8px] uppercase tracking-[0.08em] text-ink-500">
              Showing {formatIsoDate(appliedQuery.from)} – {formatIsoDate(appliedQuery.to)}
            </p>
          </div>
        </form>
      ) : null}

      {reportResource.status === 'loading' ? <LoadingPanel label="Loading leave report" /> : null}

      {reportResource.status === 'error' ? (
        <ErrorPanel
          title="The leave report could not be loaded"
          message={describeApiError(
            reportResource.error,
            'Leave reports require the leave.reports.view or leave.manage permission.',
          )}
          onRetry={reportResource.reload}
        />
      ) : null}

      {result?.kind === 'pending' ? (
        <PendingReportView data={result.data} timezone={timezone} />
      ) : null}
      {result?.kind === 'employees' ? <EmployeeReportView data={result.data} /> : null}
      {result?.kind === 'departments' ? <DepartmentReportView data={result.data} /> : null}
      {result?.kind === 'utilization' ? <UtilizationReportView data={result.data} /> : null}
    </div>
  );
}

function PendingReportView({ data, timezone }: { data: LeavePendingReportData; timezone: string }) {
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone="brass">
          {data.totals.requests} {data.totals.requests === 1 ? 'request' : 'requests'} pending
        </Badge>
        <Badge tone="outline">{formatDays(data.totals.days)} pending</Badge>
        <span className="font-mono text-[8px] uppercase tracking-[0.08em] text-ink-500">
          As of {formatIsoDate(data.asOf)}
        </span>
      </div>

      {data.requests.length === 0 ? (
        <EmptyState
          icon="leave"
          title="No pending leave requests."
          description="Every submitted request has been reviewed. New submissions appear here until approved or rejected."
        />
      ) : (
        <>
          <div className="grid gap-4 lg:grid-cols-2">
            <section className="border border-ink-900/15 bg-bone-50/70 p-5">
              <p className="font-mono text-[8px] uppercase tracking-[0.18em] text-clay-600">
                Pending by leave type
              </p>
              {data.byLeaveType.length === 0 ? (
                <p className="mt-3 text-[10px] leading-5 text-ink-500">
                  No pending days by leave type.
                </p>
              ) : (
                <ul className="mt-3 divide-y divide-ink-900/10 border-t border-ink-900/10">
                  {data.byLeaveType.map((entry) => (
                    <li
                      key={entry.leaveType.id}
                      className="flex items-center justify-between gap-3 py-2.5"
                    >
                      <div>
                        <p className="text-[11px] font-semibold text-ink-900">
                          {entry.leaveType.name}
                        </p>
                        <p className="mt-0.5 font-mono text-[8px] uppercase tracking-[0.08em] text-ink-500">
                          {entry.leaveType.code} · {entry.requests}{' '}
                          {entry.requests === 1 ? 'request' : 'requests'}
                        </p>
                      </div>
                      <p className="font-mono text-[10px] font-semibold text-ink-800">
                        {formatDays(entry.days)}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="border border-ink-900/15 bg-bone-50/70 p-5">
              <p className="font-mono text-[8px] uppercase tracking-[0.18em] text-clay-600">
                Pending by department
              </p>
              {data.byDepartment.length === 0 ? (
                <p className="mt-3 text-[10px] leading-5 text-ink-500">
                  No pending days by department.
                </p>
              ) : (
                <ul className="mt-3 divide-y divide-ink-900/10 border-t border-ink-900/10">
                  {data.byDepartment.map((entry) => (
                    <li
                      key={entry.department?.id ?? 'unassigned'}
                      className="flex items-center justify-between gap-3 py-2.5"
                    >
                      <div>
                        <p className="text-[11px] font-semibold text-ink-900">
                          {entry.department?.name ?? 'Unassigned'}
                        </p>
                        <p className="mt-0.5 font-mono text-[8px] uppercase tracking-[0.08em] text-ink-500">
                          {entry.requests} {entry.requests === 1 ? 'request' : 'requests'}
                        </p>
                      </div>
                      <p className="font-mono text-[10px] font-semibold text-ink-800">
                        {formatDays(entry.days)}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="font-mono text-[8px] uppercase tracking-[0.18em] text-clay-600">
                  Queue
                </p>
                <h4 className="mt-1.5 font-display text-[22px] leading-tight tracking-[-0.02em] text-ink-950">
                  Pending requests
                </h4>
              </div>
              <Badge tone="outline">
                {data.requests.length} {data.requests.length === 1 ? 'request' : 'requests'}
              </Badge>
            </div>
            <LeaveRequestList
              requests={data.requests}
              timezone={timezone}
              showEmployee
              requestHref={(request) => `/leave/requests/${request.id}`}
              emptyMessage="No leave requests are waiting for review."
            />
          </section>
        </>
      )}
    </div>
  );
}

function EmployeeReportView({ data }: { data: LeaveEmployeeReportData }) {
  if (data.rows.length === 0) {
    return (
      <EmptyState
        icon="leave"
        title="No approved or pending leave in this range."
        description="Adjust the date range, department, or leave type to include requests whose working dates fall inside the report period."
      />
    );
  }

  return (
    <div className="space-y-3">
      <ReportCount count={data.rows.length} label="employee" />
      <div className="overflow-x-auto border border-ink-900/15 bg-bone-50/60">
        <table className="w-full min-w-[760px] text-left">
          <thead className="bg-bone-200/55">
            <tr className="font-mono text-[8px] uppercase tracking-[0.1em] text-ink-500">
              <th className="px-4 py-3 font-medium">Employee</th>
              <th className="px-4 py-3 font-medium">Department</th>
              <th className="px-4 py-3 text-right font-medium">Approved days</th>
              <th className="px-4 py-3 text-right font-medium">Pending days</th>
              <th className="px-4 py-3 text-right font-medium">Approved requests</th>
              <th className="px-4 py-3 text-right font-medium">Pending requests</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-ink-900/10">
            {data.rows.map((row) => (
              <tr key={row.employee.id} className="bg-bone-50/40">
                <td className="px-4 py-3.5">
                  <p className="text-[11px] font-semibold text-ink-900">
                    {row.employee.firstName} {row.employee.lastName}
                  </p>
                  <p className="mt-0.5 font-mono text-[8px] uppercase tracking-[0.08em] text-ink-500">
                    {row.employee.employeeNumber}
                  </p>
                </td>
                <td className="px-4 py-3.5 text-[10px] text-ink-700">
                  {row.employee.department.name}
                </td>
                <td className="px-4 py-3.5 text-right font-mono text-[10px] font-semibold text-ink-800">
                  {formatDays(row.approvedDays)}
                </td>
                <td className="px-4 py-3.5 text-right font-mono text-[10px] text-ink-700">
                  {formatDays(row.pendingDays)}
                </td>
                <td className="px-4 py-3.5 text-right font-mono text-[10px] text-ink-700">
                  {row.approvedRequests}
                </td>
                <td className="px-4 py-3.5 text-right font-mono text-[10px] text-ink-700">
                  {row.pendingRequests}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function DepartmentReportView({ data }: { data: LeaveDepartmentReportData }) {
  if (data.rows.length === 0) {
    return (
      <EmptyState
        icon="leave"
        title="No approved or pending leave in this range."
        description="Adjust the date range, department, or leave type to include requests whose working dates fall inside the report period."
      />
    );
  }

  return (
    <div className="space-y-3">
      <ReportCount count={data.rows.length} label="department" />
      <div className="overflow-x-auto border border-ink-900/15 bg-bone-50/60">
        <table className="w-full min-w-[600px] text-left">
          <thead className="bg-bone-200/55">
            <tr className="font-mono text-[8px] uppercase tracking-[0.1em] text-ink-500">
              <th className="px-4 py-3 font-medium">Department</th>
              <th className="px-4 py-3 text-right font-medium">Employees</th>
              <th className="px-4 py-3 text-right font-medium">Approved days</th>
              <th className="px-4 py-3 text-right font-medium">Pending days</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-ink-900/10">
            {data.rows.map((row) => (
              <tr key={row.department?.id ?? 'unassigned'} className="bg-bone-50/40">
                <td className="px-4 py-3.5 text-[11px] font-semibold text-ink-900">
                  {row.department?.name ?? 'Unassigned'}
                </td>
                <td className="px-4 py-3.5 text-right font-mono text-[10px] text-ink-700">
                  {row.employees}
                </td>
                <td className="px-4 py-3.5 text-right font-mono text-[10px] font-semibold text-ink-800">
                  {formatDays(row.approvedDays)}
                </td>
                <td className="px-4 py-3.5 text-right font-mono text-[10px] text-ink-700">
                  {formatDays(row.pendingDays)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function UtilizationReportView({ data }: { data: LeaveUtilizationReportData }) {
  if (data.rows.length === 0) {
    return (
      <EmptyState
        icon="leave"
        title="No approved leave in this range."
        description="Utilization only includes approved requests. Adjust the date range, department, or leave type to inspect a different period."
      />
    );
  }

  return (
    <div className="space-y-3">
      <ReportCount count={data.rows.length} label="leave type" />
      <div className="overflow-x-auto border border-ink-900/15 bg-bone-50/60">
        <table className="w-full min-w-[620px] text-left">
          <thead className="bg-bone-200/55">
            <tr className="font-mono text-[8px] uppercase tracking-[0.1em] text-ink-500">
              <th className="px-4 py-3 font-medium">Leave type</th>
              <th className="px-4 py-3 text-right font-medium">Approved days</th>
              <th className="px-4 py-3 text-right font-medium">Approved requests</th>
              <th className="px-4 py-3 text-right font-medium">Employees</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-ink-900/10">
            {data.rows.map((row) => (
              <tr key={row.leaveType.id} className="bg-bone-50/40">
                <td className="px-4 py-3.5">
                  <p className="text-[11px] font-semibold text-ink-900">{row.leaveType.name}</p>
                  <p className="mt-0.5 font-mono text-[8px] uppercase tracking-[0.08em] text-ink-500">
                    {row.leaveType.code} · {row.leaveType.isPaid ? 'Paid' : 'Unpaid'}
                  </p>
                </td>
                <td className="px-4 py-3.5 text-right font-mono text-[10px] font-semibold text-ink-800">
                  {formatDays(row.approvedDays)}
                </td>
                <td className="px-4 py-3.5 text-right font-mono text-[10px] text-ink-700">
                  {row.approvedRequests}
                </td>
                <td className="px-4 py-3.5 text-right font-mono text-[10px] text-ink-700">
                  {row.employees}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function ReportCount({ count, label }: { count: number; label: string }) {
  return (
    <div className="flex items-center justify-end">
      <Badge tone="outline">
        {count} {count === 1 ? label : `${label}s`}
      </Badge>
    </div>
  );
}
