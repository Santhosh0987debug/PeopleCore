import type { ReactNode, SelectHTMLAttributes } from 'react';

interface SelectFieldProps extends Omit<
  SelectHTMLAttributes<HTMLSelectElement>,
  'id' | 'className'
> {
  id: string;
  label: string;
  hint?: string | undefined;
  error?: string | undefined;
  children: ReactNode;
}

export function SelectField({
  id,
  label,
  hint,
  error,
  children,
  ...selectProps
}: SelectFieldProps) {
  return (
    <div>
      <label htmlFor={id} className="text-[11px] font-semibold tracking-[-0.005em] text-ink-800">
        {label}
      </label>
      <select
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined}
        className={`mt-2 h-11 w-full border bg-bone-50 px-3 text-[12px] text-ink-900 transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${
          error
            ? 'border-clay-500 hover:border-clay-600'
            : 'border-ink-900/20 hover:border-ink-900/35 focus:border-ink-900'
        }`}
        {...selectProps}
      >
        {children}
      </select>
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
