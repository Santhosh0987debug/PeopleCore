import { BrandMark } from '../brand-mark';

export function AuthLoadingScreen() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-bone-100 px-6">
      <div className="flex flex-col items-center text-center">
        <BrandMark className="h-12 w-12" />
        <p className="mt-6 font-mono text-[9px] uppercase tracking-[0.22em] text-ink-500">
          Restoring secure session
        </p>
        <span className="mt-4 h-1.5 w-1.5 animate-pulse rounded-full bg-clay-500" />
      </div>
    </div>
  );
}
