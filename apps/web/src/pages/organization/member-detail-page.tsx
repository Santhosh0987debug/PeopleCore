import type { OrganizationMember, OrganizationRole, PermissionKey } from '@peoplecore/shared';
import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../../auth/auth-context';
import { Icon } from '../../components/icons';
import { Badge, type BadgeTone } from '../../components/ui/badge';
import { Button, buttonClassName } from '../../components/ui/button';
import { ConfirmDialog } from '../../components/ui/confirm-dialog';
import { ErrorPanel } from '../../components/ui/error-panel';
import { LoadingPanel } from '../../components/ui/loading-panel';
import { SelectField } from '../../components/ui/select-field';
import { useToast } from '../../components/ui/toast';
import { describeApiError } from '../../lib/api-errors';
import { formatDate } from '../../lib/format';
import {
  assignMemberRole,
  fetchOrganizationMember,
  fetchOrganizationRoles,
  removeMember,
} from '../../lib/organization-api';
import { holdsEveryPermission, permissionGroups } from '../../lib/permissions';
import { useAsyncData } from '../../lib/use-async-data';
import { useOrganizationOutlet } from './organization-layout';

const statusTone: Record<OrganizationMember['status'], BadgeTone> = {
  ACTIVE: 'sage',
  INVITED: 'brass',
  SUSPENDED: 'danger',
};

function roleRestriction(
  role: OrganizationRole,
  actorIsOwner: boolean,
  granted: readonly PermissionKey[],
): string | null {
  if (role.key === 'owner' && !actorIsOwner) {
    return 'Only an owner can assign the Owner role';
  }

  if (!holdsEveryPermission(granted, role.permissions)) {
    return 'Includes permissions you do not hold';
  }

  return null;
}

export function MemberDetailPage() {
  const { membershipId } = useParams<{ membershipId: string }>();
  const { context } = useOrganizationOutlet();
  const resource = useAsyncData(
    `member:${context.organization.id}:${membershipId ?? 'missing'}`,
    (signal) =>
      membershipId
        ? fetchOrganizationMember(membershipId, signal)
        : Promise.reject(new Error('Membership identifier is missing.')),
  );

  if (resource.status === 'loading') {
    return <LoadingPanel label="Loading member" />;
  }

  if (resource.status === 'error') {
    return (
      <div className="space-y-5">
        <ErrorPanel
          title="Member unavailable"
          message={describeApiError(
            resource.error,
            'That member could not be found in this organization.',
          )}
          onRetry={resource.reload}
        />
        <Link
          to="/organization/members"
          className={buttonClassName({ variant: 'secondary', size: 'sm' })}
        >
          Back to members
        </Link>
      </div>
    );
  }

  return <MemberDetailView key={resource.data.member.id} initialMember={resource.data.member} />;
}

