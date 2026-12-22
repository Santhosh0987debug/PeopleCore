import type { PermissionKey } from '@peoplecore/shared';
import type { NavigationItem as BaseNavigationItem } from '../components/icons';

export interface NavigationItem extends BaseNavigationItem {
  permissions?: PermissionKey[];
}

export const primaryNavigation: NavigationItem[] = [
  {
    label: 'Overview',
    to: '/',
    icon: 'overview',
    end: true,
  },
  {
    label: 'Organization',
    to: '/organization',
    icon: 'organization',
    permissions: ['organization.view'],
  },
  {
    label: 'People',
    to: '/people',
    icon: 'people',
    permissions: ['employees.view'],
  },
  {
    label: 'Attendance',
    to: '/attendance',
    icon: 'calendar',
    permissions: [
      'attendance.view',
      'attendance.manage',
      'attendance.self_view',
      'attendance.self_check_in',
    ],
  },
  {
    label: 'Leave',
    to: '/leave',
    icon: 'leave',
    permissions: [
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
    ],
  },
  {
    label: 'Payroll',
    to: '/payroll',
    icon: 'payroll',
    permissions: [
      'payroll.view',
      'payroll.manage',
      'payroll.process',
      'payroll.review',
      'payroll.approve',
      'payroll.pay',
      'payroll.reports.view',
      'payroll.self_view',
      'salary_structures.manage',
      'employee_compensation.view',
      'employee_compensation.manage',
    ],
  },
];

export const systemNavigation: NavigationItem[] = [
  {
    label: 'Design system',
    to: '/design',
    icon: 'palette',
  },
];

export function visibleNavigation(
  items: NavigationItem[],
  granted: readonly PermissionKey[],
): NavigationItem[] {
  return items.filter(
    (item) =>
      !item.permissions ||
      item.permissions.length === 0 ||
      item.permissions.some((permission) => granted.includes(permission)),
  );
}
