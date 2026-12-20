import {
  MANUAL_BALANCE_TRANSACTION_TYPES,
  leaveBalanceAdjustmentInputSchema,
  leaveYearSchema,
  toValidationIssues,
  type LeaveBalanceTransactionQuery,
  type LeaveEmployee,
  type LeavePolicySummary,
  type ManualBalanceTransactionType,
} from '@peoplecore/shared';
import { useState, type FormEvent } from 'react';
import { useAuth } from '../../auth/auth-context';
import { FormAlert } from '../../components/auth/form-alert';
import { TextField } from '../../components/auth/field';
import { Icon } from '../../components/icons';
import { LeaveBalanceCard } from '../../components/leave/leave-balance-card';
import { LeaveCheckbox } from '../../components/leave/leave-checkbox';
import { LeavePageHeader } from '../../components/leave/leave-page-header';
import { LeavePagination } from '../../components/leave/leave-pagination';
import { LeaveTransactionList } from '../../components/leave/leave-transaction-list';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { EmptyState } from '../../components/ui/empty-state';
import { ErrorPanel } from '../../components/ui/error-panel';
import { LoadingPanel } from '../../components/ui/loading-panel';
import { SelectField } from '../../components/ui/select-field';
import { useToast } from '../../components/ui/toast';
import { ApiRequestError } from '../../lib/api';
import { describeApiError } from '../../lib/api-errors';
import { formatIsoDate, todayInTimeZone } from '../../lib/attendance';
import { fieldErrorsFromIssues } from '../../lib/auth-form';
import {
  adjustLeaveBalance,
  fetchEmployeeLeaveBalances,
  fetchEmployeeLeaveTransactions,
  fetchLeaveEmployees,
  fetchLeaveTypes,
} from '../../lib/leave-api';
import {
  formatDays,
  formatSignedDays,
  leaveTransactionTypeLabel,
  monthName,
} from '../../lib/leave';
import { employmentStatusLabel } from '../../lib/people';
import { useAsyncData } from '../../lib/use-async-data';

interface TypeOption {
  id: string;
  label: string;
}

function mergeTypeOptions(
  fetched: Array<{ id: string; name: string; code: string; isActive: boolean }>,
  summaries: Array<{ id: string; name: string; code: string }>,
): TypeOption[] {
  const options: TypeOption[] = [];
  const seen = new Set<string>();

  for (const type of fetched) {
    if (seen.has(type.id)) {
      continue;
    }
    seen.add(type.id);
    options.push({
      id: type.id,
      label: `${type.name} (${type.code})${type.isActive ? '' : ' · inactive'}`,
    });
  }

  for (const type of summaries) {
    if (seen.has(type.id)) {
      continue;
    }
    seen.add(type.id);
    options.push({ id: type.id, label: `${type.name} (${type.code})` });
  }

  return options.sort((left, right) => left.label.localeCompare(right.label));
}

function assignmentIsEnded(effectiveTo: string | null, today: string): boolean {
  return effectiveTo !== null && effectiveTo < today;
}

