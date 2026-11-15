import { useEffect, useRef, type ReactNode } from 'react';
import { Button } from './button';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  busy?: boolean;
  error?: string | null;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * A small, deliberate confirmation surface for destructive actions. Escape and
 * backdrop clicks cancel; focus starts on the safe action.
 */
export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel = 'Cancel',
  busy = false,
  error = null,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy) {
        onCancel();
      }
    };

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKeyDown);
    cancelRef.current?.focus();

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [busy, onCancel, open]);

  if (!open) {
    return null;
  }

  return (
    <div
      className="fixed inset-0 z-[70] flex items-end justify-center bg-ink-950/55 p-4 backdrop-blur-[2px] sm:items-center"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) {
          onCancel();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-dialog-title"
        aria-describedby="confirm-dialog-description"
        className="w-full max-w-md border border-ink-900/20 bg-bone-50 p-6 shadow-lift sm:p-7"
      >
        <p className="font-mono text-[8px] uppercase tracking-[0.22em] text-clay-600">
          Confirm action
        </p>
        <h2
          id="confirm-dialog-title"
          className="mt-3 font-display text-[30px] leading-[1.02] tracking-[-0.03em] text-ink-950"
        >
          {title}
        </h2>
        <div id="confirm-dialog-description" className="mt-3 text-[11px] leading-6 text-ink-600">
          {description}
        </div>

        {error ? (
          <p
            role="alert"
            className="mt-4 border-l-2 border-clay-500 bg-clay-500/[0.07] px-3 py-2.5 text-[10px] leading-5 text-ink-800"
          >
            {error}
          </p>
        ) : null}

        <div className="mt-6 flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-end">
          <Button ref={cancelRef} variant="secondary" onClick={onCancel} disabled={busy}>
            {cancelLabel}
          </Button>
          <Button
            onClick={onConfirm}
            disabled={busy}
            className="border-danger-600 bg-danger-500 text-bone-50 shadow-[3px_3px_0_0_var(--color-ink-900)] hover:border-danger-600 hover:bg-danger-600 hover:shadow-[1px_1px_0_0_var(--color-ink-900)]"
          >
            {busy ? 'Working…' : confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}
