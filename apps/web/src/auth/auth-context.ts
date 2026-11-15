import type {
  AuthMembership,
  AuthOrganizationSummary,
  AuthSessionData,
  AuthUser,
  LoginInput,
  PermissionKey,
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
  organization: AuthOrganizationSummary | null;
  permissions: PermissionKey[];
  hasPermission: (permission: PermissionKey) => boolean;
  login: (input: LoginInput) => Promise<void>;
  register: (input: RegisterInput) => Promise<void>;
  logout: () => Promise<void>;
  switchOrganization: (organizationId: string) => Promise<void>;
  refreshSession: () => Promise<void>;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);

  if (!value) {
    throw new Error('useAuth must be used inside an AuthProvider.');
  }

  return value;
}
