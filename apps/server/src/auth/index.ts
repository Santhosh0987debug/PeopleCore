import type { PrismaClient } from '../generated/prisma/client.js';
import { createAuthService } from './auth-service.js';
import { createArgon2PasswordHasher, type PasswordHasher } from './password.js';
import { createSessionService } from './session-service.js';
import type { AuthService, SessionService } from './types.js';

export interface AuthModuleOptions {
  client: PrismaClient;
  sessionTtlMs: number;
  sessionRotationMs: number;
  passwordHasher?: PasswordHasher;
  now?: () => Date;
}

export interface AuthModule {
  authService: AuthService;
  sessionService: SessionService;
}

export function createAuthModule({
  client,
  sessionTtlMs,
  sessionRotationMs,
  passwordHasher = createArgon2PasswordHasher(),
  now = () => new Date(),
}: AuthModuleOptions): AuthModule {
  return {
    authService: createAuthService({
      client,
      passwordHasher,
      sessionTtlMs,
      now,
    }),
    sessionService: createSessionService({
      client,
      sessionRotationMs,
      now,
    }),
  };
}
