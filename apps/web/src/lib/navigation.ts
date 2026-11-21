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
