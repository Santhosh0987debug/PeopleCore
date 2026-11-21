import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../auth/auth-context';
import { ScheduleForm } from '../../components/attendance/schedule-form';
import { Icon } from '../../components/icons';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { EmptyState } from '../../components/ui/empty-state';
import { ErrorPanel } from '../../components/ui/error-panel';
import { LoadingPanel } from '../../components/ui/loading-panel';
import { describeApiError } from '../../lib/api-errors';
import { WEEKDAY_LABELS } from '@peoplecore/shared';
import { fetchWorkSchedules } from '../../lib/attendance-api';
import { useAsyncData } from '../../lib/use-async-data';

export function AttendanceSchedulesPage() {
  const { activeMembership, hasPermission } = useAuth();
  const organizationId = activeMembership?.organization.id ?? 'none';
  const timezone = activeMembership?.organization.timezone ?? 'UTC';
  const canManage = hasPermission('attendance.manage');
  const [creating, setCreating] = useState(false);

  const resource = useAsyncData(`attendance-schedules:${organizationId}`, (signal) =>
    fetchWorkSchedules(signal),
  );

  const schedules = resource.status === 'ready' ? resource.data.schedules : [];
  const activeCount = schedules.filter((schedule) => schedule.isActive).length;
  const assignedCount = schedules.reduce(
    (total, schedule) => total + schedule.activeAssignmentCount,
    0,
  );

  return (
    <div className="space-y-7">
      <div className="flex flex-col gap-4 border-b border-ink-900/15 pb-5 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="font-mono text-[8px] uppercase tracking-[0.22em] text-clay-600">
            Schedule directory
          </p>
          <h2 className="mt-2 font-display text-[32px] leading-none tracking-[-0.03em] text-ink-950">
            Working patterns
          </h2>
          <p className="mt-2 max-w-xl text-[10px] leading-5 text-ink-500">
            Schedules define start and end times, working days, breaks, and grace periods. An
            employee can have one open assignment at a time; history is preserved when an assignment
            ends.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="neutral">{schedules.length} schedules</Badge>
          <Badge tone="sage">{activeCount} active</Badge>
          <Badge tone="outline">{assignedCount} open assignments</Badge>
          {canManage ? (
            <Button size="sm" onClick={() => setCreating((current) => !current)}>
              <Icon name={creating ? 'close' : 'plus'} className="h-3.5 w-3.5" />
              {creating ? 'Close editor' : 'New schedule'}
            </Button>
          ) : null}
        </div>
      </div>

      {creating ? (
        <ScheduleForm
          mode="create"
          defaultTimezone={timezone}
          onSaved={() => {
            setCreating(false);
            resource.reload();
          }}
          onCancel={() => setCreating(false)}
        />
      ) : null}

      {resource.status === 'loading' ? <LoadingPanel label="Loading schedules" /> : null}
      {resource.status === 'error' ? (
        <ErrorPanel
          title="Schedules could not be loaded"
          message={describeApiError(resource.error, 'The schedule directory is unavailable.')}
          onRetry={resource.reload}
        />
      ) : null}

      {resource.status === 'ready' ? (
        schedules.length === 0 ? (
          <EmptyState
            icon="calendar"
            title="No work schedules yet."
            description="Create a schedule with working days and hours, then assign it to employees. Attendance calculations use the assignment effective on each attendance date."
            action={
              canManage ? (
                <Button size="sm" onClick={() => setCreating(true)}>
                  Create the first schedule
                </Button>
              ) : undefined
            }
          />
        ) : (
          <ul className="grid gap-3 xl:grid-cols-2">
            {schedules.map((schedule) => (
              <li key={schedule.id}>
                <Link
                  to={`/attendance/schedules/${schedule.id}`}
                  className="group flex h-full flex-col justify-between border border-ink-900/15 bg-bone-50/70 p-5 transition-colors hover:border-ink-900/35 hover:bg-bone-50"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="truncate font-display text-[24px] leading-tight tracking-[-0.02em] text-ink-950">
                          {schedule.name}
                        </h3>
                        <Badge tone={schedule.isActive ? 'sage' : 'neutral'}>
                          {schedule.isActive ? 'Active' : 'Inactive'}
                        </Badge>
                      </div>
                      <p className="mt-1 font-mono text-[8px] uppercase tracking-[0.1em] text-ink-500">
                        {schedule.timezone}
                      </p>
                    </div>
                    <span className="grid h-8 w-8 shrink-0 place-items-center border border-ink-900/15 text-ink-500 transition-colors group-hover:border-ink-900/40 group-hover:text-ink-900">
                      <Icon name="arrow-right" className="h-3.5 w-3.5" />
                    </span>
                  </div>

                  {schedule.description ? (
                    <p className="mt-3 line-clamp-2 text-[10px] leading-5 text-ink-600">
                      {schedule.description}
                    </p>
                  ) : null}

                  <dl className="mt-4 grid grid-cols-3 gap-2 border-t border-ink-900/10 pt-4">
                    <div>
                      <dt className="font-mono text-[7px] uppercase tracking-[0.12em] text-ink-400">
                        Hours
                      </dt>
                      <dd className="mt-1 font-mono text-[10px] text-ink-800">
                        {schedule.startTime} – {schedule.endTime}
                      </dd>
                    </div>
                    <div>
                      <dt className="font-mono text-[7px] uppercase tracking-[0.12em] text-ink-400">
                        Break / grace
                      </dt>
                      <dd className="mt-1 font-mono text-[10px] text-ink-800">
                        {schedule.breakMinutes}m / {schedule.graceMinutes}m
                      </dd>
                    </div>
                    <div>
                      <dt className="font-mono text-[7px] uppercase tracking-[0.12em] text-ink-400">
                        Assignments
                      </dt>
                      <dd className="mt-1 font-mono text-[10px] text-ink-800">
                        {schedule.activeAssignmentCount} open
                      </dd>
                    </div>
                  </dl>

                  <p className="mt-3 font-mono text-[8px] uppercase tracking-[0.08em] text-ink-500">
                    {schedule.workingDays
                      .map((day) => WEEKDAY_LABELS[day]?.slice(0, 3))
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                </Link>
              </li>
            ))}
          </ul>
        )
      ) : null}
    </div>
  );
}
