import { describe, expect, it } from 'vitest';
import { ApiRequestError } from './api';
import {
  describeApiError,
  isForbiddenError,
  isNotFoundError,
  isUnauthenticatedError,
} from './api-errors';

describe('describeApiError', () => {
  it('uses the server message for domain failures', () => {
    const error = new ApiRequestError('The last owner cannot be demoted.', 409, {
      code: 'LAST_OWNER_PROTECTED',
    });

    expect(describeApiError(error)).toBe('The last owner cannot be demoted.');
  });

  it('falls back to a known code message and then a generic sentence', () => {
    expect(describeApiError(new ApiRequestError('', 403, { code: 'FORBIDDEN' }))).toBe(
      'You do not have permission to perform this action.',
    );
    expect(describeApiError(new Error('network down'))).toBe('network down');
    expect(describeApiError(null)).toBe('Something went wrong. Please try again.');
  });

  it('classifies status codes used by route guards', () => {
    expect(isUnauthenticatedError(new ApiRequestError('expired', 401))).toBe(true);
    expect(isForbiddenError(new ApiRequestError('forbidden', 403))).toBe(true);
    expect(isNotFoundError(new ApiRequestError('missing', 404))).toBe(true);
    expect(isNotFoundError(new Error('missing'))).toBe(false);
  });
});
