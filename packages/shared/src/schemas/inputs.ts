import { z } from 'zod';
import {
  boundedStringSchema,
  emailSchema,
  roleKeySchema,
  slugSchema,
  timeZoneSchema,
  uuidSchema,
} from './common.js';
import { permissionKeySchema } from './permissions.js';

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
  permissions: z.array(permissionKeySchema).max(100).default([]),
});

export type RoleCreateInput = z.infer<typeof roleCreateInputSchema>;

export const roleUpdateInputSchema = z
  .object({
    name: boundedStringSchema(120, 2).optional(),
    description: boundedStringSchema(500).nullable().optional(),
    permissions: z.array(permissionKeySchema).max(100).optional(),
  })
  .superRefine((value, context) => {
    if (
      value.name === undefined &&
      value.description === undefined &&
      value.permissions === undefined
    ) {
      context.addIssue({
        code: 'custom',
        message: 'Provide at least one field to update.',
      });
    }
  });

export type RoleUpdateInput = z.infer<typeof roleUpdateInputSchema>;

export const membershipCreateInputSchema = z.object({
  userId: uuidSchema,
  roleId: uuidSchema.nullable().optional(),
});

export type MembershipCreateInput = z.infer<typeof membershipCreateInputSchema>;

export const membershipRoleUpdateInputSchema = z.object({
  roleId: uuidSchema,
});

export type MembershipRoleUpdateInput = z.infer<typeof membershipRoleUpdateInputSchema>;

export const organizationUpdateInputSchema = z
  .object({
    name: boundedStringSchema(160, 2).optional(),
    slug: slugSchema.optional(),
    timezone: timeZoneSchema.optional(),
  })
  .superRefine((value, context) => {
    if (value.name === undefined && value.slug === undefined && value.timezone === undefined) {
      context.addIssue({
        code: 'custom',
        message: 'Provide at least one field to update.',
      });
    }
  });

export type OrganizationUpdateInput = z.infer<typeof organizationUpdateInputSchema>;

export const organizationSwitchInputSchema = z.object({
  organizationId: uuidSchema,
});

export type OrganizationSwitchInput = z.infer<typeof organizationSwitchInputSchema>;

/**
 * Authentication credentials. Passwords are only validated on registration and
 * login; they are never persisted in plaintext or returned by the API.
 */
export const passwordSchema = z
  .string()
  .min(12, { error: 'Use at least 12 characters.' })
  .max(200, { error: 'Use 200 characters or fewer.' });

export const registerInputSchema = z
  .object({
    firstName: boundedStringSchema(100),
    lastName: boundedStringSchema(100),
    email: emailSchema,
    organizationName: boundedStringSchema(160, 2),
    organizationSlug: slugSchema,
    password: passwordSchema,
    confirmPassword: z.string().max(200, { error: 'Use 200 characters or fewer.' }),
  })
  .superRefine((value, context) => {
    if (value.password !== value.confirmPassword) {
      context.addIssue({
        code: 'custom',
        path: ['confirmPassword'],
        message: 'Passwords do not match.',
      });
    }
  });

export type RegisterInput = z.infer<typeof registerInputSchema>;

export const loginInputSchema = z.object({
  email: emailSchema,
  password: z
    .string()
    .min(1, { error: 'Enter your password.' })
    .max(200, { error: 'Use 200 characters or fewer.' }),
});

export type LoginInput = z.infer<typeof loginInputSchema>;
