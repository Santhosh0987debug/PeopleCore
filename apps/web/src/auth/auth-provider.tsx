import type { LoginInput, RegisterInput } from '@peoplecore/shared';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  fetchCurrentSession,
  loginAccount,
  logoutAccount,
  registerAccount,
  switchActiveOrganization,
} from '../lib/auth-api';
import { AuthContext, type AuthContextValue, type AuthStatus } from './auth-context';

function activeMembershipFor(session: AuthContextValue['session']) {
  if (!session) {
    return null;
  }

  return (
    session.memberships.find(
      (membership) => membership.organization.id === session.activeOrganizationId,
    ) ?? null
  );
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [session, setSession] = useState<AuthContextValue['session']>(null);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    const restore = async () => {
      try {
        const restored = await fetchCurrentSession(controller.signal);
        if (!active) {
          return;
        }

        setSession(restored);
        setStatus('authenticated');
      } catch {
        if (!active) {
          return;
        }

        // A missing, expired, or revoked session is expected on first visit.
        // Network failures also land here; the sign-in screen remains usable.
        setSession(null);
        setStatus('unauthenticated');
      }
    };

    void restore();

    return () => {
      active = false;
      controller.abort();
    };
  }, []);

  const login = useCallback(async (input: LoginInput) => {
    const nextSession = await loginAccount(input);
    setSession(nextSession);
    setStatus('authenticated');
  }, []);

  const register = useCallback(async (input: RegisterInput) => {
    const nextSession = await registerAccount(input);
    setSession(nextSession);
    setStatus('authenticated');
  }, []);

  const logout = useCallback(async () => {
    try {
      await logoutAccount();
    } finally {
      // Clear the local view even if the network request failed. The HTTP-only
      // cookie is only removable by the API, so a failed revocation is
      // intentionally surfaced to the caller.
      setSession(null);
      setStatus('unauthenticated');
    }
  }, []);

  const switchOrganization = useCallback(async (organizationId: string) => {
    const nextSession = await switchActiveOrganization(organizationId);
    setSession(nextSession);
    setStatus('authenticated');
  }, []);

  const refreshSession = useCallback(async () => {
    try {
      const nextSession = await fetchCurrentSession();
      setSession(nextSession);
      setStatus('authenticated');
    } catch (error) {
      // A deleted membership can leave the session with no tenant context, but
      // only an authentication failure should end the local session.
      const statusCode =
        typeof error === 'object' && error !== null && 'status' in error
          ? (error as { status?: unknown }).status
          : undefined;

      if (statusCode === 401) {
        setSession(null);
        setStatus('unauthenticated');
      }

      throw error;
    }
  }, []);

  const value = useMemo<AuthContextValue>(() => {
    const memberships = session?.memberships ?? [];
    const activeMembership = activeMembershipFor(session);
    const permissions = activeMembership?.role?.permissions ?? [];

    return {
      status,
      session,
      user: session?.user ?? null,
      memberships,
      activeMembership,
      organization: activeMembership?.organization ?? null,
      permissions,
      hasPermission: (permission) => permissions.includes(permission),
      login,
      register,
      logout,
      switchOrganization,
      refreshSession,
    };
  }, [login, logout, refreshSession, register, session, status, switchOrganization]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
