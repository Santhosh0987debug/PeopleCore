import { createHash, randomBytes } from 'node:crypto';
import { parse as parseCookieHeader } from 'cookie';
import type { CookieOptions, Request, Response } from 'express';

export const SESSION_COOKIE_NAME = 'peoplecore_session';

const SESSION_TOKEN_PATTERN = /^[A-Za-z0-9_-]{32,128}$/;

export interface SessionCookieOptions {
  secure: boolean;
}

/**
 * 256 bits of cryptographically secure randomness, encoded as base64url. The
 * raw value only ever lives in memory and in the HTTP-only browser cookie.
 */
export function generateSessionToken(): string {
  return randomBytes(32).toString('base64url');
}

/**
 * Session tokens are high-entropy secrets, so a fast one-way hash is
 * appropriate. The database stores only this digest.
 */
export function hashSessionToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

export function readSessionToken(cookieHeader: string | undefined): string | null {
  if (!cookieHeader) {
    return null;
  }

  try {
    const value = parseCookieHeader(cookieHeader)[SESSION_COOKIE_NAME];
    return value && SESSION_TOKEN_PATTERN.test(value) ? value : null;
  } catch {
    return null;
  }
}

function cookieOptions({ secure }: SessionCookieOptions): CookieOptions {
  return {
    httpOnly: true,
    secure,
    sameSite: 'lax',
    path: '/',
  };
}

export function setSessionCookie(
  response: Response,
  token: string,
  options: SessionCookieOptions & { maxAgeMs: number },
): void {
  response.cookie(SESSION_COOKIE_NAME, token, {
    ...cookieOptions(options),
    maxAge: Math.max(0, Math.floor(options.maxAgeMs)),
  });
}

export function clearSessionCookie(response: Response, options: SessionCookieOptions): void {
  response.clearCookie(SESSION_COOKIE_NAME, cookieOptions(options));
}

export function truncateUserAgent(userAgent: string | undefined): string | null {
  if (!userAgent) {
    return null;
  }

  return userAgent.slice(0, 400);
}

export function requestIpAddress(request: Request): string | null {
  const address = request.ip ?? request.socket.remoteAddress;
  return address ? address.slice(0, 64) : null;
}
