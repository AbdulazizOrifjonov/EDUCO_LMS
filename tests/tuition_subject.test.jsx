import { describe, it, expect, beforeEach, vi } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import '@/i18n';
import i18n from '@/i18n';
import { localStore, STORAGE_KEYS } from '@/lib/localStore';
import { useAuthStore } from '@/hooks/useAuth';
import { setActiveBranchId, setBranchSessionUser, MAIN_BRANCH_ID } from '@/lib/branches';
import { recordPayment, getTuitionPayments } from '@/services/tuitionService';
import PaymentForm from '@/pages/shared/PaymentForm';

const ownerUser = { id: 'pay-owner-1', role: 'owner', first_name: 'Abbosbek', last_name: 'Rahbar' };
const studentSingle = { id: 'pay-stu-1', role: 'student', first_name: 'Azizbek', last_name: 'Karimov' };
const studentMulti = { id: 'pay-stu-2', role: 'student', first_name: 'Malika', last_name: 'Aliyeva' };

describe('Tuition Payment Subject / Course Tracking', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('uz');
    window.localStorage.clear();
    useAuthStore.setState({ profile: ownerUser, user: { id: ownerUser.id } });
    setBranchSessionUser(ownerUser);
    setActiveBranchId(MAIN_BRANCH_ID);

    localStore.setItem(STORAGE_KEYS.USERS, [ownerUser, studentSingle, studentMulti]);
    localStore.setItem(STORAGE_KEYS.COURSES, [
      { id: 'crs-eng', name: 'Ingliz tili (IELTS)', monthly_fee: 800000, is_active: true },
      { id: 'crs-math', name: 'Matematika', monthly_fee: 650000, is_active: true },
      { id: 'crs-it', name: 'Frontend dasturlash', monthly_fee: 1100000, is_active: true },
    ]);
    localStore.setItem(STORAGE_KEYS.GROUPS, [
      {
        id: 'grp-eng-1',
        name: 'IELTS-Pro',
        course_id: 'crs-eng',
        course_name: 'Ingliz tili (IELTS)',
        monthly_price: 800000,
        branch_id: MAIN_BRANCH_ID,
        student_ids: [studentSingle.id, studentMulti.id],
      },
      {
        id: 'grp-math-1',
        name: 'Math-A1',
        course_id: 'crs-math',
        course_name: 'Matematika',
        monthly_price: 650000,
        branch_id: MAIN_BRANCH_ID,
        student_ids: [studentMulti.id],
      },
    ]);
    localStore.setItem(STORAGE_KEYS.MEMBERSHIPS, [
      { id: 'mem-1', student_id: studentSingle.id, group_id: 'grp-eng-1', is_active: true },
      { id: 'mem-2', student_id: studentMulti.id, group_id: 'grp-eng-1', is_active: true },
      { id: 'mem-3', student_id: studentMulti.id, group_id: 'grp-math-1', is_active: true },
    ]);
    localStore.setItem(STORAGE_KEYS.PAYMENTS, []);
  });

  it('persists and returns courseId, courseName, groupId, and groupName on recorded payment', async () => {
    await recordPayment({
      student_id: studentMulti.id,
      course_id: 'crs-math',
      course_name: 'Matematika',
      group_id: 'grp-math-1',
      amount: 650000,
      payment_method: 'Payme',
      payment_date: '2026-12-14',
    });

    const history = await getTuitionPayments({});
    const entry = history.find((p) => p.studentId === studentMulti.id && p.courseId === 'crs-math');
    expect(entry).toBeTruthy();
    expect(entry.courseName).toBe('Matematika');
    expect(entry.groupId).toBe('grp-math-1');
    expect(entry.groupName).toBe('Math-A1');
    expect(entry.amount).toBe(650000);
  });

  it('asks which subject/course the student paid for and submits selected course metadata', async () => {
    const onSubmit = vi.fn();

    render(
      <MemoryRouter>
        <PaymentForm defaultStudentId={studentMulti.id} onSubmit={onSubmit} />
      </MemoryRouter>
    );

    // Wait for courses/students to load, auto-select primary course, and show multi-subject hint
    const selectedCourseLabel = await screen.findByText(/^Ingliz tili$/i);
    expect(selectedCourseLabel).toBeTruthy();
    expect(screen.getByText(/Qaysi fan \(kurs\) uchun/i)).toBeTruthy();
    expect(screen.getByText(/2 ta fanda o‘qiydi/i)).toBeTruthy();

    // Open Subject dropdown and choose Matematika
    const subjectSelectBtn = selectedCourseLabel.closest('button');
    expect(subjectSelectBtn).toBeTruthy();
    fireEvent.click(subjectSelectBtn);

    const mathOption = await screen.findByText('Matematika');
    fireEvent.click(mathOption);

    const submitBtn = screen.getByRole('button', { name: /tasdiqlash/i });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledTimes(1);
    });

    const mathCourse = localStore.getCourses().find((c) => /Matematika/i.test(c.name));
    expect(onSubmit.mock.calls[0][0]).toMatchObject({
      student_id: studentMulti.id,
      course_id: mathCourse?.id,
      course_name: 'Matematika',
      group_id: 'grp-math-1',
    });
  });
});
