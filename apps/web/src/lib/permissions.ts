import {
  PERMISSION_CATALOG,
  PERMISSION_MODULES,
  type PermissionKey,
  type PermissionModule,
} from '@peoplecore/shared';

export const PERMISSION_MODULE_LABELS: Record<PermissionModule, string> = {
  organization: 'Organization',
  members: 'Members',
  roles: 'Roles & permissions',
  employees: 'Employees',
  departments: 'Departments',
  job_titles: 'Job titles',
  attendance: 'Attendance',
  leave: 'Leave',
  payroll: 'Payroll',
  reports: 'Reports',
};

export interface PermissionGroup {
  module: PermissionModule;
  label: string;
  permissions: Array<{ key: PermissionKey; description: string }>;
}

/**
 * Group the system catalog for the permission editor. The order is canonical so
 * every screen presents the same permission model.
 */
export function permissionGroups(): PermissionGroup[] {
  return PERMISSION_MODULES.map((module) => ({
    module,
    label: PERMISSION_MODULE_LABELS[module],
    permissions: PERMISSION_CATALOG.filter((permission) => permission.module === module).map(
      (permission) => ({ key: permission.key, description: permission.description }),
    ),
  })).filter((group) => group.permissions.length > 0);
}

export function hasPermission(
  permissions: readonly PermissionKey[],
  permission: PermissionKey,
): boolean {
  return permissions.includes(permission);
}

/** True when the actor holds every permission in the requested set. */
export function holdsEveryPermission(
  granted: readonly PermissionKey[],
  requested: readonly PermissionKey[],
): boolean {
  const set = new Set(granted);
  return requested.every((permission) => set.has(permission));
}

export function permissionLabel(key: PermissionKey): string {
  return PERMISSION_CATALOG.find((permission) => permission.key === key)?.description ?? key;
}

export function permissionKeysInModule(module: PermissionModule): PermissionKey[] {
  return PERMISSION_CATALOG.filter((permission) => permission.module === module).map(
    (permission) => permission.key,
  );
}

/** Derive a role key suggestion from a display name, matching the shared contract. */
export function roleKeyFromName(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64)
    .replace(/-+$/g, '');
}
