import { supabase } from '@/lib/supabase';
import { localStore } from '@/lib/localStore';
import { scopeGroups, scopeSchedules, scopeUsers } from '@/lib/branches';
import { notifyStudentAttendance } from './telegramBotService';
import { enqueueAttendanceSms, processQueueBatch } from './smsService';
import {
  ATTENDANCE_STATUSES,
  TEACHER_EDIT_WINDOW_MINUTES,
  attendanceRate,
  countStatuses,
  groupTeacherIds,
  isTeacherOfGroup,
  makeLessonId,
  parseLessonId,
  scheduleMatchesWeekday,
  weekdayOf,
} from '@/utils/attendanceRules';

const isPlaceholder = !import.meta.env.VITE_SUPABASE_URL || import.meta.env.VITE_SUPABASE_URL.includes('placeholder');

const todayISO = () => new Date().toISOString().split('T')[0];
const hhmm = (t) => (t ? String(t).slice(0, 5) : '');
const normId = (id) => (localStore.normalizeUserId ? localStore.normalizeUserId(id) : String(id));

function findUserById(id) {
  if (!id) return null;
  const users = localStore.getUsers ? localStore.getUsers() : [];
  const target = normId(id);
  return users.find((u) => u.id === id || normId(u.id) === target) || null;
}

const displayName = (u) =>
  u ? u.fullName || `${u.first_name || ''} ${u.last_name || ''}`.trim() || u.name || u.username || '' : '';

/** Error raised when an attendance save breaks a business rule. `message` is user-facing. */
export class AttendanceError extends Error {
  constructor(message, code) {
    super(message);
    this.name = 'AttendanceError';
    this.code = code;
  }
}

/**
 * Real context of a group's lesson on a date: teacher, subject and time come from the
 * group and its weekly schedule, never from placeholders.
 */
export function resolveLessonContext(groupId, date) {
  const group = localStore.getGroups().find((g) => g.id === groupId) || null;
  const weekday = date ? weekdayOf(date) : null;
  const schedules = localStore.getSchedules ? localStore.getSchedules() : [];
  const slot =
    schedules.find((s) => (s.group_id === groupId || s.groups?.id === groupId) && scheduleMatchesWeekday(s, weekday)) || null;
  const teacherId = slot?.teacher_id || groupTeacherIds(group)[0] || null;
  const scheduleMatch = group?.schedule?.match(/(d{1,2}:d{2})s*-s*(d{1,2}:d{2})/);
  const startTime = hhmm(slot?.start_time) || hhmm(group?.start_time) || scheduleMatch?.[1] || '';
  const endTime = hhmm(slot?.end_time) || hhmm(group?.end_time) || scheduleMatch?.[2] || '';
  return {
    group,
    teacherId,
    teacherName: displayName(findUserById(teacherId)) || group?.teacher_name || group?.teacherName || slot?.teacher_name || '',
    groupName: group?.name || '',
    courseName: group?.course_name || group?.courseName || group?.courses?.name || slot?.courseName || '',
    startTime,
    endTime,
    lessonTime: startTime && endTime ? `${startTime} - ${endTime}` : '',
    room: slot?.room || group?.room || '',
    isScheduledDay: Boolean(slot),
  };
}

/** Student ids that belong to a group, using the same rule as the group roster. */
function groupRosterIds(group) {
  if (!group) return null;
  if (Array.isArray(group.student_ids)) return new Set(group.student_ids.map(normId));
  const memberships = localStore.getMemberships ? localStore.getMemberships() : [];
  return new Set(memberships.filter((m) => m.group_id === group.id && m.is_active !== false).map((m) => normId(m.student_id)));
}

/**
 * Get lessons for a given date and group
 */
