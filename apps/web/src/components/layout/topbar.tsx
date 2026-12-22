import { useState, type ChangeEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/auth-context';
import { describeApiError } from '../../lib/api-errors';
import { Icon } from '../icons';
import { useToast } from '../ui/toast';

const routeTitles: Array<[RegExp, string]> = [
  [/^\/organization\/members\/[^/]+$/, 'Member'],
  [/^\/organization\/members$/, 'Members'],
  [/^\/organization\/roles\/new$/, 'New role'],
  [/^\/organization\/roles\/[^/]+$/, 'Role'],
  [/^\/organization\/roles$/, 'Roles'],
  [/^\/organization\/settings$/, 'Settings'],
  [/^\/organization$/, 'Organization'],
  [/^\/people\/new$/, 'New employee'],
  [/^\/people\/departments$/, 'Departments'],
  [/^\/people\/job-titles$/, 'Job titles'],
  [/^\/people\/[^/]+\/edit$/, 'Edit employee'],
  [/^\/people\/[^/]+$/, 'Employee'],
  [/^\/people$/, 'People'],
  [/^\/attendance\/records\/[^/]+$/, 'Attendance record'],
  [/^\/attendance\/employees\/[^/]+$/, 'Employee attendance'],
  [/^\/attendance\/schedules\/[^/]+$/, 'Schedule'],
  [/^\/attendance\/schedules$/, 'Schedules'],
  [/^\/attendance\/holidays$/, 'Holidays'],
  [/^\/attendance\/corrections\/[^/]+$/, 'Correction'],
  [/^\/attendance\/corrections$/, 'Corrections'],
  [/^\/attendance\/policy$/, 'Policy'],
  [/^\/attendance\/history$/, 'My history'],
  [/^\/attendance$/, 'Attendance'],
  [/^\/leave\/new$/, 'Request leave'],
  [/^\/leave\/requests\/[^/]+$/, 'Leave request'],
  [/^\/leave\/requests$/, 'My requests'],
  [/^\/leave\/balances$/, 'My balances'],
  [/^\/leave\/inbox$/, 'Leave inbox'],
  [/^\/leave\/team(?:\/[^/]+)?$/, 'Team balances'],
  [/^\/leave\/types$/, 'Leave types'],
  [/^\/leave\/policies\/[^/]+$/, 'Leave policy'],
  [/^\/leave\/policies$/, 'Leave policies'],
  [/^\/leave\/assignments$/, 'Leave assignments'],
  [/^\/leave\/reports$/, 'Leave reports'],
  [/^\/leave$/, 'Leave'],
  [/^\/payroll\/salary-structures\/new$/, 'New salary structure'],
  [/^\/payroll\/salary-structures\/[^/]+$/, 'Salary structure'],
  [/^\/payroll\/salary-structures$/, 'Salary structures'],
  [/^\/payroll\/compensations$/, 'Employee compensation'],
  [/^\/payroll\/runs\/[^/]+$/, 'Payroll run'],
  [/^\/payroll\/runs$/, 'Periods & runs'],
  [/^\/payroll\/payslips\/[^/]+$/, 'Payslip'],
  [/^\/payroll\/payslips$/, 'Payslips'],
  [/^\/payroll\/me\/payslips\/[^/]+$/, 'My payslip'],
  [/^\/payroll\/me\/payslips$/, 'My payslips'],
  [/^\/payroll\/reports$/, 'Payroll reports'],
  [/^\/payroll\/policy$/, 'Payroll policy'],
  [/^\/payroll$/, 'Payroll'],
  [/^\/design$/, 'Design system'],
  [/^\/$/, 'Overview'],
];

function getPageTitle(pathname: string): string {
  return routeTitles.find(([pattern]) => pattern.test(pathname))?.[1] ?? 'Not found';
}

function getInitials(firstName: string, lastName: string): string {
  return `${firstName.charAt(0)}${lastName.charAt(0)}`.toUpperCase() || 'PC';
}

export function Topbar({ onMenu }: { onMenu: () => void }) {
  const { pathname } = useLocation();
  const { user, memberships, activeMembership, logout, switchOrganization } = useAuth();
  const navigate = useNavigate();
  const { notify } = useToast();
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [isSwitching, setIsSwitching] = useState(false);
  const title = getPageTitle(pathname);

  const handleSignOut = async () => {
    if (isSigningOut) {
      return;
    }

    setIsSigningOut(true);
    try {
      await logout();
    } catch {
      // The provider clears its local session even when revocation fails.
    } finally {
      setIsSigningOut(false);
      void navigate('/login', { replace: true });
    }
  };

  const handleSwitch = async (event: ChangeEvent<HTMLSelectElement>) => {
    const organizationId = event.target.value;
    if (!organizationId || organizationId === activeMembership?.organization.id) {
      return;
    }

    setIsSwitching(true);
    try {
      await switchOrganization(organizationId);
      if (pathname.startsWith('/organization/')) {
        void navigate('/organization', { replace: true });
      }
    } catch (error) {
      notify({
        tone: 'error',
        title: 'Could not switch organization',
        description: describeApiError(error),
      });
    } finally {
      setIsSwitching(false);
    }
  };

  return (
    <header className="sticky top-0 z-20 border-b border-ink-900/10 bg-bone-100/85 backdrop-blur-md">
      <div className="flex h-16 items-center gap-3 px-4 sm:px-6 lg:px-10">
        <button
          type="button"
          onClick={onMenu}
          aria-label="Open navigation"
          aria-controls="app-sidebar"
          className="grid h-9 w-9 shrink-0 place-items-center border border-ink-900/15 text-ink-700 transition-colors hover:border-ink-900/40 hover:text-ink-950 lg:hidden"
        >
          <Icon name="menu" className="h-4.5 w-4.5" />
        </button>

        <div className="flex min-w-0 items-center gap-2.5 font-mono text-[9px] uppercase tracking-[0.15em] text-ink-500">
          <span className="hidden sm:inline">PeopleCore</span>
          <span className="hidden text-bone-400 sm:inline">/</span>
          <span className="truncate text-ink-800">{title}</span>
        </div>

        <div className="ml-auto flex items-center gap-2 sm:gap-3">
          {memberships.length > 1 ? (
            <div className="hidden items-center gap-2 sm:flex">
              <label htmlFor="organization-switcher" className="sr-only">
                Active organization
              </label>
              <div className="relative">
                <select
                  id="organization-switcher"
                  value={activeMembership?.organization.id ?? ''}
                  onChange={(event) => {
                    void handleSwitch(event);
                  }}
                  disabled={isSwitching}
                  aria-busy={isSwitching}
                  className="h-8 max-w-[210px] appearance-none border border-ink-900/15 bg-bone-50/70 py-1 pl-2.5 pr-8 font-mono text-[8px] uppercase tracking-[0.13em] text-ink-700 transition-colors hover:border-ink-900/35 focus:border-ink-900 disabled:opacity-60"
                >
                  {memberships.map((membership) => (
                    <option key={membership.organization.id} value={membership.organization.id}>
                      {membership.organization.name}
                    </option>
                  ))}
                </select>
                <Icon
                  name={isSwitching ? 'refresh' : 'organization'}
                  className={`pointer-events-none absolute right-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-500 ${
                    isSwitching ? 'animate-spin' : ''
                  }`}
                />
              </div>
            </div>
          ) : (
            <span className="hidden items-center gap-2 border border-ink-900/10 bg-bone-50/70 px-2.5 py-1.5 font-mono text-[8px] uppercase tracking-[0.13em] text-ink-600 xl:inline-flex">
              <span className="h-1.5 w-1.5 rounded-full bg-sage-500" />
              {activeMembership?.organization.name ?? 'No organization'}
            </span>
          )}

          <Link
            to="/design"
            className="group hidden items-center gap-1.5 text-[10px] font-semibold text-ink-600 transition-colors hover:text-clay-600 lg:inline-flex"
          >
            Design system
            <Icon
              name="arrow-up-right"
              className="h-3.5 w-3.5 transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5"
            />
          </Link>

          {user ? (
            <div className="flex min-w-0 items-center gap-2.5 border-l border-ink-900/10 pl-2.5 sm:pl-3">
              <span className="grid h-8 w-8 shrink-0 place-items-center border border-brass-500/35 bg-brass-400/15 font-display text-sm text-brass-600">
                {getInitials(user.firstName, user.lastName)}
              </span>
              <span className="hidden min-w-0 lg:block">
                <span className="block truncate text-[11px] font-semibold leading-4 text-ink-900">
                  {user.firstName} {user.lastName}
                </span>
                <span className="block truncate font-mono text-[7px] uppercase tracking-[0.1em] text-ink-500">
                  {user.email}
                </span>
              </span>
            </div>
          ) : null}

          <button
            type="button"
            onClick={() => {
              void handleSignOut();
            }}
            disabled={isSigningOut}
            aria-label="Sign out"
            title="Sign out"
            className="inline-flex h-9 items-center gap-2 border border-ink-900/15 px-2.5 text-[10px] font-semibold text-ink-700 transition-colors hover:border-ink-900/40 hover:text-ink-950 disabled:opacity-50"
          >
            <Icon
              name={isSigningOut ? 'refresh' : 'logout'}
              className={`h-3.5 w-3.5 ${isSigningOut ? 'animate-spin' : ''}`}
            />
            <span className="hidden sm:inline">Sign out</span>
          </button>
        </div>
      </div>
    </header>
  );
}
