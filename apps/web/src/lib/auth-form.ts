import type { ApiFieldIssue, ValidationIssue } from '@peoplecore/shared';
import { ApiRequestError } from './api';

interface FieldIssueLike {
  path: readonly (string | number)[];
  message: string;
}

/**
 * Derive a stable, URL-safe organization slug from a display name. The server
 * applies the same slug contract, so this is a convenience rather than a
 * replacement for server validation.
 */
export function slugifyOrganizationName(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 63)
    .replace(/-+$/g, '');
}

export function fieldErrorsFromIssues(
  issues: ReadonlyArray<FieldIssueLike | ValidationIssue | ApiFieldIssue>,
): Record<string, string> {
  const errors: Record<string, string> = {};

  for (const issue of issues) {
    const key = issue.path[0];
    if (typeof key === 'string' && errors[key] === undefined) {
      errors[key] = issue.message;
    }
  }

  return errors;
}

export interface AuthErrorDescription {
  message: string;
  code: string | null;
  fieldErrors: Record<string, string>;
}

export function describeAuthError(error: unknown): AuthErrorDescription {
  if (error instanceof ApiRequestError) {
    return {
      message: error.message,
      code: error.code ?? null,
      fieldErrors: fieldErrorsFromIssues(error.issues),
    };
  }

  return {
    message: 'PeopleCore could not reach the API. Check the server and try again.',
    code: null,
    fieldErrors: {},
  };
}

export function mapRegistrationError(error: unknown): {
  fieldErrors: Record<string, string>;
  formError: string | null;
} {
  const description = describeAuthError(error);
  const fieldErrors = { ...description.fieldErrors };

  if (description.code === 'EMAIL_IN_USE') {
    fieldErrors.email = description.message;
  } else if (description.code === 'ORGANIZATION_SLUG_IN_USE') {
    fieldErrors.organizationSlug = description.message;
  }

  return {
    fieldErrors,
    formError: Object.keys(fieldErrors).length > 0 ? null : description.message,
  };
}

export function mapLoginError(error: unknown): {
  fieldErrors: Record<string, string>;
  formError: string | null;
} {
  const description = describeAuthError(error);

  return {
    fieldErrors: description.fieldErrors,
    formError: Object.keys(description.fieldErrors).length > 0 ? null : description.message,
  };
}
