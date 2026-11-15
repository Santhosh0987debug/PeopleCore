import {
  authSessionDataSchema,
  logoutDataSchema,
  type AuthSessionData,
  type LoginInput,
  type RegisterInput,
} from '@peoplecore/shared';
import { apiRequest } from './api';

export function registerAccount(input: RegisterInput): Promise<AuthSessionData> {
  return apiRequest('/api/auth/register', authSessionDataSchema, {
    method: 'POST',
    body: input,
  });
}

export function loginAccount(input: LoginInput): Promise<AuthSessionData> {
  return apiRequest('/api/auth/login', authSessionDataSchema, {
    method: 'POST',
    body: input,
  });
}

export function logoutAccount(): Promise<{ signedOut: true }> {
  return apiRequest('/api/auth/logout', logoutDataSchema, {
    method: 'POST',
  });
}

export function fetchCurrentSession(signal?: AbortSignal): Promise<AuthSessionData> {
  return apiRequest('/api/auth/me', authSessionDataSchema, signal ? { signal } : {});
}

/** Persist a verified tenant choice on the server-held session. */
export function switchActiveOrganization(organizationId: string): Promise<AuthSessionData> {
  return apiRequest('/api/auth/organization', authSessionDataSchema, {
    method: 'POST',
    body: { organizationId },
  });
}
