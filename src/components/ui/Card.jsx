import React from 'react';

const VARIANTS = {
  default: 'bg-white dark:bg-surface-dark-secondary border border-gray-200/80 dark:border-white/[0.07] shadow-card',
  outlined: 'bg-white dark:bg-surface-dark-secondary border border-gray-200 dark:border-white/10',
  elevated: 'bg-white dark:bg-surface-dark-secondary border border-gray-200/70 dark:border-white/[0.07] shadow-card-hover',
  flat: 'bg-gray-50 dark:bg-surface-dark-tertiary border-0',
};

const Card = React.forwardRef(function Card(
  {
    children,
    className = '',
    title,
    subtitle,
    headerAction,
    footer,
    variant = 'default',
    noPadding = false,
    overflow = 'hidden',
    onClick,
    ...props
  },
  ref
) {
  const hasHeader = title || subtitle || headerAction;
  const hasCustomPadding = /\b(p|px|py)-\d+(\.\d+)?\b/.test(className);
  const paddingClass = noPadding || hasCustomPadding ? '' : 'p-4 sm:p-5';
  const interactive = onClick ? 'card-interactive cursor-pointer hover:border-gray-300 dark:hover:border-white/15' : '';

  const shell = `rounded-2xl ${overflow === 'hidden' ? 'overflow-hidden' : 'overflow-visible'} transition-colors duration-150 ${
    VARIANTS[variant] || VARIANTS.default
  } ${interactive}`;

  if (!hasHeader && !footer) {
    return (
      <div ref={ref} onClick={onClick} className={`${shell} ${paddingClass} ${className}`} {...props}>
        {children}
      </div>
    );
  }

  return (
    <div ref={ref} onClick={onClick} className={`${shell} ${className}`} {...props}>
      {hasHeader && (
        <div className="flex min-w-0 items-center justify-between gap-3 border-b border-gray-100 px-4 py-3.5 dark:border-white/[0.06] sm:px-5 sm:py-4">
          <div className="min-w-0 flex-1">
            {title && (
              <h3 className="truncate text-[15px] font-semibold tracking-tight text-gray-900 dark:text-gray-100">{title}</h3>
            )}
            {subtitle && <p className="mt-0.5 truncate text-xs text-gray-500 dark:text-gray-400">{subtitle}</p>}
          </div>
          {headerAction && <div className="shrink-0">{headerAction}</div>}
        </div>
      )}

      <div className={paddingClass}>{children}</div>

      {footer && (
        <div className="border-t border-gray-100 bg-gray-50/70 px-4 py-3 dark:border-white/[0.06] dark:bg-white/[0.02] sm:px-5">
          {footer}
        </div>
      )}
    </div>
  );
});

export default Card;
