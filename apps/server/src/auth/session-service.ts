import type { AuthMembership, AuthSessionData } from '@peoplecore/shared';
import type { Prisma, PrismaClient } from '../generated/prisma/client.js';
import { permissionKeysFromRole } from '../rbac/authorization.js';
import { generateSessionToken, hashSessionToken } from './tokens.js';
import type { AuthenticatedSession, RequestMetadata, SessionService } from './types.js';

export type AuthDatabase = PrismaClient | Prisma.TransactionClient;

/** Only active memberships are exposed by authentication responses. */
export function authUserInclude() {
  return {
    memberships: {
      where: { status: 'ACTIVE' as const },
      include: {
        organization: true,
        role: {
          include: {
            permissions: {
              include: { permission: true },
            },
          },
        },
      },
      orderBy: { createdAt: 'asc' as const },
    },
  } as const;
}

export type AuthUserRecord = Prisma.UserGetPayload<{
  include: ReturnType<typeof authUserInclude>;
}>;

const TOUCH_INTERVAL_MS = 60_000;

/**
 * Choose a tenant context for the session. A requested organization is honored
 * only when it matches an active membership; otherwise the first active
 * membership becomes the fallback.
 */
function resolveActiveOrganizationId(
  memberships: AuthMembership[],
  requestedOrganizationId: string | null | undefined,
): string | null {
  if (
    requestedOrganizationId &&
    memberships.some((membership) => membership.organization.id === requestedOrganizationId)
  ) {
    return requestedOrganizationId;
  }

  return memberships[0]?.organization.id ?? null;
}

export function toAuthSessionData(
  user: AuthUserRecord,
  requestedOrganizationId?: string | null,
): AuthSessionData {
  const memberships: AuthMembership[] = user.memberships.map((membership) => ({
    id: membership.id,
    status: membership.status,
    joinedAt: membership.joinedAt?.toISOString() ?? null,
    role: membership.role
      ? {
          id: membership.role.id,
          key: membership.role.key,
          name: membership.role.name,
          permissions: permissionKeysFromRole(membership.role),
        }
      : null,
    organization: {
      id: membership.organization.id,
      name: membership.organization.name,
      slug: membership.organization.slug,
      timezone: membership.organization.timezone,
    },
  }));

  return {
    user: {
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      createdAt: user.createdAt.toISOString(),
    },
    memberships,
    activeOrganizationId: resolveActiveOrganizationId(memberships, requestedOrganizationId),
  };
}

export interface CreateSessionRecordOptions {
  userId: string;
  tokenHash: string;
  activeOrganizationId?: string | null;
  expiresAt: Date;
  metadata: RequestMetadata;
  now: Date;
}

export async function createSessionRecord(
  database: AuthDatabase,
  {
    userId,
    tokenHash,
    activeOrganizationId = null,
    expiresAt,
    metadata,
    now,
  }: CreateSessionRecordOptions,
): Promise<void> {
  await database.session.create({
    data: {
      userId,
      tokenHash,
      activeOrganizationId,
      expiresAt,
      lastUsedAt: now,
      rotatedAt: now,
      ipAddress: metadata.ipAddress,
      userAgent: metadata.userAgent,
    },
  });
}

export interface SessionServiceOptions {
  client: PrismaClient;
  sessionRotationMs: number;
  now?: () => Date;
}

export function createSessionService({
  client,
  sessionRotationMs,
  now = () => new Date(),
}: SessionServiceOptions): SessionService {
  return {
    async authenticate(token: string): Promise<AuthenticatedSession | null> {
      const tokenHash = hashSessionToken(token);
      const session = await client.session.findUnique({
        where: { tokenHash },
        include: {
          user: { include: authUserInclude() },
        },
      });

      const currentTime = now();

      if (
        !session ||
        session.revokedAt !== null ||
        session.expiresAt.getTime() <= currentTime.getTime()
      ) {
        return null;
      }

      const remainingMs = session.expiresAt.getTime() - currentTime.getTime();
      const rotationDue =
        sessionRotationMs === 0 ||
        currentTime.getTime() - session.rotatedAt.getTime() >= sessionRotationMs;

      let rotatedToken: string | null = null;

      if (rotationDue) {
        const candidateToken = generateSessionToken();
        const candidateHash = hashSessionToken(candidateToken);

        // Compare-and-swap avoids handing out competing cookies when two
        // requests authenticate with the same token at the same moment.
        const result = await client.session.updateMany({
          where: {
            id: session.id,
            tokenHash,
            revokedAt: null,
          },
          data: {
            tokenHash: candidateHash,
            rotatedAt: currentTime,
            lastUsedAt: currentTime,
          },
        });

        if (result.count === 1) {
          rotatedToken = candidateToken;
        }
      } else if (currentTime.getTime() - session.lastUsedAt.getTime() >= TOUCH_INTERVAL_MS) {
        await client.session.updateMany({
          where: { id: session.id, revokedAt: null },
          data: { lastUsedAt: currentTime },
        });
      }

      const data = toAuthSessionData(session.user, session.activeOrganizationId);

      // Repair a stale tenant context when a membership was removed or
      // suspended since the session selected it.
      if (data.activeOrganizationId !== session.activeOrganizationId) {
        await client.session.updateMany({
          where: { id: session.id, revokedAt: null },
          data: { activeOrganizationId: data.activeOrganizationId },
        });
      }

      return {
        sessionId: session.id,
        expiresAt: session.expiresAt,
        remainingMs,
        data,
        rotatedToken,
      };
    },

    async setActiveOrganization(
      sessionId: string,
      userId: string,
      organizationId: string,
    ): Promise<AuthSessionData | null> {
      const membership = await client.membership.findUnique({
        where: {
          organizationId_userId: {
            organizationId,
            userId,
          },
        },
        select: {
          status: true,
        },
      });

      if (!membership || membership.status !== 'ACTIVE') {
        return null;
      }

      const updated = await client.session.updateMany({
        where: {
          id: sessionId,
          userId,
          revokedAt: null,
        },
        data: {
          activeOrganizationId: organizationId,
          lastUsedAt: now(),
        },
      });

      if (updated.count !== 1) {
        return null;
      }

      const user = await client.user.findUnique({
        where: { id: userId },
        include: authUserInclude(),
      });

      if (!user) {
        return null;
      }

      return toAuthSessionData(user, organizationId);
    },
  };
}
