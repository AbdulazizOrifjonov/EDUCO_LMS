import React from 'react';

/**
 * Renders the official EDUCO logo adorned with a 4K 3D festive Santa hat
 * fitted precisely over the scholar mascot head.
 *
 * @param {{
 *   variant?: 'auto' | 'white' | 'dark',
 *   imgClassName?: string,
 *   className?: string,
 *   loading?: 'eager' | 'lazy',
 * }} props
 */
export default function EducoFestiveLogo({
  variant = 'auto',
  imgClassName = 'h-8 w-auto object-contain',
  className = '',
  loading = 'eager',
}) {
  return (
    <span className={`group/logo relative me-3 inline-flex shrink-0 items-center overflow-visible select-none ${className}`}>
      {variant === 'white' ? (
        <img
          src="/educo-logo-white.png"
          alt="EDUCO"
          loading={loading}
          decoding="async"
          className={imgClassName}
        />
      ) : variant === 'dark' ? (
        <img
          src="/educo-logo.png"
          alt="EDUCO"
          loading={loading}
          decoding="async"
          className={imgClassName}
        />
      ) : (
        <>
          <img
            src="/educo-logo.png"
            alt="EDUCO"
            loading={loading}
            decoding="async"
            className={`${imgClassName} dark:hidden`}
          />
          <img
            src="/educo-logo-white.png"
            alt="EDUCO"
            loading={loading}
            decoding="async"
            className={`${imgClassName} hidden dark:block`}
          />
        </>
      )}

      {/* 4K photorealistic 3D velvet Santa hat with curved fur arch fitted cleanly onto 'o' */}
      <img
        src="/santa-hat-4k.webp"
        alt=""
        aria-hidden="true"
        decoding="async"
        style={{
          left: '77.2%',
          top: '-9%',
          width: '30.5%',
          filter: 'drop-shadow(0 2px 4px rgba(2, 6, 23, 0.48))',
        }}
        className="pointer-events-none absolute z-10 h-auto max-w-none origin-center rotate-[11deg] object-contain transition-transform duration-500 ease-out group-hover/logo:rotate-[17deg] group-hover/logo:-translate-y-[1px]"
      />
    </span>
  );
}
