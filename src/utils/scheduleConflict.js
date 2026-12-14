import { MAIN_BRANCH_ID } from '../lib/constants';

/**
 * Schedule parsing and conflict detection utility for Educo LMS.
 * Supports multi-group student enrollments, timetable clash detection, and free-time matching.
 */

/**
 * Parses schedule strings like:
 * - "Dush-Chor-Jum, 09:30 - 11:00"
 * - "Sesh-Pay-Shan, 14:00 - 15:30"
 * - "Dushanba, Chorshanba, Juma 18:00 - 20:00"
 * - "Har kuni, 08:00 - 09:30"
 * Returns active days of the week and minutes from midnight for start and end times.
 */
export function parseSchedule(scheduleStr) {
  if (!scheduleStr) return null;
  const s = String(scheduleStr).toLowerCase().trim();
  const days = [];

  // Match days in Uzbek, Russian, and English
  if (s.includes('dush') || s.includes('пн') || s.includes('пон') || s.includes('mon')) days.push('mon');
  if (s.includes('sesh') || s.includes('вт') || s.includes('tue')) days.push('tue');
  if (s.includes('chor') || s.includes('ср') || s.includes('wed')) days.push('wed');
  if (s.includes('pay') || s.includes('чт') || s.includes('чет') || s.includes('thu')) days.push('thu');
  if (s.includes('jum') || s.includes('пт') || s.includes('пят') || s.includes('fri')) days.push('fri');
  if (s.includes('shan') || s.includes('сб') || s.includes('суб') || s.includes('sat')) days.push('sat');
  if (s.includes('yak') || s.includes('вс') || s.includes('вос') || s.includes('sun')) days.push('sun');

  if (s.includes('har kuni') || s.includes('каждый день') || s.includes('everyday')) {
    ['mon', 'tue', 'wed', 'thu', 'fri', 'sat'].forEach((d) => {
      if (!days.includes(d)) days.push(d);
    });
  }

  // Extract start and end time (e.g., 09:30 - 11:00)
  const timeMatch = s.match(/(\d{1,2})[:.](\d{2})\s*[-—–]\s*(\d{1,2})[:.](\d{2})/);
  let startMin = null;
  let endMin = null;
  if (timeMatch) {
    startMin = parseInt(timeMatch[1], 10) * 60 + parseInt(timeMatch[2], 10);
    endMin = parseInt(timeMatch[3], 10) * 60 + parseInt(timeMatch[4], 10);
  }

  return { days, startMin, endMin, raw: scheduleStr };
}

/**
 * Checks whether two lesson schedules conflict (overlap in days and hours).
 */
export function hasScheduleConflict(sched1, sched2) {
  const p1 = parseSchedule(sched1);
  const p2 = parseSchedule(sched2);
  if (!p1 || !p2) return false;

  // Check if they share any day
  const sharedDays = p1.days.filter((d) => p2.days.includes(d));
  if (sharedDays.length === 0) return false;

  // If time is defined on both, check interval overlap: max(start1, start2) < min(end1, end2)
  if (p1.startMin !== null && p1.endMin !== null && p2.startMin !== null && p2.endMin !== null) {
    return Math.max(p1.startMin, p2.startMin) < Math.min(p1.endMin, p2.endMin);
  }

  // If days overlap but exact hours cannot be parsed, conservatively flag potential overlap
  return true;
}

/**
 * Evaluates a candidate group's schedule against all currently enrolled groups of a student.
 * Returns whether there is a conflict, which group it conflicts with, and if it's during free time.
 */
export function getScheduleConflictDetails(targetGroup, enrolledGroups = []) {
  if (!targetGroup) {
    return { hasConflict: false, conflictingGroup: null, conflictMessage: null, isFreeTime: false };
  }

  const targetSched = targetGroup.schedule || targetGroup.schedule_time || `${targetGroup.schedule_days || ''} ${targetGroup.time || ''}`;
  if (!targetSched || enrolledGroups.length === 0) {
    return { hasConflict: false, conflictingGroup: null, conflictMessage: null, isFreeTime: enrolledGroups.length > 0 };
  }

  for (const enrolled of enrolledGroups) {
    // Skip if comparing against itself
    if (enrolled.id === targetGroup.id) continue;

    const enrolledSched = enrolled.schedule || enrolled.schedule_time || `${enrolled.schedule_days || ''} ${enrolled.time || ''}`;
    if (hasScheduleConflict(targetSched, enrolledSched)) {
      return {
        hasConflict: true,
        conflictingGroup: enrolled,
        conflictMessage: `«${enrolled.name}» (${enrolledSched || 'darsi'}) bilan to‘qnashadi`,
        isFreeTime: false,
      };
    }
  }

  return {
    hasConflict: false,
    conflictingGroup: null,
    conflictMessage: null,
    isFreeTime: true,
  };
}

