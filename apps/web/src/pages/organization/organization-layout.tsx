import type { OrganizationContextData } from '@peoplecore/shared';
import { Link, Outlet, useOutletContext } from 'react-router-dom';
import { useAuth } from '../../auth/auth-context';
import { Badge } from '../../components/ui/badge';
import { buttonClassName } from '../../components/ui/button';
import { ErrorPanel } from '../../components/ui/error-panel';
import { LoadingPanel } from '../../components/ui/loading-panel';
import { describeApiError } from '../../lib/api-errors';
import { fetchOrganizationContext } from '../../lib/organization-api';
import { useAsyncData } from '../../lib/use-async-data';
import { OrganizationTabs } from '../../components/organization/organization-tabs';

export interface OrganizationOutletContext {
  context: OrganizationContextData;
  refresh: () => void;
}

export function useOrganizationOutlet(): OrganizationOutletContext {
  return useOutletContext<OrganizationOutletContext>();
}

export function OrganizationLayout() {
  const { activeMembership, refreshSession } = useAuth();
  const organizationId = activeMembership?.organization.id ?? 'none';
  const resource = useAsyncData(`organization-context:${organizationId}`, (signal) =>
    fetchOrganizationContext(signal),
  );

  if (!activeMembership) {
    return (
      <div className="page-rise space-y-6">
        <div className="border border-ink-900/15 bg-bone-50/60 p-7 sm:p-10">
          <p className="font-mono text-[8px] uppercase tracking-[0.22em] text-clay-600">
            Organization access
          </p>
          <h1 className="mt-3 font-display text-[38px] leading-[0.98] tracking-[-0.035em] text-ink-950">
            No active organization.
          </h1>
          <p className="mt-4 max-w-xl text-[11px] leading-6 text-ink-600">
            Your account is signed in, but it has no active membership. Ask an owner or
            administrator to add you to an organization, then sign in again.
          </p>
          <Link to="/" className={buttonClassName({ variant: 'secondary', className: 'mt-6' })}>
            Return to overview
          </Link>
        </div>
      </div>
    );
  }

  if (resource.status === 'loading') {
    return (
      <div className="page-rise space-y-6" aria-busy="true">
        <LoadingPanel label="Loading organization context" />
      </div>
    );
  }

  if (resource.status === 'error') {
    const message = describeApiError(resource.error, 'The organization could not be loaded.');
    return (
      <div className="page-rise space-y-6">
        <ErrorPanel
          title="Organization unavailable"
          message={message}
          onRetry={() => {
            void refreshSession().catch(() => {});
            resource.reload();
          }}
        />
        <Link to="/" className={buttonClassName({ variant: 'secondary', size: 'sm' })}>
          Return to overview
        </Link>
      </div>
    );
  }

  const { data: context } = resource;
  const refresh = () => {
    resource.reload();
  };

  return (
    <div className="page-rise space-y-6">
      <header className="flex flex-col gap-6 border-b border-ink-900/15 pb-7 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-2xl">
          <p className="font-mono text-[9px] uppercase tracking-[0.24em] text-clay-600">
            Organization · {context.organization.slug}
          </p>
          <h1 className="mt-4 font-display text-[clamp(2.2rem,4.5vw,3.4rem)] leading-[0.98] tracking-[-0.035em] text-ink-950">
            {context.organization.name}
          </h1>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <Badge tone="brass">{context.membership.roleName ?? 'No role'}</Badge>
            <Badge tone="sage">{context.counts.members} active members</Badge>
            <Badge tone="neutral">{context.counts.roles} roles</Badge>
            <Badge tone="outline">
              {context.counts.owners} {context.counts.owners === 1 ? 'owner' : 'owners'}
            </Badge>
          </div>
        </div>

        <div className="grid grid-cols-3 divide-x divide-ink-900/10 border border-ink-900/15 bg-bone-50/60">
          <div className="px-4 py-3">
            <p className="font-mono text-[7px] uppercase tracking-[0.16em] text-ink-500">Members</p>
            <p className="mt-1 font-display text-2xl leading-none text-ink-950">
              {context.counts.members}
            </p>
          </div>
          <div className="px-4 py-3">
            <p className="font-mono text-[7px] uppercase tracking-[0.16em] text-ink-500">Roles</p>
            <p className="mt-1 font-display text-2xl leading-none text-ink-950">
              {context.counts.roles}
            </p>
          </div>
          <div className="px-4 py-3">
            <p className="font-mono text-[7px] uppercase tracking-[0.16em] text-ink-500">Owners</p>
            <p className="mt-1 font-display text-2xl leading-none text-ink-950">
              {context.counts.owners}
            </p>
          </div>
        </div>
      </header>

      <OrganizationTabs />

      <Outlet context={{ context, refresh } satisfies OrganizationOutletContext} />
    </div>
  );
}
