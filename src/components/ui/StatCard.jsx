import React from 'react';
import { ArrowUpRight } from 'lucide-react';
import useCountUp from '@/hooks/useCountUp';

const TONES = {
  blue: 'bg-blue-50 text-blue-700 ring-blue-100 dark:bg-blue-500/10 dark:text-blue-300 dark:ring-blue-400/15',
  emerald: 'bg-emerald-50 text-emerald-700 ring-emerald-100 dark:bg-emerald-500/10 dark:text-emerald-300 dark:ring-emerald-400/15',
  amber: 'bg-amber-50 text-amber-700 ring-amber-100 dark:bg-amber-500/10 dark:text-amber-300 dark:ring-amber-400/15',
  violet: 'bg-violet-50 text-violet-700 ring-violet-100 dark:bg-violet-500/10 dark:text-violet-300 dark:ring-violet-400/15',
  rose: 'bg-rose-50 text-rose-700 ring-rose-100 dark:bg-rose-500/10 dark:text-rose-300 dark:ring-rose-400/15',
  sky: 'bg-sky-50 text-sky-700 ring-sky-100 dark:bg-sky-500/10 dark:text-sky-300 dark:ring-sky-400/15',
  slate: 'bg-gray-100 text-gray-700 ring-gray-200 dark:bg-white/5 dark:text-gray-300 dark:ring-white/10',
};

/**
 * Metric tile. Renders as a button when `onClick` is provided.
 */
export default function StatCard({ label, value, hint, icon: Icon, tone = 'blue', onClick, suffix, className = '', style }) {
  const animated = useCountUp(value);
  const display = typeof animated === 'number' ? animated.toLocaleString('ru-RU').replace(/ /g, ' ') : animated;
  const Tag = onClick ? 'button' : 'div';

  return (
    <Tag
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      style={style}
      className={`surface group relative flex min-w-0 flex-col p-4 text-start sm:p-5 ${
        onClick ? 'card-interactive cursor-pointer hover:border-gray-300 dark:hover:border-white/15' : ''
      } ${className}`}
    >
      <div className="flex items-start justify-between gap-3">
        <span className="min-w-0 text-[13px] font-medium leading-snug text-gray-500 [overflow-wrap:anywhere] dark:text-gray-400">{label}</span>
        {Icon && (
          <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ring-1 ring-inset ${TONES[tone] || TONES.blue}`}>
            <Icon className="h-4 w-4" />
          </span>
        )}
      </div>
      <div className="mt-3 flex items-baseline gap-1.5">
        <span className="stat-value text-2xl font-semibold text-gray-900 dark:text-white sm:text-[28px]">{display}</span>
        {suffix && <span className="text-sm font-medium text-gray-400">{suffix}</span>}
      </div>
      {hint && (
        <div className="mt-1.5 flex min-w-0 items-center gap-1 text-xs text-gray-500 dark:text-gray-400">
          <span className="truncate">{hint}</span>
          {onClick && (
            <ArrowUpRight className="ms-auto h-3.5 w-3.5 shrink-0 text-gray-300 transition-all duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-blue-600 dark:text-gray-600 dark:group-hover:text-blue-300" />
          )}
        </div>
      )}
    </Tag>
  );
}