const toMinutes = (t) => {
  const [h, m] = String(t || '').slice(0, 5).split(':').map(Number);
  return Number.isFinite(h) ? h * 60 + (Number.isFinite(m) ? m : 0) : null;
};

/** "Xona 105", "105-xona" and "105" are the same room. */
export const normalizeRoom = (room) =>
  String(room || '')
    .toLowerCase()
    .replace(/xona|room|каб\.?|кабинет/g, '')
    .replace(/[^0-9a-zа-яё]/gi, '');

/**
 * Weekly timetable clashes for a planned lesson slot.
 * A slot clashes when it overlaps in time on a shared weekday with a lesson of the
 * same group, the same teacher (in any branch: one person cannot be in two places), or in the
 * same room of the same branch ("204-xona" in two branches are two different rooms).
 *
 * @param {{groupId: string, teacherId?: string, room?: string, branchId?: string, days: number[], startTime: string, endTime: string}} slot
 * @param {Array} schedules existing `lesson_schedules` rows (rows being replaced must be left out)
 * @returns {Array<{type: 'group'|'teacher'|'room', schedule: object}>}
 */
export function findScheduleConflicts(slot, schedules = []) {
  const start = toMinutes(slot.startTime);
  const end = toMinutes(slot.endTime);
  if (start === null || end === null || end <= start) return [];
  const roomKey = normalizeRoom(slot.room);
  const slotBranch = slot.branchId || MAIN_BRANCH_ID;
  const conflicts = [];
  for (const s of schedules) {
    if (!slot.days.includes(Number(s.day_of_week))) continue;
    const sStart = toMinutes(s.start_time);
    const sEnd = toMinutes(s.end_time);
    if (sStart === null || sEnd === null || !(start < sEnd && end > sStart)) continue;
    const sGroup = s.group_id || s.groups?.id;
    let type = null;
    if (sGroup && sGroup === slot.groupId) type = 'group';
    else if (slot.teacherId && s.teacher_id && String(s.teacher_id) === String(slot.teacherId)) type = 'teacher';
    else if (roomKey && normalizeRoom(s.room) === roomKey && (s.branch_id || s.groups?.branch_id || MAIN_BRANCH_ID) === slotBranch) type = 'room';
    if (type) conflicts.push({ type, schedule: s });
  }
  return conflicts;
}

const WEEKDAY_UZ = ['Yakshanba', 'Dushanba', 'Seshanba', 'Chorshanba', 'Payshanba', 'Juma', 'Shanba', 'Yakshanba'];

/** One readable sentence for the first clash, e.g. for a toast or form alert. */
export function describeScheduleConflict(conflict, groupName = (id) => id) {
  if (!conflict) return '';
  const s = conflict.schedule;
  const when = `${WEEKDAY_UZ[Number(s.day_of_week)] || ''} ${String(s.start_time || '').slice(0, 5)}–${String(s.end_time || '').slice(0, 5)}`.trim();
  const other = s.groupName || s.groups?.name || groupName(s.group_id || s.groups?.id) || 'boshqa guruh';
  if (conflict.type === 'teacher') return `Ustoz bu vaqtda band: ${when}, «${other}» darsi bor.`;
  if (conflict.type === 'room') return `«${s.room}» xonasi bu vaqtda band: ${when}, «${other}» darsi.`;
  return `Bu guruhning shu vaqtda boshqa darsi bor: ${when}.`;
}

const DAY_NUMBERS = {
  monday: 1, mon: 1, dush: 1, dushanba: 1,
  tuesday: 2, tue: 2, sesh: 2, seshanba: 2,
  wednesday: 3, wed: 3, chor: 3, chorshanba: 3,
  thursday: 4, thu: 4, pay: 4, payshanba: 4,
  friday: 5, fri: 5, jum: 5, juma: 5,
  saturday: 6, sat: 6, shan: 6, shanba: 6,
  sunday: 7, sun: 7, yak: 7, yakshanba: 7,
};

/** ['mon', 'Chorshanba', 5] -> [1, 3, 5], matching how timetable rows store weekdays. */
export function toDayNumbers(days = []) {
  return days
    .map((d) => DAY_NUMBERS[String(d).toLowerCase().trim()] || Number(d))
    .filter((n) => Number.isInteger(n) && n >= 1 && n <= 7);
}
