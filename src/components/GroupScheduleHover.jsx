import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Clock, MapPin, UserRound } from 'lucide-react';
import { UZ_DAY_CHIP, UZ_DAY_SHORT, WEEK_ORDER, summarizeSlots } from '@/utils/groupSchedule';

const CARD_WIDTH = 288;

function GroupBlock({ group }) {
  const summary = summarizeSlots(group.slots);
  const active = new Set(summary?.days || []);
  return (
    <div className="space-y-2">
      <div className="min-w-0">
        <p className="truncate text-[13px] font-semibold text-gray-900 dark:text-white">{group.name}</p>
        {group.courseName && <p className="truncate text-[11px] text-gray-500 dark:text-gray-400">{group.courseName}</p>}
      </div>

      <div className="grid grid-cols-7 gap-1" aria-label="Dars kunlari">
        {WEEK_ORDER.map((d) => (
          <span
            key={d}
            className={`rounded-md py-1 text-center text-[10px] font-semibold ${
              active.has(d)
                ? 'bg-blue-600 text-white dark:bg-blue-500'
                : 'bg-gray-100 text-gray-400 dark:bg-white/[0.05] dark:text-gray-500'
            }`}
          >
            {UZ_DAY_CHIP[d]}
          </span>
        ))}
      </div>

      {summary ? (
        <div className="space-y-1 text-[11.5px] text-gray-600 dark:text-gray-300">
          {summary.time ? (
            <p className="flex items-center gap-1.5">
              <Clock className="h-3.5 w-3.5 shrink-0 text-gray-400" />
              <span className="font-medium text-gray-900 tabular-nums dark:text-gray-100">{summary.time}</span>
              <span className="truncate text-gray-500 dark:text-gray-400">· {summary.label}</span>
            </p>
          ) : (
            group.slots.map((s, i) => (
              <p key={`${s.day}-${s.start}-${i}`} className="flex items-center gap-1.5">
                <Clock className="h-3.5 w-3.5 shrink-0 text-gray-400" />
                <span className="w-9 shrink-0 text-gray-500 dark:text-gray-400">{UZ_DAY_SHORT[s.day]}</span>
                <span className="font-medium tabular-nums text-gray-900 dark:text-gray-100">
                  {s.start}–{s.end}
                </span>
              </p>
            ))
          )}
          {(group.room || group.slots[0]?.room) && (
            <p className="flex items-center gap-1.5">
              <MapPin className="h-3.5 w-3.5 shrink-0 text-gray-400" />
              <span className="truncate">{group.room || group.slots[0]?.room}</span>
            </p>
          )}
          {group.teacherName && (
            <p className="flex items-center gap-1.5">
              <UserRound className="h-3.5 w-3.5 shrink-0 text-gray-400" />
              <span className="truncate">{group.teacherName}</span>
            </p>
          )}
        </div>
      ) : (
        <p className="text-[11.5px] text-gray-500 dark:text-gray-400">
          {group.fallbackText || 'Dars jadvali hali kiritilmagan'}
        </p>
      )}
    </div>
  );
}

/**
 * Shows the weekly lesson days of one or more groups while the wrapped element is hovered or
 * focused. The card renders in a portal with fixed positioning, so scrolling tables never clip it.
 *
 * @param {{ groups: Array<{ id, name, courseName?, teacherName?, room?, slots, fallbackText? }> }} props
 */
export default function GroupScheduleHover({ groups = [], children, className = '' }) {
  const triggerRef = useRef(null);
  const timer = useRef(null);
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState(null);

  const show = () => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setOpen(true), 120);
  };
  const hide = () => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setOpen(false), 60);
  };

  useEffect(() => () => clearTimeout(timer.current), []);

  useLayoutEffect(() => {
    if (!open || !triggerRef.current) {
      setPos(null);
      return;
    }
    const r = triggerRef.current.getBoundingClientRect();
    const left = Math.min(Math.max(8, r.left), window.innerWidth - CARD_WIDTH - 8);
    const roomBelow = window.innerHeight - r.bottom;
    setPos(
      roomBelow > 230
        ? { left, top: r.bottom + 6 }
        : { left, bottom: window.innerHeight - r.top + 6 }
    );
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const close = () => setOpen(false);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    return () => {
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
    };
  }, [open]);

  if (!groups.length) return children;

  return (
    <>
      <span
        ref={triggerRef}
        onMouseEnter={show}
        onMouseLeave={hide}
        onFocus={show}
        onBlur={hide}
        className={`inline-flex max-w-full ${className}`}
      >
        {children}
      </span>
      {open &&
        pos &&
        createPortal(
          <div
            role="tooltip"
            style={{ position: 'fixed', left: pos.left, top: pos.top, bottom: pos.bottom, width: CARD_WIDTH }}
            className="pointer-events-none z-[90] max-h-[60vh] overflow-hidden rounded-xl border border-gray-200 bg-white p-3 shadow-lg dark:border-white/10 dark:bg-surface-dark-secondary"
          >
            <div className="space-y-3 divide-y divide-gray-100 dark:divide-white/[0.06] [&>*+*]:pt-3">
              {groups.slice(0, 4).map((g) => (
                <GroupBlock key={g.id || g.name} group={g} />
              ))}
            </div>
            {groups.length > 4 && (
              <p className="mt-2 text-[11px] text-gray-500 dark:text-gray-400">+ yana {groups.length - 4} ta guruh</p>
            )}
          </div>,
          document.body
        )}
    </>
  );
}
