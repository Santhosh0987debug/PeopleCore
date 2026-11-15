import { roleCreateInputSchema, toValidationIssues, type PermissionKey } from '@peoplecore/shared';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/auth-context';
import { FormAlert } from '../../components/auth/form-alert';
import { TextField } from '../../components/auth/field';
import { PermissionEditor } from '../../components/organization/permission-editor';
import { Badge } from '../../components/ui/badge';
import { Button, buttonClassName } from '../../components/ui/button';
import { useToast } from '../../components/ui/toast';
import { Icon } from '../../components/icons';
import { describeApiError } from '../../lib/api-errors';
import { fieldErrorsFromIssues } from '../../lib/auth-form';
import { createOrganizationRole } from '../../lib/organization-api';
import { roleKeyFromName } from '../../lib/permissions';
import { useOrganizationOutlet } from './organization-layout';

export function RoleCreatePage() {
  const { context } = useOrganizationOutlet();
  const { hasPermission } = useAuth();
  const { notify } = useToast();
  const navigate = useNavigate();
  const canManage = hasPermission('roles.manage');
  const [name, setName] = useState('');
  const [key, setKey] = useState('');
  const [keyTouched, setKeyTouched] = useState(false);
  const [description, setDescription] = useState('');
  const [permissions, setPermissions] = useState<PermissionKey[]>([]);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canManage || saving) {
      return;
    }

    setError(null);
    setFieldErrors({});

    const parsed = roleCreateInputSchema.safeParse({
      key,
      name,
      ...(description.trim() ? { description: description.trim() } : {}),
      permissions,
    });

    if (!parsed.success) {
      setFieldErrors(fieldErrorsFromIssues(toValidationIssues(parsed.error)));
      setError('Check the highlighted fields and try again.');
      return;
    }

    setSaving(true);
    try {
      const result = await createOrganizationRole(parsed.data);
      notify({
        tone: 'success',
        title: 'Role created',
        description: `${result.role.name} is ready to assign to members.`,
      });
      void navigate(`/organization/roles/${result.role.id}`, { replace: true });
    } catch (cause) {
      setError(describeApiError(cause, 'The role could not be created.'));
    } finally {
      setSaving(false);
    }
  };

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
            New role
          </h2>
          <p className="mt-2 max-w-xl text-[10px] leading-5 text-ink-500">
            Name the role, choose a stable key, and grant only the permissions your own role holds.
          </p>
        </div>
        <Badge tone="sage">Custom role</Badge>
      </div>

      {!canManage ? (
        <div className="border-l-2 border-clay-500 bg-clay-500/[0.07] px-4 py-3 text-[10px] leading-5 text-ink-800">
          The roles.manage permission is required to create roles.
        </div>
      ) : null}

      <form
        className="grid gap-5 xl:grid-cols-[minmax(0,1.3fr)_minmax(280px,0.7fr)]"
        onSubmit={(event) => void handleSubmit(event)}
      >
        <div className="space-y-5">
          <section className="border border-ink-900/15 bg-bone-50/70 p-6 sm:p-7">
            <p className="font-mono text-[8px] uppercase tracking-[0.22em] text-clay-600">
              Role definition
            </p>

            {error ? (
              <div className="mt-4">
                <FormAlert message={error} />
              </div>
            ) : null}

            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <TextField
                id="new-role-name"
                label="Role name"
                value={name}
                onChange={(event) => {
                  const next = event.target.value;
                  setName(next);
                  if (!keyTouched) {
                    setKey(roleKeyFromName(next));
                  }
                }}
                disabled={!canManage || saving}
                error={fieldErrors.name}
                hint="For example, People Operations"
                required
              />
              <TextField
                id="new-role-key"
                label="Role key"
                value={key}
                onChange={(event) => {
                  setKeyTouched(true);
                  setKey(event.target.value);
                }}
                disabled={!canManage || saving}
                error={fieldErrors.key}
                hint="Lowercase letters, numbers, hyphens, or underscores"
                required
              />
            </div>

            <div className="mt-4">
              <TextField
                id="new-role-description"
                label="Description"
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                disabled={!canManage || saving}
                error={fieldErrors.description}
                hint="Optional, up to 500 characters"
              />
            </div>

            <div className="mt-6 border-t border-ink-900/10 pt-5">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <p className="font-mono text-[8px] uppercase tracking-[0.22em] text-clay-600">
                  Permissions
                </p>
                <span className="font-mono text-[8px] uppercase tracking-[0.12em] text-ink-400">
                  {permissions.length} selected
                </span>
              </div>
              <PermissionEditor
                value={permissions}
                onChange={setPermissions}
                editable={canManage && !saving}
                grantedToActor={context.membership.permissions}
              />
            </div>

            <div className="mt-6 flex flex-wrap items-center gap-3 border-t border-ink-900/10 pt-5">
              <Button type="submit" disabled={!canManage || saving}>
                {saving ? 'Creating…' : 'Create role'}
              </Button>
              <Link to="/organization/roles" className={buttonClassName({ variant: 'ghost' })}>
                Cancel
              </Link>
            </div>
          </section>
        </div>

        <aside className="space-y-5">
          <section className="border border-ink-900 bg-ink-900 p-6 text-bone-100">
            <p className="font-mono text-[8px] uppercase tracking-[0.22em] text-brass-300">
              Guardrail
            </p>
            <p className="mt-3 text-[10px] leading-6 text-bone-300">
              You can only grant permissions you already hold. The server verifies the same rule, so
              a crafted request cannot create a more powerful role.
            </p>
          </section>
          <section className="border border-ink-900/15 bg-bone-200/45 p-6">
            <p className="font-mono text-[8px] uppercase tracking-[0.22em] text-clay-600">Naming</p>
            <p className="mt-3 text-[10px] leading-5 text-ink-600">
              The key is permanent and unique inside {context.organization.name}. Use a short,
              readable identifier such as <span className="font-mono text-[9px]">people-ops</span>.
            </p>
          </section>
        </aside>
      </form>
    </section>
  );
}
