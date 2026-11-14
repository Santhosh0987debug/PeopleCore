import { cn } from '../../lib/cn';

export type StatusTone = 'up' | 'down' | 'checking' | 'neutral';

const toneClasses: Record<StatusTone, string> = {
  up: 'bg-sage-500',
  down: 'bg-clay-500',
  checking: 'bg-brass-400',
  neutral: 'bg-ink-400',
};

interface StatusDotProps {
  tone?: StatusTone;
  className?: string;
}

export function StatusDot({ tone = 'neutral', className }: StatusDotProps) {
  return (
    <span className={cn('relative inline-flex h-2 w-2 shrink-0', className)} aria-hidden="true">
      {tone === 'checking' ? (
        <span
          className={cn(
            'absolute inline-flex h-full w-full animate-ping rounded-full opacity-35',
            toneClasses[tone],
          )}
        />
      ) : null}
      <span className={cn('relative inline-flex h-2 w-2 rounded-full', toneClasses[tone])} />
    </span>
  );
}
