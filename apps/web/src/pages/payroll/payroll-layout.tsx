import { Outlet } from 'react-router-dom';
import { useAuth } from '../../auth/auth-context';
import { PayrollTabs } from '../../components/payroll/payroll-tabs';

export function PayrollLayout() {
  const { activeMembership } = useAuth();
  const timezone = activeMembership?.organization.timezone ?? 'UTC';

  return (
    <div className="page-rise space-y-6">
      <header className="flex flex-col gap-6 border-b border-ink-900/15 pb-7 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-2xl">
          <p className="font-mono text-[9px] uppercase tracking-[0.24em] text-clay-600">
            Payroll
            {activeMembership ? ` · ${activeMembership.organization.name}` : ''}
          </p>
          <h1 className="mt-4 font-display text-[clamp(2.2rem,4.5vw,3.4rem)] leading-[0.98] tracking-[-0.035em] text-ink-950">
            Salaries, settled with a paper trail.
          </h1>
          <p className="mt-4 max-w-2xl text-[13px] leading-7 text-ink-600">
            Configure salary structures, assign effective-dated compensation, run payroll from
            attendance and approved leave, and issue immutable payslips with a full audit trail.
          </p>
        </div>
        <div className="text-left lg:text-right">
          <p className="font-mono text-[8px] uppercase tracking-[0.16em] text-ink-400">
            Organization time zone
          </p>
          <p className="mt-2 inline-flex items-center gap-2 border border-ink-900/15 bg-bone-50/70 px-3 py-2 font-mono text-[10px] tracking-[0.04em] text-ink-700">
            <span className="h-1.5 w-1.5 rounded-full bg-sage-500" />
            {timezone}
          </p>
        </div>
      </header>

      <PayrollTabs />

      <Outlet />
    </div>
  );
}
