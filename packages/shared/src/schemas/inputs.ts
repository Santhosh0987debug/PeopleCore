import { z } from 'zod';
import {
  boundedStringSchema,
  emailSchema,
  roleKeySchema,
  slugSchema,
  uuidSchema,
} from './common.js';

export const organizationCreateInputSchema = z.object({
  name: boundedStringSchema(160, 2),
  slug: slugSchema,
});

export type OrganizationCreateInput = z.infer<typeof organizationCreateInputSchema>;

export const userCreateInputSchema = z.object({
  email: emailSchema,
  firstName: boundedStringSchema(100),
  lastName: boundedStringSchema(100),
});

export type UserCreateInput = z.infer<typeof userCreateInputSchema>;

export const roleCreateInputSchema = z.object({
  key: roleKeySchema,
  name: boundedStringSchema(120, 2),
  description: boundedStringSchema(500).optional(),
});

export type RoleCreateInput = z.infer<typeof roleCreateInputSchema>;

export const membershipCreateInputSchema = z.object({
  userId: uuidSchema,
  roleId: uuidSchema.nullable().optional(),
});

export type MembershipCreateInput = z.infer<typeof membershipCreateInputSchema>;
