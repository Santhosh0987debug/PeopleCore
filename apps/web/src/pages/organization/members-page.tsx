import { type OrganizationMember } from '@peoplecore/shared';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../auth/auth-context';
import { Badge, type BadgeTone } from '../../components/ui/badge';
import { buttonClassName } from '../../components/ui/button';
import { EmptyState } from '../../components/ui/empty-state';
import { ErrorPanel } from '../../components/ui/error-panel';
import { LoadingPanel } from '../../components/ui/loading-panel';
import { Icon } from '../../components/icons';
import { describeApiError } from '../../lib/api-errors';
import { fetchOrganizationMembers } from '../../lib/organization-api';
import { formatDate } from '../../lib/format';
import { useAsyncData } from '../../lib/use-async-data';
import { useOrganizationOutlet } from './organization-layout';

const statusTone: Record<OrganizationMember['status'], BadgeTone> = {
  ACTIVE: 'sage',
  INVITED: 'brass',
  SUSPENDED: 'danger',
};

function memberName(member: OrganizationMember): string {
  return `${member.user.firstName} ${member.user.lastName}`;
}

export function MembersPage() {
  const { context } = useOrganizationOutlet();
  const { hasPermission } = useAuth();
  const canManage = hasPermission('members.manage');
  const [query, setQuery] = useState('');
  const resource = useAsyncData(`members:${context.organization.id}`, (signal) =>
    fetchOrganizationMembers(signal),
  );

  const visible = useMemo(() => {
    if (resource.status !== 'ready') {
      return [];
    }

    const needle = query.trim().toLowerCase();
    if (!needle) {
      return resource.data.members;
    }

    return resource.data.members.filter((member) => {
      const haystack = `${memberName(member)} ${member.user.email} ${member.role?.name ?? ''} ${
        member.role?.key ?? ''
      } ${member.status}`.toLowerCase();
      return haystack.includes(needle);
    });
  }, [query, resource]);

  return (
    <section className="space-y-5">
      <div className="flex flex-col gap-4 border-b border-ink-900/15 pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="font-mono text-[8px] uppercase tracking-[0.22em] text-clay-600">
            Member directory
          </p>
          <h2 className="mt-2 font-display text-[32px] leading-none tracking-[-0.03em] text-ink-950">
            Members
          </h2>
          <p className="mt-2 max-w-xl text-[10px] leading-5 text-ink-500">
            Everyone with a membership in this organization. Role changes take effect on the
            member&apos;s next request.
          </p>
        </div>
        <Badge tone="neutral">
          {resource.status === 'ready' ? resource.data.members.length : 0} total
        </Badge>
      </div>

      {resource.status === 'loading' ? <LoadingPanel label="Loading members" /> : null}

      {resource.status === 'error' ? (
        <ErrorPanel
          title="Members could not be loaded"
          message={describeApiError(resource.error, 'The member directory is unavailable.')}
          onRetry={resource.reload}
        />
      ) : null}

      {resource.status === 'ready' ? (
        resource.data.members.length === 0 ? (
          <EmptyState
            icon="people"
            title="No members yet."
            description="Memberships appear here once people are added to the organization."
          />
        ) : (
          <>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="relative max-w-sm flex-1">
                <label htmlFor="member-search" className="sr-only">
                  Search members
                </label>
                <input
                  id="member-search"
                  type="search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Search name, email, or role"
                  className="h-9 w-full border border-ink-900/20 bg-bone-50 px-3 text-[11px] text-ink-900 placeholder:text-ink-400 hover:border-ink-900/35 focus:border-ink-900"
                />
              </div>
              <p className="font-mono text-[8px] uppercase tracking-[0.12em] text-ink-500">
                {visible.length} shown
              </p>
            </div>

            {visible.length === 0 ? (
              <p className="border border-ink-900/15 bg-bone-50/60 px-4 py-5 text-[11px] text-ink-600">
                No members match “{query.trim()}”.
              </p>
            ) : (
              <ul className="border-t border-ink-900/15">
                {visible.map((member) => (
                  <li key={member.id} className="border-b border-ink-900/15">
                    <Link
                      to={`/organization/members/${member.id}`}
                      className="group grid gap-3 bg-bone-50/50 px-4 py-4 transition-colors hover:bg-bone-50 sm:grid-cols-[minmax(0,1.4fr)_minmax(140px,0.7fr)_110px_120px_20px] sm:items-center sm:px-5"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span className="grid h-9 w-9 shrink-0 place-items-center border border-brass-500/30 bg-brass-400/10 font-display text-sm text-brass-600">
                          {member.user.firstName.charAt(0)}
                          {member.user.lastName.charAt(0)}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-[11px] font-semibold text-ink-900">
                            {memberName(member)}
                          </p>
                          <p className="truncate font-mono text-[8px] tracking-[0.04em] text-ink-500">
                            {member.user.email}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 sm:block">
                        <span className="font-mono text-[7px] uppercase tracking-[0.12em] text-ink-400 sm:hidden">
                          Role
                        </span>
                        <Badge tone="brass">{member.role?.name ?? 'No role'}</Badge>
                      </div>

                      <div className="flex items-center gap-2 sm:block">
                        <span className="font-mono text-[7px] uppercase tracking-[0.12em] text-ink-400 sm:hidden">
                          Status
                        </span>
                        <Badge tone={statusTone[member.status]}>
                          {member.status.toLowerCase()}
                        </Badge>
                      </div>

                      <div className="flex items-center gap-2 sm:block">
                        <span className="font-mono text-[7px] uppercase tracking-[0.12em] text-ink-400 sm:hidden">
                          Joined
                        </span>
                        <span className="text-[10px] text-ink-600">
                          {formatDate(member.joinedAt ?? member.createdAt)}
                        </span>
                      </div>

                      <Icon
                        name="arrow-right"
                        className="hidden h-3.5 w-3.5 text-ink-400 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:text-clay-600 sm:block"
                      />
                    </Link>
                  </li>
                ))}
              </ul>
            )}

            {canManage ? (
              <div className="flex flex-wrap items-center gap-3 border border-ink-900/15 bg-bone-200/40 px-4 py-3">
                <p className="text-[10px] leading-5 text-ink-600">
                  Open a member to change their role or remove them from the organization.
                </p>
                <Link
                  to={`/organization/members/${context.membership.id}`}
                  className={buttonClassName({
                    variant: 'secondary',
                    size: 'sm',
                    className: 'ml-auto',
                  })}
                >
                  Your membership
                </Link>
              </div>
            ) : null}
          </>
        )
      ) : null}
    </section>
  );
}
