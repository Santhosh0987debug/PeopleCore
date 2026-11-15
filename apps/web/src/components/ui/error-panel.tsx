import { Button } from './button';

interface ErrorPanelProps {
  title?: string;
  message: string;
  onRetry?: () => void;
}

export function ErrorPanel({
  title = 'This section could not be loaded',
  message,
  onRetry,
}: ErrorPanelProps) {
  return (
    <div role="alert" className="border border-clay-500/35 bg-clay-500/[0.05] p-6 sm:p-8">
      <p className="font-mono text-[8px] uppercase tracking-[0.22em] text-clay-600">
        Request failed
      </p>
      <h3 className="mt-3 font-display text-[26px] leading-tight tracking-[-0.025em] text-ink-950">
        {title}
      </h3>
      <p className="mt-2 max-w-lg text-[11px] leading-6 text-ink-600">{message}</p>
      {onRetry ? (
        <Button variant="secondary" size="sm" className="mt-5" onClick={onRetry}>
          Try again
        </Button>
      ) : null}
    </div>
  );
}
