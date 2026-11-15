import { z } from 'zod';
import { authRoleSummarySchema } from './auth.js';
import { isoDateTimeSchema, roleKeySchema, uuidSchema } from './common.js';
import { membershipStatusSchema, organizationSchema } from './entities.js';
import { permissionKeySchema } from './permissions.js';

/**
 * Safe organization-management projections. None of these schemas include
 * credentials, session material, or other secrets.
 */
export const organizationMemberSchema = z.object({
  id: uuidSchema,
  status: membershipStatusSchema,
  joinedAt: isoDateTimeSchema.nullable(),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
  role: authRoleSummarySchema.nullable(),
  user: z.object({
    id: uuidSchema,
    email: z.string().min(1).max(320),
    firstName: z.string().min(1).max(100),
    lastName: z.string().min(1).max(100),
  }),
});

export type OrganizationMember = z.infer<typeof organizationMemberSchema>;

export const organizationMemberListDataSchema = z.object({
  members: z.array(organizationMemberSchema),
});

export type OrganizationMemberListData = z.infer<typeof organizationMemberListDataSchema>;

export const organizationMemberDetailDataSchema = z.object({
  member: organizationMemberSchema,
});

export type OrganizationMemberDetailData = z.infer<typeof organizationMemberDetailDataSchema>;

export const organizationRoleSchema = z.object({
  id: uuidSchema,
  organizationId: uuidSchema,
  key: roleKeySchema,
  name: z.string().min(1).max(120),
  description: z.string().max(500).nullable(),
  isSystem: z.boolean(),
  permissions: z.array(permissionKeySchema),
  memberCount: z.number().int().nonnegative(),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
});

export type OrganizationRole = z.infer<typeof organizationRoleSchema>;

export const organizationRoleListDataSchema = z.object({
  roles: z.array(organizationRoleSchema),
});

export type OrganizationRoleListData = z.infer<typeof organizationRoleListDataSchema>;

export const organizationRoleDetailDataSchema = z.object({
  role: organizationRoleSchema,
});

export type OrganizationRoleDetailData = z.infer<typeof organizationRoleDetailDataSchema>;

export const organizationContextDataSchema = z.object({
  organization: organizationSchema,
  membership: z.object({
    id: uuidSchema,
    status: membershipStatusSchema,
    roleKey: roleKeySchema.nullable(),
    roleName: z.string().min(1).max(120).nullable(),
    permissions: z.array(permissionKeySchema),
  }),
  counts: z.object({
    members: z.number().int().nonnegative(),
    roles: z.number().int().nonnegative(),
    owners: z.number().int().nonnegative(),
  }),
});

export type OrganizationContextData = z.infer<typeof organizationContextDataSchema>;

export const organizationDetailDataSchema = z.object({
  organization: organizationSchema,
});

export type OrganizationDetailData = z.infer<typeof organizationDetailDataSchema>;

export const membershipRemovalDataSchema = z.object({
  removed: z.literal(true),
  membershipId: uuidSchema,
});

export type MembershipRemovalData = z.infer<typeof membershipRemovalDataSchema>;

export const roleRemovalDataSchema = z.object({
  deleted: z.literal(true),
  roleId: uuidSchema,
});

export type RoleRemovalData = z.infer<typeof roleRemovalDataSchema>;
