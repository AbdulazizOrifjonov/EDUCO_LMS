import React from 'react';

const VARIANTS = {
  default: 'bg-gray-100 text-gray-700 ring-gray-200/70 dark:bg-white/[0.06] dark:text-gray-300 dark:ring-white/10',
  primary: 'bg-blue-50 text-blue-700 ring-blue-200/70 dark:bg-blue-500/10 dark:text-blue-300 dark:ring-blue-400/20',
  success: 'bg-emerald-50 text-emerald-700 ring-emerald-200/70 dark:bg-emerald-500/10 dark:text-emerald-300 dark:ring-emerald-400/20',
  danger: 'bg-red-50 text-red-700 ring-red-200/70 dark:bg-red-500/10 dark:text-red-300 dark:ring-red-400/20',
  warning: 'bg-amber-50 text-amber-800 ring-amber-200/70 dark:bg-amber-500/10 dark:text-amber-300 dark:ring-amber-400/20',
  info: 'bg-sky-50 text-sky-700 ring-sky-200/70 dark:bg-sky-500/10 dark:text-sky-300 dark:ring-sky-400/20',
  secondary: 'bg-gray-100 text-gray-600 ring-gray-200/70 dark:bg-white/[0.06] dark:text-gray-300 dark:ring-white/10',
  purple: 'bg-violet-50 text-violet-700 ring-violet-200/70 dark:bg-violet-500/10 dark:text-violet-300 dark:ring-violet-400/20',
};

const SIZES = {
  sm: 'text-[11px] px-1.5 py-0.5 gap-1',
  md: 'text-xs px-2 py-0.5 gap-1.5',
  lg: 'text-sm px-2.5 py-1 gap-2',
};

export default function Badge({ children, variant = 'default', size = 'md', className = '', icon: Icon, ...props }) {
  return (
    <span
      className={`inline-flex items-center whitespace-nowrap rounded-md font-medium ring-1 ring-inset ${
        VARIANTS[variant] || VARIANTS.default
      } ${SIZES[size] || SIZES.md} ${className}`}
      {...props}
    >
      {Icon && <Icon className="h-3.5 w-3.5 shrink-0" />}
      <span>{children}</span>
    </span>
  );
}
