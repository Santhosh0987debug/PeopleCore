import { useEffect, useState } from 'react';
import { Outlet } from 'react-router-dom';
import { Sidebar } from './sidebar';
import { Topbar } from './topbar';

export function AppShell() {
  const [isMenuOpen, setIsMenuOpen] = useState(false);

  useEffect(() => {
    if (!isMenuOpen) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsMenuOpen(false);
      }
    };

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isMenuOpen]);

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[280px_minmax(0,1fr)]">
      <a
        href="#main-content"
        className="fixed left-4 top-3 z-[60] -translate-y-24 border border-ink-900 bg-bone-50 px-4 py-2 text-sm font-semibold text-ink-900 transition-transform focus:translate-y-0"
      >
        Skip to content
      </a>

      {isMenuOpen ? (
        <button
          type="button"
          aria-label="Close navigation"
          onClick={() => setIsMenuOpen(false)}
          className="fixed inset-0 z-40 bg-ink-950/55 backdrop-blur-[2px] lg:hidden"
        />
      ) : null}

      <Sidebar
        open={isMenuOpen}
        onClose={() => setIsMenuOpen(false)}
        onNavigate={() => setIsMenuOpen(false)}
      />

      <div className="flex min-h-screen min-w-0 flex-col">
        <Topbar onMenu={() => setIsMenuOpen(true)} />

        <main id="main-content" className="flex-1 px-4 py-8 sm:px-6 sm:py-10 lg:px-10 lg:py-12">
          <div className="mx-auto w-full max-w-[1280px]">
            <Outlet />
          </div>
        </main>

        <footer className="border-t border-ink-900/10 px-4 py-5 sm:px-6 lg:px-10">
          <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-2 font-mono text-[8px] uppercase tracking-[0.14em] text-ink-500 sm:flex-row sm:items-center sm:justify-between">
            <span>PeopleCore · Phase 7 payroll management</span>
            <span>React 19 · Express 5 · PostgreSQL 17</span>
          </div>
        </footer>
      </div>
    </div>
  );
}
