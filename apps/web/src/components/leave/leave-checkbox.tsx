import type { ReactNode } from 'react';

interface LeaveCheckboxProps {
  id: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  description?: ReactNode;
  disabled?: boolean;
  error?: string | undefined;
}

export function LeaveCheckbox({
  id,
  checked,
  onChange,
  label,
  description,
  disabled = false,
  error,
}: LeaveCheckboxProps) {
  return (
    <div>
      <label
        htmlFor={id}
        className={`flex items-start gap-3 border border-ink-900/15 bg-bone-200/35 px-4 py-3.5 ${
          disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'
        }`}
      >
        <input
          id={id}
          type="checkbox"
          checked={checked}
          disabled={disabled}
          onChange={(event) => onChange(event.target.checked)}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          className="mt-0.5 h-4 w-4 shrink-0 accent-clay-600 disabled:opacity-50"
        />
        <span>
          <span className="block text-[11px] font-semibold text-ink-900">{label}</span>
          {description ? (
            <span className="mt-1 block text-[10px] leading-5 text-ink-500">{description}</span>
          ) : null}
        </span>
      </label>
      {error ? (
        <p id={`${id}-error`} role="alert" className="mt-1.5 text-[10px] leading-4 text-clay-600">
          {error}
        </p>
      ) : null}
    </div>
  );
}
