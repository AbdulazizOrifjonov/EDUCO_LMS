import { useEffect, useRef, useState } from 'react';

export function prefersReducedMotion() {
  if (import.meta.env?.MODE === 'test') return true;
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

/** Animates a number from its previous value to `target` (ease-out), respecting reduced motion. */
export default function useCountUp(target, duration = 700) {
  const numeric = typeof target === 'number' && Number.isFinite(target);
  const [value, setValue] = useState(numeric && !prefersReducedMotion() ? 0 : target);
  const fromRef = useRef(0);

  useEffect(() => {
    if (!numeric) {
      setValue(target);
      return undefined;
    }
    if (typeof window === 'undefined' || typeof requestAnimationFrame === 'undefined' || prefersReducedMotion()) {
      setValue(target);
      fromRef.current = target;
      return undefined;
    }
    const from = fromRef.current;
    if (from === target) {
      setValue(target);
      return undefined;
    }
    const start = window.performance.now();
    let raf;
    const tick = (now) => {
      const p = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      setValue(Math.round(from + (target - from) * eased));
      if (p < 1) raf = requestAnimationFrame(tick);
      else fromRef.current = target;
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      fromRef.current = target;
    };
  }, [target, numeric, duration]);

  return value;
}
