import { useEffect, useRef, type ReactNode } from 'react';
import { Button } from '../ui/button';

interface PayrollActionDialogProps {
  open: boolean;
  eyebrow?: string;
  title: string;
  description?: ReactNode;
  children?: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  tone?: 'primary' | 'danger';
  busy?: boolean;
  confirmDisabled?: boolean;
  error?: string | null;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * Focused confirmation dialog for payroll transitions that need optional
 * contextual fields (dates, reasons, amounts). Escape and backdrop clicks
 * dismiss unless an action is in flight.
 */
export function PayrollActionDialog({
  open,
  eyebrow = 'Payroll action',
  title,
  description,
  children,
  confirmLabel,
  cancelLabel = 'Cancel',
  tone = 'primary',
  busy = false,
  confirmDisabled = false,
  error = null,
  onConfirm,
  onCancel,
}: PayrollActionDialogProps) {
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
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="payroll-action-title"
        className="max-h-[88vh] w-full max-w-lg overflow-y-auto border border-ink-900/20 bg-bone-50 p-6 shadow-lift sm:p-7"
        onSubmit={(event) => {
          event.preventDefault();
          if (!busy && !confirmDisabled) {
            onConfirm();
          }
        }}
        noValidate
      >
        <p className="font-mono text-[8px] uppercase tracking-[0.22em] text-clay-600">{eyebrow}</p>
        <h2
          id="payroll-action-title"
          className="mt-3 font-display text-[28px] leading-[1.05] tracking-[-0.03em] text-ink-950"
        >
          {title}
        </h2>
        {description ? (
          <div className="mt-3 text-[11px] leading-6 text-ink-600">{description}</div>
        ) : null}

        {children ? <div className="mt-4 space-y-4">{children}</div> : null}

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
            type="submit"
            disabled={busy || confirmDisabled}
            className={
              tone === 'danger'
                ? 'border-danger-600 bg-danger-500 text-bone-50 shadow-[3px_3px_0_0_var(--color-ink-900)] hover:border-danger-600 hover:bg-danger-600 hover:shadow-[1px_1px_0_0_var(--color-ink-900)]'
                : undefined
            }
          >
            {busy ? 'Working…' : confirmLabel}
          </Button>
        </div>
      </form>
    </div>
  );
}
