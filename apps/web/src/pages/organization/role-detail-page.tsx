import {
  roleUpdateInputSchema,
  toValidationIssues,
  type OrganizationRole,
  type PermissionKey,
  type RoleUpdateInput,
} from '@peoplecore/shared';
import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../../auth/auth-context';
import { FormAlert } from '../../components/auth/form-alert';
import { TextField } from '../../components/auth/field';
import { PermissionEditor } from '../../components/organization/permission-editor';
import { Icon } from '../../components/icons';
import { Badge } from '../../components/ui/badge';
import { Button, buttonClassName } from '../../components/ui/button';
import { ConfirmDialog } from '../../components/ui/confirm-dialog';
import { ErrorPanel } from '../../components/ui/error-panel';
import { LoadingPanel } from '../../components/ui/loading-panel';
import { useToast } from '../../components/ui/toast';
import { describeApiError } from '../../lib/api-errors';
import { fieldErrorsFromIssues } from '../../lib/auth-form';
import { formatDate } from '../../lib/format';
import {
  deleteOrganizationRole,
  fetchOrganizationRole,
  updateOrganizationRole,
} from '../../lib/organization-api';
import { holdsEveryPermission } from '../../lib/permissions';
import { useAsyncData } from '../../lib/use-async-data';
import { useOrganizationOutlet } from './organization-layout';

function samePermissions(left: readonly PermissionKey[], right: readonly PermissionKey[]): boolean {
  if (left.length !== right.length) {
    return false;
  }

  const set = new Set(left);
  return right.every((permission) => set.has(permission));
}

export function RoleDetailPage() {
  const { roleId } = useParams<{ roleId: string }>();
  const { context } = useOrganizationOutlet();
  const resource = useAsyncData(
    `role:${context.organization.id}:${roleId ?? 'missing'}`,
    (signal) =>
      roleId
        ? fetchOrganizationRole(roleId, signal)
        : Promise.reject(new Error('Role identifier is missing.')),
  );

  if (resource.status === 'loading') {
    return <LoadingPanel label="Loading role" />;
  }

  if (resource.status === 'error') {
    return (
      <div className="space-y-5">
        <ErrorPanel
          title="Role unavailable"
          message={describeApiError(
            resource.error,
            'That role could not be found in this organization.',
          )}
          onRetry={resource.reload}
        />
        <Link
          to="/organization/roles"
          className={buttonClassName({ variant: 'secondary', size: 'sm' })}
        >
          Back to roles
        </Link>
      </div>
    );
  }

  return (
    <RoleDetailView
      key={`${resource.data.role.id}:${resource.data.role.updatedAt}`}
      initialRole={resource.data.role}
    />
  );
}

