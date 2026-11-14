import { Link, useLocation } from 'react-router-dom';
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

export function Topbar({ onMenu }: { onMenu: () => void }) {
  const { pathname } = useLocation();
  const title = getPageTitle(pathname);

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

        <div className="ml-auto flex items-center gap-3">
          <span className="hidden items-center gap-2 border border-ink-900/10 bg-bone-50/70 px-2.5 py-1.5 font-mono text-[8px] uppercase tracking-[0.13em] text-ink-600 md:inline-flex">
            <span className="h-1.5 w-1.5 rounded-full bg-clay-500" />
            Phase 1 / Foundation
          </span>
          <Link
            to="/design"
            className="group inline-flex items-center gap-1.5 text-[10px] font-semibold text-ink-600 transition-colors hover:text-clay-600"
          >
            <span className="hidden sm:inline">Design system</span>
            <Icon
              name="arrow-up-right"
              className="h-3.5 w-3.5 transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5"
            />
          </Link>
        </div>
      </div>
    </header>
  );
}
