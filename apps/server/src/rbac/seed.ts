import type { PermissionKey } from '@peoplecore/shared';
import {
  DEFAULT_ROLE_DEFINITIONS,
  PERMISSION_CATALOG,
  PERMISSION_KEYS,
  isPermissionKey,
} from '@peoplecore/shared';
import type { RbacDatabase } from './authorization.js';

export interface SeededRole {
  id: string;
  key: string;
  name: string;
}

/**
 * Upsert the global permission catalog. Safe to call repeatedly and from
 * concurrent processes; `key` is the stable identity.
 */
export async function ensurePermissionCatalog(
  database: RbacDatabase,
): Promise<Map<PermissionKey, string>> {
  for (const permission of PERMISSION_CATALOG) {
    await database.permission.upsert({
      where: { key: permission.key },
      update: {
        module: permission.module,
        description: permission.description,
      },
      create: {
        key: permission.key,
        module: permission.module,
        description: permission.description,
      },
    });
  }

  const rows = await database.permission.findMany({
    where: { key: { in: [...PERMISSION_KEYS] } },
    select: { id: true, key: true },
  });

  const ids = new Map<PermissionKey, string>();
  for (const row of rows) {
    if (isPermissionKey(row.key)) {
      ids.set(row.key, row.id);
    }
  }

  return ids;
}

/**
 * Ensure one organization has exactly the default system roles and their
 * baseline permission assignments. Existing rows are updated in place, missing
 * assignments are added, and stale assignments are removed. No duplicates are
 * created.
 */
export async function seedDefaultRolesForOrganization(
  database: RbacDatabase,
  organizationId: string,
  catalog?: Map<PermissionKey, string>,
): Promise<SeededRole[]> {
  const permissionIds = catalog ?? (await ensurePermissionCatalog(database));
  const roles: SeededRole[] = [];

  for (const definition of DEFAULT_ROLE_DEFINITIONS) {
    const role = await database.role.upsert({
      where: {
        organizationId_key: {
          organizationId,
          key: definition.key,
        },
      },
      update: {
        name: definition.name,
        description: definition.description,
        isSystem: true,
      },
      create: {
        organizationId,
        key: definition.key,
        name: definition.name,
        description: definition.description,
        isSystem: true,
      },
      select: { id: true, key: true, name: true },
    });

    const desiredPermissionIds = definition.permissions
      .map((permission) => permissionIds.get(permission))
      .filter((id): id is string => id !== undefined);

    const current = await database.rolePermission.findMany({
      where: { roleId: role.id },
      select: { permissionId: true },
    });

    const desired = new Set(desiredPermissionIds);
    const currentIds = new Set(current.map((entry) => entry.permissionId));
    const stale = current
      .map((entry) => entry.permissionId)
      .filter((permissionId) => !desired.has(permissionId));
    const missing = desiredPermissionIds.filter((permissionId) => !currentIds.has(permissionId));

    if (stale.length > 0) {
      await database.rolePermission.deleteMany({
        where: {
          roleId: role.id,
          permissionId: { in: stale },
        },
      });
    }

    if (missing.length > 0) {
      await database.rolePermission.createMany({
        data: missing.map((permissionId) => ({
          roleId: role.id,
          permissionId,
        })),
        skipDuplicates: true,
      });
    }

    roles.push(role);
  }

  return roles;
}

export interface RbacSeedResult {
  permissions: number;
  organizations: number;
}

/**
 * Bootstrap helper used at API startup and by fixtures. It repairs missing
 * default roles and permissions for every existing organization without
 * duplicating rows or resetting custom roles.
 */
export async function seedRbac(database: RbacDatabase): Promise<RbacSeedResult> {
  const permissionIds = await ensurePermissionCatalog(database);
  const organizations = await database.organization.findMany({ select: { id: true } });

  for (const organization of organizations) {
    await seedDefaultRolesForOrganization(database, organization.id);
  }

  return {
    permissions: permissionIds.size,
    organizations: organizations.length,
  };
}
