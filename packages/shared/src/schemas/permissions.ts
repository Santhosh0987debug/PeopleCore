import { z } from 'zod';

/**
 * System-defined permission catalog. Permissions are global definitions; an
 * organization grants them to members by assigning a role that carries them.
 *
 * Naming convention: `<module>.<action>` using lower-case snake-case actions.
 * New modules should add their keys here before they are referenced by roles.
 */
export const PERMISSION_KEYS = [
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
  'departments.manage',
  'job_titles.manage',
  'attendance.view',
  'attendance.manage',
  'attendance.self_check_in',
  'attendance.self_view',
  'leave.view',
  'leave.manage',
  'payroll.view',
  'payroll.manage',
  'reports.view',
] as const;

export type PermissionKey = (typeof PERMISSION_KEYS)[number];

export const permissionKeySchema = z.enum(PERMISSION_KEYS);

export const PERMISSION_MODULES = [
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
] as const;

export type PermissionModule = (typeof PERMISSION_MODULES)[number];

export interface PermissionDefinition {
  key: PermissionKey;
  module: PermissionModule;
  description: string;
}

export const PERMISSION_CATALOG = [
  {
    key: 'organization.view',
    module: 'organization',
    description: 'View organization details and settings.',
  },
  {
    key: 'organization.update',
    module: 'organization',
    description: 'Update organization details and settings.',
  },
  {
    key: 'members.view',
    module: 'members',
    description: 'View organization members and their roles.',
  },
  {
    key: 'members.manage',
    module: 'members',
    description: 'Assign roles to members and remove members.',
  },
  {
    key: 'roles.view',
    module: 'roles',
    description: 'View organization roles and their permissions.',
  },
  {
    key: 'roles.manage',
    module: 'roles',
    description: 'Create, update, and delete custom roles and their permissions.',
  },
  {
    key: 'employees.view',
    module: 'employees',
    description: 'View employee records.',
  },
  {
    key: 'employees.create',
    module: 'employees',
    description: 'Create employee records.',
  },
  {
    key: 'employees.update',
    module: 'employees',
    description: 'Update employee records.',
  },
  {
    key: 'employees.delete',
    module: 'employees',
    description: 'Delete employee records.',
  },
  {
    key: 'departments.manage',
    module: 'departments',
    description: 'Create, update, and deactivate departments.',
  },
  {
    key: 'job_titles.manage',
    module: 'job_titles',
    description: 'Create, update, and deactivate job titles.',
  },
  {
    key: 'attendance.view',
    module: 'attendance',
    description: 'View attendance records.',
  },
  {
    key: 'attendance.manage',
    module: 'attendance',
    description: 'Record and adjust attendance, schedules, holidays, and corrections.',
  },
  {
    key: 'attendance.self_check_in',
    module: 'attendance',
    description: 'Check in and out for your own linked employee record.',
  },
  {
    key: 'attendance.self_view',
    module: 'attendance',
    description: 'View your own attendance history and request corrections.',
  },
  {
    key: 'leave.view',
    module: 'leave',
    description: 'View leave requests and balances.',
  },
  {
    key: 'leave.manage',
    module: 'leave',
    description: 'Approve and adjust leave requests.',
  },
  {
    key: 'payroll.view',
    module: 'payroll',
    description: 'View payroll information.',
  },
  {
    key: 'payroll.manage',
    module: 'payroll',
    description: 'Run and adjust payroll.',
  },
  {
    key: 'reports.view',
    module: 'reports',
    description: 'View organization reports.',
  },
] as const satisfies readonly PermissionDefinition[];

export const PERMISSION_KEY_SET: ReadonlySet<PermissionKey> = new Set(PERMISSION_KEYS);

export function isPermissionKey(value: string): value is PermissionKey {
  return PERMISSION_KEY_SET.has(value as PermissionKey);
}

export const SYSTEM_ROLE_KEYS = ['owner', 'admin', 'hr_manager', 'employee'] as const;

export type SystemRoleKey = (typeof SYSTEM_ROLE_KEYS)[number];

export const systemRoleKeySchema = z.enum(SYSTEM_ROLE_KEYS);

export const OWNER_ROLE_KEY = 'owner' satisfies SystemRoleKey;

export interface DefaultRoleDefinition {
  key: SystemRoleKey;
  name: string;
  description: string;
  permissions: readonly PermissionKey[];
}

/**
 * Baseline roles created for every organization. System roles are immutable
 * through the API so this baseline remains predictable and can be re-seeded
 * idempotently when new organizations or permissions appear.
 */
export const DEFAULT_ROLE_DEFINITIONS = [
  {
    key: 'owner',
    name: 'Owner',
    description: 'Full access to the organization, including payroll and ownership-level controls.',
    permissions: PERMISSION_KEYS,
  },
  {
    key: 'admin',
    name: 'Admin',
    description:
      'Organization administration: settings, members, and roles. No payroll or HR operations access.',
    permissions: [
      'organization.view',
      'organization.update',
      'members.view',
      'members.manage',
      'roles.view',
      'roles.manage',
      'employees.view',
      'departments.manage',
      'job_titles.manage',
      'attendance.self_check_in',
      'attendance.self_view',
      'reports.view',
    ],
  },
  {
    key: 'hr_manager',
    name: 'HR Manager',
    description:
      'Employee and HR operations. Payroll is not granted automatically and must be assigned explicitly.',
    permissions: [
      'organization.view',
      'members.view',
      'employees.view',
      'employees.create',
      'employees.update',
      'employees.delete',
      'departments.manage',
      'job_titles.manage',
      'attendance.view',
      'attendance.manage',
      'attendance.self_check_in',
      'attendance.self_view',
      'leave.view',
      'leave.manage',
      'reports.view',
    ],
  },
  {
    key: 'employee',
    name: 'Employee',
    description: 'Basic organization access with self-service attendance check-in and history.',
    permissions: ['organization.view', 'attendance.self_check_in', 'attendance.self_view'],
  },
] as const satisfies readonly DefaultRoleDefinition[];

export function isSystemRoleKey(value: string): value is SystemRoleKey {
  return (SYSTEM_ROLE_KEYS as readonly string[]).includes(value);
}
