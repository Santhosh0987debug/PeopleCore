import { Link } from 'react-router-dom';
import { Icon } from '../components/icons';
import { PageHeader } from '../components/page-header';
import { Badge, type BadgeTone } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { StatusDot } from '../components/ui/status-dot';

const palette: Array<{
  name: string;
  role: string;
  hex: string;
  swatchClass: string;
  textClass: string;
}> = [
  {
    name: 'Ink',
    role: 'Structure & authority',
    hex: '#122219',
    swatchClass: 'bg-ink-900',
    textClass: 'text-bone-50',
  },
  {
    name: 'Bone',
    role: 'Warm neutral canvas',
    hex: '#F6F1E7',
    swatchClass: 'bg-bone-100',
    textClass: 'text-ink-900',
  },
  {
    name: 'Clay',
    role: 'Signal & action',
    hex: '#B35436',
    swatchClass: 'bg-clay-500',
    textClass: 'text-bone-50',
  },
  {
    name: 'Sage',
    role: 'Health & confirmation',
    hex: '#6E8C7C',
    swatchClass: 'bg-sage-500',
    textClass: 'text-ink-950',
  },
  {
    name: 'Brass',
    role: 'Premium detail',
    hex: '#B58D4C',
    swatchClass: 'bg-brass-500',
    textClass: 'text-ink-950',
  },
  {
    name: 'Ash',
    role: 'Secondary surface',
    hex: '#DDD0BA',
    swatchClass: 'bg-bone-300',
    textClass: 'text-ink-900',
  },
];

const badgeExamples: Array<{ label: string; tone: BadgeTone }> = [
  { label: 'Neutral', tone: 'neutral' },
  { label: 'Schema ready', tone: 'sage' },
  { label: 'Phase 2', tone: 'brass' },
  { label: 'Attention', tone: 'clay' },
  { label: 'Outline', tone: 'outline' },
  { label: 'Unavailable', tone: 'danger' },
];

const principles = [
  {
    index: '01',
    title: 'Warm, not decorative.',
    detail:
      'Bone, ink, clay, and brass create an editorial, human atmosphere without competing with the work.',
  },
  {
    index: '02',
    title: 'Structured, not rigid.',
    detail:
      'Sharp edges, hairline rules, numbered sections, and generous space make complex systems legible.',
  },
  {
    index: '03',
    title: 'Quietly distinctive.',
    detail:
      'Serif display type and a restrained signal palette give PeopleCore a point of view without novelty.',
  },
];

