import { Link } from 'react-router-dom';
import { useAuth } from '../auth/auth-context';
import { Badge, type BadgeTone } from '../components/ui/badge';
import { buttonClassName } from '../components/ui/button';
import { Icon } from '../components/icons';
import { PageHeader } from '../components/page-header';
import { StatusDot } from '../components/ui/status-dot';
import { SystemStatus } from '../components/overview/system-status';

interface FoundationArea {
  index: string;
  title: string;
  description: string;
  status: string;
  tone: BadgeTone;
}

const foundationAreas: FoundationArea[] = [
  {
    index: '01',
    title: 'Organization & tenancy',
    description:
      'Organizations are the tenant boundary. Settings, membership, and every organization-scoped query resolve through verified access.',
    status: 'Live',
    tone: 'sage',
  },
  {
    index: '02',
    title: 'People & membership',
    description:
      'A global User identity is separated from tenant-local Membership, and employee records add employment history, reporting lines, and directory structure.',
    status: 'Live',
    tone: 'sage',
  },
  {
    index: '03',
    title: 'Authentication & sessions',
    description:
      'Argon2id credentials, database-backed sessions, token rotation, revocation, and HTTP-only cookies are live.',
    status: 'Live',
    tone: 'sage',
  },
  {
    index: '04',
    title: 'Roles & permissions',
    description:
      'Organization-scoped roles carry a system permission catalog. Assignment, escalation, last-owner, and tenant rules are enforced server-side.',
    status: 'Live',
    tone: 'sage',
  },
  {
    index: '05',
    title: 'Attendance & schedules',
    description:
      'Self-service check-in and check-out, organization-local attendance dates, effective-dated schedules, holidays, and an audited correction workflow.',
    status: 'Live',
    tone: 'sage',
  },
  {
    index: '06',
    title: 'Leave & workflows',
    description:
      'Leave types, policies, effective-dated assignments, append-only balance ledgers, calculated leave requests, approvals, cancellations, attendance linkage, and reports.',
    status: 'Live',
    tone: 'sage',
  },
];

const foundationNotes: Array<[string, string]> = [
  ['API', 'Express 5 with typed contracts, centralized errors, and tenant middleware.'],
  ['Data', 'PostgreSQL 17 with Prisma 7 migrations and tenant-scoped constraints.'],
  ['Interface', 'React 19, Vite 8, and a token-driven Tailwind system.'],
  [
    'Boundary',
    'Payroll, performance, recruitment, biometrics, and external integrations remain future phases.',
  ],
];

function HeroComposition() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute -right-20 -top-28 hidden h-[460px] w-[460px] xl:block"
    >
      <svg viewBox="0 0 460 460" className="h-full w-full">
        <circle
          cx="285"
          cy="160"
          r="132"
          fill="none"
          stroke="#f6f1e7"
          strokeOpacity="0.12"
          strokeWidth="1"
        />
        <circle
          cx="285"
          cy="160"
          r="94"
          fill="#b9583a"
          fillOpacity="0.12"
          stroke="#b9583a"
          strokeOpacity="0.4"
          strokeWidth="1"
        />
        <path
          d="M182 366V252c0-56.9 46.1-103 103-103h10c56.9 0 103 46.1 103 103v114"
          fill="none"
          stroke="#ceb076"
          strokeOpacity="0.55"
          strokeWidth="1.4"
        />
        <circle cx="364" cy="118" r="7" fill="#ceb076" />
        <path d="M118 392h260M118 392V128" stroke="#f6f1e7" strokeOpacity="0.17" strokeWidth="1" />
        <path
          d="M118 350h14M118 302h14M118 254h14M118 206h14"
          stroke="#f6f1e7"
          strokeOpacity="0.22"
          strokeWidth="1"
        />
        <text
          x="140"
          y="155"
          fill="#ceb076"
          fillOpacity="0.85"
          fontFamily="ui-monospace, monospace"
          fontSize="9"
          letterSpacing="2.6"
        >
          PC / 01
        </text>
      </svg>
    </div>
  );
}

