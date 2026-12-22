import { describe, expect, it } from 'vitest';
import {
  holdsEveryPermission,
  permissionGroups,
  roleKeyFromName,
  permissionLabel,
} from './permissions';
import { visibleNavigation } from './navigation';
import { primaryNavigation } from './navigation';

describe('permission helpers', () => {
  it('groups the full catalog in canonical module order', () => {
    const groups = permissionGroups();
    expect(groups.map((group) => group.module)).toEqual([
      'organization',
      'members',
      'roles',
      'employees',
      'departments',
      'job_titles',
      'attendance',
      'leave',
      'payroll',
      'reports',
    ]);
    expect(groups.flatMap((group) => group.permissions)).toHaveLength(41);
  });

  it('checks whether every requested permission is held', () => {
    expect(holdsEveryPermission(['members.view', 'roles.view'], ['members.view'])).toBe(true);
    expect(holdsEveryPermission(['members.view'], ['members.view', 'roles.view'])).toBe(false);
    expect(holdsEveryPermission([], [])).toBe(true);
  });

  it('describes known permissions and falls back to the key', () => {
    expect(permissionLabel('organization.view')).toContain('View organization');
  });

  it('derives a role key that matches the shared contract', () => {
    expect(roleKeyFromName('  People Operations ')).toBe('people-operations');
    expect(roleKeyFromName('Café & Co.')).toBe('cafe-co');
    expect(roleKeyFromName('---')).toBe('');
    expect(roleKeyFromName('a'.repeat(100))).toHaveLength(64);
  });

  it('filters navigation by granted permissions', () => {
    expect(
      visibleNavigation(primaryNavigation, ['organization.view']).map((item) => item.to),
    ).toEqual(['/', '/organization']);
    expect(visibleNavigation(primaryNavigation, []).map((item) => item.to)).toEqual(['/']);
    expect(
      visibleNavigation(primaryNavigation, ['organization.view', 'employees.view']).map(
        (item) => item.to,
      ),
    ).toEqual(['/', '/organization', '/people']);
  });
});