export async function getLessons({ date, groupId, teacherId }) {
  if (!isPlaceholder) {
    try {
      let query = supabase
        .from('lessons')
        .select(`
          id,
          group_id,
          title,
          description,
          lesson_date,
          start_time,
          end_time,
          status,
          groups (
            id,
            name,
            courses (
              id,
              name,
              code
            ),
            group_teachers (
              teacher_id
            )
          )
        `)
        .order('start_time', { ascending: true });

      if (date) query = query.eq('lesson_date', date);
      if (groupId && groupId !== 'all') query = query.eq('group_id', groupId);

      const { data, error } = await query;
      if (!error && data) {
        let lessons = data;
        if (teacherId && teacherId !== 'all') {
          lessons = lessons.filter((l) =>
            l.groups?.group_teachers?.some((gt) => gt.teacher_id === teacherId)
          );
        }
        return lessons.map((l) => ({
          ...l,
          groupName: l.groups?.name || 'Group',
          courseName: l.groups?.courses?.name || '',
        }));
      }
    } catch (err) {
      console.warn('Supabase getLessons failed, fallback:', err);
    }
  }

  // Local fallback: lessons that actually have attendance recorded, newest first.
  const lessons = new Map();
  for (const record of localStore.getAttendance()) {
    const parsed = parseLessonId(record.lesson_id);
    const gid = record.group_id || parsed?.groupId;
    const lessonDate = record.date || parsed?.date;
    if (!gid || !lessonDate) continue;
    if (groupId && groupId !== 'all' && gid !== groupId) continue;
    if (date && lessonDate !== date) continue;
    const existing = lessons.get(record.lesson_id);
    if (existing) {
      existing.recordCount += 1;
      continue;
    }
    const ctx = resolveLessonContext(gid, lessonDate);
    const teacherObj = teacherId && teacherId !== 'all' ? (findUserById(teacherId) || { id: teacherId }) : null;
    if (teacherObj && ctx.group && !isTeacherOfGroup(ctx.group, teacherObj)) continue;
    lessons.set(record.lesson_id, {
      id: record.lesson_id,
      group_id: gid,
      groupName: ctx.groupName,
      courseName: ctx.courseName,
      title: [ctx.groupName, ctx.lessonTime].filter(Boolean).join(' · '),
      lesson_date: lessonDate,
      start_time: ctx.startTime,
      end_time: ctx.endTime,
      status: 'completed',
      recordCount: 1,
    });
  }
  return [...lessons.values()].sort((a, b) => (a.lesson_date < b.lesson_date ? 1 : -1));
}

/**
 * Find or create a lesson instance on a given date for attendance
 */
export async function getOrCreateLesson({ groupId, date, startTime, endTime, title }) {
  const ctx = resolveLessonContext(groupId, date);
  return {
    id: makeLessonId(groupId, date),
    group_id: groupId,
    lesson_date: date,
    start_time: startTime || ctx.startTime,
    end_time: endTime || ctx.endTime,
    room: ctx.room,
    title: title || [ctx.groupName, date].filter(Boolean).join(' - '),
    status: 'completed',
  };
}

/**
 * Get attendance records for a specific lesson
 */
export async function getAttendanceForLesson(lessonId) {
  if (!isPlaceholder) {
    try {
      const { data, error } = await supabase
        .from('student_attendance')
        .select('*')
        .eq('lesson_id', lessonId);
      if (!error && data && data.length > 0) {
        return data;
      }
    } catch (e) {
      console.warn('Supabase getAttendanceForLesson error:', e);
    }
  }
  const localAtt = localStore.getAttendance();
  const filtered = localAtt.filter((a) => a.lesson_id === lessonId);
  return filtered;
}

/**
 * Check group attendance status for a given date
 * Returns: { hasAttendance, isWithin30Min, isLocked, minutesLeft, submittedAt, recordCount, records }
 */
