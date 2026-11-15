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
