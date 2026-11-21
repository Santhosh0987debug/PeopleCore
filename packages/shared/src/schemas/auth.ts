import { z } from 'zod';
import {
  emailSchema,
  isoDateTimeSchema,
  roleKeySchema,
  slugSchema,
  timeZoneSchema,
  uuidSchema,
} from './common.js';
import { membershipStatusSchema } from './entities.js';
import { permissionKeySchema } from './permissions.js';

/**
 * Safe, client-facing projections of authenticated data. These schemas never
 * include password hashes, session token hashes, or raw session tokens.
 */
export const authUserSchema = z.object({
  id: uuidSchema,
  email: emailSchema,
  firstName: z.string().min(1).max(100),
  lastName: z.string().min(1).max(100),
  createdAt: isoDateTimeSchema,
});

export type AuthUser = z.infer<typeof authUserSchema>;

export const authOrganizationSummarySchema = z.object({
  id: uuidSchema,
  name: z.string().min(1).max(160),
  slug: slugSchema,
  timezone: timeZoneSchema,
});

export type AuthOrganizationSummary = z.infer<typeof authOrganizationSummarySchema>;

export const authRoleSummarySchema = z.object({
  id: uuidSchema,
  key: roleKeySchema,
  name: z.string().min(1).max(120),
  /**
   * Permissions granted by the role, included so the interface can tailor
   * navigation and actions without an extra round trip. The API independently
   * enforces every permission.
   */
  permissions: z.array(permissionKeySchema).default([]),
});

export type AuthRoleSummary = z.infer<typeof authRoleSummarySchema>;

export const authMembershipSchema = z.object({
  id: uuidSchema,
  status: membershipStatusSchema,
  joinedAt: isoDateTimeSchema.nullable(),
  role: authRoleSummarySchema.nullable(),
  organization: authOrganizationSummarySchema,
});

export type AuthMembership = z.infer<typeof authMembershipSchema>;

export const authSessionDataSchema = z.object({
  user: authUserSchema,
  memberships: z.array(authMembershipSchema),
  activeOrganizationId: uuidSchema.nullable(),
});

export type AuthSessionData = z.infer<typeof authSessionDataSchema>;

export const logoutDataSchema = z.object({
  signedOut: z.literal(true),
});

export type LogoutData = z.infer<typeof logoutDataSchema>;
