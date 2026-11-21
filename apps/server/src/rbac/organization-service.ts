import {
  API_ERROR_CODES,
  OWNER_ROLE_KEY,
  PERMISSION_KEYS,
  isSystemRoleKey,
  type AuthRoleSummary,
  type MembershipRoleUpdateInput,
  type Organization as SharedOrganization,
  type OrganizationContextData,
  type OrganizationDetailData,
  type OrganizationMember,
  type OrganizationMemberDetailData,
  type OrganizationMemberListData,
  type OrganizationRole,
  type OrganizationRoleDetailData,
  type OrganizationRoleListData,
  type OrganizationUpdateInput,
  type PermissionKey,
  type RoleCreateInput,
  type RoleUpdateInput,
} from '@peoplecore/shared';
import type { Prisma, PrismaClient } from '../generated/prisma/client.js';
import { ApiError } from '../http/api-error.js';
import { uniqueConstraintTarget } from '../lib/prisma-errors.js';
import { AUDIT_ACTIONS, recordAuditEvent } from './audit.js';
import {
  assertPermissionSubset,
  orderedPermissions,
  permissionKeysFromRole,
  roleWithPermissionsInclude,
  type OrganizationAccess,
  type RbacDatabase,
  type RoleWithPermissions,
} from './authorization.js';
import { ensurePermissionCatalog } from './seed.js';

const memberInclude = {
  user: {
    select: {
      id: true,
      email: true,
      firstName: true,
      lastName: true,
    },
  },
  role: { include: roleWithPermissionsInclude },
} as const;

type MemberRecord = Prisma.MembershipGetPayload<{ include: typeof memberInclude }>;

const roleDetailInclude = {
  permissions: { include: { permission: true } },
  _count: { select: { memberships: true } },
} as const;

type RoleDetailRecord = Prisma.RoleGetPayload<{ include: typeof roleDetailInclude }>;

function toSharedOrganization(organization: {
  id: string;
  name: string;
  slug: string;
  timezone: string;
  createdAt: Date;
  updatedAt: Date;
}): SharedOrganization {
  return {
    id: organization.id,
    name: organization.name,
    slug: organization.slug,
    timezone: organization.timezone,
    createdAt: organization.createdAt.toISOString(),
    updatedAt: organization.updatedAt.toISOString(),
  };
}

function toRoleSummary(role: RoleWithPermissions | null): AuthRoleSummary | null {
  if (!role) {
    return null;
  }

  return {
    id: role.id,
    key: role.key,
    name: role.name,
    permissions: permissionKeysFromRole(role),
  };
}

function toMember(member: MemberRecord): OrganizationMember {
  return {
    id: member.id,
    status: member.status,
    joinedAt: member.joinedAt?.toISOString() ?? null,
    createdAt: member.createdAt.toISOString(),
    updatedAt: member.updatedAt.toISOString(),
    role: toRoleSummary(member.role),
    user: member.user,
  };
}

function toOrganizationRole(role: RoleDetailRecord): OrganizationRole {
  return {
    id: role.id,
    organizationId: role.organizationId,
    key: role.key,
    name: role.name,
    description: role.description,
    isSystem: role.isSystem,
    permissions: permissionKeysFromRole(role),
    memberCount: role._count.memberships,
    createdAt: role.createdAt.toISOString(),
    updatedAt: role.updatedAt.toISOString(),
  };
}

function notFound(resource: string): never {
  throw new ApiError(404, API_ERROR_CODES.NOT_FOUND, `${resource} was not found.`);
}

function forbidden(message: string): never {
  throw new ApiError(403, API_ERROR_CODES.FORBIDDEN, message);
}

function lastOwnerProtected(): never {
  throw new ApiError(
    409,
    API_ERROR_CODES.LAST_OWNER_PROTECTED,
    'The last owner of an organization cannot be removed or demoted.',
  );
}

