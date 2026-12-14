import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { localStore, STORAGE_KEYS } from '../src/lib/localStore';
import { useAuthStore } from '../src/hooks/useAuth';
import {
  ALL_BRANCHES,
  MAIN_BRANCH_ID,
  accessibleBranches,
  getActiveBranchId,
  setActiveBranchId,
  setBranchSessionUser,
  scopeGroups,
  scopeUsers,
} from '../src/lib/branches';
import { addUsersToBranch, createBranch, removeUserFromBranch, setBranchArchived } from '../src/services/branchService';
import { createGroup, deleteGroup, enrollStudent, removeStudent } from '../src/services/groupService';
import { updateCourse, updateCoursePrice, getCourses } from '../src/services/courseService';
import { getTuitionSummary, getTuitionPayments } from '../src/services/tuitionService';
import { generateTeacherReport, generateStudentProgressReport, generateGradeReport } from '../src/services/reportService';
import dashboardService from '../src/services/dashboardService';
import { getStudentReminders, createStudentReminder } from '../src/services/reminderService';
import { findScheduleConflicts } from '../src/utils/scheduleConflict';

const owner = { id: 'br-t-owner', role: 'owner', first_name: 'Ega', last_name: 'Rahbar' };
const admin = { id: 'br-t-admin', role: 'admin', first_name: 'Filial', last_name: 'Admin' };
const teacherA = { id: 'br-t-tA', role: 'teacher', first_name: 'Ustoz', last_name: 'Alfa', course_ids: ['br-c-math'] };
const teacherB = { id: 'br-t-tB', role: 'teacher', first_name: 'Ustoz', last_name: 'Beta', course_ids: ['br-c-eng'] };
const studentMain = { id: 'br-t-s1', role: 'student', first_name: 'Ali', last_name: 'Asosiy' };
const studentSecond = { id: 'br-t-s2', role: 'student', first_name: 'Vali', last_name: 'Ikkinchi', branch_ids: ['br-2'] };

const userById = (id) => localStore.getUsers().find((u) => u.id === id);

/** Signs a user in the way the app shell does: auth store for services, session user for branch scoping. */
const actAs = (user) => {
  const fresh = user ? userById(user.id) || user : null;
  useAuthStore.setState({ profile: fresh, user: fresh ? { id: fresh.id } : null });
  setBranchSessionUser(fresh);
};

beforeEach(() => {
  actAs(null);
  window.localStorage.removeItem('educo_active_branch');
  localStore.setItem(STORAGE_KEYS.USERS, [owner, admin, teacherA, teacherB, studentMain, studentSecond]);
  localStore.setItem(STORAGE_KEYS.COURSES, [
    { id: 'br-c-math', name: 'Robototexnika' },
    { id: 'br-c-eng', name: 'Kimyo' },
  ]);
  localStore.setItem(STORAGE_KEYS.GROUPS, [
    { id: 'br-g-math', name: 'Robot 1.1', course_id: 'br-c-math', teacher_id: teacherA.id, status: 'active', student_ids: [studentMain.id] },
  ]);
  localStore.setItem(STORAGE_KEYS.MEMBERSHIPS, []);
  localStore.setItem(STORAGE_KEYS.LESSON_SCHEDULES, []);
  localStore.setItem(STORAGE_KEYS.BRANCHES, [{ id: 'br-2', name: 'Chilonzor', status: 'active', admin_ids: [] }]);
});

afterEach(() => actAs(null));

describe('branch scoping', () => {
  it('keeps records saved before branches existed in the main branch and never mixes branches', () => {
    const users = localStore.getUsers();
    const studentsOf = (branchId) => scopeUsers(users, branchId).filter((u) => u.role === 'student').map((u) => u.id);
    expect(studentsOf(MAIN_BRANCH_ID)).toContain(studentMain.id);
    expect(studentsOf(MAIN_BRANCH_ID)).not.toContain(studentSecond.id);
    expect(studentsOf('br-2')).toEqual([studentSecond.id]);
    // The owner works in every branch.
    expect(scopeUsers(users, 'br-2').map((u) => u.id)).toContain(owner.id);
    expect(scopeUsers(users, ALL_BRANCHES)).toHaveLength(users.length);
    expect(scopeGroups(localStore.getGroups(), 'br-2')).toEqual([]);
  });

  it('gives the owner the combined view by default and everyone else their own branch', () => {
    actAs(owner);
    expect(getActiveBranchId()).toBe(ALL_BRANCHES);
    setActiveBranchId('br-2', owner);
    expect(getActiveBranchId()).toBe('br-2');

    actAs(teacherA);
    expect(getActiveBranchId()).toBe(MAIN_BRANCH_ID);
    // A branch the teacher was not given is ignored.
    setActiveBranchId('br-2', userById(teacherA.id));
    expect(getActiveBranchId()).toBe(MAIN_BRANCH_ID);
  });
});

