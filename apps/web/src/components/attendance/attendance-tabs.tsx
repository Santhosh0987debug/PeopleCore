import type { PermissionKey } from '@peoplecore/shared';
import { NavLink } from 'react-router-dom';
import { useAuth } from '../../auth/auth-context';
import { cn } from '../../lib/cn';

interface TabDefinition {
  label: string;
  to: string;
  end?: boolean;
  permissions?: PermissionKey[];
}

const tabs: TabDefinition[] = [
  {
    label: 'Overview',
    to: '/attendance',
    end: true,
    permissions: [
      'attendance.view',
      'attendance.manage',
      'attendance.self_view',
      'attendance.self_check_in',
    ],
  },
  {
    label: 'My history',
    to: '/attendance/history',
    permissions: ['attendance.self_view', 'attendance.self_check_in'],
  },
  {
    label: 'Schedules',
    to: '/attendance/schedules',
    permissions: ['attendance.view', 'attendance.manage'],
  },
  {
    label: 'Holidays',
    to: '/attendance/holidays',
    permissions: ['attendance.view', 'attendance.manage'],
  },
  {
    label: 'Corrections',
    to: '/attendance/corrections',
    permissions: ['attendance.manage'],
  },
  {
    label: 'Policy',
    to: '/attendance/policy',
    permissions: ['attendance.manage'],
  },
];

export function AttendanceTabs() {
  const { permissions } = useAuth();
  const visible = tabs.filter(
    (tab) =>
      !tab.permissions ||
      tab.permissions.length === 0 ||
      tab.permissions.some((permission) => permissions.includes(permission)),
  );

  return (
    <nav
      aria-label="Attendance sections"
      className="-mx-1 overflow-x-auto border-b border-ink-900/15"
    >
      <ul className="flex min-w-max gap-1 px-1">
        {visible.map((tab) => (
          <li key={tab.to}>
            <NavLink
              to={tab.to}
              end={tab.end ?? false}
              className={({ isActive }) =>
                cn(
                  'inline-flex border-b-2 px-3 py-3 text-[11px] font-semibold transition-colors',
                  isActive
                    ? 'border-clay-500 text-ink-950'
                    : 'border-transparent text-ink-500 hover:border-ink-900/20 hover:text-ink-900',
                )
              }
            >
              {tab.label}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