export async function getGroupAttendanceStatus(groupId, date = null) {
  const targetDate = date || new Date().toISOString().split('T')[0];
  const lessonId = makeLessonId(groupId, targetDate);

  let records = [];
  if (!isPlaceholder) {
    try {
      const { data, error } = await supabase
        .from('student_attendance')
        .select('*')
        .eq('lesson_id', lessonId);
      if (!error && data && data.length > 0) {
        records = data;
      }
    } catch (e) {
      console.warn('Supabase getGroupAttendanceStatus error:', e);
    }
  }

  if (records.length === 0) {
    const localAtt = localStore.getAttendance();
    records = localAtt.filter((a) => a.lesson_id === lessonId);
  }

  if (records.length === 0) {
    return {
      hasAttendance: false,
      isWithin30Min: false,
      isLocked: false,
      minutesLeft: 0,
      submittedAt: null,
      recordCount: 0,
      records: [],
    };
  }

  const recordTimestamps = records
    .map((r) => new Date(r.updated_at || r.created_at || Date.now()).getTime())
    .filter((t) => !isNaN(t));

  const submittedAt = recordTimestamps.length > 0 ? Math.min(...recordTimestamps) : Date.now();
  const lastUpdatedAt = recordTimestamps.length > 0 ? Math.max(...recordTimestamps) : Date.now();

  const now = Date.now();
  const todayDateStr = new Date().toISOString().split('T')[0];
  const isToday = targetDate === todayDateStr;
  const diffMinutes = Math.floor((now - submittedAt) / (60 * 1000));
  // Today's lessons can always be updated by the teacher until the lesson/day ends:
  const isWithin30Min = isToday || diffMinutes < 180;
  const minutesLeft = isToday ? 180 : Math.max(0, 30 - diffMinutes);
  const isLocked = !isWithin30Min;

  return {
    hasAttendance: true,
    isWithin30Min,
    isLocked,
    isToday,
    minutesLeft,
    submittedAt: new Date(submittedAt).toISOString(),
    lastUpdatedAt: new Date(lastUpdatedAt).toISOString(),
    recordCount: records.length,
    records,
  };
}

/**
 * Save / Upsert student attendance records
 */
