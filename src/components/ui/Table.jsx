import React from 'react';
import Skeleton from './Skeleton';

/**
 * Columns with `sticky: 'end'` stay pinned to the row end while a wide table scrolls
 * sideways, so row actions are always reachable. They need a solid background.
 */
const stickyEnd = (col, head) =>
  col?.sticky === 'end'
    ? `sticky right-0 rtl:right-auto rtl:left-0 z-[1] shadow-[-12px_0_12px_-12px_rgba(15,23,42,0.18)] ${
        head
          ? 'bg-gray-50 dark:bg-surface-dark-secondary'
          : 'bg-white group-hover:bg-gray-50 dark:bg-surface-dark-secondary dark:group-hover:bg-surface-dark-tertiary'
      }`
    : '';

export default function Table({
  columns,
  data,
  isLoading = false,
  emptyMessage = 'No records found',
  children,
  className = '',
  dense = false,
}) {
  if (children) {
    return (
      <div className={`w-full overflow-x-auto rounded-2xl border border-gray-200/80 bg-white dark:border-white/[0.07] dark:bg-surface-dark-secondary ${className}`}>
        <table className="w-full text-left rtl:text-right border-collapse text-sm">
          {children}
        </table>
      </div>
    );
  }

  return (
    <div className={`w-full overflow-x-auto rounded-2xl border border-gray-200/80 bg-white dark:border-white/[0.07] dark:bg-surface-dark-secondary ${className}`}>
      <table className="w-full text-left rtl:text-right border-collapse text-sm">
        <thead className="bg-gray-50/80 dark:bg-white/[0.02] border-b border-gray-200/80 dark:border-white/[0.06] text-[11px] font-semibold uppercase tracking-[0.06em] text-gray-500 dark:text-gray-400">
          <tr>
            {columns?.map((col, idx) => (
              <th
                key={col.key || idx}
                className={`${dense ? 'px-2.5 sm:px-3 py-2.5' : 'px-3 sm:px-4 py-3'} ${stickyEnd(col, true)} ${col.className || ''}`}
              >
                {col.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100 dark:divide-white/[0.05] bg-white dark:bg-surface-dark-secondary">
          {isLoading ? (
            Array.from({ length: 4 }).map((_, i) => (
              <tr key={`sk-${i}`} aria-hidden="true">
                {(columns || [null]).map((col, ci) => (
                  <td key={ci} className={dense ? 'px-2.5 sm:px-3 py-3' : 'px-3 sm:px-4 py-3.5'}>
                    <Skeleton className={`h-3.5 ${ci === 0 ? 'w-3/4' : 'w-1/2'}`} />
                  </td>
                ))}
              </tr>
            ))
          ) : !data || data.length === 0 ? (
            <tr>
              <td
                colSpan={columns?.length || 1}
                className="px-4 py-12 text-center text-gray-500 dark:text-gray-400"
              >
                <div className="flex flex-col items-center justify-center gap-1">
                  <p className="text-sm font-medium">{emptyMessage}</p>
                </div>
              </td>
            </tr>
          ) : (
            data.map((row, rowIdx) => (
              <tr
                key={row.id || rowIdx}
                className="group hover:bg-gray-50/80 dark:hover:bg-white/[0.025] transition-colors"
              >
                {columns.map((col, colIdx) => (
                  <td
                    key={col.key || colIdx}
                    className={`${dense ? 'px-2.5 sm:px-3 py-2' : 'px-3 sm:px-4 py-2.5'} text-gray-700 dark:text-gray-200 ${stickyEnd(col, false)} ${col.cellClassName || ''}`}
                  >
                    {col.render ? col.render(row, rowIdx) : row[col.accessor || col.key]}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}

export function TableHeader({ children, className = '' }) {
  return (
    <thead className={`bg-gray-50/80 dark:bg-white/[0.02] border-b border-gray-200/80 dark:border-white/[0.06] text-[11px] font-semibold uppercase tracking-[0.06em] text-gray-500 dark:text-gray-400 ${className}`}>
      {children}
    </thead>
  );
}

export function TableBody({ children, className = '' }) {
  return (
    <tbody className={`divide-y divide-gray-100 dark:divide-white/[0.05] bg-white dark:bg-surface-dark-secondary ${className}`}>
      {children}
    </tbody>
  );
}

export function TableRow({ children, className = '', onClick }) {
  return (
    <tr
      onClick={onClick}
      className={`hover:bg-gray-50/80 dark:hover:bg-white/[0.025] transition-colors ${onClick ? 'cursor-pointer' : ''} ${className}`}
    >
      {children}
    </tr>
  );
}

export function TableHead({ children, className = '' }) {
  return (
    <th className={`px-4 py-3.5 text-left rtl:text-right ${className}`}>
      {children}
    </th>
  );
}

export function TableCell({ children, className = '' }) {
  return (
    <td className={`px-4 py-3.5 text-gray-700 dark:text-gray-200 ${className}`}>
      {children}
    </td>
  );
}

Table.Header = TableHeader;
Table.Body = TableBody;
Table.Row = TableRow;
Table.Head = TableHead;
Table.Cell = TableCell;
