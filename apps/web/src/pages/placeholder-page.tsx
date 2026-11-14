import { Link } from 'react-router-dom';
import type { PlannedPageContent } from '../content/planned-pages';
import { Icon } from '../components/icons';
import { PageHeader } from '../components/page-header';
import { Badge } from '../components/ui/badge';

export function PlaceholderPage({ content }: { content: PlannedPageContent }) {
  return (
    <div className="page-rise space-y-9">
      <PageHeader
        eyebrow={content.eyebrow}
        title={content.title}
        description={content.description}
        actions={<Badge tone="brass">Planned · Next phase</Badge>}
      />

      <div className="grid gap-5 lg:grid-cols-[1.05fr_0.95fr]">
        <section className="border border-ink-900/15 bg-bone-50 p-7 sm:p-10">
          <p className="font-mono text-[8px] uppercase tracking-[0.22em] text-clay-600">
            Deliberate boundary
          </p>
          <h2 className="mt-4 max-w-md font-display text-[38px] leading-[0.98] tracking-[-0.035em] text-ink-950">
            The groundwork is in place.
          </h2>
          <p className="mt-5 max-w-lg text-[12px] leading-7 text-ink-600">
            This route proves the application shell, navigation, and responsive layout end to end.
            There is no pretend data on this screen and no workflow that cannot yet be completed.
          </p>

          <div className="mt-10 grid grid-cols-2 gap-6 border-t border-ink-900/10 pt-5">
            <div>
              <p className="font-mono text-[8px] uppercase tracking-[0.14em] text-ink-400">
                Surface
              </p>
              <p className="mt-2 text-[11px] font-semibold text-ink-800">Scaffolded</p>
            </div>
            <div>
              <p className="font-mono text-[8px] uppercase tracking-[0.14em] text-ink-400">
                Availability
              </p>
              <p className="mt-2 text-[11px] font-semibold text-ink-800">Phase 2</p>
            </div>
          </div>

          <Link
            to="/"
            className="group mt-10 inline-flex items-center gap-2 text-[11px] font-semibold text-ink-800 transition-colors hover:text-clay-600"
          >
            Return to overview
            <Icon
              name="arrow-right"
              className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5"
            />
          </Link>
        </section>

        <aside className="relative overflow-hidden border border-ink-900 bg-ink-900 p-7 text-bone-100 sm:p-10">
          <div className="dot-field absolute inset-0 opacity-40" aria-hidden="true" />
          <div className="relative">
            <p className="font-mono text-[8px] uppercase tracking-[0.22em] text-brass-300">
              Data foundation
            </p>
            <p className="mt-4 max-w-sm text-[12px] leading-6 text-bone-300">
              {content.schemaNote}
            </p>

            <ul className="mt-8 divide-y divide-bone-50/10 border-t border-bone-50/10">
              {content.planned.map((item, index) => (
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

            <div className="mt-8 flex items-center gap-2 border-t border-bone-50/10 pt-5 font-mono text-[7px] uppercase tracking-[0.16em] text-bone-400">
              <span className="h-1 w-1 rounded-full bg-clay-400" />
              Not available in Phase 1
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
