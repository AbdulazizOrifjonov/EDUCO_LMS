import { describe, it, expect, beforeEach, vi } from 'vitest';

vi.mock('../src/services/telegramBotService', () => ({
  notifyStudentAttendance: vi.fn(() => Promise.resolve(true)),
}));
vi.mock('../src/services/smsService', () => ({
  enqueueAttendanceSms: vi.fn(() => Promise.resolve(null)),
  processQueueBatch: vi.fn(() => Promise.resolve()),
}));

import { localStore } from '../src/lib/localStore';
import { parseLessonId, makeLessonId, attendanceRate, isTeacherOfGroup } from '../src/utils/attendanceRules';
import {
  saveAttendanceRecords,
  getAttendanceReport,
  getTeacherAndGroupAttendanceAnalytics,
  resolveLessonContext,
} from '../src/services/attendanceService';
import { enqueueAttendanceSms } from '../src/services/smsService';
import { transferStudent, removeStudent, enrollStudent, getStudentEnrollmentHistory } from '../src/services/groupService';

const today = new Date().toISOString().split('T')[0];
const daysAgo = (n) => new Date(Date.now() - n * 86400000).toISOString().split('T')[0];

const users = [
  { id: 'u-owner', role: 'owner', first_name: 'Ali', last_name: 'Owner' },
  { id: 'u-t1', role: 'teacher', first_name: 'Bexruz', last_name: 'Beknazarov' },
  { id: 'u-t2', role: 'teacher', first_name: 'Madina', last_name: 'Toshtemirova' },
  { id: 'u-s1', role: 'student', first_name: 'Sardor', last_name: 'Aliyev', group_id: 'grp-math-1', group_ids: ['grp-math-1', 'grp-eng-1'], course_id: 'crs-math' },
  { id: 'u-s2', role: 'student', first_name: 'Nodira', last_name: 'Karimova', group_id: 'grp-math-1', group_ids: ['grp-math-1'] },
];

const groups = [
  { id: 'grp-math-1', name: 'Matematika 1.1', course_id: 'crs-math', course_name: 'Matematika', teacher_id: 'u-t1', teacher_name: 'Bexruz Beknazarov', student_ids: ['u-s1', 'u-s2'], status: 'active' },
  { id: 'grp-math-2', name: 'Matematika 1.2', course_id: 'crs-math', course_name: 'Matematika', teacher_id: 'u-t1', teacher_name: 'Bexruz Beknazarov', student_ids: [], status: 'active' },
  { id: 'grp-eng-1', name: 'Ingliz tili 1.1', course_id: 'crs-eng', course_name: 'Ingliz tili', teacher_id: 'u-t2', teacher_name: 'Toshtemirova Madina', student_ids: ['u-s1'], status: 'active' },
  { id: 'grp-old', name: 'Eski guruh', course_id: 'crs-eng', teacher_id: 'u-t2', student_ids: [], status: 'archived' },
];

beforeEach(() => {
  vi.clearAllMocks();
  localStore.setItem('educo_db_users', users.map((u) => ({ ...u })));
  localStore.setItem('educo_db_groups', groups.map((g) => ({ ...g, student_ids: [...g.student_ids] })));
  localStore.setItem('educo_db_memberships', [
    { id: 'mem-a', group_id: 'grp-math-1', student_id: 'u-s1', is_active: true, discount_percent: 20, enrolled_at: '2026-09-01T00:00:00.000Z' },
    { id: 'mem-b', group_id: 'grp-eng-1', student_id: 'u-s1', is_active: true, enrolled_at: '2026-09-05T00:00:00.000Z' },
    { id: 'mem-c', group_id: 'grp-math-1', student_id: 'u-s2', is_active: true },
  ]);
  localStore.setItem('educo_db_lesson_schedules', [
    { id: 'sch-1', group_id: 'grp-math-1', day_of_week: 1, start_time: '09:30:00', end_time: '11:00:00', room: '105', teacher_id: 'u-t1' },
  ]);
  localStore.setItem('educo_db_attendance', []);
  localStore.setItem('educo_db_teacher_attendance', []);
});