export function LeaveTeamPage() {
  const { activeMembership, permissions } = useAuth();
  const { notify } = useToast();
  const organizationId = activeMembership?.organization.id ?? 'none';
  const timezone = activeMembership?.organization.timezone ?? 'UTC';
  const today = todayInTimeZone(timezone);
  const canAdjust =
    permissions.includes('leave.balances.adjust') || permissions.includes('leave.manage');

  const [searchDraft, setSearchDraft] = useState('');
  const [employeeSearch, setEmployeeSearch] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [includeTerminated, setIncludeTerminated] = useState(false);
  const [selectedEmployeeId, setSelectedEmployeeId] = useState('');

  const [yearDraft, setYearDraft] = useState('');
  const [leaveYear, setLeaveYear] = useState('');
  const [yearError, setYearError] = useState<string | null>(null);
  const [typeFilter, setTypeFilter] = useState('');
  const [transactionPage, setTransactionPage] = useState(1);
  const [transactionPageSize, setTransactionPageSize] = useState(20);

  const [showAdjust, setShowAdjust] = useState(false);
  const [adjustLeaveTypeId, setAdjustLeaveTypeId] = useState('');
  const [adjustDate, setAdjustDate] = useState(() => todayInTimeZone(timezone));
  const [adjustTransactionType, setAdjustTransactionType] =
    useState<ManualBalanceTransactionType>('GRANT');
  const [adjustQuantity, setAdjustQuantity] = useState('');
  const [adjustReason, setAdjustReason] = useState('');
  const [adjustFieldErrors, setAdjustFieldErrors] = useState<Record<string, string>>({});
  const [adjustError, setAdjustError] = useState<string | null>(null);
  const [adjusting, setAdjusting] = useState(false);

  const fullDirectoryResource = useAsyncData(
    `leave-team-all-employees:${organizationId}`,
    (signal) => fetchLeaveEmployees({ includeTerminated: true }, signal),
  );
  const directoryQuery = {
    includeTerminated,
    ...(employeeSearch !== '' ? { search: employeeSearch } : {}),
    ...(departmentId !== '' ? { departmentId } : {}),
  };
  const directoryResource = useAsyncData(
    `leave-team-employees:${organizationId}:${JSON.stringify(directoryQuery)}`,
    (signal) => fetchLeaveEmployees(directoryQuery, signal),
  );
  const typesResource = useAsyncData(`leave-team-types:${organizationId}`, (signal) =>
    fetchLeaveTypes(signal),
  );

  const filteredEmployees: LeaveEmployee[] =
    directoryResource.status === 'ready' ? directoryResource.data.employees : [];
  const allEmployees: LeaveEmployee[] =
    fullDirectoryResource.status === 'ready'
      ? fullDirectoryResource.data.employees
      : filteredEmployees;
  const departments = Array.from(
    new Map(allEmployees.map((employee) => [employee.department.id, employee.department])).values(),
  ).sort((left, right) => left.name.localeCompare(right.name));
  const selectedEmployee =
    allEmployees.find((employee) => employee.id === selectedEmployeeId) ??
    filteredEmployees.find((employee) => employee.id === selectedEmployeeId) ??
    null;

  const balancesResource = useAsyncData(
    `leave-team-balances:${organizationId}:${selectedEmployeeId}:${leaveYear}`,
    (signal) =>
      selectedEmployeeId
        ? fetchEmployeeLeaveBalances(selectedEmployeeId, leaveYear ? { leaveYear } : {}, signal)
        : Promise.resolve(null),
  );

  const transactionQuery: LeaveBalanceTransactionQuery = {
    page: transactionPage,
    pageSize: transactionPageSize,
    ...(leaveYear !== '' ? { leaveYear } : {}),
    ...(typeFilter !== '' ? { leaveTypeId: typeFilter } : {}),
  };
  const transactionsResource = useAsyncData(
    `leave-team-transactions:${organizationId}:${selectedEmployeeId}:${JSON.stringify(transactionQuery)}`,
    (signal) =>
      selectedEmployeeId
        ? fetchEmployeeLeaveTransactions(selectedEmployeeId, transactionQuery, signal)
        : Promise.resolve(null),
  );

  const balancesData = balancesResource.status === 'ready' ? balancesResource.data : null;
  const transactionsData =
    transactionsResource.status === 'ready' ? transactionsResource.data : null;
  const fetchedTypes = typesResource.status === 'ready' ? typesResource.data.leaveTypes : [];
  const derivedTypeSummaries: Array<{ id: string; name: string; code: string }> = [];
  if (balancesData) {
    for (const balance of balancesData.balances) {
      derivedTypeSummaries.push(balance.leaveType);
    }
    for (const assignment of balancesData.assignments) {
      derivedTypeSummaries.push(assignment.policy.leaveType);
    }
  }
  const typeOptions = mergeTypeOptions(fetchedTypes, derivedTypeSummaries);

  const selectEmployee = (employeeId: string) => {
    setSelectedEmployeeId(employeeId);
    setTypeFilter('');
    setTransactionPage(1);
    setShowAdjust(false);
    setAdjustFieldErrors({});
    setAdjustError(null);
  };

  const submitSearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setEmployeeSearch(searchDraft.trim());
  };

  const applyYear = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = yearDraft.trim();
    if (trimmed === '') {
      setLeaveYear('');
      setYearError(null);
      setTransactionPage(1);
      return;
    }
    const parsed = leaveYearSchema.safeParse(trimmed);
    if (!parsed.success) {
      setYearError(parsed.error.issues[0]?.message ?? 'Enter a leave year such as 2026-2027.');
      return;
    }
    setLeaveYear(parsed.data);
    setYearError(null);
    setTransactionPage(1);
  };

  const resetYear = () => {
    setYearDraft('');
    setLeaveYear('');
    setYearError(null);
    setTypeFilter('');
    setTransactionPage(1);
  };

  const openAdjustForm = () => {
    setShowAdjust(true);
    setAdjustError(null);
    setAdjustFieldErrors({});
    setAdjustDate(todayInTimeZone(timezone));
    setAdjustLeaveTypeId((current) => {
      if (current !== '' && typeOptions.some((option) => option.id === current)) {
        return current;
      }
      return typeOptions[0]?.id ?? '';
    });
  };

  const submitAdjustment = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedEmployeeId || adjusting) {
      return;
    }

    setAdjustFieldErrors({});
    setAdjustError(null);

    if (adjustQuantity.trim() === '') {
      setAdjustFieldErrors({ quantity: 'Enter a signed quantity such as 1 or -0.5.' });
      setAdjustError('Check the highlighted fields before posting the adjustment.');
      return;
    }

    const quantity = Number(adjustQuantity);
    if (!Number.isFinite(quantity)) {
      setAdjustFieldErrors({ quantity: 'Enter a number in half-day increments.' });
      setAdjustError('Check the highlighted fields before posting the adjustment.');
      return;
    }

    const parsed = leaveBalanceAdjustmentInputSchema.safeParse({
      employeeId: selectedEmployeeId,
      leaveTypeId: adjustLeaveTypeId,
      effectiveDate: adjustDate,
      transactionType: adjustTransactionType,
      quantity,
      reason: adjustReason,
    });

    if (!parsed.success) {
      setAdjustFieldErrors(fieldErrorsFromIssues(toValidationIssues(parsed.error)));
      setAdjustError('Check the highlighted fields before posting the adjustment.');
      return;
    }

    setAdjusting(true);
    try {
      const result = await adjustLeaveBalance(parsed.data);
      notify({
        tone: 'success',
        title: 'Balance adjustment posted',
        description: `${leaveTransactionTypeLabel(result.transaction.transactionType)} ${formatSignedDays(result.transaction.quantity)} · remaining ${formatDays(result.balance.remainingBalance)}`,
      });
      setShowAdjust(false);
      setAdjustQuantity('');
      setAdjustReason('');
      setAdjustFieldErrors({});
      setAdjustError(null);
      balancesResource.reload();
      transactionsResource.reload();
    } catch (error) {
      if (error instanceof ApiRequestError && error.issues.length > 0) {
        setAdjustFieldErrors(fieldErrorsFromIssues(error.issues));
      }
      setAdjustError(describeApiError(error, 'The balance adjustment could not be posted.'));
    } finally {
      setAdjusting(false);
    }
  };

  return (
    <div className="space-y-6">
      <LeavePageHeader
        eyebrow="Management"
        title="Team balances"
        description="Inspect an employee's leave balances, policy assignments, and append-only ledger, then post manual opening balances, grants, adjustments, or carry-forward entries."
        meta={
          <>
            <Badge tone="neutral">{timezone}</Badge>
            {balancesData ? (
              <Badge tone="outline">Leave year {balancesData.leaveYear}</Badge>
            ) : null}
          </>
        }
      />

      <div className="grid gap-5 xl:grid-cols-[minmax(280px,0.34fr)_minmax(0,1fr)]">
        <aside className="space-y-4 border border-ink-900/15 bg-bone-50/60 p-4 sm:p-5">
          <div>
            <p className="font-mono text-[8px] uppercase tracking-[0.2em] text-clay-600">
              Employee directory
            </p>
            <h3 className="mt-2 font-display text-[24px] leading-tight tracking-[-0.02em] text-ink-950">
              Select an employee
            </h3>
          </div>

          <form className="space-y-3" onSubmit={submitSearch}>
            <TextField
              id="team-employee-search"
              label="Search"
              value={searchDraft}
              onChange={(event) => setSearchDraft(event.target.value)}
              placeholder="Name or employee number"
            />
            <SelectField
              id="team-department-filter"
              label="Department"
              value={departmentId}
              onChange={(event) => setDepartmentId(event.target.value)}
            >
              <option value="">All departments</option>
              {departments.map((department) => (
                <option key={department.id} value={department.id}>
                  {department.name}
                </option>
              ))}
            </SelectField>
            <LeaveCheckbox
              id="team-include-terminated"
              checked={includeTerminated}
              onChange={setIncludeTerminated}
              label="Include terminated employees"
              description="Historical balances and ledger remain available."
            />
            <Button type="submit" size="sm" className="w-full">
              Search directory
            </Button>
          </form>

          <div className="border-t border-ink-900/10 pt-4">
            {directoryResource.status === 'loading' ? (
              <p className="font-mono text-[8px] uppercase tracking-[0.1em] text-ink-500">
                Loading employees…
              </p>
            ) : null}
            {directoryResource.status === 'error' ? (
              <FormAlert
                message={describeApiError(
                  directoryResource.error,
                  'The employee directory could not be loaded.',
                )}
              />
            ) : null}
            {directoryResource.status === 'ready' && filteredEmployees.length === 0 ? (
              <p className="text-[10px] leading-5 text-ink-500">
                No employees match these directory filters.
              </p>
            ) : null}
            {filteredEmployees.length > 0 ? (
              <ul className="max-h-[430px] divide-y divide-ink-900/10 overflow-y-auto border border-ink-900/15">
                {filteredEmployees.map((employee) => {
                  const selected = employee.id === selectedEmployeeId;
                  return (
                    <li key={employee.id}>
                      <button
                        type="button"
                        onClick={() => selectEmployee(employee.id)}
                        aria-pressed={selected}
                        className={`w-full px-3.5 py-3 text-left transition-colors ${
                          selected
                            ? 'bg-bone-50 shadow-[inset_3px_0_0_0_var(--color-clay-500)]'
                            : 'bg-bone-50/40 hover:bg-bone-50'
                        }`}
                      >
                        <span className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-semibold text-ink-900">
                            {employee.firstName} {employee.lastName}
                          </span>
                          {employee.status === 'TERMINATED' ? (
                            <span className="font-mono text-[7px] uppercase tracking-[0.08em] text-clay-600">
                              Terminated
                            </span>
                          ) : null}
                        </span>
                        <span className="mt-1 block font-mono text-[8px] uppercase tracking-[0.06em] text-ink-500">
                          {employee.employeeNumber} · {employee.department.name}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : null}
          </div>
        </aside>

        <div className="min-w-0 space-y-5">
          {selectedEmployee === null ? (
            <EmptyState
              icon="leave"
              title="Choose an employee to inspect balances."
              description="Use the directory on the left to search by name, employee number, or department. Balances and ledger entries are scoped to the active organization."
            />
          ) : (
            <>
              <section className="border border-ink-900/15 bg-bone-200/30 p-5 sm:p-6">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <p className="font-mono text-[8px] uppercase tracking-[0.18em] text-clay-600">
                      Employee
                    </p>
                    <h3 className="mt-2 font-display text-[28px] leading-tight tracking-[-0.03em] text-ink-950">
                      {selectedEmployee.firstName} {selectedEmployee.lastName}
                    </h3>
                    <p className="mt-1 font-mono text-[8px] uppercase tracking-[0.08em] text-ink-500">
                      {selectedEmployee.employeeNumber} · {selectedEmployee.department.name}
                    </p>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <Badge
                        tone={
                          selectedEmployee.status === 'TERMINATED'
                            ? 'danger'
                            : selectedEmployee.status === 'ACTIVE'
                              ? 'sage'
                              : 'brass'
                        }
                      >
                        {employmentStatusLabel(selectedEmployee.status)}
                      </Badge>
                    </div>
                  </div>
                  {canAdjust ? (
                    <Button
                      size="sm"
                      variant={showAdjust ? 'secondary' : 'primary'}
                      onClick={() => {
                        if (showAdjust) {
                          setShowAdjust(false);
                        } else {
                          openAdjustForm();
                        }
                      }}
                    >
                      <Icon name={showAdjust ? 'close' : 'plus'} className="h-3.5 w-3.5" />
                      {showAdjust ? 'Close adjustment' : 'Post adjustment'}
                    </Button>
                  ) : (
                    <Badge tone="outline">Read only</Badge>
                  )}
                </div>

                <form
                  className="mt-5 flex flex-wrap items-end gap-3 border-t border-ink-900/10 pt-4"
                  onSubmit={applyYear}
                  noValidate
                >
                  <div>
                    <label
                      htmlFor="team-balances-leave-year"
                      className="text-[11px] font-semibold tracking-[-0.005em] text-ink-800"
                    >
                      Leave year
                    </label>
                    <input
                      id="team-balances-leave-year"
                      value={yearDraft}
                      onChange={(event) => setYearDraft(event.target.value)}
                      placeholder="Current leave year"
                      aria-invalid={yearError ? true : undefined}
                      aria-describedby={yearError ? 'team-balances-year-error' : undefined}
                      className={`mt-2 h-11 w-44 border bg-bone-50 px-3 font-mono text-[11px] text-ink-900 transition-colors placeholder:text-ink-400 ${
                        yearError
                          ? 'border-clay-500 hover:border-clay-600'
                          : 'border-ink-900/20 hover:border-ink-900/35 focus:border-ink-900'
                      }`}
                    />
                  </div>
                  <Button type="submit" size="sm">
                    Apply year
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={resetYear}
                    disabled={leaveYear === '' && yearDraft === ''}
                  >
                    Current leave year
                  </Button>
                  {yearError ? (
                    <p
                      id="team-balances-year-error"
                      role="alert"
                      className="w-full text-[10px] leading-4 text-clay-600"
                    >
                      {yearError}
                    </p>
                  ) : null}
                </form>
              </section>

              {showAdjust && canAdjust ? (
                <section className="border border-ink-900/20 bg-bone-200/35 p-5 sm:p-6">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="font-mono text-[8px] uppercase tracking-[0.2em] text-clay-600">
                        Ledger entry
                      </p>
                      <h3 className="mt-2 font-display text-[26px] leading-tight tracking-[-0.025em] text-ink-950">
                        Post balance adjustment
                      </h3>
                      <p className="mt-1.5 max-w-2xl text-[10px] leading-5 text-ink-500">
                        Manual entries are append-only. Use a compensating adjustment to correct a
                        mistake; existing ledger entries are never edited or removed.
                      </p>
                    </div>
                    <Badge tone="brass">Manual</Badge>
                  </div>

                  <form
                    className="mt-5 space-y-4"
                    onSubmit={(event) => void submitAdjustment(event)}
                    noValidate
                  >
                    {adjustError ? <FormAlert message={adjustError} /> : null}
                    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                      <SelectField
                        id="adjust-leave-type"
                        label="Leave type"
                        value={adjustLeaveTypeId}
                        onChange={(event) => setAdjustLeaveTypeId(event.target.value)}
                        error={adjustFieldErrors.leaveTypeId}
                        required
                      >
                        <option value="">Select a leave type</option>
                        {typeOptions.map((option) => (
                          <option key={option.id} value={option.id}>
                            {option.label}
                          </option>
                        ))}
                      </SelectField>
                      <SelectField
                        id="adjust-transaction-type"
                        label="Entry type"
                        value={adjustTransactionType}
                        onChange={(event) =>
                          setAdjustTransactionType(
                            event.target.value as ManualBalanceTransactionType,
                          )
                        }
                        error={adjustFieldErrors.transactionType}
                        hint="Opening, grant, adjustment, or carry forward"
                      >
                        {MANUAL_BALANCE_TRANSACTION_TYPES.map((type) => (
                          <option key={type} value={type}>
                            {leaveTransactionTypeLabel(type)}
                          </option>
                        ))}
                      </SelectField>
                      <TextField
                        id="adjust-effective-date"
                        label="Effective date"
                        type="date"
                        value={adjustDate}
                        onChange={(event) => setAdjustDate(event.target.value)}
                        error={adjustFieldErrors.effectiveDate}
                        hint="Date-only value in the organization calendar"
                        required
                      />
                      <TextField
                        id="adjust-quantity"
                        label="Quantity (days)"
                        type="number"
                        step="0.5"
                        inputMode="decimal"
                        value={adjustQuantity}
                        onChange={(event) => setAdjustQuantity(event.target.value)}
                        error={adjustFieldErrors.quantity}
                        hint="Signed; positive credits the balance"
                        placeholder="e.g. 1.5 or -0.5"
                        required
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="adjust-reason"
                        className="text-[11px] font-semibold tracking-[-0.005em] text-ink-800"
                      >
                        Reason
                      </label>
                      <textarea
                        id="adjust-reason"
                        value={adjustReason}
                        onChange={(event) => setAdjustReason(event.target.value)}
                        rows={2}
                        maxLength={1000}
                        placeholder="Explain why this ledger entry is being recorded (at least 5 characters)"
                        aria-invalid={adjustFieldErrors.reason ? true : undefined}
                        aria-describedby={
                          adjustFieldErrors.reason ? 'adjust-reason-error' : undefined
                        }
                        className={`mt-2 w-full border bg-bone-50 px-3 py-2.5 text-[12px] text-ink-900 transition-colors placeholder:text-ink-400 hover:border-ink-900/35 focus:border-ink-900 ${
                          adjustFieldErrors.reason ? 'border-clay-500' : 'border-ink-900/20'
                        }`}
                      />
                      {adjustFieldErrors.reason ? (
                        <p
                          id="adjust-reason-error"
                          role="alert"
                          className="mt-1.5 text-[10px] leading-4 text-clay-600"
                        >
                          {adjustFieldErrors.reason}
                        </p>
                      ) : (
                        <p className="mt-1.5 font-mono text-[8px] uppercase leading-4 tracking-[0.08em] text-ink-500">
                          Retained in the ledger and audit trail
                        </p>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-3 border-t border-ink-900/10 pt-4">
                      <Button type="submit" size="sm" disabled={adjusting}>
                        {adjusting ? 'Posting…' : 'Post adjustment'}
                      </Button>
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        disabled={adjusting}
                        onClick={() => {
                          setShowAdjust(false);
                          setAdjustError(null);
                          setAdjustFieldErrors({});
                        }}
                      >
                        Cancel
                      </Button>
                    </div>
                  </form>
                </section>
              ) : null}

              {balancesResource.status === 'loading' ? (
                <LoadingPanel label="Loading employee leave balances" />
              ) : null}

              {balancesResource.status === 'error' ? (
                <ErrorPanel
                  title="Employee balances could not be loaded"
                  message={describeApiError(
                    balancesResource.error,
                    'The employee balance projection is unavailable.',
                  )}
                  onRetry={balancesResource.reload}
                />
              ) : null}

              {balancesData ? (
                <>
                  <section className="space-y-4">
                    <div className="flex flex-wrap items-end justify-between gap-3">
                      <div>
                        <p className="font-mono text-[8px] uppercase tracking-[0.2em] text-clay-600">
                          Balances
                        </p>
                        <h3 className="mt-1.5 font-display text-[24px] leading-tight tracking-[-0.02em] text-ink-950">
                          Leave year {balancesData.leaveYear}
                        </h3>
                      </div>
                      <Badge tone="outline">
                        {balancesData.balances.length}{' '}
                        {balancesData.balances.length === 1 ? 'balance' : 'balances'}
                      </Badge>
                    </div>

                    {balancesData.balances.length === 0 ? (
                      <EmptyState
                        icon="leave"
                        title="No balances recorded for this leave year."
                        description={
                          canAdjust
                            ? 'Assign a leave policy, then post a manual opening balance, grant, or carry-forward entry to start the ledger.'
                            : 'Once an administrator records an opening balance, grant, or carry-forward entry, it appears here.'
                        }
                      />
                    ) : (
                      <div className="grid gap-4 md:grid-cols-2">
                        {balancesData.balances.map((balance) => (
                          <LeaveBalanceCard
                            key={balance.id}
                            balance={balance}
                            timezone={timezone}
                            detailed
                          />
                        ))}
                      </div>
                    )}
                  </section>

                  <section className="space-y-3">
                    <div>
                      <p className="font-mono text-[8px] uppercase tracking-[0.2em] text-clay-600">
                        Policy assignments
                      </p>
                      <h3 className="mt-1.5 font-display text-[24px] leading-tight tracking-[-0.02em] text-ink-950">
                        Applicable policies
                      </h3>
                    </div>
                    {balancesData.assignments.length === 0 ? (
                      <p className="border border-ink-900/15 bg-bone-50/60 px-4 py-3.5 text-[10px] leading-5 text-ink-600">
                        No policy assignments are recorded for this employee. Requests need an
                        effective assignment for the selected leave type and dates.
                      </p>
                    ) : (
                      <ul className="grid gap-3 md:grid-cols-2">
                        {balancesData.assignments.map((assignment) => {
                          const ended = assignmentIsEnded(assignment.effectiveTo, today);
                          return (
                            <li
                              key={assignment.id}
                              className="border border-ink-900/15 bg-bone-50/70 p-4"
                            >
                              <div className="flex flex-wrap items-start justify-between gap-2">
                                <div>
                                  <p className="text-[11px] font-semibold text-ink-900">
                                    {assignment.policy.name}
                                  </p>
                                  <p className="mt-0.5 font-mono text-[8px] uppercase tracking-[0.06em] text-ink-500">
                                    {assignment.policy.leaveType.name} (
                                    {assignment.policy.leaveType.code})
                                  </p>
                                </div>
                                {ended ? (
                                  <Badge tone="neutral">Ended</Badge>
                                ) : assignment.effectiveFrom > today ? (
                                  <Badge tone="brass">Upcoming</Badge>
                                ) : (
                                  <Badge tone="sage">Active</Badge>
                                )}
                              </div>
                              <PolicyAssignmentFacts policy={assignment.policy} />
                              <p className="mt-2 border-t border-ink-900/10 pt-2 font-mono text-[8px] uppercase tracking-[0.06em] text-ink-500">
                                Effective {formatIsoDate(assignment.effectiveFrom)}
                                {assignment.effectiveTo
                                  ? ` – ${formatIsoDate(assignment.effectiveTo)}`
                                  : ' · open-ended'}
                              </p>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </section>
                </>
              ) : null}

              <section className="space-y-4">
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div>
                    <p className="font-mono text-[8px] uppercase tracking-[0.2em] text-clay-600">
                      Ledger
                    </p>
                    <h3 className="mt-1.5 font-display text-[24px] leading-tight tracking-[-0.02em] text-ink-950">
                      Balance transactions
                    </h3>
                  </div>
                  {transactionsData ? (
                    <div className="flex flex-wrap items-center gap-2">
                      {transactionsData.balance ? (
                        <Badge tone="outline">
                          Remaining {formatDays(transactionsData.balance.remainingBalance)}
                        </Badge>
                      ) : null}
                      <Badge tone="outline">
                        {transactionsData.pagination.total}{' '}
                        {transactionsData.pagination.total === 1 ? 'entry' : 'entries'}
                      </Badge>
                    </div>
                  ) : null}
                </div>

                <div className="flex flex-wrap items-end gap-3 border border-ink-900/15 bg-bone-200/35 p-4">
                  <div className="min-w-56">
                    <SelectField
                      id="team-ledger-type-filter"
                      label="Leave type"
                      value={typeFilter}
                      onChange={(event) => {
                        setTypeFilter(event.target.value);
                        setTransactionPage(1);
                      }}
                    >
                      <option value="">All leave types</option>
                      {typeOptions.map((option) => (
                        <option key={option.id} value={option.id}>
                          {option.label}
                        </option>
                      ))}
                    </SelectField>
                  </div>
                  <div className="min-w-28">
                    <SelectField
                      id="team-ledger-page-size"
                      label="Per page"
                      value={String(transactionPageSize)}
                      onChange={(event) => {
                        setTransactionPageSize(Number(event.target.value));
                        setTransactionPage(1);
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

                {transactionsResource.status === 'loading' ? (
                  <LoadingPanel label="Loading balance transactions" />
                ) : null}
                {transactionsResource.status === 'error' ? (
                  <ErrorPanel
                    title="Balance transactions could not be loaded"
                    message={describeApiError(
                      transactionsResource.error,
                      'The leave ledger is unavailable.',
                    )}
                    onRetry={transactionsResource.reload}
                  />
                ) : null}
                {transactionsData ? (
                  <>
                    <LeaveTransactionList
                      transactions={transactionsData.transactions}
                      timezone={timezone}
                      emptyMessage="No ledger entries have been recorded for this employee and filter."
                    />
                    {transactionsData.transactions.length > 0 ? (
                      <LeavePagination
                        page={transactionsData.pagination.page}
                        totalPages={transactionsData.pagination.totalPages}
                        total={transactionsData.pagination.total}
                        itemLabel={transactionsData.pagination.total === 1 ? 'entry' : 'entries'}
                        onPageChange={setTransactionPage}
                      />
                    ) : null}
                  </>
                ) : null}
              </section>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function PolicyAssignmentFacts({ policy }: { policy: LeavePolicySummary }) {
  return (
    <dl className="mt-3 grid grid-cols-2 gap-2">
      <div>
        <dt className="font-mono text-[7px] uppercase tracking-[0.1em] text-ink-400">
          Entitlement
        </dt>
        <dd className="mt-0.5 font-mono text-[9px] text-ink-700">
          {formatDays(policy.annualEntitlementDays)}
        </dd>
      </div>
      <div>
        <dt className="font-mono text-[7px] uppercase tracking-[0.1em] text-ink-400">
          Leave year starts
        </dt>
        <dd className="mt-0.5 font-mono text-[9px] text-ink-700">
          {monthName(policy.leaveYearStartMonth)}
        </dd>
      </div>
    </dl>
  );
}
