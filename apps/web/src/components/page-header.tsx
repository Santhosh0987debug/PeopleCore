import type { ReactNode } from 'react';
import { cn } from '../lib/cn';

interface PageHeaderProps {
  eyebrow: string;
  title: string;
  description: string;
  actions?: ReactNode;
  className?: string;
}

export function PageHeader({ eyebrow, title, description, actions, className }: PageHeaderProps) {
  return (
    <header
      className={cn(
        'flex flex-col gap-6 border-b border-ink-900/15 pb-8 md:flex-row md:items-end md:justify-between',
        className,
      )}
    >
      <div className="max-w-3xl">
        <p className="font-mono text-[9px] uppercase tracking-[0.24em] text-clay-600">{eyebrow}</p>
        <h1 className="mt-4 font-display text-[clamp(2.5rem,5vw,3.7rem)] leading-[0.98] tracking-[-0.035em] text-ink-950">
          {title}
        </h1>
        <p className="mt-4 max-w-2xl text-[13px] leading-7 text-ink-600 sm:text-sm">
          {description}
        </p>
      </div>
      {actions ? <div className="shrink-0">{actions}</div> : null}
    </header>
  );
}
