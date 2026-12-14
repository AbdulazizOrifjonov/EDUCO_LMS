import React, { useEffect, useRef } from 'react';

const MAX_DPR = 2;
const REDUCED_FLAKE_COUNT = 28;

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

/**
 * Generates realistic multi-depth snowflakes:
 * - layer 0 (far): tiny crisp ice dust
 * - layer 1 (mid): soft radial snowflakes
 * - layer 2 (near): larger soft-focus bokeh & delicate 6-branch crystalline flakes
 */
function createFlake(width, height, randomY = true) {
  const roll = Math.random();
  const layer = roll < 0.46 ? 0 : roll < 0.84 ? 1 : 2;

  let radius;
  let speedY;
  let alpha;
  let isCrystal = false;

  if (layer === 0) {
    radius = 0.9 + Math.random() * 1.1;
    speedY = 18 + Math.random() * 16;
    alpha = 0.35 + Math.random() * 0.35;
  } else if (layer === 1) {
    radius = 2.0 + Math.random() * 1.7;
    speedY = 32 + Math.random() * 22;
    alpha = 0.55 + Math.random() * 0.35;
    isCrystal = Math.random() < 0.22;
  } else {
    radius = 3.8 + Math.random() * 3.0;
    speedY = 48 + Math.random() * 28;
    alpha = 0.42 + Math.random() * 0.38;
    isCrystal = Math.random() < 0.38;
  }

  return {
    layer,
    x: Math.random() * width,
    y: randomY ? Math.random() * height : -radius * 3 - Math.random() * 24,
    radius,
    speedY,
    alpha,
    isCrystal,
    swayAmp: (layer === 0 ? 8 : layer === 1 ? 16 : 24) * (0.6 + Math.random() * 0.8),
    swayFreq: 0.45 + Math.random() * 0.85,
    phase: Math.random() * Math.PI * 2,
    rotation: Math.random() * Math.PI * 2,
    spin: (Math.random() - 0.5) * (isCrystal ? 0.9 : 0.2),
    twinklePhase: Math.random() * Math.PI * 2,
    twinkleSpeed: 1.2 + Math.random() * 1.8,
  };
}

