/**
 * Shared attendance rules used by the attendance service, local store and pages.
 *
 * Lesson ids have the form `lsn-<groupId>-<YYYY-MM-DD>`. Group ids themselves can
 * contain dashes (e.g. `grp-fullstack-101`), so ids must be parsed from the end.
 */

export const ATTENDANCE_STATUSES = ['present', 'late', 'excused', 'absent'];

/** Minutes after the first save during which a teacher may still edit a past lesson. */
export const TEACHER_EDIT_WINDOW_MINUTES = 180;

const LESSON_ID_RE = /^lsn-(.+)-(\d{4}-\d{2}-\d{2})$/;

export function makeLessonId(groupId, date) {
  return `lsn-${groupId}-${date}`;
}

/** Returns `{ groupId, date }` or `null` when the id is not a dated lesson id. */
export function parseLessonId(lessonId) {
  const match = LESSON_ID_RE.exec(String(lessonId || ''));
  return match ? { groupId: match[1], date: match[2] } : null;
}

/** Weighted attendance rate: late counts 75%, excused 50%. `null` when nothing was recorded. */
export function attendanceRate({ present = 0, late = 0, excused = 0, absent = 0 }) {
  const total = present + late + excused + absent;
  if (!total) return null;
  return Math.round(((present + late * 0.75 + excused * 0.5) / total) * 100);
}

export function countStatuses(records = []) {
  const counts = { present: 0, late: 0, excused: 0, absent: 0 };
  for (const r of records) {
    if (counts[r?.status] !== undefined) counts[r.status] += 1;
  }
  return counts;
}

const norm = (v) => String(v || '').trim().toLowerCase();

const normalizeNameStr = (v) =>
  String(v || '')
    .toLowerCase()
    .replace(/[‘’`ʻʼ']/g, "'")
    .replace(/\s+/g, ' ')
    .trim();

/**
 * Compares two person names regardless of word order ("First Last" vs "Last First")
 * or middle/patronymic words, without matching unrelated people who only share one first name.
 */
export function samePersonName(a, b) {
  const na = normalizeNameStr(a);
  const nb = normalizeNameStr(b);
  if (!na || !nb) return false;
  if (na === nb) return true;

  const ta = na.split(' ').filter((w) => w.length >= 2);
  const tb = nb.split(' ').filter((w) => w.length >= 2);
  if (ta.length < 2 || tb.length < 2) return false;

  const [shorter, longer] = ta.length <= tb.length ? [ta, new Set(tb)] : [tb, new Set(ta)];
  return shorter.every((tok) => longer.has(tok));
}

export function groupTeacherIds(group) {
  if (!group) return [];
  const ids = [group.teacher_id, group.teacherId, group.primaryTeacher?.id];
  if (Array.isArray(group.teacher_ids)) ids.push(...group.teacher_ids);
  if (Array.isArray(group.group_teachers)) {
    group.group_teachers.forEach((t) => ids.push(t?.teacher_id || t?.id || t?.profiles?.id));
  }
  return ids.filter(Boolean).map(String);
}

/**
 * Matches a teacher user to a group cleanly:
 * by teacher id, phone number (last 9 digits), or full name (word-order insensitive).
 * Only checks `teacher.group_ids` when the group has no conflicting teacher assignment.
 */
export function isTeacherOfGroup(group, teacher) {
  if (!group || !teacher) return false;
  const teacherIds = groupTeacherIds(group);
  if (teacher.id !== undefined && teacher.id !== null && teacherIds.includes(String(teacher.id))) {
    return true;
  }

  const gPhone = String(group.teacherPhone || group.teacher_phone || group.primaryTeacher?.phone || '').replace(/\D/g, '').slice(-9);
  const tPhone = String(teacher.phone || '').replace(/\D/g, '').slice(-9);
  if (gPhone.length >= 7 && tPhone.length >= 7 && gPhone === tPhone) return true;

  const teacherName =
    teacher.fullName ||
    teacher.full_name ||
    teacher.name ||
    `${teacher.first_name || ''} ${teacher.last_name || ''}`.trim();
  const groupTeacherName =
    group.teacher_name ||
    group.teacherName ||
    group.primaryTeacher?.fullName ||
    group.primaryTeacher?.full_name ||
    '';

  if (samePersonName(groupTeacherName, teacherName)) return true;

  if (
    Array.isArray(teacher.group_ids) &&
    teacher.group_ids.includes(group.id) &&
    teacherIds.length === 0 &&
    !normalizeNameStr(groupTeacherName)
  ) {
    return true;
  }

  return false;
}

/** 0 = Sunday … 6 = Saturday for a `YYYY-MM-DD` string, independent of the device time zone. */
export function weekdayOf(dateStr) {
  const [y, m, d] = String(dateStr).split('-').map(Number);
  if (!y || !m || !d) return null;
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** Schedules store Monday=1 … Saturday=6 and Sunday as 0 or 7. */
export function scheduleMatchesWeekday(schedule, weekday) {
  const dow = Number(schedule?.day_of_week);
  if (Number.isNaN(dow) || weekday === null) return false;
  return dow === weekday || (weekday === 0 && dow === 7);
}
