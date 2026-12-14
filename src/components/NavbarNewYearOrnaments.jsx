import React, { useEffect, useId, useState, useCallback } from 'react';
import { Volume2, VolumeX, BellRing } from 'lucide-react';
import {
  ensureFestiveAudioUnlocked,
  playOrnamentSound,
  setFestiveAudioMuted,
  subscribeFestiveAudioState,
  unlockFestiveAudio,
} from '@/utils/festiveSound';

const PINE_CLUSTERS = [
  { cx: 14, tilt: -24 },
  { cx: 34, tilt: 16 },
  { cx: 54, tilt: -18 },
  { cx: 74, tilt: 19 },
  { cx: 95, tilt: -14 },
  { cx: 116, tilt: 21 },
  { cx: 138, tilt: -17 },
  { cx: 160, tilt: 15 },
  { cx: 182, tilt: -20 },
  { cx: 204, tilt: 18 },
  { cx: 226, tilt: -15 },
  { cx: 248, tilt: 20 },
  { cx: 270, tilt: -22 },
  { cx: 290, tilt: 14 },
];

const SEGMENT_COUNT = 7;

function SparkleBurstSvg({ cx, cy }) {
  return (
    <g transform={`translate(${cx}, ${cy})`} className="pointer-events-none">
      <g className="ornament-sparkle-pop">
        <path
          d="M0 -13 L1.8 -3.2 L11 0 L1.8 3.2 L0 13 L-1.8 3.2 L-11 0 L-1.8 -3.2 Z"
          fill="#fef08a"
          opacity="0.95"
        />
        <circle cx="-11" cy="-9" r="1.5" fill="#fde047" />
        <circle cx="12" cy="-7" r="1.3" fill="#bae6fd" />
        <circle cx="9" cy="10" r="1.4" fill="#fca5a5" />
      </g>
    </g>
  );
}

/**
 * Individual HTML+SVG 3D hanging ornament hit target so hover/pointer/click
 * triggers reliably in every browser regardless of parent pointer-events-none.
 */
function HangingOrnamentButton({
  id,
  kind,
  noteIndex,
  leftPx,
  swayClass,
  activeCount,
  onTrigger,
  children,
}) {
  return (
    <button
      type="button"
      tabIndex={-1}
      aria-label="Archa o'yinchoq"
      style={{ left: `${leftPx}px`, pointerEvents: 'auto' }}
      onMouseEnter={() => onTrigger(id, kind, noteIndex, false)}
      onPointerEnter={() => onTrigger(id, kind, noteIndex, false)}
      onClick={(e) => {
        e.stopPropagation();
        onTrigger(id, kind, noteIndex, true);
      }}
      className="group/orn pointer-events-auto absolute top-0 flex h-[54px] w-[36px] cursor-pointer items-start justify-center border-0 bg-transparent p-0 focus:outline-none"
    >
      <svg
        viewBox="0 0 36 54"
        width="36"
        height="54"
        fill="none"
        className="h-[54px] w-[36px] overflow-visible"
        aria-hidden="true"
      >
        <g className={swayClass}>
          <g key={activeCount} className={activeCount > 0 ? 'ornament-hover-jingle' : ''}>
            {children}
          </g>
        </g>
        {activeCount > 0 && <SparkleBurstSvg key={`sp-${activeCount}`} cx={18} cy={31} />}
      </svg>
    </button>
  );
}

