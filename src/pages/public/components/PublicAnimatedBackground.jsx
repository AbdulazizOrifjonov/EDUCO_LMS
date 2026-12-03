// src/pages/public/components/PublicAnimatedBackground.jsx
import React from 'react';

/**
 * Calm, static page background for the public website.
 *
 * Earlier versions animated several huge blurred orbs, a light beam and two dozen
 * glowing particles inside a fixed layer. That forced the browser to repaint a
 * full-screen blur on every frame and made scrolling stutter on phones. This
 * version paints once: a soft tint at the top of the page and nothing that moves.
 */
export default function PublicAnimatedBackground() {
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 select-none">
      <div className="absolute inset-0 bg-slate-50 dark:bg-[#0b1220]" />
      <div
        className="absolute inset-x-0 top-0 h-[70vh] opacity-100 dark:opacity-60"
        style={{
          backgroundImage:
            'radial-gradient(60% 55% at 50% 0%, rgba(18, 61, 120, 0.08) 0%, rgba(18, 61, 120, 0) 70%)',
        }}
      />
    </div>
  );
}
