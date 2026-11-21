import { z } from 'zod';
import {
  emailSchema,
  isoDateTimeSchema,
  roleKeySchema,
  slugSchema,
  timeZoneSchema,
  uuidSchema,
} from './common.js';

export const membershipStatusSchema = z.enum(['INVITED', 'ACTIVE', 'SUSPENDED']);

export type MembershipStatus = z.infer<typeof membershipStatusSchema>;

/**
 * An organization is the tenant boundary. Every organization-owned record carries
 * an organizationId once persistence is introduced in the application layer.
 */
export const organizationSchema = z.object({
  id: uuidSchema,
  name: z.string().min(1).max(160),
  slug: slugSchema,
  /** IANA zone used to derive attendance dates and display local times. */
  timezone: timeZoneSchema,
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
});

export type Organization = z.infer<typeof organizationSchema>;

/**
 * A user is a global identity. Access to an organization is granted through a
 * membership, which allows one identity to belong to multiple organizations.
 */
export const userSchema = z.object({
  id: uuidSchema,
  email: emailSchema,
  firstName: z.string().min(1).max(100),
  lastName: z.string().min(1).max(100),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
});

export type User = z.infer<typeof userSchema>;

export const roleSchema = z.object({
  id: uuidSchema,
  organizationId: uuidSchema,
  key: roleKeySchema,
  name: z.string().min(1).max(120),
  description: z.string().max(500).nullable(),
  isSystem: z.boolean(),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
});

export type Role = z.infer<typeof roleSchema>;

export const membershipSchema = z.object({
  id: uuidSchema,
  organizationId: uuidSchema,
  userId: uuidSchema,
  roleId: uuidSchema.nullable(),
  status: membershipStatusSchema,
  joinedAt: isoDateTimeSchema.nullable(),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
});

export type Membership = z.infer<typeof membershipSchema>;