function GarlandSegment3D({ uid, variant = 0, activeMap, onTrigger }) {
  const red3D = `${uid}-red3d`;
  const gold3D = `${uid}-gold3d`;
  const bell3D = `${uid}-bell3d`;
  const bellInner = `${uid}-bellInner`;
  const emerald3D = `${uid}-emerald3d`;
  const sapphire3D = `${uid}-sapphire3d`;
  const cap3D = `${uid}-cap3d`;
  const pineDark = `${uid}-pineDark`;
  const shadowFilter = `${uid}-shadow`;
  const rimGrad = `${uid}-rim`;

  const baubleThemeLeft = variant % 2 === 0 ? red3D : sapphire3D;
  const baubleThemeRight = variant % 2 === 0 ? emerald3D : red3D;
  const baseNote = variant * 4;

  return (
    <div className="relative h-[56px] w-[300px] shrink-0 select-none">
      {/* Shared gradient definitions & passive pine swag + twinkling lights */}
      <svg
        viewBox="0 0 300 54"
        width="300"
        height="54"
        fill="none"
        className="pointer-events-none h-[54px] w-[300px] overflow-visible"
        aria-hidden="true"
      >
        <defs>
          <filter id={shadowFilter} x="-35%" y="-25%" width="170%" height="180%">
            <feDropShadow dx="0" dy="3.5" stdDeviation="2.2" floodColor="#020617" floodOpacity="0.34" />
          </filter>

          <linearGradient id={pineDark} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#052e16" />
            <stop offset="55%" stopColor="#166534" />
            <stop offset="100%" stopColor="#4ade80" stopOpacity="0.85" />
          </linearGradient>

          <linearGradient id={cap3D} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#854d0e" />
            <stop offset="28%" stopColor="#fef08a" />
            <stop offset="55%" stopColor="#facc15" />
            <stop offset="85%" stopColor="#a16207" />
            <stop offset="100%" stopColor="#713f12" />
          </linearGradient>

          <radialGradient id={red3D} cx="32%" cy="28%" r="72%" fx="28%" fy="24%">
            <stop offset="0%" stopColor="#fff1f2" />
            <stop offset="14%" stopColor="#fca5a5" />
            <stop offset="40%" stopColor="#e11d48" />
            <stop offset="76%" stopColor="#9f1239" />
            <stop offset="94%" stopColor="#4c0519" />
            <stop offset="100%" stopColor="#881337" />
          </radialGradient>

          <radialGradient id={emerald3D} cx="32%" cy="28%" r="72%" fx="28%" fy="24%">
            <stop offset="0%" stopColor="#ecfdf5" />
            <stop offset="16%" stopColor="#6ee7b7" />
            <stop offset="44%" stopColor="#059669" />
            <stop offset="78%" stopColor="#065f46" />
            <stop offset="94%" stopColor="#022c22" />
            <stop offset="100%" stopColor="#064e3b" />
          </radialGradient>

          <radialGradient id={sapphire3D} cx="32%" cy="28%" r="72%" fx="28%" fy="24%">
            <stop offset="0%" stopColor="#eff6ff" />
            <stop offset="16%" stopColor="#93c5fd" />
            <stop offset="44%" stopColor="#2563eb" />
            <stop offset="78%" stopColor="#1e40af" />
            <stop offset="94%" stopColor="#172554" />
            <stop offset="100%" stopColor="#1e3a8a" />
          </radialGradient>

          <linearGradient id={bell3D} x1="0" y1="0" x2="1" y2="0.2">
            <stop offset="0%" stopColor="#78350f" />
            <stop offset="22%" stopColor="#fbbf24" />
            <stop offset="42%" stopColor="#fef9c3" />
            <stop offset="64%" stopColor="#eab308" />
            <stop offset="88%" stopColor="#92400e" />
            <stop offset="100%" stopColor="#451a03" />
          </linearGradient>

          <radialGradient id={bellInner} cx="50%" cy="40%" r="60%">
            <stop offset="0%" stopColor="#451a03" />
            <stop offset="100%" stopColor="#1c0d02" />
          </radialGradient>

          <radialGradient id={gold3D} cx="35%" cy="30%" r="72%">
            <stop offset="0%" stopColor="#fefce8" />
            <stop offset="30%" stopColor="#facc15" />
            <stop offset="75%" stopColor="#b45309" />
            <stop offset="100%" stopColor="#78350f" />
          </radialGradient>

          <linearGradient id={rimGrad} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="rgba(255,255,255,0)" />
            <stop offset="100%" stopColor="rgba(255,255,255,0.45)" />
          </linearGradient>
        </defs>

        {/* Evergreen Pine Swag & Twisted Gold Cord */}
        <path
          d="M0 1.5 Q75 14 150 3.5 Q225 14 300 1.5"
          stroke="#052e16"
          strokeWidth="3.2"
          strokeLinecap="round"
          opacity="0.95"
        />
        <path
          d="M0 2 Q75 14.5 150 4 Q225 14.5 300 2"
          stroke="#facc15"
          strokeWidth="0.9"
          strokeDasharray="3.5 5"
          opacity="0.72"
        />

        {PINE_CLUSTERS.map((cluster, idx) => {
          const half = cluster.cx <= 150 ? cluster.cx / 150 : (cluster.cx - 150) / 150;
          const curveY = 1.5 + Math.sin(half * Math.PI) * 7.8;
          return (
            <g key={idx} transform={`translate(${cluster.cx}, ${curveY.toFixed(1)}) rotate(${cluster.tilt})`}>
              <path
                d="M0 0 L-6 9 M0 0 L0 11 M0 0 L6 9"
                stroke={`url(#${pineDark})`}
                strokeWidth="1.9"
                strokeLinecap="round"
              />
              <path
                d="M-2.5 1.5 L-8 6.5 M2.5 1.5 L8 6.5"
                stroke="#15803d"
                strokeWidth="1.25"
                strokeLinecap="round"
                opacity="0.88"
              />
              {idx % 2 === 0 && <circle cx="0" cy="10.2" r="0.8" fill="#f8fafc" opacity="0.75" />}
            </g>
          );
        })}

        {/* Twinkling Fairy Bulbs */}
        <g className="fairy-twinkle-1 text-amber-300">
          <circle cx="24" cy="6.5" r="5" fill="#fef08a" opacity="0.28" />
          <circle cx="24" cy="6.5" r="2.5" fill="#fde047" />
          <circle cx="23.2" cy="5.7" r="0.8" fill="#ffffff" />
        </g>
        <g className="fairy-twinkle-2 text-rose-400">
          <circle cx="112" cy="9.5" r="4.8" fill="#fda4af" opacity="0.26" />
          <circle cx="112" cy="9.5" r="2.4" fill="#fb7185" />
          <circle cx="111.2" cy="8.7" r="0.75" fill="#fff1f2" />
        </g>
        <g className="fairy-twinkle-3 text-sky-300">
          <circle cx="188" cy="9.5" r="4.8" fill="#bae6fd" opacity="0.26" />
          <circle cx="188" cy="9.5" r="2.4" fill="#38bdf8" />
          <circle cx="187.2" cy="8.7" r="0.75" fill="#f0f9ff" />
        </g>
        <g className="fairy-twinkle-1 text-emerald-300">
          <circle cx="272" cy="6.5" r="4.8" fill="#a7f3d0" opacity="0.26" />
          <circle cx="272" cy="6.5" r="2.4" fill="#34d399" />
          <circle cx="271.2" cy="5.7" r="0.75" fill="#ecfdf5" />
        </g>
      </svg>

      {/* 1. Left 3D Glossy Glass Sphere Bauble */}
      <HangingOrnamentButton
        id={`seg-${variant}-left`}
        kind="glass"
        noteIndex={baseNote}
        leftPx={32}
        swayClass="ornament-sway-a"
        activeCount={activeMap[`seg-${variant}-left`] || 0}
        onTrigger={onTrigger}
      >
        <g filter={`url(#${shadowFilter})`}>
          <line x1="18" y1="7" x2="18" y2="17" stroke="#facc15" strokeWidth="1.2" />
          <circle cx="18" cy="17.5" r="2.1" stroke="#fef08a" strokeWidth="1.1" fill="none" />
          <rect x="14.2" y="18.6" width="7.6" height="3.8" rx="1.2" fill={`url(#${cap3D})`} />
          <circle cx="18" cy="33" r="11.2" fill={`url(#${baubleThemeLeft})`} />
          <path
            d="M7.3 33.4 Q18 37.8 28.7 33.4"
            stroke="rgba(254, 240, 138, 0.72)"
            strokeWidth="1.05"
            strokeDasharray="2.2 1.8"
          />
          <ellipse
            cx="13.6"
            cy="28"
            rx="3.4"
            ry="2.2"
            transform="rotate(-32 13.6 28)"
            fill="rgba(255,255,255,0.68)"
          />
          <circle cx="11.8" cy="30.6" r="1.1" fill="rgba(255,255,255,0.85)" />
          <path
            d="M10.8 40.5 A10 10 0 0 0 25.2 40.5"
            stroke={`url(#${rimGrad})`}
            strokeWidth="1.4"
            strokeLinecap="round"
          />
        </g>
      </HangingOrnamentButton>

      {/* 2. Center-Left 3D Sculpted Gold Christmas Jingle Bell */}
      <HangingOrnamentButton
        id={`seg-${variant}-bell`}
        kind="bell"
        noteIndex={baseNote + 1}
        leftPx={106}
        swayClass="ornament-sway-b"
        activeCount={activeMap[`seg-${variant}-bell`] || 0}
        onTrigger={onTrigger}
      >
        <g filter={`url(#${shadowFilter})`}>
          <line x1="18" y1="8" x2="18" y2="16" stroke="#facc15" strokeWidth="1.2" />
          <path d="M18 16 C13 13 10 16.5 15 18.5 Z" fill="#dc2626" />
          <path d="M18 16 C23 13 26 16.5 21 18.5 Z" fill="#b91c1c" />
          <circle cx="18" cy="16.5" r="2" fill="#ef4444" />
          <path
            d="M18 17.5 C12.2 17.8 10.5 23.2 9.6 28.4 C8.8 32.8 6.5 36.2 5.5 37.8 L30.5 37.8 C29.5 36.2 27.2 32.8 26.4 28.4 C25.5 23.2 23.8 17.8 18 17.5 Z"
            fill={`url(#${bell3D})`}
          />
          <ellipse cx="18" cy="37.9" rx="12.5" ry="2.7" fill={`url(#${bellInner})`} />
          <ellipse cx="18" cy="37.6" rx="12.4" ry="2.4" stroke="#fef08a" strokeWidth="0.9" fill="none" />
          <circle cx="18" cy="40.6" r="2.7" fill={`url(#${gold3D})`} />
          <path
            d="M14.5 20.5 C13.3 25 12.8 30.2 10.8 35.4"
            stroke="rgba(255,255,255,0.65)"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
        </g>
      </HangingOrnamentButton>

      {/* 3. Center-Right 3D Beveled Golden Bethlehem Star */}
      <HangingOrnamentButton
        id={`seg-${variant}-star`}
        kind="star"
        noteIndex={baseNote + 2}
        leftPx={182}
        swayClass="ornament-sway-c"
        activeCount={activeMap[`seg-${variant}-star`] || 0}
        onTrigger={onTrigger}
      >
        <g filter={`url(#${shadowFilter})`}>
          <line x1="18" y1="8" x2="18" y2="17" stroke="#facc15" strokeWidth="1.15" />
          <g transform="translate(18, 31)">
            <polygon points="0,-13 0,0 -3.2,-3.2" fill="#fef9c3" />
            <polygon points="0,-13 0,0 3.2,-3.2" fill="#eab308" />
            <polygon points="0,14 0,0 -3.2,3.2" fill="#facc15" />
            <polygon points="0,14 0,0 3.2,3.2" fill="#a16207" />
            <polygon points="-12,0 0,0 -3.2,-3.2" fill="#fef08a" />
            <polygon points="-12,0 0,0 -3.2,3.2" fill="#ca8a04" />
            <polygon points="12,0 0,0 3.2,-3.2" fill="#fde047" />
            <polygon points="12,0 0,0 3.2,3.2" fill="#854d0e" />
            <polygon points="-7,-7 0,0 -3.2,-3.2" fill="#fef9c3" opacity="0.9" />
            <polygon points="7,-7 0,0 3.2,-3.2" fill="#facc15" opacity="0.9" />
            <polygon points="-7,7 0,0 -3.2,3.2" fill="#eab308" opacity="0.9" />
            <polygon points="7,7 0,0 3.2,3.2" fill="#92400e" opacity="0.9" />
            <circle cx="0" cy="0" r="2.2" fill="#ffffff" opacity="0.88" />
          </g>
        </g>
      </HangingOrnamentButton>

      {/* 4. Right 3D Turned Sapphire/Emerald Onion Finial Drop */}
      <HangingOrnamentButton
        id={`seg-${variant}-finial`}
        kind="icicle"
        noteIndex={baseNote + 3}
        leftPx={246}
        swayClass="ornament-sway-a"
        activeCount={activeMap[`seg-${variant}-finial`] || 0}
        onTrigger={onTrigger}
      >
        <g filter={`url(#${shadowFilter})`}>
          <line x1="18" y1="6.5" x2="18" y2="15.5" stroke="#facc15" strokeWidth="1.1" />
          <rect x="15.2" y="15.5" width="5.6" height="3" rx="1" fill={`url(#${cap3D})`} />
          <path
            d="M18 18.2 C25.5 21.6 27.8 27.6 24.4 33 C21.8 37 19.1 40.8 18 44.5 C16.9 40.8 14.2 37 11.6 33 C8.2 27.6 10.5 21.6 18 18.2 Z"
            fill={`url(#${baubleThemeRight})`}
          />
          <path
            d="M13.6 23.6 Q18.5 26.8 24.2 26.5 M12.4 29.8 Q18.2 33 23.4 32.5"
            stroke="rgba(255,255,255,0.48)"
            strokeWidth="1.15"
            strokeLinecap="round"
          />
          <path
            d="M14.2 21.8 C12.4 25.2 12.8 29.2 14.6 32.2"
            stroke="rgba(255,255,255,0.75)"
            strokeWidth="1.45"
            strokeLinecap="round"
          />
        </g>
      </HangingOrnamentButton>
    </div>
  );
}

