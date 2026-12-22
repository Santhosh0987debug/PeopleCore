import type { PermissionKey } from '@peoplecore/shared';
import { NavLink } from 'react-router-dom';
import { useAuth } from '../../auth/auth-context';
import { cn } from '../../lib/cn';
import {
  PAYROLL_PERMISSIONS,
  PAYROLL_RUN_VIEW_PERMISSIONS,
  PAYSLIP_ADMIN_PERMISSIONS,
} from '../../lib/payroll';

interface TabDefinition {
  label: string;
  to: string;
  end?: boolean;
  permissions: readonly PermissionKey[];
}

const tabs: TabDefinition[] = [
  {
    label: 'Overview',
    to: '/payroll',
    end: true,
    permissions: PAYROLL_PERMISSIONS,
  },
  {
    label: 'Salary structures',
    to: '/payroll/salary-structures',
    permissions: [
      'salary_structures.manage',
      'payroll.view',
      'payroll.manage',
      'employee_compensation.view',
      'employee_compensation.manage',
    ],
  },
  {
    label: 'Compensation',
    to: '/payroll/compensations',
    permissions: ['employee_compensation.view', 'employee_compensation.manage', 'payroll.manage'],
  },
  {
    label: 'Runs & periods',
    to: '/payroll/runs',
    permissions: PAYROLL_RUN_VIEW_PERMISSIONS,
  },
  {
    label: 'Payslips',
    to: '/payroll/payslips',
    permissions: PAYSLIP_ADMIN_PERMISSIONS,
  },
  {
    label: 'My payslips',
    to: '/payroll/me/payslips',
    permissions: ['payroll.self_view'],
  },
  {
    label: 'Reports',
    to: '/payroll/reports',
    permissions: ['payroll.reports.view', 'payroll.manage'],
  },
  {
    label: 'Policy & settings',
    to: '/payroll/policy',
    permissions: [
      'payroll.manage',
      'payroll.view',
      'payroll.process',
      'payroll.reports.view',
      'salary_structures.manage',
      'employee_compensation.view',
      'employee_compensation.manage',
    ],
  },
];

export function PayrollTabs() {
  const { permissions } = useAuth();
  const visible = tabs.filter((tab) =>
    tab.permissions.some((permission) => permissions.includes(permission)),
  );

  return (
    <nav aria-label="Payroll sections" className="-mx-1 overflow-x-auto border-b border-ink-900/15">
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
