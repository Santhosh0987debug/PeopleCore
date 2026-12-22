import type { SalaryStructure } from '@peoplecore/shared';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../auth/auth-context';
import { Icon } from '../../components/icons';
import { PayrollPageHeader } from '../../components/payroll/payroll-page-header';
import { Badge } from '../../components/ui/badge';
import { Button, buttonClassName } from '../../components/ui/button';
import { ConfirmDialog } from '../../components/ui/confirm-dialog';
import { EmptyState } from '../../components/ui/empty-state';
import { ErrorPanel } from '../../components/ui/error-panel';
import { LoadingPanel } from '../../components/ui/loading-panel';
import { useToast } from '../../components/ui/toast';
import { describeApiError } from '../../lib/api-errors';
import { formatDecimal } from '../../lib/payroll';
import { fetchSalaryStructures, setSalaryStructureStatus } from '../../lib/payroll-api';
import { useAsyncData } from '../../lib/use-async-data';

export function SalaryStructuresPage() {
  const { activeMembership, hasPermission } = useAuth();
  const { notify } = useToast();
  const organizationId = activeMembership?.organization.id ?? 'none';
  const canManage = hasPermission('salary_structures.manage');

  const resource = useAsyncData(`salary-structures:${organizationId}`, (signal) =>
    fetchSalaryStructures(signal),
  );

  const [pendingDeactivation, setPendingDeactivation] = useState<SalaryStructure | null>(null);
  const [deactivating, setDeactivating] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const activate = async (structure: SalaryStructure) => {
    setBusyId(structure.id);
    setActionError(null);
    try {
      await setSalaryStructureStatus(structure.id, { isActive: true });
      resource.reload();
      notify({
        tone: 'success',
        title: 'Salary structure activated',
        description: `${structure.name} can be assigned to new compensation records again.`,
      });
    } catch (error) {
      setActionError(describeApiError(error, 'The salary structure could not be activated.'));
    } finally {
      setBusyId(null);
    }
  };

  const deactivate = async () => {
    if (!pendingDeactivation || deactivating) {
      return;
    }
    setDeactivating(true);
    setActionError(null);
    try {
      await setSalaryStructureStatus(pendingDeactivation.id, { isActive: false });
      notify({
        tone: 'success',
        title: 'Salary structure deactivated',
        description: `${pendingDeactivation.name} stays in history but cannot be assigned to new compensation.`,
      });
      setPendingDeactivation(null);
      resource.reload();
    } catch (error) {
      setActionError(describeApiError(error, 'The salary structure could not be deactivated.'));
    } finally {
      setDeactivating(false);
    }
  };

  const structures = resource.status === 'ready' ? resource.data.structures : [];

  return (
    <div className="space-y-6">
      <PayrollPageHeader
        eyebrow="Payroll configuration"
        title="Salary structures"
        description="Define effective-dated earnings and deductions. Each structure needs exactly one fixed basic earning; fixed and percentage components use organization-configured values only."
        actions={
          canManage ? (
            <Link
              to="/payroll/salary-structures/new"
              className={buttonClassName({ variant: 'primary', size: 'sm' })}
            >
              <Icon name="plus" className="h-3.5 w-3.5" />
              New structure
            </Link>
          ) : undefined
        }
      />

      {actionError && !pendingDeactivation ? (
        <p
          role="alert"
          className="border-l-2 border-clay-500 bg-clay-500/[0.07] px-3 py-2.5 text-[10px] leading-5 text-ink-800"
        >
          {actionError}
        </p>
      ) : null}

      {resource.status === 'loading' ? <LoadingPanel label="Loading salary structures" /> : null}

      {resource.status === 'error' ? (
        <ErrorPanel
          title="Salary structures could not be loaded"
          message={describeApiError(
            resource.error,
            'Salary structure configuration is unavailable for your role.',
          )}
          onRetry={resource.reload}
        />
      ) : null}

      {resource.status === 'ready' ? (
        structures.length === 0 ? (
          <EmptyState
            icon="briefcase"
            title="No salary structures yet."
            description="Create a salary structure with a fixed basic earning and any configured allowances or deductions before assigning employee compensation."
            action={
              canManage ? (
                <Link
                  to="/payroll/salary-structures/new"
                  className={buttonClassName({ variant: 'primary', size: 'sm' })}
                >
                  <Icon name="plus" className="h-3.5 w-3.5" />
                  Create a salary structure
                </Link>
              ) : undefined
            }
          />
        ) : (
          <ul className="space-y-3">
            {structures.map((structure) => {
              const earnings = structure.components.filter((entry) => entry.type === 'EARNING');
              const deductions = structure.components.filter((entry) => entry.type === 'DEDUCTION');
              const basic = structure.components.find((entry) => entry.isBasic);
              const basicRate = basic
                ? basic.calculationType === 'PERCENTAGE'
                  ? `${basic.percentage}% of basic`
                  : `Fixed amount ${formatDecimal(basic.amount)}`
                : '—';
              return (
                <li
                  key={structure.id}
                  className="border border-ink-900/15 bg-bone-50/70 p-5 transition-colors hover:border-ink-900/25 sm:p-6"
                >
                  <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          to={`/payroll/salary-structures/${structure.id}`}
                          className="text-[13px] font-semibold text-ink-950 transition-colors hover:text-clay-600"
                        >
                          {structure.name}
                        </Link>
                        <span className="font-mono text-[8px] uppercase tracking-[0.12em] text-ink-400">
                          {structure.code}
                        </span>
                        {structure.isActive ? (
                          <Badge tone="sage">Active</Badge>
                        ) : (
                          <Badge tone="danger">Inactive</Badge>
                        )}
                      </div>
                      <p className="mt-1.5 max-w-2xl text-[10px] leading-5 text-ink-600">
                        {structure.description ?? 'No description provided.'}
                      </p>
                      <p className="mt-2 font-mono text-[8px] uppercase tracking-[0.1em] text-ink-500">
                        Effective {structure.effectiveFrom}
                        {structure.effectiveTo ? ` → ${structure.effectiveTo}` : ' onward'}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 lg:justify-end">
                      <Link
                        to={`/payroll/salary-structures/${structure.id}`}
                        className={buttonClassName({ variant: 'secondary', size: 'sm' })}
                      >
                        {canManage ? 'Open / edit' : 'View details'}
                      </Link>
                      {canManage ? (
                        structure.isActive ? (
                          <Button
                            size="sm"
                            variant="secondary"
                            className="border-clay-500/40 text-clay-700 hover:border-clay-600"
                            disabled={busyId === structure.id}
                            onClick={() => {
                              setActionError(null);
                              setPendingDeactivation(structure);
                            }}
                          >
                            Deactivate
                          </Button>
                        ) : (
                          <Button
                            size="sm"
                            variant="secondary"
                            disabled={busyId === structure.id}
                            onClick={() => {
                              void activate(structure);
                            }}
                          >
                            {busyId === structure.id ? 'Activating…' : 'Activate'}
                          </Button>
                        )
                      ) : null}
                    </div>
                  </div>

                  <div className="mt-4 grid gap-4 border-t border-ink-900/10 pt-4 md:grid-cols-2 xl:grid-cols-4">
                    <div>
                      <p className="font-mono text-[7px] uppercase tracking-[0.12em] text-ink-400">
                        Basic earning
                      </p>
                      <p className="mt-1 text-[10px] text-ink-800">
                        {basic ? `${basic.name} · ${basicRate}` : '—'}
                      </p>
                    </div>
                    <div>
                      <p className="font-mono text-[7px] uppercase tracking-[0.12em] text-ink-400">
                        Components
                      </p>
                      <p className="mt-1 text-[10px] text-ink-800">
                        {earnings.length} earnings · {deductions.length} deductions
                      </p>
                    </div>
                    <div>
                      <p className="font-mono text-[7px] uppercase tracking-[0.12em] text-ink-400">
                        Compensation use
                      </p>
                      <p className="mt-1 text-[10px] text-ink-800">
                        {structure.activeCompensationCount} active · {structure.compensationCount}{' '}
                        total
                      </p>
                    </div>
                    <div>
                      <p className="font-mono text-[7px] uppercase tracking-[0.12em] text-ink-400">
                        Component behavior
                      </p>
                      <p className="mt-1 text-[10px] text-ink-800">
                        {structure.components.filter((entry) => entry.prorationEligible).length}{' '}
                        proration-eligible ·{' '}
                        {structure.components.filter((entry) => entry.isActive).length} active
                      </p>
                    </div>
                  </div>

                  <div className="mt-4 flex flex-wrap gap-1.5">
                    {structure.components.map((entry) => (
                      <span
                        key={entry.id}
                        className="inline-flex items-center gap-1.5 border border-ink-900/12 bg-bone-50 px-2 py-1 font-mono text-[8px] tracking-[0.04em] text-ink-600"
                      >
                        <span
                          className={
                            entry.type === 'EARNING'
                              ? 'h-1.5 w-1.5 rounded-full bg-sage-500'
                              : 'h-1.5 w-1.5 rounded-full bg-clay-500'
                          }
                        />
                        {entry.code} ·{' '}
                        {entry.calculationType === 'PERCENTAGE'
                          ? `${entry.percentage}% ${entry.percentageBase === 'BASIC' ? 'basic' : 'gross'}`
                          : entry.amount}
                        {entry.isActive ? '' : ' (inactive)'}
                      </span>
                    ))}
                  </div>
                </li>
              );
            })}
          </ul>
        )
      ) : null}

      {!canManage ? (
        <div className="border border-ink-900/15 bg-bone-200/40 px-4 py-3">
          <p className="text-[10px] leading-5 text-ink-600">
            Your role can view salary structures but not change them. Creating or updating
            structures requires the{' '}
            <span className="font-mono text-[9px]">salary_structures.manage</span> permission.
            Component edits are locked once compensation records reference a structure; create a new
            structure version instead.
          </p>
        </div>
      ) : null}

      <ConfirmDialog
        open={pendingDeactivation !== null}
        title={`Deactivate ${pendingDeactivation?.name ?? 'this structure'}?`}
        description="Historical records stay intact. Deactivation is blocked while active compensation assignments reference this structure, and an inactive structure cannot be assigned to new compensation or calculated in new runs."
        confirmLabel="Deactivate structure"
        busy={deactivating}
        error={actionError}
        onConfirm={() => {
          void deactivate();
        }}
        onCancel={() => {
          if (!deactivating) {
            setPendingDeactivation(null);
            setActionError(null);
          }
        }}
      />
    </div>
  );
}