describe('branch management', () => {
  it('lets only the owner create a branch, and the chosen admin gets access to it', async () => {
    actAs(admin);
    await expect(createBranch({ name: 'Yunusobod' })).rejects.toThrow(/faqat rahbar/);

    actAs(owner);
    const branch = await createBranch({ name: 'Yunusobod', adminIds: [admin.id] });
    expect(branch.admin_ids).toEqual([admin.id]);
    expect(accessibleBranches(userById(admin.id)).map((b) => b.id)).toContain(branch.id);
    await expect(createBranch({ name: 'yunusobod' })).rejects.toThrow();
  });

  it('adds existing people to a branch instead of creating new accounts', async () => {
    actAs(owner);
    const countBefore = localStore.getUsers().length;
    const { added } = await addUsersToBranch('br-2', [teacherA.id, studentMain.id]);
    expect(added).toBe(2);
    expect(localStore.getUsers()).toHaveLength(countBefore);
    expect(accessibleBranches(userById(teacherA.id)).map((b) => b.id)).toEqual([MAIN_BRANCH_ID, 'br-2']);
  });

  it('refuses to take a teacher out of a branch where they still have groups, or out of their last branch', async () => {
    actAs(owner);
    await addUsersToBranch('br-2', [teacherA.id]);
    await createGroup({ name: 'Robot 2.1', courseId: 'br-c-math', teacherId: teacherA.id, branch_id: 'br-2' });
    await expect(removeUserFromBranch('br-2', teacherA.id)).rejects.toThrow(/guruhlari bor/);
    await expect(removeUserFromBranch(MAIN_BRANCH_ID, teacherB.id)).rejects.toThrow(/yagona filiali/);
  });

  it('never archives the main branch or a branch with running groups', async () => {
    actAs(owner);
    await expect(setBranchArchived(MAIN_BRANCH_ID, true)).rejects.toThrow();
    await createGroup({ name: 'Kimyo 2.1', courseId: 'br-c-eng', teacherId: teacherB.id, branch_id: 'br-2' });
    await expect(setBranchArchived('br-2', true)).rejects.toThrow(/faol guruh/);
  });
});

describe('teachers and groups across branches', () => {
  it('lets a teacher given a second branch open a group there, only in their own subject', async () => {
    actAs(owner);
    await addUsersToBranch('br-2', [teacherA.id]);

    actAs(teacherA);
    setActiveBranchId('br-2', userById(teacherA.id));
    const group = await createGroup({ name: 'Robot 2.2', courseId: 'br-c-math', teacherId: teacherB.id });
    expect(group.branch_id).toBe('br-2');
    expect(group.teacher_id).toBe(teacherA.id);
    await expect(createGroup({ name: 'Kimyo 9', courseId: 'br-c-eng' })).rejects.toThrow(/o‘z faningiz/);
  });

  it('does not let a teacher open a group in a branch they were not given', async () => {
    actAs(teacherB);
    await expect(createGroup({ name: 'Kimyo 3', courseId: 'br-c-eng', branch_id: 'br-2' })).rejects.toThrow(/ruxsatingiz yo‘q/);
  });

  it('lets a teacher add and remove students only in their own groups', async () => {
    actAs(teacherB);
    await expect(enrollStudent('br-g-math', studentSecond.id)).rejects.toThrow(/o‘zingizning guruhlaringizni/);
    await expect(removeStudent('br-g-math', studentMain.id)).rejects.toThrow(/o‘zingizning guruhlaringizni/);

    actAs(teacherA);
    await enrollStudent('br-g-math', studentSecond.id);
    const roster = localStore.getGroups().find((g) => g.id === 'br-g-math').student_ids;
    expect(roster).toContain(studentSecond.id);
    // Studying in a main-branch group makes the student a member of the main branch too.
    expect(userById(studentSecond.id).branch_ids).toEqual(['br-2', MAIN_BRANCH_ID]);
    await removeStudent('br-g-math', studentSecond.id);
    expect(localStore.getGroups().find((g) => g.id === 'br-g-math').student_ids).not.toContain(studentSecond.id);
    await expect(deleteGroup('br-g-math')).rejects.toThrow();
  });
});

describe('teachers changing a course price', () => {
  it('lets a teacher change the price of their own subject and apply it to their own groups only', async () => {
    localStore.setItem(STORAGE_KEYS.GROUPS, [
      ...localStore.getGroups(),
      { id: 'br-g-math-b', name: 'Robot 1.2', course_id: 'br-c-math', teacher_id: teacherB.id, status: 'active', monthly_price: 400000 },
    ]);
    actAs(teacherA);
    const { course, updatedGroups } = await updateCoursePrice('br-c-math', 650000, { applyToGroups: true });
    expect(course.monthly_fee).toBe(650000);
    expect(course.name).toBe('Robototexnika');
    expect(updatedGroups.map((g) => g.id)).toEqual(['br-g-math']);
    const groups = localStore.getGroups();
    expect(groups.find((g) => g.id === 'br-g-math').monthly_price).toBe(650000);
    expect(groups.find((g) => g.id === 'br-g-math-b').monthly_price).toBe(400000);
  });

  it('refuses another subject, other course fields, and a negative price', async () => {
    actAs(teacherA);
    await expect(updateCoursePrice('br-c-eng', 300000)).rejects.toThrow(/o‘z faningiz/);
    await expect(updateCourse('br-c-math', { name: 'Boshqa nom' })).rejects.toThrow(/faqat narxini/);
    await expect(updateCoursePrice('br-c-math', -5)).rejects.toThrow(/0 yoki undan katta/);
    expect(localStore.getCourses().find((c) => c.id === 'br-c-math').name).toBe('Robototexnika');
  });
});