function RoleDetailView({ initialRole }: { initialRole: OrganizationRole }) {
  const { context } = useOrganizationOutlet();
  const { hasPermission } = useAuth();
  const { notify } = useToast();
  const navigate = useNavigate();
  const canManage = hasPermission('roles.manage');
  const granted = context.membership.permissions;

  const [role, setRole] = useState<OrganizationRole>(initialRole);
  const [name, setName] = useState(initialRole.name);
  const [description, setDescription] = useState(initialRole.description ?? '');
  const [permissions, setPermissions] = useState<PermissionKey[]>(initialRole.permissions);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const canEditThisRole = useMemo(() => {
    if (role.isSystem || !canManage) {
      return false;
    }

    return holdsEveryPermission(granted, role.permissions);
  }, [canManage, granted, role]);

  const dirty = useMemo(() => {
    return (
      name !== role.name ||
      (description.trim() || null) !== role.description ||
      !samePermissions(permissions, role.permissions)
    );
  }, [description, name, permissions, role]);

  const handleSave = async () => {
    if (!canEditThisRole || saving) {
      return;
    }

    setSaveError(null);
    setFieldErrors({});

    const payload: RoleUpdateInput = {};
    if (name !== role.name) {
      payload.name = name;
    }
    const nextDescription = description.trim() || null;
    if (nextDescription !== role.description) {
      payload.description = nextDescription;
    }
    if (!samePermissions(permissions, role.permissions)) {
      payload.permissions = permissions;
    }

    if (Object.keys(payload).length === 0) {
      notify({ tone: 'info', title: 'No changes to save' });
      return;
    }

    const parsed = roleUpdateInputSchema.safeParse(payload);
    if (!parsed.success) {
      setFieldErrors(fieldErrorsFromIssues(toValidationIssues(parsed.error)));
      return;
    }

    setSaving(true);
    try {
      const result = await updateOrganizationRole(role.id, parsed.data);
      setRole(result.role);
      setName(result.role.name);
      setDescription(result.role.description ?? '');
      setPermissions(result.role.permissions);
      notify({
        tone: 'success',
        title: 'Role updated',
        description: 'Permission changes apply to assigned members on their next request.',
      });
    } catch (error) {
      setSaveError(describeApiError(error, 'The role could not be updated.'));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (deleting) {
      return;
    }

    setDeleting(true);
    setDeleteError(null);
    try {
      await deleteOrganizationRole(role.id);
      notify({ tone: 'success', title: 'Role deleted', description: `${role.name} was removed.` });
      setConfirmDelete(false);
      void navigate('/organization/roles', { replace: true });
    } catch (error) {
      setDeleteError(describeApiError(error, 'The role could not be deleted.'));
    } finally {
      setDeleting(false);
    }
  };

  const readOnly = role.isSystem || !canEditThisRole;

  return (
    <section className="space-y-6">
      <div className="flex flex-col gap-3 border-b border-ink-900/15 pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <Link
            to="/organization/roles"
            className="inline-flex items-center gap-1.5 font-mono text-[8px] uppercase tracking-[0.16em] text-ink-500 transition-colors hover:text-clay-600"
          >
            <Icon name="arrow-right" className="h-3 w-3 rotate-180" />
            All roles
          </Link>
          <h2 className="mt-3 font-display text-[34px] leading-none tracking-[-0.03em] text-ink-950">
            {role.name}
          </h2>
          <p className="mt-2 font-mono text-[8px] uppercase tracking-[0.14em] text-ink-400">
            {role.key}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={role.isSystem ? 'brass' : 'sage'}>
            {role.isSystem ? 'System role' : 'Custom role'}
          </Badge>
          <Badge tone="neutral">
            {role.memberCount} {role.memberCount === 1 ? 'member' : 'members'}
          </Badge>
          {!canManage ? <Badge tone="outline">Read only</Badge> : null}
        </div>
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.3fr)_minmax(280px,0.7fr)]">
        <div className="space-y-5">
          {role.isSystem ? (
            <div className="border-l-2 border-brass-500 bg-brass-400/10 px-4 py-3 text-[10px] leading-5 text-ink-700">
              System roles are managed by PeopleCore and cannot be edited or deleted. This keeps the
              default role catalog predictable across every organization.
            </div>
          ) : !canManage ? (
            <div className="border-l-2 border-brass-500 bg-brass-400/10 px-4 py-3 text-[10px] leading-5 text-ink-700">
              Your role can view this role but cannot edit it. The roles.manage permission is
              required.
            </div>
          ) : !canEditThisRole ? (
            <div className="border-l-2 border-clay-500 bg-clay-500/[0.07] px-4 py-3 text-[10px] leading-5 text-ink-800">
              This role grants permissions you do not hold. You cannot edit or reassign it, which
              prevents privilege escalation.
            </div>
          ) : null}

          <section className="border border-ink-900/15 bg-bone-50/70 p-6 sm:p-7">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="font-mono text-[8px] uppercase tracking-[0.22em] text-clay-600">
                Role definition
              </p>
              <span className="font-mono text-[8px] uppercase tracking-[0.12em] text-ink-400">
                {permissions.length} permissions
              </span>
            </div>

            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <TextField
                id="role-name"
                label="Role name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                disabled={readOnly || saving}
                error={fieldErrors.name}
                hint="2–120 characters"
              />
              <TextField
                id="role-description"
                label="Description"
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                disabled={readOnly || saving}
                error={fieldErrors.description}
                hint="Optional, up to 500 characters"
              />
            </div>

            <div className="mt-6">
              <PermissionEditor
                value={permissions}
                onChange={setPermissions}
                editable={!readOnly && !saving}
                grantedToActor={granted}
              />
            </div>

            {saveError ? (
              <div className="mt-5">
                <FormAlert message={saveError} />
              </div>
            ) : null}

            {!readOnly ? (
              <div className="mt-6 flex flex-wrap items-center gap-3 border-t border-ink-900/10 pt-5">
                <Button
                  disabled={saving || !dirty}
                  onClick={() => {
                    void handleSave();
                  }}
                >
                  {saving ? 'Saving…' : 'Save role'}
                </Button>
                <Button
                  variant="ghost"
                  disabled={saving || !dirty}
                  onClick={() => {
                    setName(role.name);
                    setDescription(role.description ?? '');
                    setPermissions(role.permissions);
                    setFieldErrors({});
                    setSaveError(null);
                  }}
                >
                  Reset
                </Button>
                {!dirty ? (
                  <span className="font-mono text-[8px] uppercase tracking-[0.12em] text-ink-400">
                    No unsaved changes
                  </span>
                ) : null}
              </div>
            ) : null}
          </section>
        </div>

        <aside className="space-y-5">
          <section className="border border-ink-900/15 bg-bone-200/45 p-6">
            <p className="font-mono text-[8px] uppercase tracking-[0.22em] text-clay-600">
              Assignment
            </p>
            <p className="mt-3 text-[10px] leading-5 text-ink-600">
              {role.memberCount === 0
                ? 'No members currently hold this role.'
                : `${role.memberCount} ${
                    role.memberCount === 1 ? 'member holds' : 'members hold'
                  } this role. Permission changes apply on their next request.`}
            </p>
            <dl className="mt-4 divide-y divide-ink-900/10 border-t border-ink-900/10">
              <div className="flex items-baseline justify-between gap-3 py-2.5">
                <dt className="font-mono text-[7px] uppercase tracking-[0.14em] text-ink-400">
                  Created
                </dt>
                <dd className="text-[10px] text-ink-700">{formatDate(role.createdAt)}</dd>
              </div>
              <div className="flex items-baseline justify-between gap-3 py-2.5">
                <dt className="font-mono text-[7px] uppercase tracking-[0.14em] text-ink-400">
                  Updated
                </dt>
                <dd className="text-[10px] text-ink-700">{formatDate(role.updatedAt)}</dd>
              </div>
            </dl>
          </section>

          {!role.isSystem && canManage ? (
            <section className="border border-clay-500/35 bg-clay-500/[0.04] p-6">
              <p className="font-mono text-[8px] uppercase tracking-[0.22em] text-clay-600">
                Delete role
              </p>
              <p className="mt-3 text-[10px] leading-5 text-ink-600">
                A role can only be deleted when no members are assigned to it. System roles are
                permanent.
              </p>
              {role.memberCount > 0 ? (
                <p className="mt-4 border border-ink-900/15 bg-bone-50 px-3 py-2.5 text-[10px] leading-5 text-ink-600">
                  Reassign the {role.memberCount} {role.memberCount === 1 ? 'member' : 'members'}{' '}
                  before deleting this role.
                </p>
              ) : (
                <Button
                  variant="secondary"
                  size="sm"
                  className="mt-4 border-clay-500/40 text-clay-700 hover:border-clay-600"
                  onClick={() => {
                    setDeleteError(null);
                    setConfirmDelete(true);
                  }}
                >
                  Delete role
                </Button>
              )}
            </section>
          ) : null}
        </aside>
      </div>

      <ConfirmDialog
        open={confirmDelete}
        title="Delete this role?"
        description={
          <>
            <strong className="font-semibold text-ink-900">{role.name}</strong> will be permanently
            removed from {context.organization.name}. This action is recorded in the audit log and
            cannot be undone.
          </>
        }
        confirmLabel="Delete role"
        busy={deleting}
        error={deleteError}
        onConfirm={() => {
          void handleDelete();
        }}
        onCancel={() => {
          if (!deleting) {
            setConfirmDelete(false);
          }
        }}
      />
    </section>
  );
}
