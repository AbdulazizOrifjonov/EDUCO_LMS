import React, { forwardRef } from 'react';

const Textarea = forwardRef(function Textarea(
  {
    label,
    error,
    helperText,
    rows = 4,
    className = '',
    textareaClassName = '',
    disabled = false,
    required = false,
    id,
    ...props
  },
  ref
) {
  const textareaId = id || (label ? `textarea-${label.toLowerCase().replace(/\s+/g, '-')}` : undefined);

  return (
    <div className={`w-full flex flex-col gap-1.5 ${className}`}>
      {label && (
        <label
          htmlFor={textareaId}
          className="text-[13px] font-medium text-gray-700 dark:text-gray-300"
        >
          {label}
          {required && <span className="text-brand-red ml-1">*</span>}
        </label>
      )}

      <textarea
        ref={ref}
        id={textareaId}
        rows={rows}
        disabled={disabled}
        required={required}
        className={`
          w-full rounded-xl border bg-white dark:bg-white/[0.03] text-gray-900 dark:text-gray-100 text-sm shadow-2xs
          p-3 transition-[border-color,box-shadow] duration-150 resize-y
          placeholder-gray-400 dark:placeholder-gray-500
          focus:outline-none focus:ring-4
          disabled:bg-gray-50 dark:disabled:bg-white/[0.02] disabled:cursor-not-allowed disabled:text-gray-400
          ${
            error
              ? 'border-red-400 focus:border-red-500 focus:ring-red-500/15'
              : 'border-gray-300 hover:border-gray-400 dark:border-white/10 dark:hover:border-white/20 focus:border-blue-500 focus:ring-blue-500/15 dark:focus:border-blue-400 dark:focus:ring-blue-400/15'
          }
          ${textareaClassName}
        `}
        {...props}
      />

      {error ? (
        <p className="text-xs text-brand-red dark:text-red-400 font-medium">{error}</p>
      ) : helperText ? (
        <p className="text-xs text-gray-500 dark:text-gray-400">{helperText}</p>
      ) : null}
    </div>
  );
});

export default Textarea;
