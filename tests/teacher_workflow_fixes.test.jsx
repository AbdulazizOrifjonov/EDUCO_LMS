import { describe, it, expect, beforeEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import '@/i18n';
import i18n from '@/i18n';
import { localStore, STORAGE_KEYS } from '@/lib/localStore';
import { useAuthStore } from '@/hooks/useAuth';
import { setActiveBranchId, setBranchSessionUser, MAIN_BRANCH_ID } from '@/lib/branches';
import { TwoStepConfirmProvider } from '@/context/ConfirmContext';
import { SearchProvider } from '@/context/SearchContext';
import { isTeacherOfGroup } from '@/utils/attendanceRules';
import {
  pauseStudent,
  removeStudent,
  enrollStudent,
  getGroupById,
  createGroup,
} from '@/services/groupService';
import { getTeacherStudentBuckets, getTeacherStudentIds } from '@/services/userService';
import dashboardService from '@/services/dashboardService';
import GroupCreatePage from '@/pages/shared/GroupCreatePage';
import UserManagement from '@/pages/shared/UserManagement';
import TeacherDashboard from '@/pages/teacher/TeacherDashboard';

const shaxnozaUser = {
  id: 'usr-teacher-ismatova',
  username: 'shaxnoza_ismatova',
  first_name: 'Shaxnoza',
  last_name: 'Ismatova',
  fullName: 'Ismatova Shaxnoza',
  full_name: 'Ismatova Shaxnoza',
  role: 'teacher',
  specialty: 'Rus tili',
  subject: 'Rus tili',
  phone: '+998 94 614 29 96',
  course_ids: ['crs-rus-tili'],
  is_active: true,
  branch_ids: [MAIN_BRANCH_ID],
};

const abdulazizUser = {
  id: 'usr-1793466843425',
  username: 'abdulazizbek_orifjonov',
  first_name: 'Abdulazizbek',
  last_name: 'Orifjonov',
  fullName: 'Abdulazizbek Orifjonov',
  role: 'teacher',
  specialty: 'Full Stack',
  subject: 'Full Stack',
  phone: '+998 93 582 17 74',
  course_ids: ['crs-fullstack'],
  is_active: true,
  branch_ids: [MAIN_BRANCH_ID],
};

const studentMulti = {
  id: 'usr-stu-multi',
  username: 'dilnoza_multi',
  first_name: 'Dilnoza',
  last_name: 'Karimova',
  fullName: 'Dilnoza Karimova',
  role: 'student',
  phone: '+998 90 111 22 33',
  group_id: 'grp-rus-1',
  group_ids: ['grp-rus-1', 'grp-it-1'],
  is_active: true,
  branch_ids: [MAIN_BRANCH_ID],
};

const studentActiveOnly = {
  id: 'usr-stu-rus-2',
  username: 'aziz_rus',
  first_name: 'Azizbek',
  last_name: 'Nazarov',
  fullName: 'Azizbek Nazarov',
  role: 'student',
  phone: '+998 90 222 33 44',
  group_id: 'grp-rus-1',
  group_ids: ['grp-rus-1'],
  is_active: true,
  branch_ids: [MAIN_BRANCH_ID],
};

const studentItOnly = {
  id: 'usr-stu-it-only',
  username: 'it_student',
  first_name: 'Kamol',
  last_name: 'Umarov',
  fullName: 'Kamol Umarov',
  role: 'student',
  phone: '+998 90 333 44 55',
  group_id: 'grp-it-1',
  group_ids: ['grp-it-1'],
  is_active: true,
  branch_ids: [MAIN_BRANCH_ID],
};

describe('Teacher workflow fixes: isolation, archive, pause, Itog & custom group pricing', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('uz');
    window.localStorage.clear();
    useAuthStore.setState({ profile: shaxnozaUser, user: { id: shaxnozaUser.id } });
    setBranchSessionUser(shaxnozaUser);
    setActiveBranchId(MAIN_BRANCH_ID);

    localStore.setItem(STORAGE_KEYS.COURSES, [
      { id: 'crs-rus-tili', name: 'Rus tili', code: 'CRS-RUS1', monthly_fee: 500000, price: 500000, is_active: true },
      { id: 'crs-fullstack', name: 'Full Stack', code: 'CRS-FS1', monthly_fee: 600000, price: 600000, is_active: true },
    ]);

    localStore.setItem(STORAGE_KEYS.USERS, [
      shaxnozaUser,
      abdulazizUser,
      studentMulti,
      studentActiveOnly,
      studentItOnly,
    ]);

    localStore.setItem(STORAGE_KEYS.GROUPS, [
      {
        id: 'grp-rus-1',
        name: 'Разговорчики&Почемучка',
        course_id: 'crs-rus-tili',
        course_name: 'Rus tili',
        // Legacy ID mismatch + reversed name order ("Shaxnoza Ismatova" vs "Ismatova Shaxnoza")
        teacher_id: 'usr-1793622233829',
        teacher_name: 'Shaxnoza Ismatova',
        room: '3',
        capacity: 16,
        monthly_price: 500000,
        status: 'active',
        student_ids: [studentMulti.id, studentActiveOnly.id],
        branch_id: MAIN_BRANCH_ID,
      },
      {
        id: 'grp-it-1',
        name: 'Full Stack guruhi (IT-1.1)',
        course_id: 'crs-fullstack',
        course_name: 'Full Stack',
        teacher_id: abdulazizUser.id,
        teacher_name: abdulazizUser.fullName,
        room: 'IT Lab',
        capacity: 25,
        monthly_price: 600000,
        status: 'active',
        student_ids: [studentMulti.id, studentItOnly.id],
        branch_id: MAIN_BRANCH_ID,
      },
    ]);

    localStore.setItem(STORAGE_KEYS.MEMBERSHIPS, [
      {
        id: 'mem-r1',
        group_id: 'grp-rus-1',
        group_name: 'Разговорчики&Почемучка',
        course_id: 'crs-rus-tili',
        student_id: studentMulti.id,
        user_id: studentMulti.id,
        is_active: true,
        status: 'active',
        discount_percent: 25,
        enrolled_at: '2026-09-01T10:00:00.000Z',
      },
      {
        id: 'mem-r2',
        group_id: 'grp-rus-1',
        group_name: 'Разговорчики&Почемучка',
        course_id: 'crs-rus-tili',
        student_id: studentActiveOnly.id,
        user_id: studentActiveOnly.id,
        is_active: true,
        status: 'active',
        enrolled_at: '2026-09-10T10:00:00.000Z',
      },
      {
        id: 'mem-it1',
        group_id: 'grp-it-1',
        group_name: 'Full Stack guruhi (IT-1.1)',
        course_id: 'crs-fullstack',
        student_id: studentMulti.id,
        user_id: studentMulti.id,
        is_active: true,
        status: 'active',
        enrolled_at: '2026-09-01T10:00:00.000Z',
      },
    ]);

    localStore.setItem(STORAGE_KEYS.LESSON_SCHEDULES, []);
  });

  it('matches reversed teacher name & resolves group teacher cleanly without leaking Full Stack', async () => {
    const grp = await getGroupById('grp-rus-1');
    expect(isTeacherOfGroup(grp, shaxnozaUser)).toBe(true);
    expect(isTeacherOfGroup(grp, abdulazizUser)).toBe(false);
    expect(grp.teachers).toHaveLength(1);
    expect(grp.teachers[0].id).toBe(shaxnozaUser.id);

    // Same-first-name stranger should never cross-match
    expect(
      isTeacherOfGroup(grp, { id: 'usr-other', fullName: 'Shaxnoza Karimova' })
    ).toBe(false);

    const stats = await dashboardService.getTeacherStats(shaxnozaUser.id);
    expect(stats.myGroupsCount).toBe(1);
    expect(stats.myGroups.map((g) => g.name)).toEqual(['Разговорчики&Почемучка']);
    expect(stats.totalStudentsCount).toBe(2);
    expect(stats.overallTotalStudentsCount).toBe(2);

    const studentIds = getTeacherStudentIds(shaxnozaUser.id, shaxnozaUser);
    expect(studentIds.has(studentMulti.id)).toBe(true);
    expect(studentIds.has(studentActiveOnly.id)).toBe(true);
    expect(studentIds.has(studentItOnly.id)).toBe(false);
  });

  it('pauses and archives a multi-subject student only in the teacher group while updating Itog', async () => {
    await pauseStudent('grp-rus-1', studentMulti.id, 'Vaqtincha ta’til');

    // Global LMS login & Full Stack course remain active!
    const refreshedMulti = localStore.getUsers().find((u) => u.id === studentMulti.id);
    expect(refreshedMulti.is_active).toBe(true);
    expect(refreshedMulti.group_ids).toEqual(['grp-it-1']);

    const fullStackGrp = localStore.getGroups().find((g) => g.id === 'grp-it-1');
    expect(fullStackGrp.student_ids).toContain(studentMulti.id);

    const rusBucketsAfterPause = getTeacherStudentBuckets(shaxnozaUser.id, shaxnozaUser);
    expect(rusBucketsAfterPause.activeCount).toBe(1);
    expect(rusBucketsAfterPause.pausedCount).toBe(1);
    expect(rusBucketsAfterPause.archivedCount).toBe(0);
    expect(rusBucketsAfterPause.allCount).toBe(2); // Itog remains 2!

    // Restoring paused student preserves discount_percent
    await enrollStudent('grp-rus-1', studentMulti.id);
    const restoredGrp = await getGroupById('grp-rus-1');
    const restoredStu = restoredGrp.students.find((s) => s.id === studentMulti.id);
    expect(restoredStu.discount_percent).toBe(25);

    // Removing moves student cleanly to Archive without touching Full Stack or global account
    await removeStudent('grp-rus-1', studentMulti.id);
    const afterArchiveUser = localStore.getUsers().find((u) => u.id === studentMulti.id);
    expect(afterArchiveUser).toBeTruthy();
    expect(afterArchiveUser.is_active).toBe(true);
    expect(afterArchiveUser.group_ids).toEqual(['grp-it-1']);

    const bucketsAfterArchive = getTeacherStudentBuckets(shaxnozaUser.id, shaxnozaUser);
    expect(bucketsAfterArchive.activeCount).toBe(1);
    expect(bucketsAfterArchive.archivedCount).toBe(1);
    expect(bucketsAfterArchive.allCount).toBe(2); // Yearly/overall Itog still reflects all 2!

    const rusDetailAfterArchive = await getGroupById('grp-rus-1');
    expect(rusDetailAfterArchive.archivedStudents.map((s) => s.id)).toEqual([studentMulti.id]);
  });

  it('allows typing custom group monthly price without snapping back to 500000 and creates an Individual (1-person) group', async () => {
    render(
      <MemoryRouter>
        <TwoStepConfirmProvider>
          <GroupCreatePage />
        </TwoStepConfirmProvider>
      </MemoryRouter>
    );

    const priceInput = await screen.findByPlaceholderText(/500000|1500000/i);
    await waitFor(() => {
      expect(Number(priceInput.value)).toBe(500000);
    });

    // Switch to Individual (1 kishilik)
    const individualBtn = screen.getByRole('button', { name: /Individual \(1 kishilik\)/i });
    fireEvent.click(individualBtn);

    const capInput = screen.getByDisplayValue('1');
    expect(capInput).toBeDisabled();

    // Clear monthly price completely and enter custom individual fee 1500000
    fireEvent.change(priceInput, { target: { value: '' } });
    expect(priceInput.value).toBe(''); // MUST NOT snap back to 500000!
    fireEvent.change(priceInput, { target: { value: '1500000' } });
    expect(priceInput.value).toBe('1500000');

    const created = await createGroup({
      name: 'Rus tili Individual VIP',
      courseId: 'crs-rus-tili',
      teacherId: shaxnozaUser.id,
      room: '5',
      capacity: 1,
      group_type: 'individual',
      is_individual: true,
      monthlyPrice: 1500000,
    });
    expect(created.is_individual).toBe(true);
    expect(created.group_type).toBe('individual');
    expect(created.capacity).toBe(1);
    expect(created.monthly_price).toBe(1500000);
  });

  it('renders isolated teacher UserManagement and Yearly Itog dashboard without global delete option', async () => {
    await pauseStudent('grp-rus-1', studentMulti.id, 'Tatilda');

    const { unmount } = render(
      <MemoryRouter>
        <TeacherDashboard />
      </MemoryRouter>
    );

    expect(await screen.findByText(/Umumiy yakun \(Yillik Itog\)/i)).toBeTruthy();
    expect(screen.getByText(/1 faol • 1 to‘xtatilgan • 0 arxiv/i)).toBeTruthy();
    unmount();

    render(
      <MemoryRouter>
        <TwoStepConfirmProvider>
          <SearchProvider>
            <UserManagement />
          </SearchProvider>
        </TwoStepConfirmProvider>
      </MemoryRouter>
    );

    expect(await screen.findByText(/Разговорчики&Почемучка/)).toBeTruthy();
    expect(screen.queryByText(/Full Stack guruhi/i)).toBeNull();
    expect(screen.queryByText(/Dasturlash va axborot/i)).toBeNull();

    // Teachers see safe scope pills instead of global delete
    expect(screen.getByRole('button', { name: /To‘xtatilgan \(1\)/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Arxiv \(0\)/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Umumiy Itog \(2\)/i })).toBeTruthy();
    expect(screen.queryByTitle("O'chirish")).toBeNull();
  });
});
