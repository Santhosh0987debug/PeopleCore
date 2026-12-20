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

const allLeavePermissions: PermissionKey[] = [
  'leave.view',
  'leave.manage',
  'leave.types.manage',
  'leave.policies.manage',
  'leave.balances.view',
  'leave.balances.adjust',
  'leave.requests.view',
  'leave.requests.create',
  'leave.requests.approve',
  'leave.requests.cancel',
  'leave.reports.view',
  'leave.self_view',
  'leave.self_request',
];

const tabs: TabDefinition[] = [
  {
    label: 'Overview',
    to: '/leave',
    end: true,
    permissions: allLeavePermissions,
  },
  {
    label: 'Request leave',
    to: '/leave/new',
    permissions: ['leave.self_request'],
  },
  {
    label: 'My requests',
    to: '/leave/requests',
    permissions: ['leave.self_view', 'leave.self_request'],
  },
  {
    label: 'My balances',
    to: '/leave/balances',
    permissions: ['leave.self_view', 'leave.self_request'],
  },
  {
    label: 'Inbox',
    to: '/leave/inbox',
    permissions: [
      'leave.requests.view',
      'leave.requests.approve',
      'leave.requests.create',
      'leave.view',
      'leave.manage',
    ],
  },
  {
    label: 'Team balances',
    to: '/leave/team',
    permissions: ['leave.balances.view', 'leave.balances.adjust', 'leave.view', 'leave.manage'],
  },
  {
    label: 'Types',
    to: '/leave/types',
    permissions: ['leave.types.manage', 'leave.policies.manage', 'leave.view', 'leave.manage'],
  },
  {
    label: 'Policies',
    to: '/leave/policies',
    permissions: ['leave.policies.manage', 'leave.view', 'leave.manage'],
  },
  {
    label: 'Assignments',
    to: '/leave/assignments',
    permissions: ['leave.policies.manage', 'leave.view', 'leave.manage'],
  },
  {
    label: 'Reports',
    to: '/leave/reports',
    permissions: ['leave.reports.view', 'leave.manage'],
  },
];

export function LeaveTabs() {
  const { permissions } = useAuth();
  const visible = tabs.filter(
    (tab) =>
      !tab.permissions ||
      tab.permissions.length === 0 ||
      tab.permissions.some((permission) => permissions.includes(permission)),
  );

  return (
    <nav aria-label="Leave sections" className="-mx-1 overflow-x-auto border-b border-ink-900/15">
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
