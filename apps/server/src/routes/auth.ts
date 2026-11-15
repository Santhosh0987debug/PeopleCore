import {
  API_ERROR_CODES,
  loginInputSchema,
  organizationSwitchInputSchema,
  registerInputSchema,
  type LogoutData,
} from '@peoplecore/shared';
import { Router, type Request } from 'express';
import {
  clearSessionCookie,
  readSessionToken,
  requestIpAddress,
  setSessionCookie,
  truncateUserAgent,
} from '../auth/tokens.js';
import type { AuthService, RequestMetadata, SessionService } from '../auth/types.js';
import { ApiError } from '../http/api-error.js';
import { sendFailure, sendSuccess } from '../http/respond.js';
import {
  createLoginRateLimiter,
  type LoginRateLimitOptions,
} from '../middleware/login-rate-limit.js';
import { createRequireAuth } from '../middleware/require-auth.js';

export interface AuthRouterOptions {
  authService: AuthService;
  sessionService: SessionService;
  secureCookies: boolean;
  loginRateLimit: LoginRateLimitOptions;
}

function requestMetadata(request: Request): RequestMetadata {
  return {
    ipAddress: requestIpAddress(request),
    userAgent: truncateUserAgent(request.get('user-agent')),
  };
}

export function createAuthRouter(options: AuthRouterOptions): Router {
  const router = Router();
  const requireAuth = createRequireAuth({
    sessionService: options.sessionService,
    secureCookies: options.secureCookies,
  });
  const loginRateLimiter = createLoginRateLimiter(options.loginRateLimit);

  router.post('/register', async (request, response) => {
    const input = registerInputSchema.parse(request.body);
    const result = await options.authService.register(input, requestMetadata(request));

    setSessionCookie(response, result.token, {
      secure: options.secureCookies,
      maxAgeMs: result.maxAgeMs,
    });

    sendSuccess(request, response, result.data, 201);
  });

  router.post('/login', loginRateLimiter, async (request, response) => {
    const input = loginInputSchema.parse(request.body);
    const result = await options.authService.login(input, requestMetadata(request));

    setSessionCookie(response, result.token, {
      secure: options.secureCookies,
      maxAgeMs: result.maxAgeMs,
    });

    sendSuccess(request, response, result.data);
  });

  router.post('/logout', async (request, response) => {
    const token = readSessionToken(request.headers.cookie);

    try {
      await options.authService.logout(token);
    } finally {
      clearSessionCookie(response, { secure: options.secureCookies });
    }

    const data: LogoutData = { signedOut: true };
    sendSuccess(request, response, data);
  });

  router.get('/me', requireAuth, (request, response) => {
    if (!request.auth) {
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

    sendSuccess(request, response, request.auth.data);
  });

  /**
   * Switch the active organization for the current session. Membership is
   * verified server-side; an organization the caller does not belong to is
   * indistinguishable from one that does not exist.
   */
  router.post('/organization', requireAuth, async (request, response) => {
    if (!request.auth) {
      throw new ApiError(
        401,
        API_ERROR_CODES.UNAUTHENTICATED,
        'Authentication is required to access this resource.',
      );
    }

    const input = organizationSwitchInputSchema.parse(request.body);
    const data = await options.sessionService.setActiveOrganization(
      request.auth.sessionId,
      request.auth.data.user.id,
      input.organizationId,
    );

    if (!data) {
      throw new ApiError(404, API_ERROR_CODES.NOT_FOUND, 'Organization was not found.');
    }

    sendSuccess(request, response, data);
  });

  return router;
}
