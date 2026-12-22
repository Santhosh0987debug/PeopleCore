import { Link, NavLink } from 'react-router-dom';
import { useAuth } from '../../auth/auth-context';
import { BrandMark } from '../brand-mark';
import { Icon } from '../icons';
import { cn } from '../../lib/cn';
import { primaryNavigation, systemNavigation, visibleNavigation } from '../../lib/navigation';

interface SidebarProps {
  open: boolean;
  onClose: () => void;
  onNavigate: () => void;
}

function NavigationLink({
  item,
  onNavigate,
}: {
  item: (typeof primaryNavigation)[number];
  onNavigate: () => void;
}) {
  return (
    <NavLink
      to={item.to}
      end={item.end ?? false}
      onClick={onNavigate}
      className={({ isActive }) =>
        cn(
          'group flex items-center gap-3 border-l-2 py-2.5 pl-3 pr-2.5 text-[12px] font-medium transition-colors duration-150',
          isActive
            ? 'border-brass-400 bg-bone-50/[0.07] text-bone-50'
            : 'border-transparent text-bone-300 hover:bg-bone-50/[0.04] hover:text-bone-50',
        )
      }
    >
      {({ isActive }) => (
        <>
          <Icon
            name={item.icon}
            className={cn(
              'h-[17px] w-[17px] transition-colors',
              isActive ? 'text-brass-300' : 'text-bone-400 group-hover:text-bone-200',
            )}
          />
          <span>{item.label}</span>
          {item.phase ? (
            <span className="ml-auto border border-bone-50/10 px-1.5 py-0.5 font-mono text-[7px] uppercase tracking-[0.12em] text-bone-400">
              {item.phase.replace('Phase ', '')}
            </span>
          ) : null}
        </>
      )}
    </NavLink>
  );
}

export function Sidebar({ open, onClose, onNavigate }: SidebarProps) {
  const { user, activeMembership } = useAuth();
  const organization = activeMembership?.organization ?? null;
  const organizationInitial = organization?.name.charAt(0).toUpperCase() ?? 'P';
  const userInitials = user
    ? `${user.firstName.charAt(0)}${user.lastName.charAt(0)}`.toUpperCase()
    : 'PC';
  const granted = activeMembership?.role?.permissions ?? [];
  const visiblePrimary = visibleNavigation(primaryNavigation, granted);
  const visibleSystem = visibleNavigation(systemNavigation, granted);

  return (
    <aside
      id="app-sidebar"
      aria-label="Workspace navigation"
      className={cn(
        'fixed inset-y-0 left-0 z-50 flex w-[280px] flex-col overflow-y-auto bg-ink-950 px-5 py-6 text-bone-100 transition-transform duration-300 ease-out lg:sticky lg:top-0 lg:z-0 lg:h-screen lg:w-[280px] lg:translate-x-0',
        open ? 'translate-x-0 shadow-lift' : '-translate-x-full',
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <Link
          to="/"
          onClick={onNavigate}
          className="flex items-center gap-3 focus-visible:outline-bone-50"
        >
          <BrandMark className="h-9 w-9 shrink-0" />
          <span>
            <span className="block font-display text-[26px] leading-none tracking-[-0.035em] text-bone-50">
              PeopleCore
            </span>
            <span className="mt-1.5 block font-mono text-[8px] uppercase tracking-[0.22em] text-bone-400">
              People operations
            </span>
          </span>
        </Link>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close navigation"
          className="mt-0.5 grid h-8 w-8 place-items-center border border-bone-50/15 text-bone-300 transition-colors hover:border-bone-50/40 hover:text-bone-50 lg:hidden"
        >
          <Icon name="close" className="h-4 w-4" />
        </button>
      </div>

      <div className="mt-9">
        <p className="font-mono text-[8px] uppercase tracking-[0.2em] text-bone-400">Workspace</p>
        <div className="mt-3 border border-bone-50/[0.12] bg-bone-50/[0.04] p-3.5">
          <div className="flex items-center gap-3">
            <span className="grid h-9 w-9 shrink-0 place-items-center border border-brass-400/35 bg-brass-400/10 font-display text-base text-brass-300">
              {organizationInitial}
            </span>
            <div className="min-w-0">
              <p className="truncate text-[12px] font-semibold text-bone-50">
                {organization?.name ?? 'Workspace'}
              </p>
              <p className="mt-1 truncate text-[10px] text-bone-400">
                {organization ? organization.slug : 'No active organization'}
              </p>
            </div>
            <span className="ml-auto h-1.5 w-1.5 shrink-0 rounded-full bg-sage-400" />
          </div>
        </div>
      </div>

      <nav aria-label="Primary navigation" className="mt-8">
        <p className="font-mono text-[8px] uppercase tracking-[0.2em] text-bone-400">Navigate</p>
        <ul className="mt-3 space-y-0.5">
          {visiblePrimary.map((item) => (
            <li key={item.to}>
              <NavigationLink item={item} onNavigate={onNavigate} />
            </li>
          ))}
        </ul>
      </nav>

      <nav aria-label="System navigation" className="mt-7">
        <p className="font-mono text-[8px] uppercase tracking-[0.2em] text-bone-400">System</p>
        <ul className="mt-3 space-y-0.5">
          {visibleSystem.map((item) => (
            <li key={item.to}>
              <NavigationLink item={item} onNavigate={onNavigate} />
            </li>
          ))}
        </ul>
      </nav>

      <div className="mt-auto pt-10">
        <div className="border-t border-bone-50/10 pt-5">
          {user ? (
            <div className="mb-5 flex items-center gap-3">
              <span className="grid h-8 w-8 shrink-0 place-items-center border border-bone-50/15 bg-bone-50/[0.05] font-display text-sm text-brass-300">
                {userInitials}
              </span>
              <div className="min-w-0">
                <p className="truncate text-[11px] font-semibold text-bone-50">
                  {user.firstName} {user.lastName}
                </p>
                <p className="mt-0.5 truncate text-[9px] text-bone-400">{user.email}</p>
              </div>
            </div>
          ) : null}
          <div className="flex items-center justify-between font-mono text-[8px] uppercase tracking-[0.16em] text-bone-400">
            <span>Phase 7 · Payroll</span>
            <span>v0.1.0</span>
          </div>
          <p className="mt-3 text-[10px] leading-5 text-bone-400">
            Salary structures, effective-dated compensation, payroll runs, immutable payslips, and
            reports are live and scoped to the active organization.
          </p>
          <div className="mt-4 flex items-center gap-2">
            <span className="h-px flex-1 bg-bone-50/10" />
            <Icon name="shield" className="h-3 w-3 text-brass-400" />
          </div>
        </div>
      </div>
    </aside>
  );
}
