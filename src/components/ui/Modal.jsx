import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

const SIZE_CLASSES = {
  sm: 'sm:max-w-md',
  md: 'sm:max-w-lg',
  lg: 'sm:max-w-2xl',
  xl: 'sm:max-w-4xl',
  '2xl': 'sm:max-w-5xl',
  full: 'sm:max-w-[calc(100vw-2rem)]',
};

export default function Modal({
  isOpen,
  onClose,
  title,
  subtitle,
  children,
  footer,
  size = 'md',
  className = '',
  closeOnBackdrop = true,
  showClose = true,
}) {
  const panelRef = useRef(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!isOpen) return undefined;

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onCloseRef.current?.();
    };

    const prevOverflow = document.body.style.overflow;
    const prevFocus = document.activeElement;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKeyDown);

    // Move focus into the dialog (without popping the mobile keyboard) for keyboard and screen-reader users
    const raf = requestAnimationFrame(() => {
      const panel = panelRef.current;
      if (panel && !panel.contains(document.activeElement)) {
        panel.focus({ preventScroll: true });
      }
    });

    return () => {
      cancelAnimationFrame(raf);
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
      if (prevFocus && typeof prevFocus.focus === 'function') {
        try {
          prevFocus.focus({ preventScroll: true });
        } catch {
          /* element may be gone */
        }
      }
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const modalContent = (
    <div className="fixed inset-0 z-[100] overflow-y-auto overscroll-contain">
      <div
        className="animate-backdrop fixed inset-0 bg-slate-950/50 backdrop-blur-[3px]"
        onClick={() => closeOnBackdrop && onClose?.()}
        aria-hidden="true"
      />

      <div className="flex min-h-full items-end justify-center text-center sm:items-center sm:p-4">
        <div
          ref={panelRef}
          tabIndex={-1}
          role="dialog"
          aria-modal="true"
          aria-label={typeof title === 'string' ? title : undefined}
          className={`animate-modal-sheet relative w-full rounded-t-3xl border border-gray-200/70 bg-white text-left shadow-2xl outline-none rtl:text-right dark:border-white/[0.08] dark:bg-surface-dark-secondary sm:my-8 sm:rounded-2xl ${
            SIZE_CLASSES[size] || SIZE_CLASSES.md
          } ${className}`}
          style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
        >
          {/* Grab handle on mobile sheets */}
          <div className="flex justify-center pt-2.5 sm:hidden" aria-hidden="true">
            <span className="h-1 w-10 rounded-full bg-gray-300 dark:bg-white/15" />
          </div>

          {(title || showClose) && (
            <div className="flex items-start justify-between gap-4 border-b border-gray-100 px-4 pb-3 pt-2 dark:border-white/[0.06] sm:px-6 sm:py-4">
              <div className="min-w-0">
                {title && (
                  <h3 className="text-base font-semibold tracking-tight text-gray-900 dark:text-gray-100 sm:text-lg">{title}</h3>
                )}
                {subtitle && <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400 sm:text-sm">{subtitle}</p>}
              </div>
              {showClose && (
                <button
                  type="button"
                  data-modal-close
                  onClick={onClose}
                  className="-me-1.5 shrink-0 rounded-lg p-1.5 text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-700 dark:hover:bg-white/5 dark:hover:text-gray-200"
                >
                  <X className="h-5 w-5" />
                  <span className="sr-only">Close</span>
                </button>
              )}
            </div>
          )}

          <div className="max-h-[calc(92dvh-110px)] overflow-y-auto overscroll-contain px-4 py-4 sm:max-h-[calc(85vh-130px)] sm:px-6 sm:py-5">
            {children}
          </div>

          {footer && (
            <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-gray-100 bg-gray-50/70 px-4 py-3 dark:border-white/[0.06] dark:bg-white/[0.02] sm:rounded-b-2xl sm:px-6 sm:py-4">
              {footer}
            </div>
          )}
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : null;
}
