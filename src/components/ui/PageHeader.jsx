import React from 'react';

/**
 * Consistent page heading: optional eyebrow, title, description and an actions slot.
 * Stacks on small screens, aligns actions to the right from `sm` up.
 */
export default function PageHeader({ eyebrow, title, description, icon: Icon, actions, className = '', children }) {
  return (
    <div className={`flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between ${className}`}>
      <div className="flex min-w-0 items-start gap-3.5">
        {Icon && (
          <span className="mt-0.5 hidden h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-700 ring-1 ring-inset ring-blue-100 dark:bg-blue-500/10 dark:text-blue-300 dark:ring-blue-400/15 sm:flex">
            <Icon className="h-5 w-5" />
          </span>
        )}
        <div className="min-w-0">
          {eyebrow && (
            <p className="mb-1 text-xs font-medium uppercase tracking-[0.08em] text-gray-500 dark:text-gray-400">{eyebrow}</p>
          )}
          <h1 className="text-balance text-xl font-semibold tracking-tight text-gray-900 dark:text-white sm:text-2xl">
            {title}
          </h1>
          {description && (
            <p className="mt-1 max-w-2xl text-sm leading-relaxed text-gray-500 dark:text-gray-400">{description}</p>
          )}
          {children}
        </div>
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
