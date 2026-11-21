import { describe, expect, it } from 'vitest';
import {
  authSessionDataSchema,
  loginInputSchema,
  registerInputSchema,
  validateInput,
} from './index.js';

const validRegistration = {
  firstName: ' Ada ',
  lastName: 'Lovelace',
  email: ' ADA@Example.COM ',
  organizationName: ' Northwind People ',
  organizationSlug: ' Northwind-People ',
  password: 'correct horse battery staple',
  confirmPassword: 'correct horse battery staple',
};

describe('authentication inputs', () => {
  it('normalizes registration fields', () => {
    const parsed = registerInputSchema.parse(validRegistration);

    expect(parsed).toMatchObject({
      firstName: 'Ada',
      email: 'ada@example.com',
      organizationName: 'Northwind People',
      organizationSlug: 'northwind-people',
    });
  });

  it('requires a matching password confirmation', () => {
    const result = validateInput(registerInputSchema, {
      ...validRegistration,
      confirmPassword: 'a different long password',
    });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.issues.map((issue) => issue.path.join('.'))).toContain('confirmPassword');
    }
  });

  it('enforces a minimum password length', () => {
    const result = registerInputSchema.safeParse({
      ...validRegistration,
      password: 'short',
      confirmPassword: 'short',
    });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.some((issue) => issue.path.includes('password'))).toBe(true);
    }
  });

  it('normalizes login email addresses', () => {
    const parsed = loginInputSchema.parse({
      email: ' PERSON@Example.com ',
      password: 'anything',
    });

    expect(parsed.email).toBe('person@example.com');
  });
});

describe('authentication response contracts', () => {
  it('parses a safe session payload', () => {
    const timestamp = new Date().toISOString();
    const organizationId = '4f54e4d1-8f7a-4e2e-9b39-6edb1f68b7e5';
    const userId = 'f38c95bc-30de-45da-a8a9-9f228a4afce7';

    const parsed = authSessionDataSchema.parse({
      user: {
        id: userId,
        email: 'ada@example.com',
        firstName: 'Ada',
        lastName: 'Lovelace',
        createdAt: timestamp,
      },
      memberships: [
        {
          id: '92f6db82-50ac-4d87-b1f0-2a7a56e7f14f',
          status: 'ACTIVE',
          joinedAt: timestamp,
          role: {
            id: '9a9bd9e4-3d4f-4f3e-90e1-7a4f9bb3b67a',
            key: 'owner',
            name: 'Owner',
          },
          organization: {
            id: organizationId,
            name: 'Northwind People',
            slug: 'northwind-people',
            timezone: 'UTC',
          },
        },
      ],
      activeOrganizationId: organizationId,
    });

    expect(parsed.user.id).toBe(userId);
    expect(parsed.memberships[0]?.role?.key).toBe('owner');
    expect(parsed.activeOrganizationId).toBe(organizationId);
  });

  it('rejects a session payload with an invalid membership status', () => {
    const result = authSessionDataSchema.safeParse({
      user: {
        id: 'f38c95bc-30de-45da-a8a9-9f228a4afce7',
        email: 'ada@example.com',
        firstName: 'Ada',
        lastName: 'Lovelace',
        createdAt: new Date().toISOString(),
      },
      memberships: [
        {
          id: '92f6db82-50ac-4d87-b1f0-2a7a56e7f14f',
          status: 'UNKNOWN',
          joinedAt: null,
          role: null,
          organization: {
            id: '4f54e4d1-8f7a-4e2e-9b39-6edb1f68b7e5',
            name: 'Northwind People',
            slug: 'northwind-people',
            timezone: 'UTC',
          },
        },
      ],
      activeOrganizationId: null,
    });

    expect(result.success).toBe(false);
  });
});
