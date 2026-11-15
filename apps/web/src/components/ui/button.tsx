import type { ButtonHTMLAttributes, ReactNode, Ref } from 'react';
import { cn } from '../../lib/cn';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'light';
export type ButtonSize = 'sm' | 'md';

const baseClasses =
  'inline-flex items-center justify-center gap-2 border font-sans font-semibold tracking-[-0.01em] transition duration-200 ease-out disabled:pointer-events-none disabled:opacity-45';

const variantClasses: Record<ButtonVariant, string> = {
  primary:
    'border-ink-900 bg-ink-900 text-bone-50 shadow-[3px_3px_0_0_var(--color-clay-500)] hover:translate-x-[2px] hover:translate-y-[2px] hover:border-ink-800 hover:bg-ink-800 hover:shadow-[1px_1px_0_0_var(--color-clay-500)]',
  secondary: 'border-ink-900/20 bg-bone-50 text-ink-900 hover:border-ink-900/50 hover:bg-white',
  ghost: 'border-transparent bg-transparent text-ink-700 hover:bg-ink-900/5 hover:text-ink-900',
  light:
    'border-bone-50/35 bg-transparent text-bone-50 hover:border-bone-50 hover:bg-bone-50 hover:text-ink-900',
};

const sizeClasses: Record<ButtonSize, string> = {
  sm: 'h-9 px-3.5 text-[11px]',
  md: 'h-11 px-5 text-[12px]',
};

interface ButtonClassNameOptions {
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string | undefined;
}

export function buttonClassName({
  variant = 'primary',
  size = 'md',
  className,
}: ButtonClassNameOptions = {}): string {
  return cn(baseClasses, variantClasses[variant], sizeClasses[size], className);
}

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  leadingIcon?: ReactNode;
  trailingIcon?: ReactNode;
  ref?: Ref<HTMLButtonElement>;
}

export function Button({
  variant = 'primary',
  size = 'md',
  leadingIcon,
  trailingIcon,
  className,
  children,
  type = 'button',
  ...props
}: ButtonProps) {
  return (
    <button type={type} className={buttonClassName({ variant, size, className })} {...props}>
      {leadingIcon}
      {children}
      {trailingIcon}
    </button>
  );
}
