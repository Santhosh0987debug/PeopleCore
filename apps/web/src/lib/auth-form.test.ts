import { describe, expect, it } from 'vitest';
import { ApiRequestError } from './api';
import {
  describeAuthError,
  fieldErrorsFromIssues,
  mapRegistrationError,
  slugifyOrganizationName,
} from './auth-form';
import { getInternalRedirect } from './redirect';

describe('slugifyOrganizationName', () => {
  it('creates a URL-safe slug from a display name', () => {
    expect(slugifyOrganizationName('  Northwind People ')).toBe('northwind-people');
    expect(slugifyOrganizationName('Café & Co.')).toBe('cafe-co');
    expect(slugifyOrganizationName('A/B Testing GmbH')).toBe('a-b-testing-gmbh');
  });

  it('keeps slugs within the shared contract length', () => {
    expect(slugifyOrganizationName('a'.repeat(100))).toHaveLength(63);
    expect(slugifyOrganizationName('---')).toBe('');
  });
});

describe('fieldErrorsFromIssues', () => {
  it('keeps the first message for each top-level field', () => {
    expect(
      fieldErrorsFromIssues([
        { path: ['email'], message: 'Enter a valid email address.' },
        { path: ['email'], message: 'Second message ignored.' },
        { path: ['password', 0], message: 'Password problem.' },
        { path: [], message: 'Ignored.' },
      ]),
    ).toEqual({
      email: 'Enter a valid email address.',
      password: 'Password problem.',
    });
  });
});

describe('describeAuthError', () => {
  it('maps API codes and field issues', () => {
    const error = new ApiRequestError('This slug is already in use.', 409, {
      code: 'ORGANIZATION_SLUG_IN_USE',
      issues: [
        { path: ['organizationSlug'], message: 'This slug is already in use.', code: 'custom' },
      ],
    });

    expect(describeAuthError(error)).toEqual({
      message: 'This slug is already in use.',
      code: 'ORGANIZATION_SLUG_IN_USE',
      fieldErrors: { organizationSlug: 'This slug is already in use.' },
    });

    expect(mapRegistrationError(error).fieldErrors.organizationSlug).toBe(
      'This slug is already in use.',
    );
  });

  it('falls back to a safe network message', () => {
    expect(describeAuthError(new TypeError('fetch failed')).message).toContain(
      'could not reach the API',
    );
  });
});

describe('getInternalRedirect', () => {
  it('accepts only internal paths', () => {
    expect(getInternalRedirect({ from: '/people' })).toBe('/people');
    expect(getInternalRedirect({ from: '//evil.example' })).toBe('/');
    expect(getInternalRedirect({ from: 'https://evil.example' })).toBe('/');
    expect(getInternalRedirect(null)).toBe('/');
    expect(getInternalRedirect({ from: '/people' }, '/login')).toBe('/people');
  });
});