describe('room clashes are per branch', () => {
  const lesson = { id: 'l1', group_id: 'g-a', day_of_week: 1, start_time: '09:00:00', end_time: '10:30:00', room: '204', teacher_id: 't1', branch_id: 'br-2' };

  it('treats the same room number in two branches as two rooms', () => {
    const slot = { groupId: 'g-x', teacherId: 't9', room: '204-xona', days: [1], startTime: '09:30', endTime: '11:00' };
    expect(findScheduleConflicts({ ...slot, branchId: MAIN_BRANCH_ID }, [lesson])).toEqual([]);
    expect(findScheduleConflicts({ ...slot, branchId: 'br-2' }, [lesson]).map((c) => c.type)).toEqual(['room']);
  });

  it('still stops one teacher from teaching in two branches at the same time', () => {
    const slot = { groupId: 'g-x', teacherId: 't1', room: '101', branchId: MAIN_BRANCH_ID, days: [1], startTime: '09:30', endTime: '11:00' };
    expect(findScheduleConflicts(slot, [lesson]).map((c) => c.type)).toEqual(['teacher']);
  });
});

describe('new empty branch isolation across dashboard, courses, tuition, reports and reminders', () => {
  it('never leaks main branch data into a freshly created empty branch', async () => {
    actAs(owner);
    const todayDow = new Date().getDay() || 7;
    localStore.setItem(STORAGE_KEYS.LESSON_SCHEDULES, [
      { id: 'sch-main', group_id: 'br-g-math', day_of_week: todayDow, start_time: '09:00:00', end_time: '10:30:00', room: '101', teacher_id: teacherA.id },
    ]);
    localStore.setItem(STORAGE_KEYS.PAYMENTS, [
      { id: 'pay-main', student_id: studentMain.id, group_id: 'br-g-math', amount: 500000, payment_date: '2026-12-01' },
    ]);
    localStore.setItem(STORAGE_KEYS.ATTENDANCE, [
      { id: 'att-main', lesson_id: 'lsn-br-g-math-2026-12-01', group_id: 'br-g-math', student_id: studentMain.id, status: 'present', date: '2026-12-01' },
    ]);
    localStore.setItem(STORAGE_KEYS.GRADES, [
      { id: 'grd-main', lesson_id: 'lsn-br-g-math-2026-12-01', group_id: 'br-g-math', student_id: studentMain.id, grade_value: 5, created_at: '2026-12-01T10:00:00.000Z' },
    ]);
    localStore.setItem(STORAGE_KEYS.STUDENT_REMINDERS, [
      { id: 'rem-main', student_name: 'Ali', due_date: '2026-12-01', status: 'pending' },
    ]);

    const emptyBranch = await createBranch({ name: 'Yangi Sergeli' });
    setActiveBranchId(emptyBranch.id, owner);

    // Dashboard widgets must be empty/zero for the empty branch.
    expect(await dashboardService.getTodayLessons(owner.id, 'owner')).toEqual([]);
    expect(await dashboardService.getWeeklyAttendanceSummary()).toEqual([]);
    expect(await dashboardService.getRecentActivity(6)).toEqual([]);
    const analytics = await dashboardService.getOwnerAnalyticsData();
    expect(analytics.revenue.totalExpected).toBe(0);
    expect(analytics.revenue.growthRate).toBe(0);
    expect(analytics.revenue.history.every((h) => h.students === 0)).toBe(true);

    // Courses show 0 groups & 0 teachers in the empty branch.
    const { courses } = await getCourses();
    expect(courses.every((c) => c.groupsCount === 0 && c.teachers.length === 0)).toBe(true);

    // Tuition & payment history must be empty.
    expect(await getTuitionSummary()).toEqual([]);
    expect(await getTuitionPayments()).toEqual([]);

    // Reports must be empty.
    expect(await generateTeacherReport()).toEqual([]);
    expect(await generateStudentProgressReport()).toEqual([]);
    expect(await generateGradeReport()).toEqual([]);

    // Reminders stay isolated per branch.
    expect(await getStudentReminders()).toEqual([]);
    const createdRem = await createStudentReminder({ student_name: 'Sergeli Student', due_date: '2026-12-04' });
    expect(createdRem.branch_id).toBe(emptyBranch.id);
    expect(await getStudentReminders()).toHaveLength(1);
  });
});
