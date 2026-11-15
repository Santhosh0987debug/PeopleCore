import type { LoginInput, RegisterInput } from '@peoplecore/shared';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { fetchCurrentSession, loginAccount, logoutAccount, registerAccount } from '../lib/auth-api';
import { AuthContext, type AuthContextValue, type AuthStatus } from './auth-context';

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

  const value = useMemo<AuthContextValue>(() => {
    const memberships = session?.memberships ?? [];

    return {
      status,
      session,
      user: session?.user ?? null,
      memberships,
      activeMembership: memberships[0] ?? null,
      login,
      register,
      logout,
    };
  }, [login, logout, register, session, status]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
