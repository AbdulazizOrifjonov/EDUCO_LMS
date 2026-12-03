import React from 'react';

/**
 * Row of neutral pill shortcuts. Scrolls horizontally on phones, wraps on larger screens.
 * items: [{ label, icon, onClick }]
 */
export default function QuickActions({ items = [], className = '' }) {
  if (!items.length) return null;
  return (
    <div
      className={`no-scrollbar -mx-3 flex items-center gap-2 overflow-x-auto px-3 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 ${className}`}
    >
      {items.map(({ label, icon: Icon, onClick }) => (
        <button
          key={label}
          type="button"
          onClick={onClick}
          className="inline-flex h-9 shrink-0 items-center gap-2 rounded-full border border-gray-200 bg-white px-3.5 text-[13px] font-medium text-gray-700 shadow-2xs transition-colors hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 dark:border-white/10 dark:bg-white/[0.03] dark:text-gray-200 dark:hover:border-blue-400/30 dark:hover:bg-blue-500/10 dark:hover:text-blue-200"
        >
          {Icon && <Icon className="h-4 w-4 opacity-70" />}
          {label}
        </button>
      ))}
    </div>
  );
}