function drawCrystalFlake(ctx, x, y, r, rotation, alpha, isDark) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rotation);
  ctx.globalAlpha = alpha;
  ctx.lineCap = 'round';

  ctx.strokeStyle = isDark ? 'rgba(232, 244, 255, 0.95)' : 'rgba(130, 178, 232, 0.85)';
  ctx.lineWidth = Math.max(0.75, r * 0.16);

  for (let i = 0; i < 6; i += 1) {
    ctx.rotate(Math.PI / 3);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -r);
    // Tiny crystal side branches
    const branchY = -r * 0.58;
    const branchLen = r * 0.32;
    ctx.moveTo(0, branchY);
    ctx.lineTo(-branchLen * 0.65, branchY - branchLen * 0.65);
    ctx.moveTo(0, branchY);
    ctx.lineTo(branchLen * 0.65, branchY - branchLen * 0.65);
    ctx.stroke();
  }

  if (!isDark) {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.beginPath();
    ctx.arc(0, 0, Math.max(0.8, r * 0.22), 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

function drawSoftFlake(ctx, x, y, r, alpha, isDark) {
  const grad = ctx.createRadialGradient(x, y, 0, x, y, r);
  if (isDark) {
    grad.addColorStop(0, `rgba(255, 255, 255, ${alpha})`);
    grad.addColorStop(0.5, `rgba(224, 242, 254, ${alpha * 0.68})`);
    grad.addColorStop(1, 'rgba(186, 230, 253, 0)');
  } else {
    grad.addColorStop(0, `rgba(255, 255, 255, ${Math.min(1, alpha + 0.15)})`);
    grad.addColorStop(0.55, `rgba(191, 219, 254, ${alpha * 0.78})`);
    grad.addColorStop(0.85, `rgba(125, 174, 228, ${alpha * 0.34})`);
    grad.addColorStop(1, 'rgba(125, 174, 228, 0)');
  }

  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

export default function NewYearSnowfall() {
  const canvasRef = useRef(null);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return undefined;

    const canvas = canvasRef.current;
    if (!canvas) return undefined;

    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    const prefersReducedMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let isDark = document.documentElement.classList.contains('dark');
    let width = window.innerWidth || 1280;
    let height = window.innerHeight || 720;
    let dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);

    const getTargetCount = (w) => {
      if (prefersReducedMotion) return REDUCED_FLAKE_COUNT;
      return clamp(Math.round((w / 1440) * 96), 44, 115);
    };

    let flakes = [];
    const syncCanvasSize = () => {
      width = window.innerWidth || 1280;
      height = window.innerHeight || 720;
      dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const targetCount = getTargetCount(width);
      if (flakes.length < targetCount) {
        while (flakes.length < targetCount) {
          flakes.push(createFlake(width, height, true));
        }
      } else if (flakes.length > targetCount) {
        flakes = flakes.slice(0, targetCount);
      }
    };

    syncCanvasSize();

    // Subtle cursor breeze state
    const pointer = { x: -9999, y: -9999, vx: 0, lastX: null };
    const handlePointerMove = (e) => {
      if (pointer.lastX !== null) {
        pointer.vx = clamp((e.clientX - pointer.lastX) * 0.35, -18, 18);
      }
      pointer.x = e.clientX;
      pointer.y = e.clientY;
      pointer.lastX = e.clientX;
    };

    const themeObserver =
      typeof MutationObserver === 'function'
        ? new MutationObserver(() => {
            isDark = document.documentElement.classList.contains('dark');
          })
        : null;

    if (themeObserver) {
      themeObserver.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ['class'],
      });
    }

    const renderFrame = (timeSec, dt) => {
      ctx.clearRect(0, 0, width, height);

      // Natural layered winter breeze
      const globalWind =
        Math.sin(timeSec * 0.22) * 14 +
        Math.sin(timeSec * 0.53 + 1.3) * 7;

      // Decay cursor breeze gently
      pointer.vx *= 0.94;

      for (let i = 0; i < flakes.length; i += 1) {
        const f = flakes[i];

        if (dt > 0) {
          const depthWindFactor = f.layer === 0 ? 0.5 : f.layer === 1 ? 0.85 : 1.15;
          const swayVx = Math.cos(timeSec * f.swayFreq + f.phase) * f.swayAmp;

          // Subtle air current near the pointer
          let pointerPush = 0;
          const dx = f.x - pointer.x;
          const dy = f.y - pointer.y;
          const distSq = dx * dx + dy * dy;
          if (distSq < 110 * 110 && distSq > 1) {
            const influence = 1 - Math.sqrt(distSq) / 110;
            pointerPush = (dx > 0 ? 1 : -1) * influence * 28 + pointer.vx * influence * 1.4;
          }

          f.x += (globalWind * depthWindFactor + swayVx + pointerPush) * dt;
          f.y += f.speedY * dt;
          f.rotation += f.spin * dt;

          // Wrap horizontally
          if (f.x > width + f.radius * 3) {
            f.x = -f.radius * 3;
          } else if (f.x < -f.radius * 3) {
            f.x = width + f.radius * 3;
          }

          // Respawn above viewport when reaching bottom
          if (f.y > height + f.radius * 3) {
            flakes[i] = createFlake(width, height, false);
          }
        }

        const twinkle =
          0.82 + 0.18 * Math.sin(timeSec * f.twinkleSpeed + f.twinklePhase);
        const alpha = clamp(f.alpha * twinkle, 0.15, 0.95);

        if (f.isCrystal && f.radius >= 2.2) {
          drawCrystalFlake(ctx, f.x, f.y, f.radius * 1.55, f.rotation, alpha, isDark);
        } else {
          drawSoftFlake(ctx, f.x, f.y, f.radius * (f.layer === 2 ? 1.4 : 1.15), alpha, isDark);
        }
      }
    };

    if (prefersReducedMotion) {
      renderFrame(0, 0);
    }

    const getNow = () =>
      typeof window.performance?.now === 'function' ? window.performance.now() : Date.now();

    let rafId = null;
    let lastTs = getNow();

    const tick = (now) => {
      if (document.hidden) {
        lastTs = now;
        rafId = window.requestAnimationFrame(tick);
        return;
      }
      const dt = Math.min((now - lastTs) / 1000, 0.05);
      lastTs = now;
      renderFrame(now / 1000, dt);
      rafId = window.requestAnimationFrame(tick);
    };

    const handleVisibilityChange = () => {
      if (!document.hidden) {
        lastTs = getNow();
      }
    };

    window.addEventListener('resize', syncCanvasSize, { passive: true });
    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    document.addEventListener('visibilitychange', handleVisibilityChange);

    if (!prefersReducedMotion && typeof window.requestAnimationFrame === 'function') {
      rafId = window.requestAnimationFrame(tick);
    }

    return () => {
      if (rafId !== null && typeof window.cancelAnimationFrame === 'function') {
        window.cancelAnimationFrame(rafId);
      }
      window.removeEventListener('resize', syncCanvasSize);
      window.removeEventListener('pointermove', handlePointerMove);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (themeObserver) themeObserver.disconnect();
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      data-testid="new-year-snowfall"
      className="pointer-events-none fixed inset-0 z-[45] select-none"
    />
  );
}
