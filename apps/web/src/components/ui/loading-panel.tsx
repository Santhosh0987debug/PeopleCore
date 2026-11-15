export function LoadingPanel({ label = 'Loading' }: { label?: string }) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      className="border border-ink-900/15 bg-bone-50/60 p-6 sm:p-8"
    >
      <span className="sr-only">{label}</span>
      <div className="space-y-3" aria-hidden="true">
        <div className="h-3 w-24 animate-pulse bg-ink-900/10" />
        <div className="h-7 w-2/3 animate-pulse bg-ink-900/10" />
        <div className="h-3 w-full animate-pulse bg-ink-900/10" />
        <div className="h-3 w-5/6 animate-pulse bg-ink-900/10" />
        <div className="grid gap-2 pt-4 sm:grid-cols-3">
          <div className="h-16 animate-pulse bg-ink-900/[0.07]" />
          <div className="h-16 animate-pulse bg-ink-900/[0.07]" />
          <div className="h-16 animate-pulse bg-ink-900/[0.07]" />
        </div>
      </div>
    </div>
  );
}
