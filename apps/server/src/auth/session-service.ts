import type { AuthMembership, AuthSessionData } from '@peoplecore/shared';
import type { Prisma, PrismaClient } from '../generated/prisma/client.js';
import { generateSessionToken, hashSessionToken } from './tokens.js';
import type { AuthenticatedSession, RequestMetadata, SessionService } from './types.js';

export type AuthDatabase = PrismaClient | Prisma.TransactionClient;

/** Only active memberships are exposed by authentication responses. */
export function authUserInclude() {
  return {
    memberships: {
      where: { status: 'ACTIVE' as const },
      include: { organization: true, role: true },
      orderBy: { createdAt: 'asc' as const },
    },
  } as const;
}

export type AuthUserRecord = Prisma.UserGetPayload<{
  include: ReturnType<typeof authUserInclude>;
}>;

const TOUCH_INTERVAL_MS = 60_000;

export function toAuthSessionData(user: AuthUserRecord): AuthSessionData {
  const memberships: AuthMembership[] = user.memberships.map((membership) => ({
    id: membership.id,
    status: membership.status,
    joinedAt: membership.joinedAt?.toISOString() ?? null,
    role: membership.role
      ? {
          id: membership.role.id,
          key: membership.role.key,
          name: membership.role.name,
        }
      : null,
    organization: {
      id: membership.organization.id,
      name: membership.organization.name,
      slug: membership.organization.slug,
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
    activeOrganizationId: memberships[0]?.organization.id ?? null,
  };
}

export interface CreateSessionRecordOptions {
  userId: string;
  tokenHash: string;
  expiresAt: Date;
  metadata: RequestMetadata;
  now: Date;
}

export async function createSessionRecord(
  database: AuthDatabase,
  { userId, tokenHash, expiresAt, metadata, now }: CreateSessionRecordOptions,
): Promise<void> {
  await database.session.create({
    data: {
      userId,
      tokenHash,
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

      return {
        sessionId: session.id,
        expiresAt: session.expiresAt,
        remainingMs,
        data: toAuthSessionData(session.user),
        rotatedToken,
      };
    },
  };
}
