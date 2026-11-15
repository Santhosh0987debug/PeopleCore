import type { PermissionKey } from '@peoplecore/shared';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../auth/auth-context';
import { buttonClassName } from '../ui/button';

interface PermissionGateProps {
  permission: PermissionKey;
  children: ReactNode;
}

/**
 * Route-level courtesy gate. The API remains the source of truth; this only
 * prevents a member from landing on a screen their role cannot use.
 */
export function PermissionGate({ permission, children }: PermissionGateProps) {
  const { hasPermission } = useAuth();

  if (hasPermission(permission)) {
    return <>{children}</>;
  }

  return (
    <div className="border border-ink-900/15 bg-bone-50/60 p-7 sm:p-10">
      <p className="font-mono text-[8px] uppercase tracking-[0.22em] text-clay-600">
        Access restricted
      </p>
      <h2 className="mt-3 font-display text-[34px] leading-[1] tracking-[-0.03em] text-ink-950">
        This area needs a different role.
      </h2>
      <p className="mt-3 max-w-lg text-[11px] leading-6 text-ink-600">
        Your active role does not include the{' '}
        <span className="font-mono text-[10px]">{permission}</span> permission. Ask an owner or
        administrator if you need access.
      </p>
      <Link
        to="/organization"
        className={buttonClassName({ variant: 'secondary', size: 'sm', className: 'mt-6' })}
      >
        Back to organization
      </Link>
    </div>
  );
}
