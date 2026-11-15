import type {
  AuthMembership,
  AuthSessionData,
  AuthUser,
  LoginInput,
  RegisterInput,
} from '@peoplecore/shared';
import { createContext, useContext } from 'react';

export type AuthStatus = 'loading' | 'authenticated' | 'unauthenticated';

export interface AuthContextValue {
  status: AuthStatus;
  session: AuthSessionData | null;
  user: AuthUser | null;
  memberships: AuthMembership[];
  activeMembership: AuthMembership | null;
  login: (input: LoginInput) => Promise<void>;
  register: (input: RegisterInput) => Promise<void>;
  logout: () => Promise<void>;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);

  if (!value) {
    throw new Error('useAuth must be used inside an AuthProvider.');
  }

  return value;
}
