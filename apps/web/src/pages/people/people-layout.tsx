import { useAuth } from '../../auth/auth-context';
import { PeopleTabs } from '../../components/people/people-tabs';
import { Outlet } from 'react-router-dom';

export function PeopleLayout() {
  const { activeMembership } = useAuth();

  return (
    <div className="page-rise space-y-6">
      <header className="flex flex-col gap-6 border-b border-ink-900/15 pb-7 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-2xl">
          <p className="font-mono text-[9px] uppercase tracking-[0.24em] text-clay-600">
            People
            {activeMembership ? ` · ${activeMembership.organization.name}` : ''}
          </p>
          <h1 className="mt-4 font-display text-[clamp(2.2rem,4.5vw,3.4rem)] leading-[0.98] tracking-[-0.035em] text-ink-950">
            People directory
          </h1>
          <p className="mt-4 max-w-2xl text-[13px] leading-7 text-ink-600">
            Employee records, reporting lines, and the organization structure they depend on —
            always scoped to the active organization.
          </p>
        </div>
        {activeMembership?.role ? (
          <p className="font-mono text-[8px] uppercase tracking-[0.14em] text-ink-400">
            Viewing as {activeMembership.role.name}
          </p>
        ) : null}
      </header>

      <PeopleTabs />

      <Outlet />
    </div>
  );
}
