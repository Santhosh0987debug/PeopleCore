import type { ReactNode } from 'react';
import { Icon, type IconName } from '../icons';

interface EmptyStateProps {
  icon: IconName;
  title: string;
  description: string;
  action?: ReactNode;
}

export function EmptyState({ icon, title, description, action }: EmptyStateProps) {
  return (
    <div className="border border-ink-900/15 bg-bone-50/60 p-7 text-center sm:p-10">
      <span className="mx-auto grid h-11 w-11 place-items-center border border-ink-900/15 bg-bone-200/50 text-ink-600">
        <Icon name={icon} className="h-5 w-5" />
      </span>
      <h3 className="mt-5 font-display text-[26px] leading-tight tracking-[-0.025em] text-ink-950">
        {title}
      </h3>
      <p className="mx-auto mt-2 max-w-md text-[11px] leading-6 text-ink-600">{description}</p>
      {action ? <div className="mt-5 flex justify-center">{action}</div> : null}
    </div>
  );
}