export async function saveAttendanceRecords(lessonId, records = [], recordedBy = null, meta = {}) {
  const now = new Date().toISOString();
  const parsedLesson = parseLessonId(lessonId);
  const groupId = meta.groupId || parsedLesson?.groupId || null;
  const lessonDate = meta.date || parsedLesson?.date || todayISO();
  const ctx = resolveLessonContext(groupId, lessonDate);

  let prevRecords = [];
  try {
    prevRecords = (await getAttendanceForLesson(lessonId)) || [];
  } catch (_) {}
  const prevStatusMap = {};
  prevRecords.forEach((pr) => {
    if (pr?.student_id) prevStatusMap[pr.student_id] = pr.status;
  });

  // --- Business rules (enforced here, not only in the UI) ---
  if (lessonDate > todayISO()) {
    throw new AttendanceError("Kelajakdagi sana uchun davomat qilib bo'lmaydi.", 'future_date');
  }
  const actor = findUserById(recordedBy);
  if (actor) {
    if (actor.role === 'student' || actor.role === 'parent') {
      throw new AttendanceError("Sizda davomat qilish huquqi yo'q.", 'forbidden');
    }
    const isTeacherRole = actor.role === 'teacher' || actor.role === 'mentor';
    if (isTeacherRole && ctx.group && !isTeacherOfGroup(ctx.group, actor)) {
      throw new AttendanceError("Faqat o'zingizga biriktirilgan guruh uchun davomat qila olasiz.", 'not_group_teacher');
    }
    if (isTeacherRole && lessonDate !== todayISO() && prevRecords.length > 0) {
      const firstSaved = Math.min(
        ...prevRecords.map((r) => new Date(r.created_at || r.updated_at).getTime()).filter(Number.isFinite)
      );
      if (Number.isFinite(firstSaved) && Date.now() - firstSaved > TEACHER_EDIT_WINDOW_MINUTES * 60 * 1000) {
        throw new AttendanceError(
          "Bu sanadagi davomat yopilgan. O'zgartirish uchun administratorga murojaat qiling.",
          'locked'
        );
      }
    }
  }

  // Only known statuses, one row per student, and only students of this group
  // (students who already have a row for this lesson keep it, e.g. after a transfer).
  const roster = groupRosterIds(ctx.group);
  const prevStudentIds = new Set(prevRecords.map((r) => normId(r.student_id)));
  const seen = new Set();
  const validRecords = records.filter((r) => {
    if (!r?.student_id || !ATTENDANCE_STATUSES.includes(r.status)) return false;
    const sid = normId(r.student_id);
    if (seen.has(sid)) return false;
    seen.add(sid);
    return !roster || roster.has(sid) || prevStudentIds.has(sid);
  });
  if (records.length > 0 && validRecords.length === 0) {
    throw new AttendanceError("Saqlash uchun to'g'ri davomat ma'lumoti topilmadi.", 'invalid_records');
  }

  const payload = validRecords.map((r) => ({
    lesson_id: lessonId,
    group_id: groupId,
    date: lessonDate,
    student_id: r.student_id,
    status: r.status,
    remark: r.remark || null,
    recorded_by: recordedBy || null,
    created_at: r.created_at || now,
    updated_at: now,
  }));

  if (!isPlaceholder) {
    try {
      const { error } = await supabase
        .from('student_attendance')
        .upsert(
          payload.map(({ group_id, date, ...row }) => row),
          { onConflict: 'lesson_id,student_id' }
        )
        .select();
      if (error) console.warn('Supabase saveAttendance error, kept locally:', error);
    } catch (err) {
      console.warn('Supabase saveAttendance failed, using localStore:', err);
    }
  }
  localStore.saveAttendance(payload);

  // Telegram + parent SMS, with the lesson's real teacher, subject and time
  try {
    const teacherName = meta.teacherName || ctx.teacherName || displayName(actor);
    const courseName = meta.courseName || ctx.groupName || ctx.courseName;
    const lessonTime = meta.lessonTime || ctx.lessonTime;

    const notifyPromises = validRecords.map(async (r) => {
      const prevStatus = prevStatusMap[r.student_id] || null;
      const message = {
        studentId: r.student_id,
        courseName,
        lessonTime,
        teacherName,
        status: r.status,
        prevStatus,
        date: lessonDate,
        remark: r.remark || '',
      };
      notifyStudentAttendance(message).catch(() => {});
      return enqueueAttendanceSms(message).catch((err) => {
        console.warn('[attendanceService] enqueueAttendanceSms failed:', err);
        return null;
      });
    });

    await Promise.all(notifyPromises);

    // Send only attendance SMS right away
    setTimeout(() => {
      processQueueBatch({ limit: 50, categories: ['attendance'], allowDebtors: false }).catch((batchErr) => {
        console.warn('[attendanceService] processQueueBatch error:', batchErr);
      });
    }, 150);
  } catch (err) {
    console.warn('[attendanceService] notifications error:', err);
  }

  return payload;
}

/**
 * Get teacher attendance records for Admin / Owner
 * If teacher conducted a class (took student attendance on that date),
 * they are automatically marked as 'present' (is_auto: true) even if admin didn't mark them!
 */