function MemberDetailView({ initialMember }: { initialMember: OrganizationMember }) {
  const { context } = useOrganizationOutlet();
  const { user, activeMembership, hasPermission, refreshSession } = useAuth();
  const { notify } = useToast();
  const navigate = useNavigate();
  const canManage = hasPermission('members.manage');
  const canViewRoles = hasPermission('roles.view');
  const actorIsOwner = activeMembership?.role?.key === 'owner';
  const granted = context.membership.permissions;

  const rolesResource = useAsyncData(
    `member-roles:${context.organization.id}:${canManage && canViewRoles ? '1' : '0'}`,
    (signal) =>
      canManage && canViewRoles
        ? fetchOrganizationRoles(signal)
        : Promise.resolve({ roles: [] as OrganizationRole[] }),
  );

  const [member, setMember] = useState<OrganizationMember>(initialMember);
  const [selectedRoleId, setSelectedRoleId] = useState(initialMember.role?.id ?? '');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [confirmRemoval, setConfirmRemoval] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [removeError, setRemoveError] = useState<string | null>(null);

  const roles = useMemo(
    () => (rolesResource.status === 'ready' ? rolesResource.data.roles : []),
    [rolesResource.status, rolesResource.data],
  );
  const selectedRole = useMemo(
    () => roles.find((role) => role.id === selectedRoleId) ?? null,
    [roles, selectedRoleId],
  );
  const permissionSummary = useMemo(() => {
    if (!member.role) {
      return [];
    }

    const set = new Set(member.role.permissions);
    return permissionGroups()
      .map((group) => ({
        ...group,
        granted: group.permissions.filter((permission) => set.has(permission.key)),
      }))
      .filter((group) => group.granted.length > 0);
  }, [member]);

  const isSelf = member.user.id === user?.id;
  const targetIsOwner = member.role?.key === 'owner';
  const removalBlocked = !canManage || isSelf || (targetIsOwner && !actorIsOwner);
  const roleChanged = Boolean(member.role?.id) && selectedRoleId !== (member.role?.id ?? '');

  const handleSaveRole = async () => {
    if (!selectedRoleId || saving) {
      return;
    }

    if (selectedRoleId === member.role?.id) {
      notify({
        tone: 'info',
        title: 'No role change',
        description: 'That role is already assigned.',
      });
      return;
    }

    setSaving(true);
    setSaveError(null);
    try {
      const result = await assignMemberRole(member.id, selectedRoleId);
      setMember(result.member);
      setSelectedRoleId(result.member.role?.id ?? '');
      if (isSelf) {
        await refreshSession().catch(() => {});
      }
      notify({
        tone: 'success',
        title: 'Member role updated',
        description: `${result.member.user.firstName} ${result.member.user.lastName} is now ${
          result.member.role?.name ?? 'unassigned'
        }.`,
      });
    } catch (error) {
      setSaveError(describeApiError(error, 'The role could not be assigned.'));
    } finally {
      setSaving(false);
    }
  };

  const handleRemove = async () => {
    if (removing) {
      return;
    }

    setRemoving(true);
    setRemoveError(null);
    try {
      await removeMember(member.id);
      await refreshSession().catch(() => {});
      notify({
        tone: 'success',
        title: 'Member removed',
        description: `${member.user.firstName} ${member.user.lastName} no longer has access to this organization.`,
      });
      setConfirmRemoval(false);
      void navigate('/organization/members', { replace: true });
    } catch (error) {
      setRemoveError(describeApiError(error, 'The member could not be removed.'));
    } finally {
      setRemoving(false);
    }
  };

  return (
    <section className="space-y-6">
      <div className="flex flex-col gap-3 border-b border-ink-900/15 pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <Link
            to="/organization/members"
            className="inline-flex items-center gap-1.5 font-mono text-[8px] uppercase tracking-[0.16em] text-ink-500 transition-colors hover:text-clay-600"
          >
            <Icon name="arrow-right" className="h-3 w-3 rotate-180" />
            All members
          </Link>
          <h2 className="mt-3 font-display text-[34px] leading-none tracking-[-0.03em] text-ink-950">
            {member.user.firstName} {member.user.lastName}
          </h2>
          <p className="mt-2 font-mono text-[9px] tracking-[0.05em] text-ink-500">
            {member.user.email}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={statusTone[member.status]}>{member.status.toLowerCase()}</Badge>
          <Badge tone="brass">{member.role?.name ?? 'No role'}</Badge>
          {isSelf ? <Badge tone="outline">You</Badge> : null}
        </div>
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.2fr)_minmax(290px,0.8fr)]">
        <div className="space-y-5">
          <section className="border border-ink-900/15 bg-bone-50/70 p-6 sm:p-7">
            <p className="font-mono text-[8px] uppercase tracking-[0.22em] text-clay-600">
              Membership record
            </p>
            <dl className="mt-5 grid gap-x-8 gap-y-4 border-t border-ink-900/10 pt-5 sm:grid-cols-2">
              <div>
                <dt className="font-mono text-[7px] uppercase tracking-[0.14em] text-ink-400">
                  Joined
                </dt>
                <dd className="mt-1 text-[11px] font-semibold text-ink-800">
                  {formatDate(member.joinedAt ?? member.createdAt)}
                </dd>
              </div>
              <div>
                <dt className="font-mono text-[7px] uppercase tracking-[0.14em] text-ink-400">
                  Status
                </dt>
                <dd className="mt-1 text-[11px] font-semibold text-ink-800">
                  {member.status.toLowerCase()}
                </dd>
              </div>
              <div>
                <dt className="font-mono text-[7px] uppercase tracking-[0.14em] text-ink-400">
                  Role
                </dt>
                <dd className="mt-1 text-[11px] font-semibold text-ink-800">
                  {member.role?.name ?? 'No role'}
                </dd>
              </div>
              <div>
                <dt className="font-mono text-[7px] uppercase tracking-[0.14em] text-ink-400">
                  Membership ID
                </dt>
                <dd className="mt-1 break-all font-mono text-[8px] leading-4 text-ink-500">
                  {member.id}
                </dd>
              </div>
            </dl>
          </section>

          <section className="border border-ink-900/15 bg-bone-50/70 p-6 sm:p-7">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="font-mono text-[8px] uppercase tracking-[0.22em] text-clay-600">
                Effective permissions
              </p>
              <Badge tone="neutral">{member.role?.permissions.length ?? 0} granted</Badge>
            </div>
            {permissionSummary.length === 0 ? (
              <p className="mt-4 text-[10px] leading-5 text-ink-500">
                This membership has no role or the role grants no permissions.
              </p>
            ) : (
              <ul className="mt-4 divide-y divide-ink-900/10 border-t border-ink-900/10">
                {permissionSummary.map((group) => (
                  <li
                    key={group.module}
                    className="flex flex-col gap-1 py-3 sm:flex-row sm:items-baseline sm:justify-between"
                  >
                    <p className="text-[10px] font-semibold text-ink-800">{group.label}</p>
                    <p className="text-[9px] leading-5 text-ink-500">
                      {group.granted.map((permission) => permission.key).join(' · ')}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <div className="space-y-5">
          <section className="border border-ink-900/15 bg-bone-200/45 p-6">
            <p className="font-mono text-[8px] uppercase tracking-[0.22em] text-clay-600">
              Role assignment
            </p>
            <h3 className="mt-2 font-display text-[25px] leading-tight tracking-[-0.025em] text-ink-950">
              Change access.
            </h3>

            {!canManage ? (
              <p className="mt-4 text-[10px] leading-5 text-ink-600">
                Your role cannot manage members. Ask an owner or administrator for the
                members.manage permission.
              </p>
            ) : !canViewRoles ? (
              <p className="mt-4 text-[10px] leading-5 text-ink-600">
                Role assignment requires the roles.view permission so the available roles can be
                displayed accurately.
              </p>
            ) : rolesResource.status === 'loading' ? (
              <p className="mt-4 text-[10px] leading-5 text-ink-500">Loading roles…</p>
            ) : rolesResource.status === 'error' ? (
              <div className="mt-4">
                <p className="text-[10px] leading-5 text-clay-600">
                  {describeApiError(rolesResource.error, 'Roles could not be loaded.')}
                </p>
                <Button
                  variant="secondary"
                  size="sm"
                  className="mt-3"
                  onClick={rolesResource.reload}
                >
                  Retry roles
                </Button>
              </div>
            ) : (
              <div className="mt-4 space-y-4">
                <SelectField
                  id="member-role"
                  label="Assigned role"
                  value={selectedRoleId}
                  onChange={(event) => setSelectedRoleId(event.target.value)}
                  disabled={saving}
                  hint="Only roles within your permission set can be assigned"
                >
                  <option value="">Select a role</option>
                  {roles.map((role) => {
                    const restriction = roleRestriction(role, actorIsOwner, granted);
                    return (
                      <option key={role.id} value={role.id} disabled={restriction !== null}>
                        {role.name}
                        {role.isSystem ? ' · system' : ''}
                        {restriction ? ` — ${restriction}` : ''}
                      </option>
                    );
                  })}
                </SelectField>

                {selectedRole && selectedRole.permissions.length > 0 ? (
                  <p className="text-[9px] leading-5 text-ink-500">
                    Grants {selectedRole.permissions.length} permissions:{' '}
                    {selectedRole.permissions.join(', ')}.
                  </p>
                ) : null}

                {saveError ? (
                  <p
                    role="alert"
                    className="border-l-2 border-clay-500 bg-clay-500/[0.07] px-3 py-2.5 text-[10px] leading-5 text-ink-800"
                  >
                    {saveError}
                  </p>
                ) : null}

                <Button
                  className="w-full"
                  size="sm"
                  disabled={saving || !roleChanged || !selectedRoleId}
                  onClick={() => {
                    void handleSaveRole();
                  }}
                >
                  {saving ? 'Saving…' : roleChanged ? 'Save role' : 'Role unchanged'}
                </Button>
              </div>
            )}
          </section>

          <section className="border border-clay-500/35 bg-clay-500/[0.04] p-6">
            <p className="font-mono text-[8px] uppercase tracking-[0.22em] text-clay-600">
              Remove member
            </p>
            <p className="mt-3 text-[10px] leading-5 text-ink-600">
              Removing a member ends their access to this organization immediately. The last owner
              can never be removed.
            </p>

            {isSelf ? (
              <p className="mt-4 border border-ink-900/15 bg-bone-50 px-3 py-2.5 text-[10px] leading-5 text-ink-600">
                This is your membership. Another owner or administrator must manage it.
              </p>
            ) : (
              <Button
                variant="secondary"
                size="sm"
                className="mt-4 border-clay-500/40 text-clay-700 hover:border-clay-600"
                disabled={removalBlocked}
                onClick={() => {
                  setRemoveError(null);
                  setConfirmRemoval(true);
                }}
              >
                Remove from organization
              </Button>
            )}

            {!canManage ? (
              <p className="mt-2 text-[9px] leading-4 text-ink-500">
                members.manage is required to remove a member.
              </p>
            ) : targetIsOwner && !actorIsOwner ? (
              <p className="mt-2 text-[9px] leading-4 text-ink-500">
                Only an owner can remove another owner.
              </p>
            ) : null}
          </section>
        </div>
      </div>

      <ConfirmDialog
        open={confirmRemoval}
        title="Remove this member?"
        description={
          <>
            <strong className="font-semibold text-ink-900">
              {member.user.firstName} {member.user.lastName}
            </strong>{' '}
            will lose access to {context.organization.name}. Their account remains, and this removal
            is recorded in the audit log.
          </>
        }
        confirmLabel="Remove member"
        busy={removing}
        error={removeError}
        onConfirm={() => {
          void handleRemove();
        }}
        onCancel={() => {
          if (!removing) {
            setConfirmRemoval(false);
          }
        }}
      />
    </section>
  );
}
