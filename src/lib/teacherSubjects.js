import { localStore } from './localStore';
import { isTeacherOfGroup } from '../utils/attendanceRules';

export const isTeacherUser = (user) => ['teacher', 'mentor'].includes(String(user?.role || '').toLowerCase());

/** Courses a teacher teaches: on their profile, by subject name, or from groups they already have. */
export function teacherCourseIds(teacher) {
  const ids = new Set(Array.isArray(teacher?.course_ids) ? teacher.course_ids : []);
  if (teacher?.course_id) ids.add(teacher.course_id);
  const subject = String(teacher?.subject || teacher?.specialty || '').trim().toLowerCase();
  if (subject) {
    localStore.getCourses().forEach((c) => {
      if (String(c.name || '').trim().toLowerCase() === subject) ids.add(c.id);
    });
  }
  localStore.getGroups().forEach((g) => {
    if (isTeacherOfGroup(g, teacher) && (g.course_id || g.courseId)) ids.add(g.course_id || g.courseId);
  });
  return ids;
}