function systemRoleProtected(): never {
  throw new ApiError(
    409,
    API_ERROR_CODES.SYSTEM_ROLE_PROTECTED,
    'System roles are managed by PeopleCore and cannot be changed or deleted.',
  );
}

function isUniqueConstraintError(error: unknown, field?: string): boolean {
  const target = uniqueConstraintTarget(error);
  if (target === null) {
    return false;
  }

  return field === undefined || target.includes(field);
}

function normalizePermissions(permissions: readonly PermissionKey[]): PermissionKey[] {
  const requested = new Set(permissions);
  return PERMISSION_KEYS.filter((permission) => requested.has(permission));
}

async function countActiveOwners(database: RbacDatabase, organizationId: string): Promise<number> {
  const ownerRole = await database.role.findUnique({
    where: {
      organizationId_key: {
        organizationId,
        key: OWNER_ROLE_KEY,
      },
    },
    select: { id: true },
  });

  if (!ownerRole) {
    return 0;
  }

  return database.membership.count({
    where: {
      organizationId,
      roleId: ownerRole.id,
      status: 'ACTIVE',
    },
  });
}

/**
 * Serialize owner changes with a row lock so two concurrent demotions cannot
 * both observe two owners and leave the organization without one.
 */
async function lockAndCountActiveOwners(
  transaction: Prisma.TransactionClient,
  organizationId: string,
): Promise<number> {
  const ownerRole = await transaction.role.findUnique({
    where: {
      organizationId_key: {
        organizationId,
        key: OWNER_ROLE_KEY,
      },
    },
    select: { id: true },
  });

  if (!ownerRole) {
    return 0;
  }

  await transaction.$queryRaw`
    SELECT "id"
    FROM "memberships"
    WHERE "organizationId" = ${organizationId}::uuid
      AND "roleId" = ${ownerRole.id}::uuid
      AND "status" = 'ACTIVE'::"membership_status"
    FOR UPDATE
  `;

  return transaction.membership.count({
    where: {
      organizationId,
      roleId: ownerRole.id,
      status: 'ACTIVE',
    },
  });
}

function assertRoleAssignable(access: OrganizationAccess, role: RoleWithPermissions): void {
  if (role.key === OWNER_ROLE_KEY && access.roleKey !== OWNER_ROLE_KEY) {
    forbidden('Only an owner can assign the Owner role.');
  }

  assertPermissionSubset(permissionKeysFromRole(role), access.permissions);
}

async function findMember(
  database: RbacDatabase,
  organizationId: string,
  membershipId: string,
): Promise<MemberRecord> {
  const member = await database.membership.findFirst({
    where: {
      id: membershipId,
      organizationId,
    },
    include: memberInclude,
  });

  if (!member) {
    notFound('Member');
  }

  return member;
}

async function findRole(
  database: RbacDatabase,
  organizationId: string,
  roleId: string,
): Promise<RoleDetailRecord> {
  const role = await database.role.findFirst({
    where: {
      id: roleId,
      organizationId,
    },
    include: roleDetailInclude,
  });

  if (!role) {
    notFound('Role');
  }

  return role;
}

export interface OrganizationService {
  getContext: (access: OrganizationAccess) => Promise<OrganizationContextData>;
  updateOrganization: (
    access: OrganizationAccess,
    input: OrganizationUpdateInput,
  ) => Promise<OrganizationDetailData>;
  listMembers: (access: OrganizationAccess) => Promise<OrganizationMemberListData>;
  getMember: (
    access: OrganizationAccess,
    membershipId: string,
  ) => Promise<OrganizationMemberDetailData>;
  assignMemberRole: (
    access: OrganizationAccess,
    membershipId: string,
    input: MembershipRoleUpdateInput,
  ) => Promise<OrganizationMemberDetailData>;
  removeMember: (access: OrganizationAccess, membershipId: string) => Promise<void>;
  listRoles: (access: OrganizationAccess) => Promise<OrganizationRoleListData>;
  getRole: (access: OrganizationAccess, roleId: string) => Promise<OrganizationRoleDetailData>;
  createRole: (
    access: OrganizationAccess,
    input: RoleCreateInput,
  ) => Promise<OrganizationRoleDetailData>;
  updateRole: (
    access: OrganizationAccess,
    roleId: string,
    input: RoleUpdateInput,
  ) => Promise<OrganizationRoleDetailData>;
  deleteRole: (access: OrganizationAccess, roleId: string) => Promise<void>;
}

