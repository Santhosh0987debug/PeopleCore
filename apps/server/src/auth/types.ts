import type { AuthSessionData, LoginInput, RegisterInput } from '@peoplecore/shared';

export interface RequestMetadata {
  ipAddress: string | null;
  userAgent: string | null;
}

export interface AuthSuccess {
  token: string;
  expiresAt: Date;
  maxAgeMs: number;
  data: AuthSessionData;
}

export interface AuthService {
  register: (input: RegisterInput, metadata: RequestMetadata) => Promise<AuthSuccess>;
  login: (input: LoginInput, metadata: RequestMetadata) => Promise<AuthSuccess>;
  logout: (token: string | null) => Promise<void>;
}

export interface AuthenticatedSession {
  sessionId: string;
  expiresAt: Date;
  remainingMs: number;
  data: AuthSessionData;
  rotatedToken: string | null;
}

export interface SessionService {
  authenticate: (token: string) => Promise<AuthenticatedSession | null>;
  setActiveOrganization: (
    sessionId: string,
    userId: string,
    organizationId: string,
  ) => Promise<AuthSessionData | null>;
}
