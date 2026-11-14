import type { ReactNode } from 'react';
import { cn } from '../../lib/cn';

export type BadgeTone = 'neutral' | 'sage' | 'brass' | 'clay' | 'outline' | 'onDark' | 'danger';

const toneClasses: Record<BadgeTone, string> = {
  neutral: 'border-ink-900/15 bg-ink-900/[0.04] text-ink-600',
  sage: 'border-sage-500/30 bg-sage-500/10 text-sage-600',
  brass: 'border-brass-500/35 bg-brass-400/10 text-brass-600',
  clay: 'border-clay-500/30 bg-clay-500/10 text-clay-600',
  outline: 'border-ink-900/20 bg-transparent text-ink-600',
  onDark: 'border-bone-50/20 bg-bone-50/[0.06] text-bone-200',
  danger: 'border-danger-500/30 bg-danger-500/10 text-danger-600',
};

interface BadgeProps {
  tone?: BadgeTone;
  className?: string;
  children: ReactNode;
}

export function Badge({ tone = 'neutral', className, children }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-[2px] border px-2.5 py-1 font-mono text-[9px] uppercase leading-none tracking-[0.13em]',
        toneClasses[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}
