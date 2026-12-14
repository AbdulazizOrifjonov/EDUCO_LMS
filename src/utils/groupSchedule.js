/**
 * Weekly timetable helpers for showing when a group meets.
 * Timetable rows store weekdays as 1 = Monday … 6 = Saturday and Sunday as 7 (or 0).
 */

/** Indexed by JS weekday, 0 = Sunday. */
export const UZ_DAY_SHORT = ['Yak', 'Dush', 'Sesh', 'Chor', 'Pay', 'Jum', 'Shan'];
export const UZ_DAY_CHIP = ['Ya', 'Du', 'Se', 'Ch', 'Pa', 'Ju', 'Sh'];
export const UZ_DAY_LONG = ['Yakshanba', 'Dushanba', 'Seshanba', 'Chorshanba', 'Payshanba', 'Juma', 'Shanba'];

/** Monday-first order used by timetables. */
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];

const hhmm = (t) => String(t || '').slice(0, 5);
const dayIndex = (d) => {
  const n = Number(d);
  return n === 7 ? 0 : n;
};

/** One group's weekly lessons, Monday first: [{ day, start, end, room }]. */
export function groupWeeklySlots(groupId, schedules = []) {
  if (!groupId) return [];
  return schedules
    .filter((s) => (s.group_id || s.groups?.id) === groupId)
    .map((s) => ({ day: dayIndex(s.day_of_week), start: hhmm(s.start_time), end: hhmm(s.end_time), room: s.room || '' }))
    .filter((s) => Number.isInteger(s.day) && s.day >= 0 && s.day <= 6)
    .sort((a, b) => WEEK_ORDER.indexOf(a.day) - WEEK_ORDER.indexOf(b.day) || a.start.localeCompare(b.start));
}

/**
 * Compact summary of slots: { days: [1, 3, 5], label: 'Dush, Chor, Jum', time: '18:00–19:30' }.
 * `time` is null when the lesson time differs between days.
 */
export function summarizeSlots(slots = []) {
  if (!slots.length) return null;
  const days = [...new Set(slots.map((s) => s.day))];
  const times = [...new Set(slots.map((s) => `${s.start}–${s.end}`))];
  return {
    days,
    label: days.map((d) => UZ_DAY_SHORT[d]).join(', '),
    time: times.length === 1 ? times[0] : null,
  };
}
