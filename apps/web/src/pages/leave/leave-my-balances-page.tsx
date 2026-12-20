import { leaveYearSchema } from '@peoplecore/shared';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../auth/auth-context';
import { Icon } from '../../components/icons';
import { LeaveBalanceCard } from '../../components/leave/leave-balance-card';
import { LeavePagination } from '../../components/leave/leave-pagination';
import { LeaveTransactionList } from '../../components/leave/leave-transaction-list';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { EmptyState } from '../../components/ui/empty-state';
import { ErrorPanel } from '../../components/ui/error-panel';
import { LoadingPanel } from '../../components/ui/loading-panel';
import { SelectField } from '../../components/ui/select-field';
import { describeApiError } from '../../lib/api-errors';
import {
  fetchLeaveTypes,
  fetchMyLeaveBalances,
  fetchMyLeaveTransactions,
} from '../../lib/leave-api';
import { formatDays } from '../../lib/leave';
import { useAsyncData } from '../../lib/use-async-data';

export function LeaveMyBalancesPage() {
  const { activeMembership } = useAuth();
  const organizationId = activeMembership?.organization.id ?? 'none';
  const timezone = activeMembership?.organization.timezone ?? 'UTC';

  const [leaveYear, setLeaveYear] = useState('');
  const [yearDraft, setYearDraft] = useState('');
  const [yearError, setYearError] = useState<string | null>(null);
  const [leaveTypeId, setLeaveTypeId] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  const typesResource = useAsyncData(`leave-my-balances-types:${organizationId}`, (signal) =>
    fetchLeaveTypes(signal),
  );
  const leaveTypes = typesResource.status === 'ready' ? typesResource.data.leaveTypes : [];

  const balancesResource = useAsyncData(
    `leave-my-balances:${organizationId}:${leaveYear}`,
    (signal) => fetchMyLeaveBalances(leaveYear ? { leaveYear } : {}, signal),
  );

  const transactionsResource = useAsyncData(
    `leave-my-transactions:${organizationId}:${leaveYear}:${leaveTypeId}:${page}:${pageSize}`,
    (signal) =>
      fetchMyLeaveTransactions(
        {
          ...(leaveYear ? { leaveYear } : {}),
          ...(leaveTypeId ? { leaveTypeId } : {}),
          page,
          pageSize,
        },
        signal,
      ),
  );

  const balances = balancesResource.status === 'ready' ? balancesResource.data : null;
  const transactions = transactionsResource.status === 'ready' ? transactionsResource.data : null;
  const selectedBalance = transactions?.balance ?? null;

  const applyYear = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = yearDraft.trim();
    if (trimmed === '') {
      setLeaveYear('');
      setYearError(null);
      setLeaveTypeId('');
      setPage(1);
      return;
    }
    const parsed = leaveYearSchema.safeParse(trimmed);
    if (!parsed.success) {
      setYearError(parsed.error.issues[0]?.message ?? 'Enter a leave year such as 2026-2027.');
      return;
    }
    setLeaveYear(parsed.data);
    setYearError(null);
    setPage(1);
  };

  const clearYear = () => {
    setYearDraft('');
    setLeaveYear('');
    setYearError(null);
    setLeaveTypeId('');
    setPage(1);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 border-b border-ink-900/15 pb-5 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <Link
            to="/leave"
            className="inline-flex items-center gap-1.5 font-mono text-[8px] uppercase tracking-[0.16em] text-ink-500 transition-colors hover:text-clay-600"
          >
            <Icon name="arrow-right" className="h-3 w-3 rotate-180" />
            Leave overview
          </Link>
          <h2 className="mt-3 font-display text-[32px] leading-none tracking-[-0.03em] text-ink-950">
            My leave balances
          </h2>
          <p className="mt-2 max-w-xl text-[10px] leading-5 text-ink-500">
            Balances are projected from the append-only ledger and pending requests. Open entries
            are corrected with compensating transactions, never by editing history.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="neutral">{timezone}</Badge>
          {balances ? <Badge tone="outline">Leave year {balances.leaveYear}</Badge> : null}
        </div>
      </div>

      <form
        className="flex flex-wrap items-end gap-3 border border-ink-900/15 bg-bone-200/35 p-4 sm:p-5"
        onSubmit={applyYear}
        noValidate
      >
        <div>
          <label
            htmlFor="my-balances-leave-year"
            className="text-[11px] font-semibold tracking-[-0.005em] text-ink-800"
          >
            Leave year
          </label>
          <input
            id="my-balances-leave-year"
            value={yearDraft}
            onChange={(event) => setYearDraft(event.target.value)}
            placeholder="Current leave year"
            aria-invalid={yearError ? true : undefined}
            aria-describedby={yearError ? 'my-balances-leave-year-error' : undefined}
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
          onClick={clearYear}
          disabled={leaveYear === '' && yearDraft === ''}
        >
          Current leave year
        </Button>
        <div className="ml-auto min-w-52">
          <SelectField
            id="my-transactions-type-filter"
            label="Ledger leave type"
            value={leaveTypeId}
            onChange={(event) => {
              setLeaveTypeId(event.target.value);
              setPage(1);
            }}
          >
            <option value="">All leave types</option>
            {leaveTypes.map((type) => (
              <option key={type.id} value={type.id}>
                {type.name}
              </option>
            ))}
          </SelectField>
        </div>
        <div className="min-w-28">
          <SelectField
            id="my-transactions-page-size"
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
        {yearError ? (
          <p
            id="my-balances-leave-year-error"
            role="alert"
            className="w-full text-[10px] leading-4 text-clay-600"
          >
            {yearError}
          </p>
        ) : null}
      </form>

      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="font-mono text-[8px] uppercase tracking-[0.2em] text-clay-600">
              Balances
            </p>
            <h3 className="mt-1.5 font-display text-[24px] leading-tight tracking-[-0.02em] text-ink-950">
              {balances ? `Leave year ${balances.leaveYear}` : 'Leave balances'}
            </h3>
          </div>
          {balances ? (
            <Badge tone="outline">
              {balances.balances.length} {balances.balances.length === 1 ? 'balance' : 'balances'}
            </Badge>
          ) : null}
        </div>

        {balancesResource.status === 'loading' ? (
          <LoadingPanel label="Loading your leave balances" />
        ) : null}
        {balancesResource.status === 'error' ? (
          <ErrorPanel
            title="Your leave balances could not be loaded"
            message={describeApiError(
              balancesResource.error,
              'Self-service leave requires a linked employee profile.',
            )}
            onRetry={balancesResource.reload}
          />
        ) : null}
        {balances ? (
          balances.balances.length === 0 ? (
            <EmptyState
              icon="leave"
              title="No balances recorded for this leave year."
              description="A policy assignment and a manual opening balance, grant, or carry-forward entry are needed before balances appear."
            />
          ) : (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {balances.balances.map((balance) => (
                <LeaveBalanceCard key={balance.id} balance={balance} timezone={timezone} detailed />
              ))}
            </div>
          )
        ) : null}
      </section>

      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="font-mono text-[8px] uppercase tracking-[0.2em] text-clay-600">Ledger</p>
            <h3 className="mt-1.5 font-display text-[24px] leading-tight tracking-[-0.02em] text-ink-950">
              Balance transactions
            </h3>
            <p className="mt-1.5 max-w-2xl text-[10px] leading-5 text-ink-500">
              Manual credits, leave usage on approval, and compensating reversals on cancellation
              are retained as immutable entries.
            </p>
          </div>
          {transactions ? (
            <div className="flex flex-wrap items-center gap-2">
              {selectedBalance ? (
                <Badge tone="outline">
                  Remaining {formatDays(selectedBalance.remainingBalance)}
                </Badge>
              ) : null}
              <Badge tone="outline">
                {transactions.pagination.total}{' '}
                {transactions.pagination.total === 1 ? 'entry' : 'entries'}
              </Badge>
            </div>
          ) : null}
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
        {transactions ? (
          transactions.transactions.length === 0 ? (
            <EmptyState
              icon="leave"
              title="No ledger entries for this selection."
              description="Once a balance adjustment or approved leave is recorded, its ledger entry appears here with the effective date and reason."
            />
          ) : (
            <>
              <LeaveTransactionList transactions={transactions.transactions} timezone={timezone} />
              <LeavePagination
                page={transactions.pagination.page}
                totalPages={transactions.pagination.totalPages}
                total={transactions.pagination.total}
                itemLabel={transactions.pagination.total === 1 ? 'entry' : 'entries'}
                onPageChange={setPage}
              />
            </>
          )
        ) : null}
      </section>
    </div>
  );
}