export interface OrganizationServiceOptions {
  client: PrismaClient;
  now?: () => Date;
}

export function createOrganizationService({
  client,
}: OrganizationServiceOptions): OrganizationService {
  return {
    async getContext(access) {
      const [members, roles, owners] = await Promise.all([
        client.membership.count({
          where: { organizationId: access.organizationId, status: 'ACTIVE' },
        }),
        client.role.count({ where: { organizationId: access.organizationId } }),
        countActiveOwners(client, access.organizationId),
      ]);

      return {
        organization: toSharedOrganization(access.organization),
        membership: {
          id: access.membershipId,
          status: 'ACTIVE',
          roleKey: access.roleKey,
          roleName: access.roleName,
          permissions: orderedPermissions(access.permissions),
        },
        counts: {
          members,
          roles,
          owners,
        },
      };
    },

    async updateOrganization(access, input) {
      const changes: Record<string, { from: string; to: string }> = {};

      if (input.name !== undefined && input.name !== access.organization.name) {
        changes.name = { from: access.organization.name, to: input.name };
      }

      if (input.slug !== undefined && input.slug !== access.organization.slug) {
        changes.slug = { from: access.organization.slug, to: input.slug };
      }

      if (input.timezone !== undefined && input.timezone !== access.organization.timezone) {
        changes.timezone = { from: access.organization.timezone, to: input.timezone };
      }

      if (Object.keys(changes).length === 0) {
        return { organization: toSharedOrganization(access.organization) };
      }

      try {
        const updated = await client.$transaction(async (transaction) => {
          const organization = await transaction.organization.update({
            where: { id: access.organizationId },
            data: {
              ...(input.name === undefined ? {} : { name: input.name }),
              ...(input.slug === undefined ? {} : { slug: input.slug }),
              ...(input.timezone === undefined ? {} : { timezone: input.timezone }),
            },
          });

          await recordAuditEvent(transaction, {
            organizationId: access.organizationId,
            actorUserId: access.userId,
            action: AUDIT_ACTIONS.ORGANIZATION_UPDATED,
            targetType: 'organization',
            targetId: access.organizationId,
            metadata: { changes },
          });

          return organization;
        });

        return { organization: toSharedOrganization(updated) };
      } catch (error) {
        if (isUniqueConstraintError(error, 'slug')) {
          throw new ApiError(
            409,
            API_ERROR_CODES.ORGANIZATION_SLUG_IN_USE,
            'This organization slug is already in use.',
          );
        }

        throw error;
      }
    },

    async listMembers(access) {
      const members = await client.membership.findMany({
        where: { organizationId: access.organizationId },
        include: memberInclude,
        orderBy: { createdAt: 'asc' },
      });

      return { members: members.map(toMember) };
    },

    async getMember(access, membershipId) {
      const member = await findMember(client, access.organizationId, membershipId);
      return { member: toMember(member) };
    },

    async assignMemberRole(access, membershipId, input) {
      const target = await findMember(client, access.organizationId, membershipId);
      const role = await client.role.findFirst({
        where: {
          id: input.roleId,
          organizationId: access.organizationId,
        },
        include: roleWithPermissionsInclude,
      });

      if (!role) {
        notFound('Role');
      }

      if (target.role?.key === OWNER_ROLE_KEY && access.roleKey !== OWNER_ROLE_KEY) {
        forbidden('Only an owner can change another owner’s role.');
      }

      assertRoleAssignable(access, role);

      if (target.roleId === role.id) {
        return { member: toMember(target) };
      }

      const updated = await client.$transaction(async (transaction) => {
        const currentTarget = await findMember(transaction, access.organizationId, membershipId);
        const currentRole = await transaction.role.findFirst({
          where: {
            id: input.roleId,
            organizationId: access.organizationId,
          },
          include: roleWithPermissionsInclude,
        });

        if (!currentRole) {
          notFound('Role');
        }

        assertRoleAssignable(access, currentRole);

        if (currentTarget.role?.key === OWNER_ROLE_KEY && currentRole.key !== OWNER_ROLE_KEY) {
          const owners = await lockAndCountActiveOwners(transaction, access.organizationId);

          if (owners <= 1) {
            lastOwnerProtected();
          }
        }

        const member = await transaction.membership.update({
          where: { id: currentTarget.id },
          data: { roleId: currentRole.id },
          include: memberInclude,
        });

        await recordAuditEvent(transaction, {
          organizationId: access.organizationId,
          actorUserId: access.userId,
          action: AUDIT_ACTIONS.MEMBER_ROLE_CHANGED,
          targetType: 'membership',
          targetId: currentTarget.id,
          metadata: {
            memberEmail: currentTarget.user.email,
            previousRoleKey: currentTarget.role?.key ?? null,
            nextRoleKey: currentRole.key,
          },
        });

        return member;
      });

      return { member: toMember(updated) };
    },

    async removeMember(access, membershipId) {
      const target = await findMember(client, access.organizationId, membershipId);

      if (target.role?.key === OWNER_ROLE_KEY && access.roleKey !== OWNER_ROLE_KEY) {
        forbidden('Only an owner can remove another owner.');
      }

      await client.$transaction(async (transaction) => {
        const currentTarget = await findMember(transaction, access.organizationId, membershipId);

        if (currentTarget.role?.key === OWNER_ROLE_KEY) {
          const owners = await lockAndCountActiveOwners(transaction, access.organizationId);

          if (owners <= 1) {
            lastOwnerProtected();
          }
        }

        await transaction.membership.delete({
          where: { id: currentTarget.id },
        });

        await recordAuditEvent(transaction, {
          organizationId: access.organizationId,
          actorUserId: access.userId,
          action: AUDIT_ACTIONS.MEMBER_REMOVED,
          targetType: 'membership',
          targetId: currentTarget.id,
          metadata: {
            memberEmail: currentTarget.user.email,
            roleKey: currentTarget.role?.key ?? null,
          },
        });
      });
    },

    async listRoles(access) {
      const roles = await client.role.findMany({
        where: { organizationId: access.organizationId },
        include: roleDetailInclude,
        orderBy: [{ isSystem: 'desc' }, { createdAt: 'asc' }],
      });

      return { roles: roles.map(toOrganizationRole) };
    },

    async getRole(access, roleId) {
      const role = await findRole(client, access.organizationId, roleId);
      return { role: toOrganizationRole(role) };
    },

    async createRole(access, input) {
      if (isSystemRoleKey(input.key)) {
        systemRoleProtected();
      }

      const requested = normalizePermissions(input.permissions);
      assertPermissionSubset(requested, access.permissions);

      const permissionIds = await ensurePermissionCatalog(client);
      const requestedIds = requested
        .map((permission) => permissionIds.get(permission))
        .filter((id): id is string => id !== undefined);

      try {
        const role = await client.$transaction(async (transaction) => {
          const created = await transaction.role.create({
            data: {
              organizationId: access.organizationId,
              key: input.key,
              name: input.name,
              description: input.description ?? null,
              isSystem: false,
            },
          });

          if (requestedIds.length > 0) {
            await transaction.rolePermission.createMany({
              data: requestedIds.map((permissionId) => ({
                roleId: created.id,
                permissionId,
              })),
              skipDuplicates: true,
            });
          }

          await recordAuditEvent(transaction, {
            organizationId: access.organizationId,
            actorUserId: access.userId,
            action: AUDIT_ACTIONS.ROLE_CREATED,
            targetType: 'role',
            targetId: created.id,
            metadata: {
              roleKey: created.key,
              name: created.name,
              permissions: requested,
            },
          });

          return transaction.role.findUniqueOrThrow({
            where: { id: created.id },
            include: roleDetailInclude,
          });
        });

        return { role: toOrganizationRole(role) };
      } catch (error) {
        if (isUniqueConstraintError(error, 'key')) {
          throw new ApiError(
            409,
            API_ERROR_CODES.ROLE_KEY_IN_USE,
            'A role with this key already exists in the organization.',
          );
        }

        throw error;
      }
    },

    async updateRole(access, roleId, input) {
      const existing = await findRole(client, access.organizationId, roleId);

      if (existing.isSystem) {
        systemRoleProtected();
      }

      const existingPermissions = permissionKeysFromRole(existing);
      assertPermissionSubset(existingPermissions, access.permissions);

      const requested =
        input.permissions === undefined ? null : normalizePermissions(input.permissions);

      if (requested) {
        assertPermissionSubset(requested, access.permissions);
      }

      const permissionIds = requested ? await ensurePermissionCatalog(client) : null;

      const role = await client.$transaction(async (transaction) => {
        await transaction.role.update({
          where: { id: existing.id },
          data: {
            ...(input.name === undefined ? {} : { name: input.name }),
            ...(input.description === undefined ? {} : { description: input.description }),
          },
        });

        if (requested && permissionIds) {
          const requestedIds = requested
            .map((permission) => permissionIds.get(permission))
            .filter((id): id is string => id !== undefined);

          await transaction.rolePermission.deleteMany({
            where: { roleId: existing.id },
          });

          if (requestedIds.length > 0) {
            await transaction.rolePermission.createMany({
              data: requestedIds.map((permissionId) => ({
                roleId: existing.id,
                permissionId,
              })),
              skipDuplicates: true,
            });
          }
        }

        await recordAuditEvent(transaction, {
          organizationId: access.organizationId,
          actorUserId: access.userId,
          action: AUDIT_ACTIONS.ROLE_UPDATED,
          targetType: 'role',
          targetId: existing.id,
          metadata: {
            roleKey: existing.key,
            ...(input.name === undefined ? {} : { name: input.name }),
            ...(input.description === undefined ? {} : { description: input.description }),
            ...(requested
              ? {
                  previousPermissions: existingPermissions,
                  permissions: requested,
                }
              : {}),
          },
        });

        return transaction.role.findUniqueOrThrow({
          where: { id: existing.id },
          include: roleDetailInclude,
        });
      });

      return { role: toOrganizationRole(role) };
    },

    async deleteRole(access, roleId) {
      const existing = await findRole(client, access.organizationId, roleId);

      if (existing.isSystem) {
        systemRoleProtected();
      }

      if (existing._count.memberships > 0) {
        throw new ApiError(
          409,
          API_ERROR_CODES.ROLE_IN_USE,
          'This role is assigned to one or more members and cannot be deleted.',
        );
      }

      await client.$transaction(async (transaction) => {
        const current = await transaction.role.findFirst({
          where: {
            id: existing.id,
            organizationId: access.organizationId,
          },
          include: { _count: { select: { memberships: true } } },
        });

        if (!current) {
          notFound('Role');
        }

        if (current._count.memberships > 0) {
          throw new ApiError(
            409,
            API_ERROR_CODES.ROLE_IN_USE,
            'This role is assigned to one or more members and cannot be deleted.',
          );
        }

        await transaction.role.delete({ where: { id: current.id } });

        await recordAuditEvent(transaction, {
          organizationId: access.organizationId,
          actorUserId: access.userId,
          action: AUDIT_ACTIONS.ROLE_DELETED,
          targetType: 'role',
          targetId: current.id,
          metadata: {
            roleKey: current.key,
            name: current.name,
          },
        });
      });
    },
  };
}
