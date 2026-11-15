import { useState, type InputHTMLAttributes, type ReactNode } from 'react';
import { cn } from '../../lib/cn';
import { Icon } from '../icons';

const controlClasses =
  'h-11 w-full border bg-bone-50 px-3.5 text-[12px] text-ink-900 transition-colors placeholder:text-ink-400 disabled:cursor-not-allowed disabled:opacity-60';

function controlClassName(invalid: boolean): string {
  return cn(
    controlClasses,
    invalid
      ? 'border-clay-500 hover:border-clay-600'
      : 'border-ink-900/20 hover:border-ink-900/35 focus:border-ink-900',
  );
}

function describedBy(
  id: string,
  hint: string | undefined,
  error: string | undefined,
): string | undefined {
  const ids = [hint ? `${id}-hint` : null, error ? `${id}-error` : null].filter(Boolean);
  return ids.length > 0 ? ids.join(' ') : undefined;
}

interface FieldChromeProps {
  id: string;
  label: string;
  hint?: string | undefined;
  error?: string | undefined;
}

function FieldChrome({
  id,
  label,
  hint,
  error,
  children,
}: FieldChromeProps & { children: ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="text-[11px] font-semibold tracking-[-0.005em] text-ink-800">
        {label}
      </label>
      <div className="mt-2">{children}</div>
      {hint ? (
        <p
          id={`${id}-hint`}
          className="mt-1.5 font-mono text-[8px] uppercase leading-4 tracking-[0.08em] text-ink-500"
        >
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={`${id}-error`} role="alert" className="mt-1.5 text-[10px] leading-4 text-clay-600">
          {error}
        </p>
      ) : null}
    </div>
  );
}

interface TextFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'id' | 'className'> {
  id: string;
  label: string;
  hint?: string | undefined;
  error?: string | undefined;
}

export function TextField({ id, label, hint, error, ...inputProps }: TextFieldProps) {
  return (
    <FieldChrome id={id} label={label} hint={hint} error={error}>
      <input
        id={id}
        className={controlClassName(Boolean(error))}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, hint, error)}
        {...inputProps}
      />
    </FieldChrome>
  );
}

interface PasswordFieldProps extends Omit<TextFieldProps, 'type'> {
  autoComplete: 'current-password' | 'new-password';
}

export function PasswordField({
  id,
  label,
  hint,
  error,
  autoComplete,
  ...inputProps
}: PasswordFieldProps) {
  const [visible, setVisible] = useState(false);

  return (
    <FieldChrome id={id} label={label} hint={hint} error={error}>
      <div className="relative">
        <input
          id={id}
          type={visible ? 'text' : 'password'}
          autoComplete={autoComplete}
          className={cn(controlClassName(Boolean(error)), 'pr-11')}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy(id, hint, error)}
          {...inputProps}
        />
        <button
          type="button"
          onClick={() => setVisible((current) => !current)}
          aria-label={visible ? 'Hide password' : 'Show password'}
          aria-pressed={visible}
          className="absolute right-0 top-0 grid h-11 w-11 place-items-center text-ink-500 transition-colors hover:text-ink-900"
        >
          <Icon name={visible ? 'eye-off' : 'eye'} className="h-4 w-4" />
        </button>
      </div>
    </FieldChrome>
  );
}
