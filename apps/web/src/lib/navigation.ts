import type { PermissionKey } from '@peoplecore/shared';
import type { NavigationItem as BaseNavigationItem } from '../components/icons';

export interface NavigationItem extends BaseNavigationItem {
  permission?: PermissionKey;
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
    permission: 'organization.view',
  },
  {
    label: 'People',
    to: '/people',
    icon: 'people',
    phase: 'Phase 4',
    permission: 'employees.view',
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
  return items.filter((item) => !item.permission || granted.includes(item.permission));
}
