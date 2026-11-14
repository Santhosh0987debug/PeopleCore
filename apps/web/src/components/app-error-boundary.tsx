import { Component, type ReactNode } from 'react';
import { buttonClassName } from './ui/button';

interface AppErrorBoundaryState {
  hasError: boolean;
}

export class AppErrorBoundary extends Component<{ children: ReactNode }, AppErrorBoundaryState> {
  override state: AppErrorBoundaryState = {
    hasError: false,
  };

  static getDerivedStateFromError(): AppErrorBoundaryState {
    return { hasError: true };
  }

  override render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-bone-100 px-6">
          <div className="max-w-md border border-ink-900/15 bg-bone-50 p-8">
            <p className="font-mono text-[8px] uppercase tracking-[0.22em] text-clay-600">
              Interface error
            </p>
            <h1 className="mt-4 font-display text-4xl leading-none tracking-[-0.035em] text-ink-950">
              Something interrupted the view.
            </h1>
            <p className="mt-4 text-[12px] leading-6 text-ink-600">
              The interface could not render this screen. Reload to return to the foundation, or
              check the browser console for details.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className={buttonClassName({ className: 'mt-6' })}
            >
              Reload PeopleCore
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
