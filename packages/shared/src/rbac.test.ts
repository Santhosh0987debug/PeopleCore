import { describe, expect, it } from 'vitest';
import {
  DEFAULT_ROLE_DEFINITIONS,
  PERMISSION_CATALOG,
  PERMISSION_KEYS,
  authSessionDataSchema,
  organizationContextDataSchema,
  organizationRoleSchema,
  organizationUpdateInputSchema,
  permissionKeySchema,
  roleCreateInputSchema,
  roleUpdateInputSchema,
} from './index.js';

describe('permission catalog', () => {
  it('defines every required permission exactly once', () => {
    const keys = PERMISSION_CATALOG.map((permission) => permission.key);

    expect(new Set(keys).size).toBe(keys.length);
    expect(keys).toEqual([...PERMISSION_KEYS]);
    expect(keys).toEqual(
      expect.arrayContaining([
        'organization.view',
        'organization.update',
        'members.view',
        'members.manage',
        'roles.view',
        'roles.manage',
        'employees.view',
        'employees.create',
        'employees.update',
        'employees.delete',
        'attendance.view',
        'attendance.manage',
        'attendance.self_check_in',
        'attendance.self_view',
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
        'reports.view',
      ]),
    );
  });

  it('rejects unknown permission keys', () => {
    expect(permissionKeySchema.safeParse('organization.destroy').success).toBe(false);
    expect(permissionKeySchema.safeParse('organization.view').success).toBe(true);
  });

  it('gives owners the full catalog and keeps payroll out of other defaults', () => {
    const byKey = Object.fromEntries(DEFAULT_ROLE_DEFINITIONS.map((role) => [role.key, role]));

    expect(byKey.owner?.permissions).toEqual(PERMISSION_KEYS);
    expect(byKey.admin?.permissions).not.toContain('payroll.manage');
    expect(byKey.admin?.permissions).not.toContain('employees.create');
    expect(byKey.admin?.permissions).toEqual(
      expect.arrayContaining(['leave.self_view', 'leave.self_request']),
    );
    expect(byKey.admin?.permissions).not.toContain('leave.requests.approve');
    expect(byKey.hr_manager?.permissions).toContain('employees.create');
    expect(byKey.hr_manager?.permissions).toContain('leave.requests.approve');
    expect(byKey.hr_manager?.permissions).not.toContain('payroll.view');
    expect(byKey.hr_manager?.permissions).not.toContain('salary_structures.manage');
    expect(byKey.admin?.permissions).not.toContain('payroll.approve');
    expect(byKey.employee?.permissions).toEqual([
      'organization.view',
      'attendance.self_check_in',
      'attendance.self_view',
      'leave.self_view',
      'leave.self_request',
      'payroll.self_view',
    ]);
  });

  it('does not duplicate permissions inside a default role', () => {
    for (const role of DEFAULT_ROLE_DEFINITIONS) {
      expect(new Set(role.permissions).size).toBe(role.permissions.length);
    }
  });
});

describe('organization management contracts', () => {
  const role = {
    id: '9a9bd9e4-3d4f-4f3e-90e1-7a4f9bb3b67a',
    organizationId: '4f54e4d1-8f7a-4e2e-9b39-6edb1f68b7e5',
    key: 'owner',
    name: 'Owner',
    description: null,
    isSystem: true,
    permissions: ['organization.view', 'members.manage'],
    memberCount: 1,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  it('parses a role with permissions and member count', () => {
    const parsed = organizationRoleSchema.parse(role);
    expect(parsed.permissions).toContain('members.manage');
    expect(parsed.memberCount).toBe(1);
  });

  it('parses organization context with safe membership metadata', () => {
    const timestamp = new Date().toISOString();
    const parsed = organizationContextDataSchema.parse({
      organization: {
        id: role.organizationId,
        name: 'Northwind People',
        slug: 'northwind-people',
        timezone: 'UTC',
        createdAt: timestamp,
        updatedAt: timestamp,
      },
      membership: {
        id: '92f6db82-50ac-4d87-b1f0-2a7a56e7f14f',
        status: 'ACTIVE',
        roleKey: 'owner',
        roleName: 'Owner',
        permissions: ['organization.view'],
      },
      counts: { members: 1, roles: 4, owners: 1 },
    });

    expect(parsed.membership.roleKey).toBe('owner');
    expect(JSON.stringify(parsed)).not.toContain('passwordHash');
  });

  it('requires at least one field when updating an organization', () => {
    expect(organizationUpdateInputSchema.safeParse({}).success).toBe(false);
    expect(organizationUpdateInputSchema.safeParse({ name: 'New name' }).success).toBe(true);
  });

  it('normalizes role input and defaults permissions', () => {
    const parsed = roleCreateInputSchema.parse({
      key: 'people-ops',
      name: 'People Ops',
    });

    expect(parsed.permissions).toEqual([]);
  });

  it('rejects empty role updates', () => {
    expect(roleUpdateInputSchema.safeParse({}).success).toBe(false);
    expect(roleUpdateInputSchema.safeParse({ description: null }).success).toBe(true);
  });

  it('defaults missing role permissions in session payloads for compatibility', () => {
    const timestamp = new Date().toISOString();
    const parsed = authSessionDataSchema.parse({
      user: {
        id: 'f38c95bc-30de-45da-a8a9-9f228a4afce7',
        email: 'ada@example.com',
        firstName: 'Ada',
        lastName: 'Lovelace',
        createdAt: timestamp,
      },
      memberships: [
        {
          id: '92f6db82-50ac-4d87-b1f0-2a7a56e7f14f',
          status: 'ACTIVE',
          joinedAt: timestamp,
          role: { id: role.id, key: 'owner', name: 'Owner' },
          organization: {
            id: role.organizationId,
            name: 'Northwind People',
            slug: 'northwind-people',
            timezone: 'UTC',
          },
        },
      ],
      activeOrganizationId: role.organizationId,
    });

    expect(parsed.memberships[0]?.role?.permissions).toEqual([]);
  });
});