describe('lesson ids', () => {
  it('parses group ids that contain dashes', () => {
    expect(parseLessonId('lsn-grp-fullstack-101-2026-11-02')).toEqual({ groupId: 'grp-fullstack-101', date: '2026-11-02' });
    expect(parseLessonId(makeLessonId('grp-1793615416295', '2026-12-01'))).toEqual({ groupId: 'grp-1793615416295', date: '2026-12-01' });
    expect(parseLessonId('lsn-grp-1-today')).toBeNull();
  });

  it('has no attendance rate until something is recorded', () => {
    expect(attendanceRate({})).toBeNull();
    expect(attendanceRate({ present: 3, absent: 1 })).toBe(75);
  });

  it('matches a teacher to a group by id', () => {
    expect(isTeacherOfGroup(groups[0], users[1])).toBe(true);
    expect(isTeacherOfGroup(groups[0], users[2])).toBe(false);
  });
});

describe('saveAttendanceRecords rules', () => {
  const lessonId = makeLessonId('grp-math-1', today);

  it('saves with the real group teacher in the parent message', async () => {
    await saveAttendanceRecords(lessonId, [{ student_id: 'u-s1', status: 'absent' }], 'u-owner', { groupId: 'grp-math-1', date: today });
    const saved = localStore.getAttendance().filter((a) => a.lesson_id === lessonId);
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({ group_id: 'grp-math-1', date: today, status: 'absent' });
    const sms = enqueueAttendanceSms.mock.calls[0][0];
    expect(sms.teacherName).toBe('Bexruz Beknazarov');
    expect(sms.courseName).toBe('Matematika 1.1');
  });

  it('does not check the owner in as a teacher', async () => {
    await saveAttendanceRecords(lessonId, [{ student_id: 'u-s1', status: 'present' }], 'u-owner', { groupId: 'grp-math-1', date: today });
    const staff = localStore.getTeacherAttendance(today);
    expect(staff.map((r) => r.teacher_id)).toEqual(['u-t1']);
  });

  it('rejects future dates', async () => {
    const future = new Date(Date.now() + 3 * 86400000).toISOString().split('T')[0];
    await expect(
      saveAttendanceRecords(makeLessonId('grp-math-1', future), [{ student_id: 'u-s1', status: 'present' }], 'u-t1')
    ).rejects.toMatchObject({ code: 'future_date' });
  });

  it("rejects a teacher recording another teacher's group and students", async () => {
    await expect(
      saveAttendanceRecords(lessonId, [{ student_id: 'u-s1', status: 'present' }], 'u-t2')
    ).rejects.toMatchObject({ code: 'not_group_teacher' });
    await expect(
      saveAttendanceRecords(lessonId, [{ student_id: 'u-s1', status: 'present' }], 'u-s1')
    ).rejects.toMatchObject({ code: 'forbidden' });
  });

  it('drops students who are not in the group, unknown statuses and duplicates', async () => {
    await saveAttendanceRecords(
      lessonId,
      [
        { student_id: 'u-s1', status: 'late' },
        { student_id: 'u-s1', status: 'absent' },
        { student_id: 'u-s2', status: 'pending' },
        { student_id: 'u-stranger', status: 'present' },
      ],
      'u-t1'
    );
    const saved = localStore.getAttendance().filter((a) => a.lesson_id === lessonId);
    expect(saved.map((a) => [a.student_id, a.status])).toEqual([['u-s1', 'late']]);
  });

  it('locks a past lesson for the teacher but not for the owner', async () => {
    const pastId = makeLessonId('grp-math-1', daysAgo(5));
    localStore.setItem('educo_db_attendance', [
      { id: 'old', lesson_id: pastId, student_id: 'u-s1', status: 'present', created_at: new Date(Date.now() - 5 * 86400000).toISOString() },
    ]);
    await expect(
      saveAttendanceRecords(pastId, [{ student_id: 'u-s1', status: 'absent' }], 'u-t1')
    ).rejects.toMatchObject({ code: 'locked' });
    await saveAttendanceRecords(pastId, [{ student_id: 'u-s1', status: 'absent' }], 'u-owner');
    expect(localStore.getAttendance().find((a) => a.lesson_id === pastId).status).toBe('absent');
  });

  it('takes lesson time and room from the weekly schedule', () => {
    // 2026-11-30 is a Monday (day_of_week 1)
    expect(resolveLessonContext('grp-math-1', '2026-11-30')).toMatchObject({ lessonTime: '09:30 - 11:00', room: '105' });
    expect(resolveLessonContext('grp-math-1', '2026-12-01').lessonTime).toBe('');
  });
});

