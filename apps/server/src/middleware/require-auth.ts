import { API_ERROR_CODES, type AuthSessionData } from '@peoplecore/shared';
import type { RequestHandler } from 'express';
import { clearSessionCookie, readSessionToken, setSessionCookie } from '../auth/tokens.js';
import type { SessionService } from '../auth/types.js';
import { sendFailure } from '../http/respond.js';

declare module 'express-serve-static-core' {
  interface Request {
    auth?: {
      sessionId: string;
      expiresAt: Date;
      data: AuthSessionData;
    };
  }
}

export interface RequireAuthOptions {
  sessionService: SessionService;
  secureCookies: boolean;
}

export function createRequireAuth({
  sessionService,
  secureCookies,
}: RequireAuthOptions): RequestHandler {
  return async (request, response, next) => {
    const token = readSessionToken(request.headers.cookie);

    if (!token) {
      sendFailure(
        request,
        response,
        {
          code: API_ERROR_CODES.UNAUTHENTICATED,
          message: 'Authentication is required to access this resource.',
        },
        401,
      );
      return;
    }

    const session = await sessionService.authenticate(token);

    if (!session) {
      clearSessionCookie(response, { secure: secureCookies });
      sendFailure(
        request,
        response,
        {
          code: API_ERROR_CODES.UNAUTHENTICATED,
          message: 'Authentication is required to access this resource.',
        },
        401,
      );
      return;
    }

    if (session.rotatedToken) {
      setSessionCookie(response, session.rotatedToken, {
        secure: secureCookies,
        maxAgeMs: session.remainingMs,
      });
    }

    request.auth = {
      sessionId: session.sessionId,
      expiresAt: session.expiresAt,
      data: session.data,
    };

    next();
  };
}
