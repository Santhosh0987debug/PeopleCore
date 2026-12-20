import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/auth-context';
import { LeaveRequestForm } from '../../components/leave/leave-request-form';
import { Icon } from '../../components/icons';
import { Badge } from '../../components/ui/badge';

export function LeaveNewRequestPage() {
  const navigate = useNavigate();
  const { activeMembership } = useAuth();
  const timezone = activeMembership?.organization.timezone ?? 'UTC';

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 border-b border-ink-900/15 pb-5 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <Link
            to="/leave"
            className="inline-flex items-center gap-1.5 font-mono text-[8px] uppercase tracking-[0.16em] text-ink-500 transition-colors hover:text-clay-600"
          >
            <Icon name="arrow-right" className="h-3 w-3 rotate-180" />
            Leave overview
          </Link>
          <h2 className="mt-3 font-display text-[32px] leading-none tracking-[-0.03em] text-ink-950">
            Request leave
          </h2>
          <p className="mt-2 max-w-2xl text-[10px] leading-5 text-ink-500">
            Preview the calculated working days as you choose dates. Requests stay within a single
            leave year and respect your assigned policy and balance rules.
          </p>
        </div>
        <Badge tone="neutral">{timezone}</Badge>
      </div>

      <LeaveRequestForm
        mode="self"
        onCreated={(result) => {
          void navigate(`/leave/requests/${result.request.id}`);
        }}
      />
    </div>
  );
}
