import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Icon } from '../icons';

interface PayrollPageHeaderProps {
  eyebrow: string;
  title: string;
  description: string;
  backTo?: string;
  backLabel?: string;
  meta?: ReactNode;
  actions?: ReactNode;
}

export function PayrollPageHeader({
  eyebrow,
  title,
  description,
  backTo,
  backLabel = 'Payroll overview',
  meta,
  actions,
}: PayrollPageHeaderProps) {
  return (
    <div className="flex flex-col gap-4 border-b border-ink-900/15 pb-5 lg:flex-row lg:items-end lg:justify-between">
      <div>
        {backTo ? (
          <Link
            to={backTo}
            className="inline-flex items-center gap-1.5 font-mono text-[8px] uppercase tracking-[0.16em] text-ink-500 transition-colors hover:text-clay-600"
          >
            <Icon name="arrow-right" className="h-3 w-3 rotate-180" />
            {backLabel}
          </Link>
        ) : null}
        <p className="mt-3 font-mono text-[8px] uppercase tracking-[0.2em] text-clay-600">
          {eyebrow}
        </p>
        <h2 className="mt-2 font-display text-[32px] leading-none tracking-[-0.03em] text-ink-950">
          {title}
        </h2>
        <p className="mt-2 max-w-2xl text-[10px] leading-5 text-ink-500">{description}</p>
      </div>
      {meta || actions ? (
        <div className="flex flex-wrap items-center gap-2">
          {meta}
          {actions}
        </div>
      ) : null}
    </div>
  );
}
