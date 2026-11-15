import { Link } from 'react-router-dom';
import { useAuth } from '../../auth/auth-context';
import { Badge } from '../../components/ui/badge';
import { buttonClassName } from '../../components/ui/button';
import { EmptyState } from '../../components/ui/empty-state';
import { ErrorPanel } from '../../components/ui/error-panel';
import { LoadingPanel } from '../../components/ui/loading-panel';
import { Icon } from '../../components/icons';
import { describeApiError } from '../../lib/api-errors';
import { fetchOrganizationRoles } from '../../lib/organization-api';
import { useAsyncData } from '../../lib/use-async-data';
import { useOrganizationOutlet } from './organization-layout';

export function RolesPage() {
  const { context } = useOrganizationOutlet();
  const { hasPermission } = useAuth();
  const canManage = hasPermission('roles.manage');
  const resource = useAsyncData(`roles:${context.organization.id}`, (signal) =>
    fetchOrganizationRoles(signal),
  );

  return (
    <section className="space-y-5">
      <div className="flex flex-col gap-4 border-b border-ink-900/15 pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="font-mono text-[8px] uppercase tracking-[0.22em] text-clay-600">
            Access model
          </p>
          <h2 className="mt-2 font-display text-[32px] leading-none tracking-[-0.03em] text-ink-950">
            Roles
          </h2>
          <p className="mt-2 max-w-xl text-[10px] leading-5 text-ink-500">
            Roles bundle permissions inside this organization. System roles are fixed; custom roles
            can be shaped and reassigned.
          </p>
        </div>
        {canManage ? (
          <Link to="/organization/roles/new" className={buttonClassName({ size: 'sm' })}>
            <Icon name="spark" className="h-3.5 w-3.5" />
            New role
          </Link>
        ) : null}
      </div>

      {resource.status === 'loading' ? <LoadingPanel label="Loading roles" /> : null}

      {resource.status === 'error' ? (
        <ErrorPanel
          title="Roles could not be loaded"
          message={describeApiError(resource.error, 'The role catalog is unavailable.')}
          onRetry={resource.reload}
        />
      ) : null}

      {resource.status === 'ready' ? (
        resource.data.roles.length === 0 ? (
          <EmptyState
            icon="shield"
            title="No roles yet."
            description="Default roles are created with every organization. Reload to repair the catalog."
          />
        ) : (
          <>
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {resource.data.roles.map((role) => (
                <Link
                  key={role.id}
                  to={`/organization/roles/${role.id}`}
                  className="group flex flex-col border border-ink-900/15 bg-bone-50/60 p-5 transition-colors hover:border-ink-900/35 hover:bg-bone-50"
                >
                  <div className="flex items-start justify-between gap-3">
                    <span
                      className={`grid h-9 w-9 place-items-center border ${
                        role.isSystem
                          ? 'border-brass-500/35 bg-brass-400/10 text-brass-600'
                          : 'border-sage-500/30 bg-sage-500/10 text-sage-600'
                      }`}
                    >
                      <Icon name={role.isSystem ? 'shield' : 'spark'} className="h-4 w-4" />
                    </span>
                    <Badge tone={role.isSystem ? 'brass' : 'sage'}>
                      {role.isSystem ? 'System' : 'Custom'}
                    </Badge>
                  </div>

                  <h3 className="mt-4 font-display text-[25px] leading-tight tracking-[-0.025em] text-ink-950">
                    {role.name}
                  </h3>
                  <p className="mt-1 font-mono text-[8px] uppercase tracking-[0.12em] text-ink-400">
                    {role.key}
                  </p>
                  <p className="mt-3 line-clamp-2 min-h-10 text-[10px] leading-5 text-ink-500">
                    {role.description ?? 'No description provided.'}
                  </p>

                  <div className="mt-auto flex items-center justify-between gap-3 border-t border-ink-900/10 pt-4">
                    <div className="flex flex-wrap gap-1.5">
                      <Badge tone="neutral">{role.permissions.length} permissions</Badge>
                      <Badge tone="outline">
                        {role.memberCount} {role.memberCount === 1 ? 'member' : 'members'}
                      </Badge>
                    </div>
                    <Icon
                      name="arrow-right"
                      className="h-3.5 w-3.5 shrink-0 text-ink-400 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:text-clay-600"
                    />
                  </div>
                </Link>
              ))}
            </div>

            {!canManage ? (
              <p className="border border-ink-900/15 bg-bone-200/40 px-4 py-3 text-[10px] leading-5 text-ink-600">
                Your role can view roles but not create or edit them. The roles.manage permission is
                required for changes.
              </p>
            ) : null}
          </>
        )
      ) : null}
    </section>
  );
}
