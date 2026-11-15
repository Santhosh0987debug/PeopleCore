import { NavLink } from 'react-router-dom';
import { useAuth } from '../../auth/auth-context';
import type { PermissionKey } from '@peoplecore/shared';
import { cn } from '../../lib/cn';

interface TabDefinition {
  label: string;
  to: string;
  end?: boolean;
  permission?: PermissionKey;
}

const tabs: TabDefinition[] = [
  { label: 'Overview', to: '/organization', end: true },
  { label: 'Members', to: '/organization/members', permission: 'members.view' },
  { label: 'Roles', to: '/organization/roles', permission: 'roles.view' },
  { label: 'Settings', to: '/organization/settings' },
];

export function OrganizationTabs() {
  const { permissions } = useAuth();
  const visible = tabs.filter((tab) => !tab.permission || permissions.includes(tab.permission));

  return (
    <nav
      aria-label="Organization sections"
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