export function OverviewPage() {
  const { hasPermission, activeMembership } = useAuth();
  const canViewOrganization = hasPermission('organization.view');

  return (
    <div className="page-rise space-y-9 sm:space-y-11">
      <PageHeader
        eyebrow="Workspace overview"
        title="People operations, with clarity."
        description="A considered foundation for the systems that hold an organization together. Phase 7 adds payroll policy, salary structures, employee compensation, periods and runs, calculation, approvals, payslips, adjustments, and reports."
        actions={
          <Badge tone="sage">
            <StatusDot tone="up" />
            Phase 7 · Payroll management
          </Badge>
        }
      />

      <section className="grid gap-5 xl:grid-cols-[minmax(0,1.55fr)_minmax(320px,0.9fr)]">
        <div className="relative flex min-h-[420px] flex-col overflow-hidden border border-ink-900 bg-ink-900 p-7 text-bone-50 shadow-lift sm:p-10 lg:p-12">
          <div className="dot-field absolute inset-0 opacity-50" aria-hidden="true" />
          <HeroComposition />

          <div className="relative z-10 flex flex-1 flex-col">
            <div className="flex items-center gap-3">
              <span className="font-mono text-[8px] uppercase tracking-[0.24em] text-brass-300">
                The PeopleCore idea
              </span>
              <span className="h-px w-10 bg-brass-400/40" />
            </div>

            <h2 className="mt-8 max-w-xl font-display text-[clamp(3rem,6vw,5.2rem)] font-normal leading-[0.9] tracking-[-0.045em] text-bone-50">
              Every person.
              <br />
              <span className="italic text-brass-300">One clear record.</span>
            </h2>

            <p className="mt-6 max-w-md text-[12px] leading-7 text-bone-300 sm:text-[13px]">
              A calm, precise foundation for the systems that look after people. Built to scale
              across tenants, teams, and the full arc of employment.
            </p>

            <div className="mt-9 flex flex-wrap items-center gap-3">
              {canViewOrganization ? (
                <Link
                  to="/organization"
                  className={buttonClassName({ variant: 'light', className: 'group' })}
                >
                  Open organization
                  <Icon
                    name="arrow-right"
                    className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5"
                  />
                </Link>
              ) : null}
              <Link
                to="/design"
                className="inline-flex h-11 items-center gap-2 px-1 text-[11px] font-semibold text-bone-300 transition-colors hover:text-bone-50"
              >
                View design system
                <Icon name="arrow-up-right" className="h-3.5 w-3.5" />
              </Link>
            </div>

            <div className="mt-auto flex flex-wrap gap-x-6 gap-y-2 border-t border-bone-50/15 pt-5 font-mono text-[7px] uppercase tracking-[0.15em] text-bone-400">
              <span>Multi-tenant by design</span>
              <span>Server-enforced permissions</span>
              <span>Append-only audit log</span>
            </div>
          </div>
        </div>

        <SystemStatus />
      </section>

      <section aria-labelledby="foundation-heading">
        <div className="flex flex-col gap-4 border-b border-ink-900/15 pb-5 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="font-mono text-[8px] uppercase tracking-[0.22em] text-clay-600">
              Data foundation
            </p>
            <h2
              id="foundation-heading"
              className="mt-3 font-display text-[32px] leading-none tracking-[-0.03em] text-ink-950"
            >
              Shaped for real organizations.
            </h2>
          </div>
          <p className="max-w-sm text-[10px] leading-5 text-ink-500">
            Twelve models establish tenancy, identity, credentials, sessions, membership, roles,
            permissions, departments, job titles, employee records, and audit history.
          </p>
        </div>

        <div className="grid border-l border-t border-ink-900/15 sm:grid-cols-2 xl:grid-cols-4">
          {foundationAreas.map((area) => (
            <article
              key={area.index}
              className="group border-b border-r border-ink-900/15 bg-bone-50/55 p-6 transition-colors duration-200 hover:bg-bone-50 sm:p-7"
            >
              <div className="flex items-center justify-between gap-3">
                <span className="font-mono text-[9px] tracking-[0.16em] text-ink-400">
                  {area.index}
                </span>
                <Badge tone={area.tone}>{area.status}</Badge>
              </div>
              <h3 className="mt-9 font-display text-[27px] leading-[1.05] tracking-[-0.025em] text-ink-950">
                {area.title}
              </h3>
              <p className="mt-3 text-[10px] leading-6 text-ink-500">{area.description}</p>
              <div className="mt-6 h-px w-8 bg-clay-500/50 transition-all duration-300 group-hover:w-16" />
            </article>
          ))}
        </div>
      </section>

      <section className="grid gap-5 lg:grid-cols-[1.18fr_0.82fr]">
        <div className="relative overflow-hidden border border-ink-900/15 bg-bone-50 p-7 sm:p-9">
          <div className="relative flex items-center justify-between gap-3">
            <p className="font-mono text-[8px] uppercase tracking-[0.2em] text-clay-600">
              Active access
            </p>
            <Badge tone="brass">{activeMembership?.role?.name ?? 'No role'}</Badge>
          </div>
          <div className="relative mt-12 max-w-lg">
            <span className="grid h-11 w-11 place-items-center border border-ink-900/15 bg-bone-200/50 text-ink-600">
              <Icon name="shield" className="h-5 w-5" />
            </span>
            <h2 className="mt-6 font-display text-[38px] leading-[0.98] tracking-[-0.035em] text-ink-950">
              Access, clearly bounded.
            </h2>
            <p className="mt-4 text-[12px] leading-6 text-ink-600">
              {activeMembership
                ? `${activeMembership.organization.name} is your active organization. Your role carries ${
                    activeMembership.role?.permissions.length ?? 0
                  } permissions, and the API checks every request against them.`
                : 'No active organization is selected. Join or select an organization to see its people and access model.'}
            </p>
            {canViewOrganization ? (
              <Link
                to="/organization"
                className="group mt-7 inline-flex items-center gap-2 text-[11px] font-semibold text-ink-800 transition-colors hover:text-clay-600"
              >
                Open organization management
                <Icon
                  name="arrow-right"
                  className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5"
                />
              </Link>
            ) : null}
          </div>
        </div>

        <div className="border border-ink-900/15 bg-bone-200/45 p-7 sm:p-9">
          <p className="font-mono text-[8px] uppercase tracking-[0.2em] text-clay-600">
            Foundation notes
          </p>
          <h2 className="mt-3 font-display text-[29px] leading-none tracking-[-0.025em] text-ink-950">
            Quietly capable underneath.
          </h2>
          <dl className="mt-7 divide-y divide-ink-900/10 border-t border-ink-900/10">
            {foundationNotes.map(([label, value]) => (
              <div key={label} className="flex gap-4 py-4">
                <dt className="w-20 shrink-0 font-mono text-[8px] uppercase tracking-[0.12em] text-ink-500">
                  {label}
                </dt>
                <dd className="text-[10px] leading-5 text-ink-700">{value}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>
    </div>
  );
}
