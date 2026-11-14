import type { NavigationItem } from '../components/icons';

export const primaryNavigation: NavigationItem[] = [
  {
    label: 'Overview',
    to: '/',
    icon: 'overview',
    end: true,
  },
  {
    label: 'People',
    to: '/people',
    icon: 'people',
    phase: 'Phase 2',
  },
  {
    label: 'Organization',
    to: '/organization',
    icon: 'organization',
    phase: 'Phase 2',
  },
];

export const systemNavigation: NavigationItem[] = [
  {
    label: 'Design system',
    to: '/design',
    icon: 'palette',
  },
];
