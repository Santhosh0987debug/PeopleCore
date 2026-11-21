import type { AttendanceRecord } from '@peoplecore/shared';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Icon } from '../icons';
import { cn } from '../../lib/cn';
import {
  attendanceSourceLabel,
  formatIsoDate,
  formatMinutes,
  formatTimeInTimeZone,
} from '../../lib/attendance';
import { AttendanceStatusBadge } from './attendance-status-badge';

interface AttendanceRecordTableProps {
  records: AttendanceRecord[];
  timezone: string;
  showEmployee?: boolean;
  employeeHref?: (record: AttendanceRecord) => string;
  recordHref?: (record: AttendanceRecord) => string;
  action?: (record: AttendanceRecord) => ReactNode;
  emptyMessage?: string;
}

function TimeCell({ record, timezone }: { record: AttendanceRecord; timezone: string }) {
  if (!record.checkInAt && !record.checkOutAt) {
    return <span className="text-[10px] text-ink-400">No times</span>;
  }

  return (
    <span className="font-mono text-[10px] tracking-[0.02em] text-ink-700">
      {formatTimeInTimeZone(record.checkInAt, timezone)}
      <span className="px-1 text-ink-400">→</span>
      {formatTimeInTimeZone(record.checkOutAt, timezone)}
    </span>
  );
}

export function AttendanceRecordTable({
  records,
  timezone,
  showEmployee = false,
  employeeHref,
  recordHref,
  action,
  emptyMessage = 'No attendance records match this view.',
}: AttendanceRecordTableProps) {
  if (records.length === 0) {
    return (
      <div className="border border-ink-900/15 bg-bone-50/60 px-5 py-8 text-center">
        <p className="text-[11px] leading-6 text-ink-600">{emptyMessage}</p>
      </div>
    );
  }

  return (
    <div className="border border-ink-900/15">
      <div
        className={cn(
          'hidden border-b border-ink-900/15 bg-bone-200/30 px-5 py-2.5 font-mono text-[7px] uppercase tracking-[0.14em] text-ink-500 lg:grid lg:gap-3',
          showEmployee
            ? 'lg:grid-cols-[minmax(0,1.4fr)_100px_110px_135px_85px_75px_90px_20px]'
            : 'lg:grid-cols-[105px_110px_135px_85px_75px_90px_20px]',
        )}
      >
        {showEmployee ? <span>Employee</span> : null}
        <span>Date</span>
        <span>Status</span>
        <span>Check in / out</span>
        <span>Worked</span>
        <span>Late</span>
        <span>Source</span>
        <span />
      </div>

      <ul className="divide-y divide-ink-900/10">
        {records.map((record) => {
          const href = recordHref?.(record);
          const content = (
            <>
              {showEmployee ? (
                <div className="min-w-0">
                  {employeeHref ? (
                    <Link
                      to={employeeHref(record)}
                      className="truncate text-[11px] font-semibold text-ink-900 underline decoration-ink-900/20 underline-offset-2 hover:decoration-clay-500"
                    >
                      {record.employee.firstName} {record.employee.lastName}
                    </Link>
                  ) : (
                    <p className="truncate text-[11px] font-semibold text-ink-900">
                      {record.employee.firstName} {record.employee.lastName}
                    </p>
                  )}
                  <p className="truncate font-mono text-[8px] tracking-[0.04em] text-ink-500">
                    {record.employee.employeeNumber} · {record.employee.department.name}
                  </p>
                </div>
              ) : null}

              <div className="flex items-center gap-2 lg:block">
                <span className="font-mono text-[7px] uppercase tracking-[0.12em] text-ink-400 lg:hidden">
                  Date
                </span>
                <span className="text-[10px] text-ink-700">
                  {formatIsoDate(record.attendanceDate)}
                </span>
              </div>

              <div>
                <AttendanceStatusBadge status={record.status} />
              </div>

              <div className="flex items-center gap-2 lg:block">
                <span className="font-mono text-[7px] uppercase tracking-[0.12em] text-ink-400 lg:hidden">
                  Check in / out
                </span>
                <TimeCell record={record} timezone={timezone} />
              </div>

              <div className="flex items-center gap-2 lg:block">
                <span className="font-mono text-[7px] uppercase tracking-[0.12em] text-ink-400 lg:hidden">
                  Worked
                </span>
                <span className="text-[10px] font-semibold text-ink-800">
                  {record.workedMinutes > 0 ? formatMinutes(record.workedMinutes) : '—'}
                </span>
              </div>

              <div className="flex items-center gap-2 lg:block">
                <span className="font-mono text-[7px] uppercase tracking-[0.12em] text-ink-400 lg:hidden">
                  Late
                </span>
                <span
                  className={cn(
                    'text-[10px]',
                    record.lateMinutes > 0 ? 'font-semibold text-clay-600' : 'text-ink-500',
                  )}
                >
                  {record.lateMinutes > 0 ? `${record.lateMinutes}m` : '—'}
                </span>
              </div>

              <div className="flex items-center gap-2 lg:block">
                <span className="font-mono text-[7px] uppercase tracking-[0.12em] text-ink-400 lg:hidden">
                  Source
                </span>
                <span className="font-mono text-[8px] uppercase tracking-[0.08em] text-ink-500">
                  {attendanceSourceLabel(record.source)}
                </span>
              </div>

              <div className="flex items-center justify-end gap-2">
                {action ? action(record) : null}
                {href ? (
                  <Link
                    to={href}
                    aria-label="Open attendance record"
                    className="grid h-7 w-7 place-items-center border border-ink-900/15 text-ink-500 transition-colors hover:border-ink-900/40 hover:text-ink-900"
                  >
                    <Icon name="arrow-right" className="h-3.5 w-3.5" />
                  </Link>
                ) : null}
              </div>
            </>
          );

          return (
            <li key={record.id}>
              <div
                className={cn(
                  'grid gap-3 bg-bone-50/40 px-4 py-4 sm:px-5 lg:items-center',
                  showEmployee
                    ? 'lg:grid-cols-[minmax(0,1.4fr)_100px_110px_135px_85px_75px_90px_20px]'
                    : 'lg:grid-cols-[105px_110px_135px_85px_75px_90px_20px]',
                )}
              >
                {content}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