export async function getTeacherAttendance({ date, teacherId } = {}) {
  const targetDate = date || new Date().toISOString().split('T')[0];
  const allUsers = localStore.getUsers();
  // Teachers, groups and lessons of the active branch (all of them in the combined view).
  const allTeachers = scopeUsers(allUsers).filter((u) => u.role === 'teacher' && u.is_active !== false);
  const allGroups = scopeGroups(localStore.getGroups()).filter((g) => g.status !== 'archived');
  const allSchedules = scopeSchedules(localStore.getSchedules());
  const studentAttendanceList = localStore.getAttendance();
  const teacherAttendanceList = localStore.getTeacherAttendance(targetDate);

  let dbTeacherAtt = [];
  if (!isPlaceholder) {
    try {
      const { data, error } = await supabase
        .from('teacher_attendance')
        .select(`
          id,
          lesson_id,
          teacher_id,
          status,
          check_in_time,
          notes,
          profiles (id, first_name, last_name, username, avatar_url, phone)
        `);
      if (!error && data) {
        dbTeacherAtt = data;
      }
    } catch (e) {
      console.warn('Supabase getTeacherAttendance error:', e);
    }
  }

  const teacherAttMap = new Map();
  teacherAttendanceList.forEach((r) => {
    if (r.teacher_id) teacherAttMap.set(r.teacher_id, r);
  });
  dbTeacherAtt.forEach((r) => {
    if (r.teacher_id && !teacherAttMap.has(r.teacher_id)) {
      teacherAttMap.set(r.teacher_id, {
        id: r.id,
        teacher_id: r.teacher_id,
        date: targetDate,
        status: r.status,
        check_in_time: r.check_in_time,
        notes: r.notes || '',
        is_auto: false,
        marked_by: 'admin',
      });
    }
  });

  // Target day of week: 1=Monday ... 7=Sunday
  const targetDayOfWeek = new Date(targetDate).getDay() === 0 ? 7 : new Date(targetDate).getDay();

  const results = allTeachers.map((teacher) => {
    const teacherGroups = allGroups.filter(
      (g) =>
        g.teacher_id === teacher.id ||
        g.teacher_name === teacher.fullName ||
        g.teacher_name === `${teacher.first_name || ''} ${teacher.last_name || ''}`.trim()
    );

    const todaySchedules = allSchedules.filter(
      (s) =>
        Number(s.day_of_week) === targetDayOfWeek &&
        teacherGroups.some((g) => g.id === s.group_id)
    );

    // Auto-detect if teacher conducted lesson or marked student attendance on this date:
    let conductedLesson = false;
    let autoCheckInTime = null;
    let autoLessonInfo = null;

    for (const att of studentAttendanceList) {
      const recordDate = att.created_at ? att.created_at.split('T')[0] : null;
      const isDateMatch =
        (att.lesson_id && att.lesson_id.includes(targetDate)) ||
        recordDate === targetDate;

      if (!isDateMatch) continue;

      const isRecordedByTeacher = att.recorded_by === teacher.id;
      const isTeacherGroup = teacherGroups.some((g) =>
        att.lesson_id && att.lesson_id.includes(g.id)
      );

      if (isRecordedByTeacher || isTeacherGroup) {
        conductedLesson = true;
        autoCheckInTime = att.updated_at || att.created_at || new Date().toISOString();
        const matchedGroup = teacherGroups.find((g) => att.lesson_id && att.lesson_id.includes(g.id)) || teacherGroups[0];
        autoLessonInfo = matchedGroup ? matchedGroup.name : 'Dars mashgʻuloti';
        break;
      }
    }

    const existing = teacherAttMap.get(teacher.id);

    let finalStatus = 'pending';
    let isAuto = false;
    let checkInTime = null;
    let notes = '';
    let markedBy = null;

    if (existing) {
      finalStatus = existing.status || 'present';
      isAuto = existing.is_auto ?? false;
      checkInTime = existing.check_in_time;
      notes = existing.notes || '';
      markedBy = existing.marked_by || 'admin';
    } else if (conductedLesson) {
      // Mobodo admin qilmagan taqdirda ham, ustoz darsda davomat qilganda avtomatik KELGAN bo'ladi!
      finalStatus = 'present';
      isAuto = true;
      checkInTime = autoCheckInTime;
      notes = `Darsda talabalar davomati qilindi (Avtomatik kelgan deb qayd etildi • ${autoLessonInfo})`;
      markedBy = 'system';

      localStore.saveTeacherAttendance({
        teacher_id: teacher.id,
        date: targetDate,
        status: 'present',
        check_in_time: autoCheckInTime,
        notes,
        is_auto: true,
        marked_by: 'system',
      });
    }

    const teacherProfile = {
      id: teacher.id,
      first_name: teacher.first_name,
      last_name: teacher.last_name,
      fullName: teacher.fullName || `${teacher.first_name} ${teacher.last_name}`,
      username: teacher.username,
      phone: teacher.phone,
      avatar_url: teacher.avatar_url,
    };

    return {
      id: existing?.id || `tatt-${teacher.id}-${targetDate}`,
      teacher_id: teacher.id,
      date: targetDate,
      status: finalStatus, // 'present' | 'late' | 'excused' | 'absent' | 'pending'
      is_auto: isAuto,
      check_in_time: checkInTime,
      notes,
      marked_by: markedBy,
      conducted_lesson: conductedLesson,
      auto_lesson_info: autoLessonInfo,
      today_schedules: todaySchedules,
      groups: teacherGroups,
      teacher: teacherProfile,
      profiles: teacherProfile,
    };
  });

  if (teacherId && teacherId !== 'all') {
    return results.filter((r) => r.teacher_id === teacherId);
  }

  return results;
}

