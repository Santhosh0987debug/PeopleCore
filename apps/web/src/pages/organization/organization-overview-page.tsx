import { Link } from 'react-router-dom';
import { Badge } from '../../components/ui/badge';
import { buttonClassName } from '../../components/ui/button';
import { formatDate } from '../../lib/format';
import { permissionGroups } from '../../lib/permissions';
import { useAuth } from '../../auth/auth-context';
import { useOrganizationOutlet } from './organization-layout';

export function OrganizationOverviewPage() {
  const { context } = useOrganizationOutlet();
  const { hasPermission } = useAuth();
  const granted = new Set(context.membership.permissions);
  const groups = permissionGroups()
    .map((group) => ({
      ...group,
      granted: group.permissions.filter((permission) => granted.has(permission.key)),
    }))
    .filter((group) => group.granted.length > 0);

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1.4fr)_minmax(300px,0.85fr)]">
      <section className="border border-ink-900/15 bg-bone-50/70 p-6 sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="font-mono text-[8px] uppercase tracking-[0.22em] text-clay-600">
            Access snapshot
          </p>
          <Badge tone="brass">{context.membership.roleName ?? 'No role'}</Badge>
        </div>
        <h2 className="mt-4 font-display text-[34px] leading-[1] tracking-[-0.03em] text-ink-950">
          What this role can do.
        </h2>
        <p className="mt-3 max-w-xl text-[11px] leading-6 text-ink-600">
          Permissions are granted by your organization role and enforced by the API on every
          request. The interface only hides actions you cannot perform.
        </p>

        {groups.length === 0 ? (
          <p className="mt-6 border border-ink-900/15 bg-bone-200/40 px-4 py-3 text-[10px] leading-5 text-ink-600">
            This role currently grants no permissions. An owner or administrator can adjust custom
            roles.
          </p>
        ) : (
          <ul className="mt-7 divide-y divide-ink-900/10 border-t border-ink-900/10">
            {groups.map((group) => (
              <li key={group.module} className="py-4">
                <div className="flex items-baseline justify-between gap-3">
                  <p className="text-[11px] font-semibold text-ink-900">{group.label}</p>
                  <span className="font-mono text-[8px] uppercase tracking-[0.12em] text-ink-400">
                    {group.granted.length} of {group.permissions.length}
                  </span>
                </div>
                <p className="mt-1.5 text-[10px] leading-5 text-ink-500">
                  {group.granted.map((permission) => permission.key).join(' · ')}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="space-y-5">
        <section className="border border-ink-900/15 bg-bone-200/45 p-6 sm:p-7">
          <p className="font-mono text-[8px] uppercase tracking-[0.22em] text-clay-600">
            Workspace record
          </p>
          <dl className="mt-5 divide-y divide-ink-900/10 border-t border-ink-900/10">
            <div className="flex items-baseline justify-between gap-4 py-3">
              <dt className="font-mono text-[8px] uppercase tracking-[0.12em] text-ink-500">
                Slug
              </dt>
              <dd className="text-[11px] font-semibold text-ink-800">
                {context.organization.slug}
              </dd>
            </div>
            <div className="flex items-baseline justify-between gap-4 py-3">
              <dt className="font-mono text-[8px] uppercase tracking-[0.12em] text-ink-500">
                Created
              </dt>
              <dd className="text-[11px] text-ink-700">
                {formatDate(context.organization.createdAt)}
              </dd>
            </div>
            <div className="py-3">
              <dt className="font-mono text-[8px] uppercase tracking-[0.12em] text-ink-500">
                Tenant ID
              </dt>
              <dd className="mt-1.5 break-all font-mono text-[9px] leading-4 text-ink-600">
                {context.organization.id}
              </dd>
            </div>
          </dl>
        </section>

        <section className="relative overflow-hidden border border-ink-900 bg-ink-900 p-6 text-bone-100 sm:p-7">
          <div className="dot-field absolute inset-0 opacity-40" aria-hidden="true" />
          <p className="relative font-mono text-[8px] uppercase tracking-[0.22em] text-brass-300">
            Administration
          </p>
          <h2 className="relative mt-3 font-display text-[27px] leading-[1.02] tracking-[-0.025em] text-bone-50">
            Keep access intentional.
          </h2>
          <p className="relative mt-3 text-[10px] leading-6 text-bone-300">
            Membership and role changes are audited. System roles stay fixed; custom roles can be
            shaped around how your organization works.
          </p>
          <div className="relative mt-6 flex flex-wrap gap-2.5">
            {hasPermission('members.view') ? (
              <Link
                to="/organization/members"
                className={buttonClassName({ variant: 'light', size: 'sm' })}
              >
                View members
              </Link>
            ) : null}
            {hasPermission('roles.view') ? (
              <Link
                to="/organization/roles"
                className={buttonClassName({ variant: 'light', size: 'sm' })}
              >
                View roles
              </Link>
            ) : null}
            {hasPermission('organization.update') ? (
              <Link
                to="/organization/settings"
                className="inline-flex h-9 items-center px-1 text-[10px] font-semibold text-bone-300 transition-colors hover:text-bone-50"
              >
                Edit settings
              </Link>
            ) : null}
          </div>
        </section>
      </div>
    </div>
  );
}
