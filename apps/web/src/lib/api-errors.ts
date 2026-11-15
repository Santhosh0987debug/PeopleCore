import { ApiRequestError } from './api';

const CODE_MESSAGES: Record<string, string> = {
  UNAUTHENTICATED: 'Your session has expired. Sign in again to continue.',
  FORBIDDEN: 'You do not have permission to perform this action.',
  NOT_FOUND: 'That record could not be found in the active organization.',
  LAST_OWNER_PROTECTED: 'The last owner cannot be removed or demoted.',
  SYSTEM_ROLE_PROTECTED: 'System roles are managed by PeopleCore and cannot be changed.',
  ROLE_IN_USE: 'This role is still assigned to members and cannot be deleted.',
  PERMISSION_ESCALATION: 'You cannot grant permissions you do not hold.',
  VALIDATION_ERROR: 'Check the highlighted fields and try again.',
};

/**
 * Convert an API failure into a single safe sentence for the interface. The
 * server message is preferred because it explains domain rules; known codes
 * provide a consistent fallback when the message is missing.
 */
export function describeApiError(
  error: unknown,
  fallback = 'Something went wrong. Please try again.',
): string {
  if (error instanceof ApiRequestError) {
    const knownMessage = error.code ? CODE_MESSAGES[error.code] : undefined;
    return error.message || knownMessage || fallback;
  }

  return error instanceof Error && error.message ? error.message : fallback;
}

export function isUnauthenticatedError(error: unknown): boolean {
  return error instanceof ApiRequestError && error.status === 401;
}

export function isForbiddenError(error: unknown): boolean {
  return error instanceof ApiRequestError && error.status === 403;
}

export function isNotFoundError(error: unknown): boolean {
  return error instanceof ApiRequestError && error.status === 404;
}
