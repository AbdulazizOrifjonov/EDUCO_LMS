// src/hooks/useScrollReveal.jsx
import React, { useEffect, useRef, useState } from 'react';

/**
 * Lightweight scroll reveal.
 *
 * All revealed elements share ONE IntersectionObserver and there are no scroll
 * listeners, so scrolling never triggers layout reads. Elements start revealing
 * shortly before they enter the viewport, and each one is observed only once.
 * Users who prefer reduced motion see content immediately (see index.css).
 */

const callbacks = new WeakMap();
let sharedObserver = null;

function getObserver() {
  if (sharedObserver || typeof IntersectionObserver === 'undefined') return sharedObserver;
  sharedObserver = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const reveal = callbacks.get(entry.target);
        sharedObserver.unobserve(entry.target);
        callbacks.delete(entry.target);
        reveal?.();
      }
    },
    // Start a little below the fold so fast scrolling never shows empty space.
    { rootMargin: '0px 0px 160px 0px', threshold: 0 }
  );
  return sharedObserver;
}

export function useScrollReveal() {
  const ref = useRef(null);
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const observer = getObserver();
    if (!observer) {
      setIsVisible(true);
      return undefined;
    }
    callbacks.set(el, () => setIsVisible(true));
    observer.observe(el);
    return () => {
      observer.unobserve(el);
      callbacks.delete(el);
    };
  }, []);

  return [ref, isVisible];
}

export function ScrollReveal({
  children,
  animation = 'up', // 'up', 'left', 'right', 'zoom'
  delay = 0,
  className = '',
  style = {},
  as = 'div',
}) {
  const [ref, isVisible] = useScrollReveal();
  const Component = as;

  const initClass =
    {
      left: 'reveal-init-left',
      right: 'reveal-init-right',
      up: 'reveal-init-up',
      zoom: 'reveal-init-zoom',
    }[animation] || 'reveal-init-up';

  // Short stagger so a row of cards settles quickly and never holds up reading.
  const effectiveDelay = Math.min(Math.max(delay, 0), 120);

  return (
    <Component
      ref={ref}
      style={{ transitionDelay: isVisible ? `${effectiveDelay}ms` : '0ms', ...style }}
      className={`${initClass} ${isVisible ? 'reveal-active' : ''} ${className}`}
    >
      {children}
    </Component>
  );
}

export default ScrollReveal;
