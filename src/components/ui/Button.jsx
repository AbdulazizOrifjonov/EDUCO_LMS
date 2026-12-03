import React from 'react';
import { Loader2 } from 'lucide-react';

const VARIANTS = {
  primary:
    'bg-blue-600 text-white shadow-xs hover:bg-blue-700 active:bg-blue-800 focus-visible:ring-blue-500/50 dark:bg-blue-500 dark:hover:bg-blue-400 dark:active:bg-blue-600',
  navy:
    'bg-blue-600 text-white shadow-xs hover:bg-blue-700 active:bg-blue-800 focus-visible:ring-blue-500/50 dark:bg-blue-500 dark:hover:bg-blue-400 dark:active:bg-blue-600',
  danger:
    'bg-brand-red text-white shadow-xs hover:bg-brand-red-dark focus-visible:ring-brand-red/50',
  success:
    'bg-emerald-600 text-white shadow-xs hover:bg-emerald-700 focus-visible:ring-emerald-500/50',
  secondary:
    'border border-gray-200 bg-white text-gray-800 shadow-xs hover:border-gray-300 hover:bg-gray-50 focus-visible:ring-gray-400/40 dark:border-white/10 dark:bg-white/[0.04] dark:text-gray-100 dark:hover:bg-white/[0.08]',
  ghost:
    'bg-transparent text-gray-700 hover:bg-gray-100 focus-visible:ring-gray-400/40 dark:text-gray-300 dark:hover:bg-white/[0.06]',
  outline:
    'border border-gray-300 bg-transparent text-gray-700 hover:bg-gray-50 focus-visible:ring-blue-500/40 dark:border-white/15 dark:text-gray-200 dark:hover:bg-white/[0.05]',
};

const SIZES = {
  sm: 'h-8 min-h-[32px] gap-1.5 rounded-lg px-3 text-xs',
  md: 'h-10 min-h-[40px] gap-2 rounded-xl px-4 text-sm',
  lg: 'h-12 min-h-[48px] gap-2.5 rounded-xl px-5 text-[15px]',
};

export default function Button({
  children,
  variant = 'primary',
  size = 'md',
  isLoading = false,
  disabled = false,
  type = 'button',
  icon: Icon,
  iconPosition = 'left',
  fullWidth = false,
  className = '',
  onClick,
  ...props
}) {
  const isActuallyDisabled = disabled || isLoading;

  const handleClick = (e) => {
    if (isActuallyDisabled) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    onClick?.(e);
  };

  return (
    <button
      type={type}
      disabled={isActuallyDisabled}
      onClick={handleClick}
      aria-busy={isLoading || undefined}
      className={`inline-flex select-none items-center justify-center whitespace-nowrap font-semibold transition-[background-color,border-color,color,box-shadow,transform] duration-150 ease-out focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-white active:scale-[0.98] disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 dark:focus-visible:ring-offset-surface-dark ${
        VARIANTS[variant] || VARIANTS.primary
      } ${SIZES[size] || SIZES.md} ${fullWidth ? 'w-full' : ''} ${className}`}
      {...props}
    >
      {isLoading && <Loader2 className="h-4 w-4 shrink-0 animate-spin" />}
      {!isLoading && Icon && iconPosition === 'left' && <Icon className="h-4 w-4 shrink-0" />}
      <span className="inline-flex min-w-0 shrink-0 items-center justify-center gap-1.5">{children}</span>
      {!isLoading && Icon && iconPosition === 'right' && <Icon className="h-4 w-4 shrink-0" />}
    </button>
  );
}
