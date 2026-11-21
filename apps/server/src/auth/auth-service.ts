import {
  API_ERROR_CODES,
  OWNER_ROLE_KEY,
  PERMISSION_KEYS,
  type AuthSessionData,
  type LoginInput,
  type PermissionKey,
  type RegisterInput,
} from '@peoplecore/shared';
import type { PrismaClient } from '../generated/prisma/client.js';
import { ApiError } from '../http/api-error.js';
import { uniqueConstraintTarget } from '../lib/prisma-errors.js';
import { seedDefaultRolesForOrganization, ensurePermissionCatalog } from '../rbac/seed.js';
import type { PasswordHasher } from './password.js';
import { verifyDummyPassword } from './password.js';
import {
  authUserInclude,
  createSessionRecord,
  toAuthSessionData,
  type AuthUserRecord,
} from './session-service.js';
import { generateSessionToken, hashSessionToken } from './tokens.js';
import type { AuthService, AuthSuccess, RequestMetadata } from './types.js';

const INVALID_CREDENTIALS_MESSAGE = 'Invalid email or password.';

function invalidCredentials(): never {
  throw new ApiError(401, API_ERROR_CODES.INVALID_CREDENTIALS, INVALID_CREDENTIALS_MESSAGE);
}

function throwIfRegistrationConflict(error: unknown): void {
  const target = uniqueConstraintTarget(error);
  if (target === null) {
    return;
  }

  if (target.includes('email')) {
    throw new ApiError(
      409,
      API_ERROR_CODES.EMAIL_IN_USE,
      'An account with this email address already exists.',
    );
  }

  if (target.includes('slug')) {
    throw new ApiError(
      409,
      API_ERROR_CODES.ORGANIZATION_SLUG_IN_USE,
      'This organization slug is already in use.',
    );
  }

  throw error;
}

function buildRegistrationData(
  user: { id: string; email: string; firstName: string; lastName: string; createdAt: Date },
  organization: { id: string; name: string; slug: string; timezone: string },
  role: { id: string; key: string; name: string; permissions: readonly PermissionKey[] },
  membership: { id: string; status: 'ACTIVE'; joinedAt: Date },
): AuthSessionData {
  return {
    user: {
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      createdAt: user.createdAt.toISOString(),
    },
    memberships: [
      {
        id: membership.id,
        status: membership.status,
        joinedAt: membership.joinedAt.toISOString(),
        role: {
          id: role.id,
          key: role.key,
          name: role.name,
          permissions: [...role.permissions],
        },
        organization: {
          id: organization.id,
          name: organization.name,
          slug: organization.slug,
          timezone: organization.timezone,
        },
      },
    ],
    activeOrganizationId: organization.id,
  };
}

export interface AuthServiceOptions {
  client: PrismaClient;
  passwordHasher: PasswordHasher;
  sessionTtlMs: number;
  now?: () => Date;
}

export function createAuthService({
  client,
  passwordHasher,
  sessionTtlMs,
  now = () => new Date(),
}: AuthServiceOptions): AuthService {
  return {
    async register(input: RegisterInput, metadata: RequestMetadata): Promise<AuthSuccess> {
      const [existingUser, existingOrganization] = await Promise.all([
        client.user.findUnique({ where: { email: input.email }, select: { id: true } }),
        client.organization.findUnique({
          where: { slug: input.organizationSlug },
          select: { id: true },
        }),
      ]);

      if (existingUser) {
        throw new ApiError(
          409,
          API_ERROR_CODES.EMAIL_IN_USE,
          'An account with this email address already exists.',
        );
      }

      if (existingOrganization) {
        throw new ApiError(
          409,
          API_ERROR_CODES.ORGANIZATION_SLUG_IN_USE,
          'This organization slug is already in use.',
        );
      }

      // Hashing is deliberately outside the transaction so the connection is
      // not held during the expensive key derivation. The permission catalog
      // is also ensured outside the registration transaction.
      const passwordHash = await passwordHasher.hash(input.password);
      const permissionIds = await ensurePermissionCatalog(client);
      const token = generateSessionToken();
      const tokenHash = hashSessionToken(token);
      const currentTime = now();
      const expiresAt = new Date(currentTime.getTime() + sessionTtlMs);

      try {
        const created = await client.$transaction(async (transaction) => {
          const user = await transaction.user.create({
            data: {
              email: input.email,
              firstName: input.firstName,
              lastName: input.lastName,
              passwordHash,
            },
            select: {
              id: true,
              email: true,
              firstName: true,
              lastName: true,
              createdAt: true,
            },
          });

          const organization = await transaction.organization.create({
            data: {
              name: input.organizationName,
              slug: input.organizationSlug,
            },
            select: {
              id: true,
              name: true,
              slug: true,
              timezone: true,
            },
          });

          const roles = await seedDefaultRolesForOrganization(
            transaction,
            organization.id,
            permissionIds,
          );
          const role = roles.find((entry) => entry.key === OWNER_ROLE_KEY);

          if (!role) {
            throw new Error('The default Owner role was not created.');
          }

          const membership = await transaction.membership.create({
            data: {
              organizationId: organization.id,
              userId: user.id,
              roleId: role.id,
              status: 'ACTIVE',
              joinedAt: currentTime,
            },
            select: {
              id: true,
              status: true,
              joinedAt: true,
            },
          });

          await createSessionRecord(transaction, {
            userId: user.id,
            tokenHash,
            activeOrganizationId: organization.id,
            expiresAt,
            metadata,
            now: currentTime,
          });

          return { user, organization, role, membership };
        });

        return {
          token,
          expiresAt,
          maxAgeMs: sessionTtlMs,
          data: buildRegistrationData(
            created.user,
            created.organization,
            {
              ...created.role,
              permissions: PERMISSION_KEYS,
            },
            {
              id: created.membership.id,
              status: 'ACTIVE',
              joinedAt: created.membership.joinedAt ?? currentTime,
            },
          ),
        };
      } catch (error) {
        throwIfRegistrationConflict(error);
        throw error;
      }
    },

    async login(input: LoginInput, metadata: RequestMetadata): Promise<AuthSuccess> {
      const user: AuthUserRecord | null = await client.user.findUnique({
        where: { email: input.email },
        include: authUserInclude(),
      });

      if (!user) {
        await verifyDummyPassword(passwordHasher, input.password);
        invalidCredentials();
      }

      const passwordValid = await passwordHasher.verify(user.passwordHash, input.password);
      if (!passwordValid) {
        invalidCredentials();
      }

      const currentTime = now();
      const token = generateSessionToken();
      const tokenHash = hashSessionToken(token);
      const expiresAt = new Date(currentTime.getTime() + sessionTtlMs);
      const activeOrganizationId = user.memberships[0]?.organization.id ?? null;

      // Opportunistic cleanup keeps expired rows from accumulating. Revoked
      // and live sessions are untouched.
      await client.session.deleteMany({
        where: {
          userId: user.id,
          expiresAt: { lt: currentTime },
        },
      });

      await createSessionRecord(client, {
        userId: user.id,
        tokenHash,
        activeOrganizationId,
        expiresAt,
        metadata,
        now: currentTime,
      });

      return {
        token,
        expiresAt,
        maxAgeMs: sessionTtlMs,
        data: toAuthSessionData(user, activeOrganizationId),
      };
    },

    async logout(token: string | null): Promise<void> {
      if (!token) {
        return;
      }

      await client.session.updateMany({
        where: {
          tokenHash: hashSessionToken(token),
          revokedAt: null,
        },
        data: {
          revokedAt: now(),
        },
      });
    },
  };
}
