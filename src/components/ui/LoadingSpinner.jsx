import React from 'react';
import { Loader2 } from 'lucide-react';

const SIZE_CLASSES = {
  xs: 'w-3 h-3',
  sm: 'w-4 h-4',
  md: 'w-6 h-6',
  lg: 'w-8 h-8',
  xl: 'w-12 h-12',
};

const COLOR_CLASSES = {
  primary: 'text-blue-600 dark:text-blue-300',
  danger: 'text-brand-red dark:text-red-400',
  white: 'text-white',
  gray: 'text-gray-400 dark:text-gray-500',
  current: 'text-current',
};

export default function LoadingSpinner({ size = 'md', color = 'primary', className = '', text = '', fullPage = false }) {
  if (fullPage) {
    return (
      <div
        className="flex min-h-screen w-full flex-col items-center justify-center gap-5 bg-surface-light transition-colors duration-200 dark:bg-surface-dark"
        role="status"
        aria-live="polite"
      >
        <img src="/educo-logo.png" alt="EDUCO" className="h-9 w-auto animate-fade-in object-contain dark:hidden" />
        <img src="/educo-logo-white.png" alt="EDUCO" className="hidden h-9 w-auto animate-fade-in object-contain dark:block" />
        <div className="relative h-1 w-40 overflow-hidden rounded-full bg-gray-200 dark:bg-white/10">
          <span className="absolute inset-y-0 left-0 w-1/3 animate-loader-bar rounded-full bg-blue-600 dark:bg-blue-400" />
        </div>
        {text && <span className="sr-only">{text}</span>}
      </div>
    );
  }

  return (
    <div className={`inline-flex flex-col items-center justify-center gap-2 ${className}`} role="status">
      <Loader2 className={`animate-spin ${SIZE_CLASSES[size] || SIZE_CLASSES.md} ${COLOR_CLASSES[color] || COLOR_CLASSES.primary}`} />
      {text && <span className="text-xs font-medium text-gray-500 dark:text-gray-400">{text}</span>}
    </div>
  );
}