/**
 * Record / Save teacher attendance by Admin or System
 */
export async function saveTeacherAttendance({
  teacherId,
  date,
  status = 'present',
  notes = '',
  checkInTime = null,
  isAuto = false,
  markedBy = 'admin',
  lessonId = null,
}) {
  const targetDate = date || new Date().toISOString().split('T')[0];
  const payload = {
    teacher_id: teacherId,
    date: targetDate,
    status,
    notes,
    check_in_time: checkInTime || new Date().toISOString(),
    is_auto: isAuto,
    marked_by: markedBy,
    lesson_id: lessonId,
  };

  if (!isPlaceholder) {
    try {
      await supabase
        .from('teacher_attendance')
        .upsert(
          {
            teacher_id: teacherId,
            lesson_id: lessonId || `lsn-daily-${teacherId}-${targetDate}`,
            status,
            notes,
            check_in_time: payload.check_in_time,
          },
          { onConflict: 'lesson_id,teacher_id' }
        );
    } catch (e) {
      console.warn('Supabase saveTeacherAttendance fallback:', e);
    }
  }

  return localStore.saveTeacherAttendance(payload);
}

export const recordTeacherAttendance = saveTeacherAttendance;

/**
 * Local attendance rows enriched with their real lesson group and date
 * (taken from the lesson id, not from the student's first group).
 */
function localAttendanceRows() {
  const users = localStore.getUsers();
  const groups = localStore.getGroups();
  const userById = new Map(users.map((u) => [normId(u.id), u]));
  const groupById = new Map(groups.map((g) => [g.id, g]));
  return localStore.getAttendance().map((a) => {
    const parsed = parseLessonId(a.lesson_id);
    const groupId = a.group_id || parsed?.groupId || null;
    const lessonDate = a.date || parsed?.date || (a.created_at ? String(a.created_at).split('T')[0] : null);
    const student = userById.get(normId(a.student_id)) || {};
    const grp = (groupId && groupById.get(groupId)) || {};
    return {
      id: a.id || `${a.lesson_id}-${a.student_id}`,
      lesson_id: a.lesson_id,
      student_id: a.student_id,
      status: a.status,
      remark: a.remark || '',
      created_at: a.created_at,
      profiles: {
        id: student.id || a.student_id,
        first_name: student.first_name || student.fullName || '',
        last_name: student.last_name || '',
        username: student.username || '',
      },
      lessons: {
        lesson_date: lessonDate,
        group_id: groupId,
        groups: { id: groupId, name: grp.name || '', teacher_id: grp.teacher_id || null },
      },
    };
  });
}

/**
 * Get attendance summary report for CSV export and analytics table
 */