describe('attendance report and analytics use real records only', () => {
  it('attributes each record to its lesson group, not the student first group', async () => {
    localStore.setItem('educo_db_attendance', [
      { lesson_id: makeLessonId('grp-eng-1', '2026-11-20'), student_id: 'u-s1', status: 'absent', created_at: '2026-11-22T10:00:00Z' },
    ]);
    const { records, stats } = await getAttendanceReport({ groupId: 'grp-eng-1' });
    expect(records).toHaveLength(1);
    expect(records[0].lessons.lesson_date).toBe('2026-11-20');
    expect(stats).toMatchObject({ total: 1, absent: 1, rate: 0 });
    expect((await getAttendanceReport({ groupId: 'grp-math-1' })).records).toHaveLength(0);
  });

  it('returns empty stats instead of generated sample data', async () => {
    const { records, stats } = await getAttendanceReport();
    expect(records).toEqual([]);
    expect(stats.rate).toBeNull();

    const analytics = await getTeacherAndGroupAttendanceAnalytics();
    const t1 = analytics.teachers.find((t) => t.id === 'u-t1');
    expect(t1.groups.map((g) => g.id).sort()).toEqual(['grp-math-1', 'grp-math-2']);
    expect(t1.lessonsTaughtCount).toBe(0);
    expect(t1.teacherRate).toBeNull();
    expect(t1.groups[0].students.every((s) => s.attendanceRate === null && s.totalLessons === 0)).toBe(true);
  });
});

describe('student transfer and multi-subject enrollment', () => {
  it('moves only the chosen subject and keeps the others', async () => {
    await transferStudent('grp-math-1', 'grp-math-2', 'u-s1');
    const s1 = localStore.getUsers().find((u) => u.id === 'u-s1');
    expect(s1.group_ids.sort()).toEqual(['grp-eng-1', 'grp-math-2']);
    expect(s1.group_id).toBe('grp-math-2');
    expect(s1.course_ids.sort()).toEqual(['crs-eng', 'crs-math']);

    const g = (id) => localStore.getGroups().find((x) => x.id === id);
    expect(g('grp-math-1').student_ids).toEqual(['u-s2']);
    expect(g('grp-math-2').student_ids).toEqual(['u-s1']);
    expect(g('grp-eng-1').student_ids).toEqual(['u-s1']);
  });

  it('keeps history, carries a same-subject discount and avoids duplicates', async () => {
    await transferStudent('grp-math-1', 'grp-math-2', 'u-s1');
    await enrollStudent('grp-math-2', 'u-s1');
    const mems = localStore.getMemberships().filter((m) => m.student_id === 'u-s1');
    const old = mems.find((m) => m.id === 'mem-a');
    expect(old).toMatchObject({ is_active: false, left_reason: 'transferred', transferred_to: 'grp-math-2' });
    const active = mems.filter((m) => m.group_id === 'grp-math-2' && m.is_active);
    expect(active).toHaveLength(1);
    expect(active[0]).toMatchObject({ transferred_from: 'grp-math-1', discount_percent: 20 });

    const history = getStudentEnrollmentHistory('u-s1');
    expect(history.map((h) => [h.group_id, h.is_active])).toEqual(
      expect.arrayContaining([['grp-math-1', false], ['grp-math-2', true], ['grp-eng-1', true]])
    );
  });

  it('removing a secondary subject leaves the primary group in place', async () => {
    await removeStudent('grp-eng-1', 'u-s1');
    const s1 = localStore.getUsers().find((u) => u.id === 'u-s1');
    expect(s1.group_ids).toEqual(['grp-math-1']);
    expect(s1.group_id).toBe('grp-math-1');
    expect(localStore.getMemberships().find((m) => m.id === 'mem-b')).toMatchObject({ is_active: false, left_reason: 'removed' });
  });

  it('refuses invalid transfers', async () => {
    await expect(transferStudent('grp-math-1', 'grp-math-1', 'u-s1')).rejects.toThrow();
    await expect(transferStudent('grp-math-1', 'grp-old', 'u-s1')).rejects.toThrow();
    await expect(enrollStudent('grp-old', 'u-s2')).rejects.toThrow();
  });

  it('keeps attendance history after a transfer', async () => {
    const lessonId = makeLessonId('grp-math-1', today);
    await saveAttendanceRecords(lessonId, [{ student_id: 'u-s1', status: 'present' }], 'u-t1');
    await transferStudent('grp-math-1', 'grp-math-2', 'u-s1');
    const { records } = await getAttendanceReport({ groupId: 'grp-math-1', studentId: 'u-s1' });
    expect(records).toHaveLength(1);
  });
});