/**
 * Interactive 3D festive New Year garland with swinging pine swag, twinkling
 * fairy bulbs, and tactile 3D ornaments that jingle with real holiday bell
 * audio on hover or click without blocking underlying page clicks.
 */
export default function NavbarNewYearOrnaments({ className = '' }) {
  const rawId = useId();
  const baseUid = rawId.replace(/:/g, '');
  const [activeMap, setActiveMap] = useState({});
  const [audioState, setAudioState] = useState({ unlocked: false, muted: false });

  useEffect(() => {
    ensureFestiveAudioUnlocked();
    return subscribeFestiveAudioState(setAudioState);
  }, []);

  const handleTrigger = useCallback((id, kind, noteIndex, isExplicitClick = false) => {
    setActiveMap((prev) => ({
      ...prev,
      [id]: (prev[id] || 0) + 1,
    }));
    playOrnamentSound(kind, noteIndex, isExplicitClick);
  }, []);

  const handleSoundControlClick = useCallback(async (e) => {
    e.stopPropagation();
    if (!audioState.unlocked) {
      await unlockFestiveAudio();
      if (audioState.muted) setFestiveAudioMuted(false);
      await playOrnamentSound('bell', 0, true);
      return;
    }
    const nextMuted = !audioState.muted;
    setFestiveAudioMuted(nextMuted);
    if (!nextMuted) {
      await playOrnamentSound('bell', 0, true);
    }
  }, [audioState]);

  const segments = Array.from({ length: SEGMENT_COUNT }, (_, idx) => idx);

  return (
    <div
      data-testid="navbar-new-year-ornaments"
      className={`ornament-3d-stage pointer-events-none absolute inset-x-0 top-full z-10 h-14 overflow-x-clip select-none ${className}`}
    >
      <div className="flex w-full items-start justify-start">
        {segments.map((idx) => (
          <GarlandSegment3D
            key={idx}
            uid={`${baseUid}-${idx}`}
            variant={idx}
            activeMap={activeMap}
            onTrigger={handleTrigger}
          />
        ))}
      </div>

      {/* Subtle sound unlock / mute pill tucked at far-right corner so hover bell audio works cleanly */}
      <button
        type="button"
        onClick={handleSoundControlClick}
        style={{ pointerEvents: 'auto' }}
        aria-label={
          !audioState.unlocked
            ? "O'yinchoq ovozlarini yoqish"
            : audioState.muted
            ? 'Ovozni yoqish'
            : "Ovozni o'chirish"
        }
        title={
          !audioState.unlocked
            ? "O'yinchoq ovozlarini yoqish"
            : audioState.muted
            ? 'Ovozni yoqish'
            : "Ovozni o'chirish"
        }
        className={`pointer-events-auto absolute right-3 top-1.5 z-30 inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium shadow-sm backdrop-blur-md transition-all ${
          !audioState.unlocked
            ? 'animate-pulse border-amber-400/60 bg-amber-500/90 text-white hover:bg-amber-500'
            : audioState.muted
            ? 'border-gray-300/60 bg-white/80 text-gray-500 hover:bg-white dark:border-white/15 dark:bg-slate-900/75 dark:text-gray-400'
            : 'border-emerald-400/40 bg-emerald-600/80 text-white hover:bg-emerald-600'
        }`}
      >
        {!audioState.unlocked ? (
          <>
            <BellRing className="h-3 w-3" />
            <span className="hidden sm:inline">Ovozni yoqish</span>
          </>
        ) : audioState.muted ? (
          <VolumeX className="h-3.5 w-3.5" />
        ) : (
          <Volume2 className="h-3.5 w-3.5" />
        )}
      </button>
    </div>
  );
}