export function DesignSystemPage() {
  return (
    <div className="page-rise space-y-10">
      <PageHeader
        eyebrow="Design system / 0.1"
        title="The PeopleCore design language."
        description="An editorial system for enterprise people work: warm materials, clear hierarchy, and a deliberate absence of generic dashboard blue."
        actions={<Badge tone="sage">Living reference</Badge>}
      />

      <section aria-labelledby="palette-heading">
        <div className="flex items-end justify-between border-b border-ink-900/15 pb-4">
          <div>
            <p className="font-mono text-[8px] uppercase tracking-[0.22em] text-clay-600">
              Foundations
            </p>
            <h2
              id="palette-heading"
              className="mt-2 font-display text-[31px] leading-none tracking-[-0.03em] text-ink-950"
            >
              Material palette
            </h2>
          </div>
          <span className="font-mono text-[8px] uppercase tracking-[0.14em] text-ink-400">
            Six core tones
          </span>
        </div>

        <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {palette.map((color) => (
            <article key={color.name} className="border border-ink-900/15 bg-bone-50 p-3">
              <div
                className={`${color.swatchClass} ${color.textClass} flex h-28 items-end justify-between p-3`}
              >
                <span className="font-display text-xl">{color.name}</span>
                <span className="font-mono text-[8px] tracking-[0.12em]">{color.hex}</span>
              </div>
              <p className="mt-3 px-1 pb-1 font-mono text-[8px] uppercase tracking-[0.12em] text-ink-500">
                {color.role}
              </p>
            </article>
          ))}
        </div>
      </section>

      <section aria-labelledby="type-heading">
        <div className="flex items-end justify-between border-b border-ink-900/15 pb-4">
          <div>
            <p className="font-mono text-[8px] uppercase tracking-[0.22em] text-clay-600">
              Typography
            </p>
            <h2
              id="type-heading"
              className="mt-2 font-display text-[31px] leading-none tracking-[-0.03em] text-ink-950"
            >
              Editorial clarity
            </h2>
          </div>
          <span className="font-mono text-[8px] uppercase tracking-[0.14em] text-ink-400">
            Newsreader · Manrope
          </span>
        </div>

        <div className="mt-5 grid border-l border-t border-ink-900/15 lg:grid-cols-3">
          <article className="border-b border-r border-ink-900/15 bg-bone-50 p-6 sm:p-8">
            <p className="font-mono text-[8px] uppercase tracking-[0.16em] text-ink-400">
              Display / Newsreader
            </p>
            <p className="mt-8 font-display text-[42px] leading-[0.92] tracking-[-0.04em] text-ink-950">
              Every person.
              <br />
              <span className="italic text-clay-500">One record.</span>
            </p>
            <p className="mt-6 text-[10px] leading-5 text-ink-500">
              Used for page titles, editorial statements, and moments that deserve a slower reading
              pace.
            </p>
          </article>

          <article className="border-b border-r border-ink-900/15 bg-bone-50 p-6 sm:p-8">
            <p className="font-mono text-[8px] uppercase tracking-[0.16em] text-ink-400">
              Interface / Manrope
            </p>
            <p className="mt-8 text-[15px] font-semibold leading-7 tracking-[-0.01em] text-ink-950">
              People operations should feel considered, never crowded.
            </p>
            <p className="mt-3 text-[11px] leading-6 text-ink-600">
              The sans-serif carries navigation, labels, and dense interface copy. It keeps
              operational surfaces precise at small sizes.
            </p>
            <p className="mt-6 text-[11px] font-semibold text-clay-600">Aa Bb Cc 0123456789</p>
          </article>

          <article className="border-b border-r border-ink-900/15 bg-bone-50 p-6 sm:p-8">
            <p className="font-mono text-[8px] uppercase tracking-[0.16em] text-ink-400">
              Data / Monospace
            </p>
            <p className="mt-8 font-mono text-[10px] uppercase leading-6 tracking-[0.12em] text-ink-700">
              /api/health
              <br />
              REQUEST_ID
              <br />
              200 · 503
            </p>
            <p className="mt-6 text-[10px] leading-5 text-ink-500">
              Used sparingly for metadata, identifiers, timestamps, and system state. Never for
              prose.
            </p>
          </article>
        </div>
      </section>

      <section aria-labelledby="components-heading">
        <div className="flex items-end justify-between border-b border-ink-900/15 pb-4">
          <div>
            <p className="font-mono text-[8px] uppercase tracking-[0.22em] text-clay-600">
              Components
            </p>
            <h2
              id="components-heading"
              className="mt-2 font-display text-[31px] leading-none tracking-[-0.03em] text-ink-950"
            >
              Quiet controls
            </h2>
          </div>
          <span className="font-mono text-[8px] uppercase tracking-[0.14em] text-ink-400">
            Phase 1 primitives
          </span>
        </div>

        <div className="mt-5 grid gap-5 lg:grid-cols-2">
          <article className="border border-ink-900/15 bg-bone-50 p-6 sm:p-8">
            <p className="font-mono text-[8px] uppercase tracking-[0.16em] text-ink-400">Actions</p>
            <div className="mt-7 flex flex-wrap items-center gap-3">
              <Button>Primary action</Button>
              <Button variant="secondary">Secondary</Button>
              <Button variant="ghost">Ghost</Button>
              <Button disabled>Disabled</Button>
            </div>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Button size="sm" variant="secondary">
                Small secondary
              </Button>
              <Button
                size="sm"
                variant="secondary"
                trailingIcon={<Icon name="arrow-right" className="h-3.5 w-3.5" />}
              >
                With icon
              </Button>
            </div>
          </article>

          <article className="border border-ink-900/15 bg-bone-50 p-6 sm:p-8">
            <p className="font-mono text-[8px] uppercase tracking-[0.16em] text-ink-400">
              Status & metadata
            </p>
            <div className="mt-7 flex flex-wrap gap-2">
              {badgeExamples.map((badge) => (
                <Badge key={badge.label} tone={badge.tone}>
                  <StatusDot
                    tone={
                      badge.tone === 'sage'
                        ? 'up'
                        : badge.tone === 'danger' || badge.tone === 'clay'
                          ? 'down'
                          : badge.tone === 'brass'
                            ? 'checking'
                            : 'neutral'
                    }
                  />
                  {badge.label}
                </Badge>
              ))}
            </div>
            <dl className="mt-8 divide-y divide-ink-900/10 border-t border-ink-900/10">
              <div className="flex items-center justify-between py-3">
                <dt className="font-mono text-[8px] uppercase tracking-[0.12em] text-ink-500">
                  API status
                </dt>
                <dd className="flex items-center gap-2 text-[10px] font-semibold text-ink-800">
                  <StatusDot tone="up" /> Operational
                </dd>
              </div>
              <div className="flex items-center justify-between py-3">
                <dt className="font-mono text-[8px] uppercase tracking-[0.12em] text-ink-500">
                  Latency
                </dt>
                <dd className="font-mono text-[9px] text-ink-600">12.4 ms</dd>
              </div>
            </dl>
          </article>
        </div>
      </section>

      <section aria-labelledby="principles-heading">
        <div className="border-b border-ink-900/15 pb-4">
          <p className="font-mono text-[8px] uppercase tracking-[0.22em] text-clay-600">
            Principles
          </p>
          <h2
            id="principles-heading"
            className="mt-2 font-display text-[31px] leading-none tracking-[-0.03em] text-ink-950"
          >
            How the system behaves
          </h2>
        </div>
        <div className="mt-5 grid gap-5 md:grid-cols-3">
          {principles.map((principle) => (
            <article key={principle.index} className="border-t-2 border-ink-900 bg-bone-50 p-6">
              <span className="font-mono text-[9px] tracking-[0.16em] text-clay-600">
                {principle.index}
              </span>
              <h3 className="mt-7 font-display text-[26px] leading-none tracking-[-0.025em] text-ink-950">
                {principle.title}
              </h3>
              <p className="mt-3 text-[10px] leading-6 text-ink-500">{principle.detail}</p>
            </article>
          ))}
        </div>
      </section>

      <div className="flex flex-col gap-4 border-t border-ink-900/15 pt-6 sm:flex-row sm:items-center sm:justify-between">
        <p className="max-w-md text-[10px] leading-5 text-ink-500">
          The design system is intentionally small in Phase 1. Components are added only when a real
          workflow needs them.
        </p>
        <Link
          to="/"
          className="group inline-flex items-center gap-2 text-[11px] font-semibold text-ink-800 transition-colors hover:text-clay-600"
        >
          Return to overview
          <Icon
            name="arrow-up-right"
            className="h-3.5 w-3.5 transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5"
          />
        </Link>
      </div>
    </div>
  );
}
