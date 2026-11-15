import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/auth-context';
import { Icon } from '../icons';

const routeTitles: Record<string, string> = {
  '/': 'Overview',
  '/people': 'People',
  '/organization': 'Organization',
  '/design': 'Design system',
};

function getPageTitle(pathname: string): string {
  return routeTitles[pathname] ?? 'Not found';
}

function getInitials(firstName: string, lastName: string): string {
  return `${firstName.charAt(0)}${lastName.charAt(0)}`.toUpperCase() || 'PC';
}

export function Topbar({ onMenu }: { onMenu: () => void }) {
  const { pathname } = useLocation();
  const { user, activeMembership, logout } = useAuth();
  const navigate = useNavigate();
  const [isSigningOut, setIsSigningOut] = useState(false);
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
          <span className="hidden items-center gap-2 border border-ink-900/10 bg-bone-50/70 px-2.5 py-1.5 font-mono text-[8px] uppercase tracking-[0.13em] text-ink-600 xl:inline-flex">
            <span className="h-1.5 w-1.5 rounded-full bg-sage-500" />
            {activeMembership?.organization.name ?? 'Workspace'}
          </span>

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
