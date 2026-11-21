import type { PermissionKey } from '@peoplecore/shared';
import { PERMISSION_KEYS, isPermissionKey } from '@peoplecore/shared';
import type { Prisma, PrismaClient } from '../generated/prisma/client.js';
import { ApiError } from '../http/api-error.js';
import { API_ERROR_CODES } from '@peoplecore/shared';

export type RbacDatabase = PrismaClient | Prisma.TransactionClient;

export const roleWithPermissionsInclude = {
  permissions: {
    include: { permission: true },
  },
} as const;

export type RoleWithPermissions = Prisma.RoleGetPayload<{
  include: typeof roleWithPermissionsInclude;
}>;

export interface OrganizationAccess {
  userId: string;
  organizationId: string;
  membershipId: string;
  roleId: string | null;
  roleKey: string | null;
  roleName: string | null;
  permissions: ReadonlySet<PermissionKey>;
  organization: {
    id: string;
    name: string;
    slug: string;
    timezone: string;
    createdAt: Date;
    updatedAt: Date;
  };
}

/**
 * Map a role's permission rows to the canonical catalog order. Unknown or
 * stale permission keys are ignored rather than trusted.
 */
export function permissionKeysFromRole(
  role: { permissions: Array<{ permission: { key: string } }> } | null | undefined,
): PermissionKey[] {
  if (!role) {
    return [];
  }

  const granted = new Set(
    role.permissions.map((entry) => entry.permission.key).filter(isPermissionKey),
  );

  return PERMISSION_KEYS.filter((key) => granted.has(key));
}

export function orderedPermissions(permissions: ReadonlySet<PermissionKey>): PermissionKey[] {
  return PERMISSION_KEYS.filter((key) => permissions.has(key));
}

export function hasPermission(
  access: Pick<OrganizationAccess, 'permissions'>,
  permission: PermissionKey,
): boolean {
  return access.permissions.has(permission);
}

export function assertPermission(
  access: Pick<OrganizationAccess, 'permissions'>,
  permission: PermissionKey,
): void {
  if (!hasPermission(access, permission)) {
    throw new ApiError(
      403,
      API_ERROR_CODES.FORBIDDEN,
      'You do not have permission to perform this action.',
    );
  }
}

/**
 * Rejects attempts to grant or manage permissions the actor does not hold.
 * This prevents an administrator from creating a more powerful role, or
 * assigning one, and then escalating through it.
 */
export function assertPermissionSubset(
  requested: readonly PermissionKey[],
  granted: ReadonlySet<PermissionKey>,
): void {
  const missing = requested.filter((permission) => !granted.has(permission));

  if (missing.length > 0) {
    throw new ApiError(
      403,
      API_ERROR_CODES.PERMISSION_ESCALATION,
      'You cannot grant or manage permissions you do not hold.',
      { permissions: missing },
    );
  }
}

export function isOwnerKey(roleKey: string | null | undefined): boolean {
  return roleKey === 'owner';
}

interface MembershipWithRoleRecord {
  id: string;
  organizationId: string;
  userId: string;
  roleId: string | null;
  status: string;
  organization: {
    id: string;
    name: string;
    slug: string;
    timezone: string;
    createdAt: Date;
    updatedAt: Date;
  };
  role: RoleWithPermissions | null;
}

/**
 * Resolve the caller's tenant context from the database. Only ACTIVE
 * memberships grant access; a stale or forged organization identifier fails
 * closed.
 */
export async function loadOrganizationAccess(
  database: RbacDatabase,
  userId: string,
  organizationId: string,
): Promise<OrganizationAccess | null> {
  const membership = (await database.membership.findUnique({
    where: {
      organizationId_userId: {
        organizationId,
        userId,
      },
    },
    include: {
      organization: true,
      role: { include: roleWithPermissionsInclude },
    },
  })) as MembershipWithRoleRecord | null;

  if (!membership || membership.status !== 'ACTIVE') {
    return null;
  }

  const permissions = new Set(permissionKeysFromRole(membership.role));

  return {
    userId,
    organizationId,
    membershipId: membership.id,
    roleId: membership.roleId,
    roleKey: membership.role?.key ?? null,
    roleName: membership.role?.name ?? null,
    permissions,
    organization: membership.organization,
  };
}
