import { API_ERROR_CODES } from '@peoplecore/shared';
import type { RequestHandler } from 'express';
import { sendFailure } from '../http/respond.js';

export interface LoginRateLimitOptions {
  windowMs: number;
  max: number;
  now?: () => number;
}

interface AttemptBucket {
  count: number;
  resetAt: number;
}

const MAX_TRACKED_CLIENTS = 10_000;

/**
 * Process-local fixed-window limiter for credential endpoints. It keys on the
 * client address, so rotating email addresses does not bypass the limit.
 * A shared store (for example Redis) is required once the API runs on more
 * than one instance; that is documented as a scaling limitation.
 */
export function createLoginRateLimiter({
  windowMs,
  max,
  now = Date.now,
}: LoginRateLimitOptions): RequestHandler {
  const buckets = new Map<string, AttemptBucket>();

  return (request, response, next) => {
    const currentTime = now();
    const key = request.ip ?? request.socket.remoteAddress ?? 'unknown';

    if (buckets.size >= MAX_TRACKED_CLIENTS) {
      for (const [client, bucket] of buckets) {
        if (bucket.resetAt <= currentTime) {
          buckets.delete(client);
        }
      }
    }

    const bucket = buckets.get(key);

    if (!bucket || bucket.resetAt <= currentTime) {
      buckets.set(key, {
        count: 1,
        resetAt: currentTime + windowMs,
      });
      next();
      return;
    }

    if (bucket.count >= max) {
      const retryAfterSeconds = Math.max(1, Math.ceil((bucket.resetAt - currentTime) / 1000));
      response.setHeader('Retry-After', String(retryAfterSeconds));
      sendFailure(
        request,
        response,
        {
          code: API_ERROR_CODES.RATE_LIMITED,
          message: 'Too many sign-in attempts. Please try again later.',
        },
        429,
      );
      return;
    }

    bucket.count += 1;
    next();
  };
}
