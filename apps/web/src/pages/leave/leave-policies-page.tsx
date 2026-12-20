import type { LeavePolicy } from '@peoplecore/shared';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/auth-context';
import { Icon } from '../../components/icons';
import { LeavePageHeader } from '../../components/leave/leave-page-header';
import { LeavePolicyFormPanel } from '../../components/leave/leave-policy-form';
import { Badge } from '../../components/ui/badge';
import { Button, buttonClassName } from '../../components/ui/button';
import { EmptyState } from '../../components/ui/empty-state';
import { ErrorPanel } from '../../components/ui/error-panel';
import { LoadingPanel } from '../../components/ui/loading-panel';
import { useToast } from '../../components/ui/toast';
import { describeApiError } from '../../lib/api-errors';
import { formatIsoDate } from '../../lib/attendance';
import { fetchLeavePolicies, fetchLeaveTypes } from '../../lib/leave-api';
import { formatDays, monthName } from '../../lib/leave';
import { useAsyncData } from '../../lib/use-async-data';

const grantMethodLabels = {
  MANUAL: 'Manual entry',
  ANNUAL_GRANT: 'Annual grant',
} as const;

export function LeavePoliciesPage() {
  const { activeMembership, permissions } = useAuth();
  const { notify } = useToast();
  const navigate = useNavigate();
  const organizationId = activeMembership?.organization.id ?? 'none';
  const canManage =
    permissions.includes('leave.policies.manage') || permissions.includes('leave.manage');

  const [showForm, setShowForm] = useState(false);

  const resource = useAsyncData(`leave-policies:${organizationId}`, (signal) =>
    fetchLeavePolicies(signal),
  );
  const typesResource = useAsyncData(`leave-policy-types:${organizationId}`, (signal) =>
    fetchLeaveTypes(signal),
  );

  const policies = resource.status === 'ready' ? resource.data.policies : [];
  const leaveTypes = typesResource.status === 'ready' ? typesResource.data.leaveTypes : [];
  const activeLeaveTypes = leaveTypes.filter((type) => type.isActive);

  return (
    <div className="space-y-6">
      <LeavePageHeader
        eyebrow="Leave configuration"
        title="Leave policies"
        description="Entitlements, leave-year boundaries, carry-forward limits, negative-balance rules, and cancellation approval settings. Assign a policy to an employee to make it effective."
        actions={
          canManage ? (
            <Button size="sm" onClick={() => setShowForm((current) => !current)}>
              <Icon name={showForm ? 'close' : 'plus'} className="h-3.5 w-3.5" />
              {showForm ? 'Close form' : 'New policy'}
            </Button>
          ) : undefined
        }
      />

      {showForm && canManage ? (
        typesResource.status === 'loading' ? (
          <LoadingPanel label="Loading leave types" />
        ) : typesResource.status === 'error' ? (
          <ErrorPanel
            title="Leave types could not be loaded"
            message={describeApiError(typesResource.error, 'Leave configuration is unavailable.')}
            onRetry={typesResource.reload}
          />
        ) : (
          <LeavePolicyFormPanel
            leaveTypes={leaveTypes}
            onSaved={(policy) => {
              setShowForm(false);
              resource.reload();
              notify({
                tone: 'success',
                title: 'Leave policy created',
                description: `${policy.name} · ${policy.leaveType.name}`,
              });
              void navigate(`/leave/policies/${policy.id}`);
            }}
            onCancel={() => setShowForm(false)}
          />
        )
      ) : null}

      {resource.status === 'loading' ? <LoadingPanel label="Loading leave policies" /> : null}

      {resource.status === 'error' ? (
        <ErrorPanel
          title="Leave policies could not be loaded"
          message={describeApiError(resource.error, 'Leave configuration is unavailable.')}
          onRetry={resource.reload}
        />
      ) : null}

      {resource.status === 'ready' ? (
        policies.length === 0 ? (
          <EmptyState
            icon="leave"
            title="No leave policies yet."
            description="Create a leave type first, then define entitlement, leave-year, carry-forward, and approval rules in a policy before assigning it to employees."
            action={
              <div className="flex flex-wrap items-center justify-center gap-2">
                {canManage ? (
                  <Button size="sm" onClick={() => setShowForm(true)}>
                    <Icon name="plus" className="h-3.5 w-3.5" />
                    Create a policy
                  </Button>
                ) : null}
                <Link
                  to="/leave/types"
                  className={buttonClassName({ variant: 'secondary', size: 'sm' })}
                >
                  Browse leave types
                </Link>
              </div>
            }
          />
        ) : (
          <ul className="border-t border-ink-900/15">
            {policies.map((policy) => (
              <PolicyRow key={policy.id} policy={policy} />
            ))}
          </ul>
        )
      ) : null}

      {!canManage ? (
        <div className="flex flex-wrap items-center gap-3 border border-ink-900/15 bg-bone-200/40 px-4 py-3">
          <p className="text-[10px] leading-5 text-ink-600">
            Your role can view leave policies but not change them. Managing policies and assignments
            requires the leave.policies.manage or leave.manage permission.
          </p>
          <Link
            to="/organization/roles"
            className={buttonClassName({ variant: 'secondary', size: 'sm', className: 'ml-auto' })}
          >
            View roles
          </Link>
        </div>
      ) : null}

      {canManage &&
      activeLeaveTypes.length === 0 &&
      leaveTypes.length > 0 &&
      resource.status === 'ready' ? (
        <p className="font-mono text-[8px] uppercase tracking-[0.08em] text-ink-500">
          No active leave types are available for new policies. Activate one under Leave types.
        </p>
      ) : null}
    </div>
  );
}

