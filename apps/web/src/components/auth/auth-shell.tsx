import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { BrandMark } from '../brand-mark';

const assurances = [
  {
    title: 'Server-held sessions',
    detail: 'The browser holds only an opaque, HTTP-only session cookie.',
  },
  {
    title: 'Argon2id credentials',
    detail: 'Passwords are salted, hashed, and never stored in plaintext.',
  },
  {
    title: 'Tenant-bound access',
    detail: 'Each request resolves an active organization and role before authorization.',
  },
];

export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen bg-bone-100 lg:grid lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)]">
      <aside className="relative hidden overflow-hidden bg-ink-950 px-10 py-11 text-bone-100 lg:flex lg:min-h-screen lg:flex-col xl:px-16 xl:py-14">
        <div className="dot-field absolute inset-0 opacity-40" aria-hidden="true" />
        <div
          className="pointer-events-none absolute -right-24 top-24 h-[22rem] w-[22rem] rounded-full border border-brass-400/25"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute -right-8 top-40 h-40 w-40 rounded-full border border-clay-400/30"
          aria-hidden="true"
        />

        <div className="relative flex flex-1 flex-col">
          <Link
            to="/"
            className="inline-flex w-fit items-center gap-3 focus-visible:outline-bone-50"
          >
            <BrandMark className="h-10 w-10" />
            <span>
              <span className="block font-display text-[28px] leading-none tracking-[-0.035em] text-bone-50">
                PeopleCore
              </span>
              <span className="mt-1 block font-mono text-[8px] uppercase tracking-[0.22em] text-bone-400">
                People operations
              </span>
            </span>
          </Link>

          <div className="my-auto max-w-xl py-16">
            <div className="flex items-center gap-3">
              <span className="font-mono text-[8px] uppercase tracking-[0.24em] text-brass-300">
                Access control / 04
              </span>
              <span className="h-px w-10 bg-brass-400/40" />
            </div>

            <h2 className="mt-7 font-display text-[clamp(3rem,4.7vw,4.6rem)] font-normal leading-[0.9] tracking-[-0.045em] text-bone-50">
              People work,
              <br />
              <span className="italic text-brass-300">held with care.</span>
            </h2>

            <p className="mt-6 max-w-md text-[12px] leading-7 text-bone-300 sm:text-[13px]">
              A calm, precise place for the records that hold an organization together. Your
              workspace is private, your session is server-held, and your credentials never leave
              the API as plaintext.
            </p>

            <ul className="mt-10 divide-y divide-bone-50/10 border-t border-bone-50/10">
              {assurances.map((item, index) => (
                <li key={item.title} className="flex gap-4 py-4">
                  <span className="pt-0.5 font-mono text-[8px] tracking-[0.14em] text-brass-400">
                    {String(index + 1).padStart(2, '0')}
                  </span>
                  <div>
                    <p className="text-[11px] font-semibold text-bone-50">{item.title}</p>
                    <p className="mt-1.5 text-[10px] leading-5 text-bone-400">{item.detail}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>

          <div className="flex items-center justify-between gap-4 border-t border-bone-50/10 pt-5 font-mono text-[7px] uppercase tracking-[0.16em] text-bone-400">
            <span>Phase 7 · Payroll management</span>
            <span>Argon2id · HTTP-only session</span>
          </div>
        </div>
      </aside>

      <main className="flex min-h-screen flex-col">
        <div className="flex items-center justify-between border-b border-ink-900/10 px-5 py-4 sm:px-8 lg:hidden">
          <Link to="/" className="inline-flex items-center gap-2.5">
            <BrandMark className="h-8 w-8" />
            <span className="font-display text-[22px] leading-none tracking-[-0.03em] text-ink-950">
              PeopleCore
            </span>
          </Link>
          <span className="font-mono text-[8px] uppercase tracking-[0.16em] text-ink-500">
            Phase 7 / Payroll management
          </span>
        </div>

        <div className="flex flex-1 items-center px-5 py-10 sm:px-8 lg:px-12 xl:px-20">
          <div className="page-rise mx-auto w-full max-w-[440px]">{children}</div>
        </div>

        <footer className="border-t border-ink-900/10 px-5 py-4 sm:px-8 lg:px-12 xl:px-20">
          <div className="mx-auto flex w-full max-w-[440px] items-center justify-between gap-4 font-mono text-[7px] uppercase tracking-[0.14em] text-ink-500">
            <span>PeopleCore · Secure workspace</span>
            <span className="hidden sm:inline">Argon2id · Session cookie</span>
          </div>
        </footer>
      </main>
    </div>
  );
}