export async function getAttendanceReport({ groupId = 'all', studentId = 'all', teacherId = 'all', startDate, endDate } = {}) {
  let records = [];
  if (!isPlaceholder) {
    try {
      const { data } = await supabase.from('student_attendance').select(`
          id,
          student_id,
          lesson_id,
          status,
          remark,
          created_at,
          profiles (id, first_name, last_name, username),
          lessons (id, lesson_date, group_id, groups (id, name, course_id))
        `);
      if (data && data.length > 0) records = data;
    } catch (e) {
      // fall back to local data
    }
  }
  if (records.length === 0) records = localAttendanceRows();

  if (groupId && groupId !== 'all') {
    records = records.filter((r) => r.lessons?.group_id === groupId);
  }
  if (teacherId && teacherId !== 'all') {
    const teacherGroupIds = new Set(
      localStore
        .getGroups()
        .filter((g) => groupTeacherIds(g).includes(String(teacherId)))
        .map((g) => g.id)
    );
    records = records.filter((r) => teacherGroupIds.has(r.lessons?.group_id));
  }
  if (studentId && studentId !== 'all') {
    records = records.filter((r) => normId(r.profiles?.id || r.student_id) === normId(studentId));
  }
  if (startDate) records = records.filter((r) => r.lessons?.lesson_date >= startDate);
  if (endDate) records = records.filter((r) => r.lessons?.lesson_date <= endDate);

  const counts = countStatuses(records);
  return {
    records,
    stats: {
      total: records.length,
      ...counts,
      rate: attendanceRate(counts),
    },
  };
}

const UZ_WEEKDAYS_SHORT = ['Yak', 'Dush', 'Sesh', 'Chor', 'Pay', 'Jum', 'Shan'];
const UZ_WEEKDAYS = ['Yakshanba', 'Dushanba', 'Seshanba', 'Chorshanba', 'Payshanba', 'Juma', 'Shanba'];

const average = (values) => {
  const nums = values.filter((v) => typeof v === 'number');
  return nums.length ? Math.round(nums.reduce((a, b) => a + b, 0) / nums.length) : null;
};

function scheduleLabel(groupId) {
  const schedules = (localStore.getSchedules ? localStore.getSchedules() : []).filter(
    (s) => s.group_id === groupId || s.groups?.id === groupId
  );
  if (!schedules.length) return '';
  const days = [...new Set(schedules.map((s) => UZ_WEEKDAYS_SHORT[Number(s.day_of_week) % 7]))].join('-');
  const first = schedules[0];
  return `${days} ${hhmm(first.start_time)}${first.end_time ? `-${hhmm(first.end_time)}` : ''}`.trim();
}

/**
 * Teacher, group and student attendance analytics for Owner / Admin, computed only
 * from recorded attendance. Rates are `null` when nothing has been recorded yet.
 */
