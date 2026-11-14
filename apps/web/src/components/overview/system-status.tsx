import { useSystemStatus, type SystemPhase } from '../../hooks/use-system-status';
import { formatRelativeTime, formatUptime } from '../../lib/format';
import { cn } from '../../lib/cn';
import { Badge, type BadgeTone } from '../ui/badge';
import { StatusDot, type StatusTone } from '../ui/status-dot';
import { Icon, type IconName } from '../icons';

const phaseMeta: Record<
  SystemPhase,
  {
    label: string;
    summary: string;
    badgeTone: BadgeTone;
    dotTone: StatusTone;
  }
> = {
  loading: {
    label: 'Checking',
    summary: 'Contacting local services',
    badgeTone: 'neutral',
    dotTone: 'checking',
  },
  online: {
    label: 'Operational',
    summary: 'All foundation checks passed',
    badgeTone: 'sage',
    dotTone: 'up',
  },
  degraded: {
    label: 'Degraded',
    summary: 'API online · database unavailable',
    badgeTone: 'brass',
    dotTone: 'checking',
  },
  offline: {
    label: 'Offline',
    summary: 'API is not reachable',
    badgeTone: 'danger',
    dotTone: 'down',
  },
};

function StatusRow({
  icon,
  label,
  detail,
  tone,
}: {
  icon: IconName;
  label: string;
  detail: string;
  tone: StatusTone;
}) {
  return (
    <div className="flex items-start gap-3 py-4 first:pt-1 last:pb-1">
      <span className="grid h-8 w-8 shrink-0 place-items-center border border-ink-900/12 bg-bone-100/80 text-ink-600">
        <Icon name={icon} className="h-4 w-4" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <p className="text-[12px] font-semibold text-ink-900">{label}</p>
          <StatusDot tone={tone} />
        </div>
        <p className="mt-1 font-mono text-[8px] uppercase leading-4 tracking-[0.1em] text-ink-500">
          {detail}
        </p>
      </div>
    </div>
  );
}

export function SystemStatus() {
  const { phase, snapshot, errorMessage, isRefreshing, isLoading, refresh } = useSystemStatus();
  const meta = phaseMeta[phase];

  const apiTone: StatusTone = phase === 'loading' ? 'checking' : snapshot ? 'up' : 'down';
  const databaseTone: StatusTone =
    phase === 'loading' ? 'checking' : snapshot?.readiness ? 'up' : 'down';

  const apiDetail = snapshot
    ? `v${snapshot.health.version} · ${formatUptime(snapshot.health.uptimeSeconds)} uptime`
    : phase === 'loading'
      ? 'Contacting the API'
      : 'No response';

  const databaseLatency = snapshot?.readiness?.checks.database.latencyMs;
  const databaseDetail = snapshot?.readiness
    ? `Connected · ${databaseLatency?.toFixed(1) ?? '0'} ms`
    : phase === 'loading'
      ? 'Waiting for the API'
      : 'Unavailable';

  return (
    <aside className="flex flex-col border border-ink-900/15 bg-bone-50 shadow-tile">
      <div className="flex items-start justify-between border-b border-ink-900/10 px-6 py-5">
        <div>
          <p className="font-mono text-[8px] uppercase tracking-[0.2em] text-clay-600">
            Live status
          </p>
          <h2 className="mt-2 font-display text-[27px] leading-none tracking-[-0.03em] text-ink-950">
            System readiness
          </h2>
        </div>
        <button
          type="button"
          onClick={refresh}
          disabled={isLoading || isRefreshing}
          aria-label="Refresh system status"
          className="grid h-8 w-8 shrink-0 place-items-center border border-ink-900/15 text-ink-600 transition-colors hover:border-ink-900/40 hover:text-ink-900 disabled:opacity-45"
        >
          <Icon
            name="refresh"
            className={cn('h-3.5 w-3.5', (isLoading || isRefreshing) && 'animate-spin')}
          />
        </button>
      </div>

      <div className="flex flex-1 flex-col px-6 py-5">
        <div className="flex items-center justify-between gap-3">
          <Badge tone={meta.badgeTone}>
            <StatusDot tone={meta.dotTone} />
            {meta.label}
          </Badge>
          <span className="text-right font-mono text-[8px] uppercase leading-4 tracking-[0.1em] text-ink-500">
            {meta.summary}
          </span>
        </div>

        <div className="mt-5 divide-y divide-ink-900/[0.08]">
          <StatusRow icon="server" label="API service" detail={apiDetail} tone={apiTone} />
          <StatusRow
            icon="database"
            label="PostgreSQL"
            detail={databaseDetail}
            tone={databaseTone}
          />
        </div>

        {errorMessage ? (
          <p
            aria-live="polite"
            className="mt-5 border-l-2 border-clay-500 bg-clay-500/[0.06] px-3 py-2 text-[10px] leading-5 text-ink-700"
          >
            {errorMessage}
          </p>
        ) : null}
      </div>

      <div className="mt-auto flex items-center justify-between border-t border-ink-900/10 px-6 py-3.5">
        <span className="font-mono text-[7px] uppercase tracking-[0.14em] text-ink-500">
          Auto-refresh · 30s
        </span>
        <span className="font-mono text-[7px] uppercase tracking-[0.14em] text-ink-500">
          {snapshot ? `Checked ${formatRelativeTime(snapshot.checkedAt)}` : 'Awaiting first check'}
        </span>
      </div>
    </aside>
  );
}
