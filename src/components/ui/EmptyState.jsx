import React from 'react';
import { FolderOpen } from 'lucide-react';
import Button from './Button';

export default function EmptyState({
  icon: Icon = FolderOpen,
  title = 'No items found',
  description = 'There are no items to display at this time.',
  actionText,
  onAction,
  actionIcon,
  actionVariant = 'primary',
  className = '',
}) {
  return (
    <div
      className={`animate-fade-in flex flex-col items-center justify-center rounded-2xl border border-dashed border-gray-200 bg-gray-50/60 px-6 py-10 text-center dark:border-white/10 dark:bg-white/[0.02] md:py-12 ${className}`}
    >
      <div className="relative mb-4">
        <span className="absolute inset-0 -m-2 rounded-full bg-blue-100/60 dark:bg-blue-500/10" aria-hidden="true" />
        <span className="relative flex h-12 w-12 items-center justify-center rounded-full bg-white text-blue-600 shadow-xs ring-1 ring-gray-200 dark:bg-surface-dark-tertiary dark:text-blue-300 dark:ring-white/10">
          <Icon className="h-5 w-5" />
        </span>
      </div>

      <h3 className="text-[15px] font-semibold text-gray-900 dark:text-gray-100">{title}</h3>

      {description && <p className="mt-1 max-w-sm text-sm leading-relaxed text-gray-500 dark:text-gray-400">{description}</p>}

      {actionText && onAction && (
        <Button onClick={onAction} variant={actionVariant} icon={actionIcon} size="sm" className="mt-5">
          {actionText}
        </Button>
      )}
    </div>
  );
}