export async function getTeacherAndGroupAttendanceAnalytics() {
  const allUsers = localStore.getUsers();
  // Staff, students and groups of the active branch (all of them in the combined view).
  const branchUsers = scopeUsers(allUsers);
  const rawTeachers = branchUsers.filter((u) => (u.role === 'teacher' || u.role === 'mentor') && u.is_active !== false);
  const rawAdmins = branchUsers.filter((u) => u.role === 'admin' && u.is_active !== false);
  const rawStudents = branchUsers.filter((u) => u.role === 'student' && u.is_active !== false);
  const rawGroups = scopeGroups(localStore.getGroups()).filter((g) => g.status !== 'archived');
  // Rosters are looked up among every student, so a group never loses a member to the filter.
  const studentById = new Map(
    allUsers.filter((u) => u.role === 'student' && u.is_active !== false).map((st) => [normId(st.id), st])
  );
  const teacherAttendance = localStore.getTeacherAttendance ? localStore.getTeacherAttendance() : [];

  // attendance rows keyed by group, then by student
  const byGroup = new Map();
  for (const row of localAttendanceRows()) {
    const gid = row.lessons.group_id;
    if (!gid) continue;
    if (!byGroup.has(gid)) byGroup.set(gid, []);
    byGroup.get(gid).push(row);
  }

  const buildGroup = (grp) => {
    const rows = byGroup.get(grp.id) || [];
    const roster = Array.isArray(grp.student_ids) ? grp.student_ids : [];
    const lessonDates = [...new Set(rows.map((r) => r.lessons.lesson_date).filter(Boolean))].sort();

    const students = roster
      .map((sid) => studentById.get(normId(sid)))
      .filter(Boolean)
      .map((st) => {
        const own = rows
          .filter((r) => normId(r.student_id) === normId(st.id))
          .sort((a, b) => (a.lessons.lesson_date < b.lessons.lesson_date ? 1 : -1));
        const counts = countStatuses(own);
        return {
          id: st.id,
          fullName: displayName(st),
          first_name: st.first_name,
          last_name: st.last_name,
          username: st.username,
          avatar_url: st.avatar_url,
          phone: st.phone,
          totalLessons: own.length,
          presentCount: counts.present,
          lateCount: counts.late,
          excusedCount: counts.excused,
          absentCount: counts.absent,
          attendanceRate: attendanceRate(counts),
          recentRecords: own.slice(0, 5).map((r) => ({ status: r.status })),
          dailyHistory: own.slice(0, 30).map((r) => ({
            date: r.lessons.lesson_date,
            day: UZ_WEEKDAYS[weekdayOf(r.lessons.lesson_date)] || '',
            topic: grp.name || '',
            status: r.status,
            remark: r.remark,
          })),
        };
      });

    const dailyChart = lessonDates.slice(-6).map((d) => {
      const dayRows = rows.filter((r) => r.lessons.lesson_date === d);
      return {
        day: UZ_WEEKDAYS_SHORT[weekdayOf(d)] || '',
        date: `${d.slice(8, 10)}.${d.slice(5, 7)}`,
        rate: attendanceRate(countStatuses(dayRows)) ?? 0,
      };
    });

    return {
      id: grp.id,
      name: grp.name,
      code: grp.code || '',
      courseName: grp.course_name || grp.courseName || '',
      room: grp.room || '',
      schedule: grp.schedule || scheduleLabel(grp.id),
      capacity: grp.capacity || null,
      enrolledCount: students.length,
      lessonsCount: lessonDates.length,
      groupRate: attendanceRate(countStatuses(rows)),
      dailyChart,
      students,
    };
  };

  const selfRate = (personId) => {
    const own = teacherAttendance.filter((r) => normId(r.teacher_id) === normId(personId));
    return attendanceRate(countStatuses(own));
  };

  const teachersAnalytics = rawTeachers.map((teacher) => {
    const groupsData = rawGroups.filter((g) => isTeacherOfGroup(g, teacher)).map(buildGroup);
    const uniqueStudents = new Set(groupsData.flatMap((g) => g.students.map((s) => s.id)));
    return {
      id: teacher.id,
      role: 'teacher',
      fullName: displayName(teacher),
      username: teacher.username,
      first_name: teacher.first_name,
      last_name: teacher.last_name,
      avatar_url: teacher.avatar_url,
      phone: teacher.phone,
      email: teacher.email,
      teacherRate: average(groupsData.map((g) => g.groupRate)),
      teacherSelfRate: selfRate(teacher.id),
      lessonsTaughtCount: groupsData.reduce((sum, g) => sum + g.lessonsCount, 0),
      groupsCount: groupsData.length,
      studentsCount: uniqueStudents.size,
      groups: groupsData,
    };
  });

  const adminsAnalytics = rawAdmins.map((admin) => ({
    id: admin.id,
    role: 'admin',
    fullName: displayName(admin),
    username: admin.username,
    first_name: admin.first_name,
    last_name: admin.last_name,
    avatar_url: admin.avatar_url,
    phone: admin.phone,
    email: admin.email,
    teacherRate: null,
    teacherSelfRate: selfRate(admin.id),
    lessonsTaughtCount: 0,
    groupsCount: 0,
    studentsCount: 0,
    responsibility: 'Markaz va tizim boshqaruvi',
    groups: [],
  }));

  return {
    overallRate: average(teachersAnalytics.flatMap((t) => t.groups.map((g) => g.groupRate))),
    totalTeachers: rawTeachers.length,
    totalAdmins: rawAdmins.length,
    totalStaff: rawTeachers.length + rawAdmins.length,
    totalGroups: rawGroups.length,
    totalStudents: rawStudents.length,
    teachers: teachersAnalytics,
    admins: adminsAnalytics,
    staff: [...teachersAnalytics, ...adminsAnalytics],
  };
}
