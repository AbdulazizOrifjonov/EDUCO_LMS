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
 * Same matching the group list uses for a teacher's own groups:
 * by id first, then by the teacher's full name stored on the group.
 */
export function isTeacherOfGroup(group, teacher) {
  if (!group || !teacher) return false;
  if (groupTeacherIds(group).includes(String(teacher.id))) return true;
  const teacherName = norm(teacher.fullName || `${teacher.first_name || ''} ${teacher.last_name || ''}`);
  const groupTeacherName = norm(group.teacher_name || group.teacherName || group.primaryTeacher?.fullName);
  return Boolean(
    teacherName &&
      groupTeacherName &&
      (groupTeacherName === teacherName || groupTeacherName.includes(teacherName) || teacherName.includes(groupTeacherName))
  );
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