function PolicyRow({ policy }: { policy: LeavePolicy }) {
  return (
    <li className="border-b border-ink-900/15">
      <div className="grid gap-4 bg-bone-50/50 px-4 py-4 xl:grid-cols-[minmax(0,1.5fr)_minmax(220px,0.9fr)_150px_auto] xl:items-center xl:px-5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-[11px] font-semibold text-ink-900">{policy.name}</p>
            {policy.isActive ? (
              <Badge tone="sage">Active</Badge>
            ) : (
              <Badge tone="danger">Inactive</Badge>
            )}
          </div>
          <p className="mt-1 line-clamp-2 text-[9px] leading-4 text-ink-500">
            {policy.description ?? 'No description provided.'}
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <Badge tone={policy.leaveType.isPaid ? 'sage' : 'neutral'}>
              {policy.leaveType.isPaid ? 'Paid' : 'Unpaid'}
            </Badge>
            <Badge tone="outline">{grantMethodLabels[policy.grantMethod]}</Badge>
            <Badge tone={policy.carryForwardAllowed ? 'brass' : 'neutral'}>
              {policy.carryForwardAllowed
                ? `Carry forward up to ${formatDays(policy.maxCarryForwardDays)}`
                : 'No carry forward'}
            </Badge>
            {policy.allowNegativeBalance ? (
              <Badge tone="brass">Negative balance allowed</Badge>
            ) : null}
            <Badge tone={policy.requiresCancellationApproval ? 'brass' : 'outline'}>
              {policy.requiresCancellationApproval
                ? 'Cancellation needs approval'
                : 'Direct cancellation'}
            </Badge>
          </div>
        </div>

        <div>
          <p className="font-mono text-[7px] uppercase tracking-[0.12em] text-ink-400">
            Leave type &amp; entitlement
          </p>
          <p className="mt-1 text-[10px] font-semibold text-ink-800">
            {policy.leaveType.name}{' '}
            <span className="font-mono text-[8px] text-ink-400">({policy.leaveType.code})</span>
          </p>
          <p className="mt-0.5 text-[9px] leading-4 text-ink-600">
            {formatDays(policy.annualEntitlementDays)} · starts{' '}
            {monthName(policy.leaveYearStartMonth)}
          </p>
        </div>

        <div>
          <p className="font-mono text-[7px] uppercase tracking-[0.12em] text-ink-400">
            Effective &amp; assignments
          </p>
          <p className="mt-1 font-mono text-[8px] text-ink-600">
            {formatIsoDate(policy.effectiveFrom)}
            {policy.effectiveTo ? ` – ${formatIsoDate(policy.effectiveTo)}` : ' · open-ended'}
          </p>
          <p className="mt-0.5 font-mono text-[8px] uppercase tracking-[0.08em] text-ink-500">
            {policy.activeAssignmentCount} active · {policy.assignmentCount} total
          </p>
        </div>

        <div className="flex xl:justify-end">
          <Link
            to={`/leave/policies/${policy.id}`}
            className={buttonClassName({ variant: 'secondary', size: 'sm' })}
          >
            Manage policy
          </Link>
        </div>
      </div>
    </li>
  );
}
