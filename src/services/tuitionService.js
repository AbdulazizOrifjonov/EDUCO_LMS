import { supabase } from '@/lib/supabase';
import { localStore } from '@/lib/localStore';
import { branchForNewRecords, getActiveBranchId, scopeGroups, scopePayments, scopeUsers } from '@/lib/branches';
import { createAuditLog } from './auditService';
import { exportToCSV, formatDate, formatCurrency } from '@/utils/csvExport';

const isPlaceholder = !import.meta.env.VITE_SUPABASE_URL || import.meta.env.VITE_SUPABASE_URL.includes('placeholder');

/**
 * Gets student tuition summary list with calculated paid, due, balance.
 * Accurately takes into account the student's active group(s), group monthly price,
 * and individual student discount (percentage, fixed discount, or custom agreed fee).
 */
export async function getTuitionSummary(filters = {}) {
  const { status, search, branchId = getActiveBranchId() } = filters;

  const allUsers = scopeUsers(localStore.getUsers ? localStore.getUsers() : [], branchId);
  const allStudents = allUsers.filter((u) => u.role === 'student');
  const allGroups = scopeGroups(localStore.getGroups ? localStore.getGroups() : [], branchId);
  const allCourses = localStore.getCourses ? localStore.getCourses() : [];
  const allMemberships = localStore.getMemberships ? localStore.getMemberships() : [];
  const allPayments = scopePayments(localStore.getPayments ? localStore.getPayments() : [], branchId);

  let studentList = allStudents;
  if (search && search.trim()) {
    const q = search.trim().toLowerCase();
    studentList = studentList.filter(
      (s) =>
        (s.fullName && s.fullName.toLowerCase().includes(q)) ||
        (s.first_name && s.first_name.toLowerCase().includes(q)) ||
        (s.last_name && s.last_name.toLowerCase().includes(q)) ||
        (s.username && s.username.toLowerCase().includes(q)) ||
        (s.email && s.email.toLowerCase().includes(q)) ||
        (s.phone && s.phone.includes(q))
    );
  }

  const list = studentList.map((student) => {
    const normId = localStore.normalizeUserId(student.id);

    // Find student's active group memberships
    const studentMemberships = allMemberships.filter(
      (m) => localStore.normalizeUserId(m.student_id) === normId && m.is_active !== false
    );

    // Also check student_ids on group objects
    const enrolledGroups = allGroups.filter((g) => {
      const hasInList = Array.isArray(g.student_ids) && g.student_ids.some((id) => localStore.normalizeUserId(id) === normId);
      const hasInMem = studentMemberships.some((m) => m.group_id === g.id);
      return hasInList || hasInMem;
    });

    const primaryGroup = enrolledGroups[0] || null;
    const primaryCourse = primaryGroup ? allCourses.find((c) => c.id === primaryGroup.course_id) : null;
    const enrolledCourses = enrolledGroups.map((g) => {
      const course = allCourses.find((c) => c.id === g.course_id);
      return {
        courseId: g.course_id || course?.id || null,
        courseName: g.course_name || course?.name || "Umumiy ta'lim",
        groupId: g.id,
        groupName: g.name,
      };
    });
    const uniqueCourseNames = Array.from(
      new Set(enrolledCourses.map((c) => c.courseName).filter(Boolean))
    );

    let totalDue = 0;
    let totalBaseFee = 0;
    let totalDiscount = 0;
    let discountDetails = [];

    if (enrolledGroups.length > 0) {
      enrolledGroups.forEach((group) => {
        const course = allCourses.find((c) => c.id === group.course_id);
        const baseFee = Number(group.monthly_price || group.monthly_fee || course?.monthly_fee || 0);
        totalBaseFee += baseFee;

        const mem = studentMemberships.find((m) => m.group_id === group.id);

        let groupDue = baseFee;
        let groupDiscount = 0;

        if (mem?.custom_price != null && mem?.custom_price !== '') {
          groupDue = Number(mem.custom_price);
          groupDiscount = Math.max(0, baseFee - groupDue);
          discountDetails.push({
            group_id: group.id,
            group_name: group.name,
            type: 'custom',
            label: "Maxsus kelishilgan to'lov",
            amount: groupDiscount,
            reason: mem?.discount_reason || '',
          });
        } else if (Number(mem?.discount_percent) > 0) {
          const pct = Number(mem.discount_percent);
          groupDiscount = Math.round(baseFee * (pct / 100));
          groupDue = Math.max(0, baseFee - groupDiscount);
          discountDetails.push({
            group_id: group.id,
            group_name: group.name,
            type: 'percent',
            percent: pct,
            label: `${pct}% chegirma`,
            amount: groupDiscount,
            reason: mem?.discount_reason || '',
          });
        } else if (Number(mem?.discount_amount) > 0) {
          const amt = Number(mem.discount_amount);
          groupDiscount = amt;
          groupDue = Math.max(0, baseFee - groupDiscount);
          discountDetails.push({
            group_id: group.id,
            group_name: group.name,
            type: 'fixed',
            label: `-${amt.toLocaleString()} so'm`,
            amount: groupDiscount,
            reason: mem?.discount_reason || '',
          });
        }

        totalDue += groupDue;
        totalDiscount += groupDiscount;
      });
    } else {
      totalDue = 0;
      totalBaseFee = 0;
    }

    // Student payments
    const studentPayments = allPayments.filter(
      (p) => localStore.normalizeUserId(p.student_id) === normId
    );
    const totalPaid = studentPayments.reduce((acc, p) => acc + Number(p.amount || 0), 0);
    const balance = Math.max(0, totalDue - totalPaid);

    let paymentStatus = 'unpaid';
    if (totalDue === 0) {
      paymentStatus = totalPaid > 0 ? 'paid' : 'unpaid';
    } else if (balance === 0) {
      paymentStatus = 'paid';
    } else if (totalPaid > 0 && balance > 0) {
      paymentStatus = 'partial';
    }

    const sortedPayments = [...studentPayments].sort(
      (a, b) => new Date(b.payment_date || b.created_at) - new Date(a.payment_date || a.created_at)
    );
    const lastPayment = sortedPayments[0];

    const studentFullName = `${student.first_name || ''} ${student.last_name || ''}`.trim() || student.fullName || student.username;
    const primaryTeacherName = primaryGroup?.teacher_name || primaryGroup?.teacherName || primaryGroup?.primaryTeacher?.fullName || (allUsers.find((u) => u.id === (primaryGroup?.teacher_id || primaryGroup?.teacherId))?.fullName) || '';

    return {
      id: student.id,
      studentId: student.id,
      studentName: studentFullName,
      studentEmail: student.email || 'N/A',
      studentPhone: student.phone || student.phone_number || '',
      fatherPhone: student.father_phone || '',
      motherPhone: student.mother_phone || '',
      groupId: primaryGroup?.id || null,
      courseId: primaryCourse?.id || primaryGroup?.course_id || null,
      groupName: primaryGroup?.name || "Biriktirilmagan",
      courseName:
        uniqueCourseNames.length > 0
          ? uniqueCourseNames.join(', ')
          : primaryGroup?.course_name || primaryCourse?.name || "Umumiy ta'lim",
      enrolledCourses,
      teacherName: primaryTeacherName || '',
      baseFee: totalBaseFee,
      discountAmount: totalDiscount,
      discountDetails,
      amountDue: totalDue,
      amountPaid: totalPaid,
      balance: balance,
      status: paymentStatus,
      lastPaymentDate: lastPayment ? lastPayment.payment_date || lastPayment.created_at : null,
    };
  });

  if (status && status !== 'ALL') {
    return list.filter((item) => item.status === status);
  }

  return list;
}

/**
 * Gets list of students with outstanding debt balances
 */
export async function getDebtors(filters = {}) {
  const summary = await getTuitionSummary({ ...filters, status: 'ALL' });
  return summary.filter((item) => Number(item.balance || 0) > 0);
}

/**
 * Gets payment transaction records.
 */
export async function getTuitionPayments(filters = {}) {
  const { studentId, status, startDate, endDate, branchId = getActiveBranchId() } = filters;
  const allPayments = scopePayments(localStore.getPayments ? localStore.getPayments() : [], branchId);
  const allUsers = localStore.getUsers ? localStore.getUsers() : [];
  const allCourses = localStore.getCourses ? localStore.getCourses() : [];
  const allGroups = localStore.getGroups ? localStore.getGroups() : [];
  const allMemberships = localStore.getMemberships ? localStore.getMemberships() : [];

  let list = allPayments.map((p) => {
    const normStudentId = localStore.normalizeUserId(p.student_id);
    const student = allUsers.find(
      (u) => localStore.normalizeUserId(u.id) === normStudentId
    );
    const explicitGroup = p.group_id ? allGroups.find((g) => g.id === p.group_id) : null;
    const explicitCourse = p.course_id ? allCourses.find((c) => c.id === p.course_id) : null;

    let fallbackGroup = explicitGroup;
    if (!fallbackGroup && !explicitCourse && !p.course_name) {
      const mem = allMemberships.find(
        (m) => localStore.normalizeUserId(m.student_id) === normStudentId && m.is_active !== false
      );
      fallbackGroup =
        (mem && allGroups.find((g) => g.id === mem.group_id)) ||
        allGroups.find(
          (g) => Array.isArray(g.student_ids) && g.student_ids.some((id) => localStore.normalizeUserId(id) === normStudentId)
        ) ||
        null;
    }

    const groupCourse = fallbackGroup?.course_id
      ? allCourses.find((c) => c.id === fallbackGroup.course_id)
      : null;
    const resolvedCourse = explicitCourse || groupCourse || null;

    return {
      id: p.id,
      studentId: p.student_id,
      studentName: student ? `${student.first_name || ''} ${student.last_name || ''}`.trim() || student.fullName : 'Talaba',
      studentEmail: student?.email || 'N/A',
      courseId: p.course_id || resolvedCourse?.id || null,
      courseName: p.course_name || resolvedCourse?.name || fallbackGroup?.course_name || "Umumiy ta'lim",
      groupId: p.group_id || fallbackGroup?.id || null,
      groupName: fallbackGroup?.name || '',
      amount: Number(p.amount || 0),
      paymentMethod: p.payment_method || 'Naqd pul',
      referenceNumber: p.reference_number || '-',
      paymentDate: p.payment_date || p.created_at,
      status: p.status || 'paid',
      notes: p.notes || '',
    };
  });

  if (studentId && studentId !== 'ALL') {
    list = list.filter((p) => localStore.normalizeUserId(p.studentId) === localStore.normalizeUserId(studentId));
  }
  if (status && status !== 'ALL') {
    list = list.filter((p) => p.status === status);
  }
  if (startDate) {
    list = list.filter((p) => p.paymentDate >= startDate);
  }
  if (endDate) {
    list = list.filter((p) => p.paymentDate <= endDate);
  }

  return list;
}

/**
 * Records a new tuition payment.
 * @param {Object} paymentData - { student_id, amount, payment_method, reference_number, payment_date, notes }
 */
export async function recordPayment(paymentData) {
  try {
    const rawCourseId = paymentData.course_id || paymentData.courseId || null;
    const allCourses = localStore.getCourses ? localStore.getCourses() : [];
    const matchedCourse = rawCourseId ? allCourses.find((c) => c.id === rawCourseId) : null;
    const courseName =
      paymentData.course_name ||
      paymentData.courseName ||
      matchedCourse?.name ||
      '';

    const payload = {
      student_id: paymentData.student_id || paymentData.studentId,
      course_id: rawCourseId,
      course_name: courseName,
      group_id: paymentData.group_id || paymentData.groupId || null,
      branch_id: paymentData.branch_id || paymentData.branchId || branchForNewRecords(),
      amount: Number(paymentData.amount),
      payment_method: paymentData.payment_method || paymentData.paymentMethod || 'Naqd pul',
      reference_number: paymentData.reference_number || paymentData.referenceNumber || null,
      payment_date: paymentData.payment_date || paymentData.paymentDate || new Date().toISOString().split('T')[0],
      notes: paymentData.notes || null,
      status: 'paid',
      created_at: new Date().toISOString(),
    };

    const savedLocally = localStore.savePayment ? localStore.savePayment(payload) : payload;

    if (!isPlaceholder) {
      try {
        const { error } = await supabase.from('tuition_payments').insert([payload]);
        if (error) {
          const { course_id: _cid, course_name: _cname, ...basePayload } = payload;
          await supabase.from('tuition_payments').insert([basePayload]);
        }
      } catch (e) {
        console.warn('Supabase recordPayment note:', e);
      }
    }

    // Log the transaction in audit logs
    try {
      await createAuditLog('RECORD_PAYMENT', `student:${payload.student_id}`, {
        amount: payload.amount,
        method: payload.payment_method,
        courseId: payload.course_id,
        courseName: payload.course_name,
        paymentId: savedLocally?.id,
      });
    } catch (_) {}

    return savedLocally;
  } catch (err) {
    console.error('recordPayment error:', err);
    throw err;
  }
}

// Alias for API consistency
export const createPayment = recordPayment;

/**
 * Exports tuition records to CSV.
 */
export function exportTuitionCSV(data, filename = 'tuition_report.csv') {
  const columns = [
    { key: 'studentName', label: 'Talaba ismi' },
    { key: 'courseName', label: 'Kurs / Fan' },
    { key: 'groupName', label: 'Guruh' },
    { key: 'baseFee', label: 'Asosiy to\'lov (so\'m)' },
    { key: 'discountAmount', label: 'Chegirma (so\'m)' },
    { key: 'amountDue', label: 'To\'lanishi kerak (so\'m)' },
    { key: 'amountPaid', label: 'To\'langan summa (so\'m)' },
    { key: 'balance', label: 'Qoldiq qarz (so\'m)' },
    { key: 'status', label: 'Holati' },
    { key: 'lastPaymentDate', label: 'So\'nggi to\'lov sanasi' },
  ];

  exportToCSV(columns, data, filename);
}

/**
 * Delete a single payment by ID.
 */
export async function deletePayment(paymentId) {
  try {
    if (localStore.deletePayment) {
      localStore.deletePayment(paymentId);
    }

    if (!isPlaceholder) {
      try {
        await supabase.from('tuition_payments').delete().eq('id', paymentId);
      } catch (e) {
        console.warn('Supabase deletePayment note:', e);
      }
    }

    try {
      await createAuditLog('DELETE_PAYMENT', `payment:${paymentId}`, {
        paymentId,
      });
    } catch (_) {}

    return { success: true };
  } catch (err) {
    console.error('deletePayment error:', err);
    throw err;
  }
}

/**
 * Delete multiple payments by IDs (bulk/selected delete).
 */
export async function deleteSelectedPayments(paymentIds) {
  try {
    if (localStore.deletePayments) {
      localStore.deletePayments(paymentIds);
    }

    if (!isPlaceholder) {
      try {
        await supabase.from('tuition_payments').delete().in('id', paymentIds);
      } catch (e) {
        console.warn('Supabase deleteSelectedPayments note:', e);
      }
    }

    try {
      await createAuditLog('DELETE_PAYMENTS_BULK', `payments:${paymentIds.length}`, {
        count: paymentIds.length,
        ids: paymentIds,
      });
    } catch (_) {}

    return { success: true };
  } catch (err) {
    console.error('deleteSelectedPayments error:', err);
    throw err;
  }
}

/**
 * Delete ALL payments (clear entire payment history).
 */
export async function deleteAllPayments() {
  try {
    if (localStore.deleteAllPayments) {
      localStore.deleteAllPayments();
    }

    if (!isPlaceholder) {
      try {
        await supabase.from('tuition_payments').delete().neq('id', '00000000-0000-0000-0000-000000000000');
      } catch (e) {
        console.warn('Supabase deleteAllPayments note:', e);
      }
    }

    try {
      await createAuditLog('DELETE_ALL_PAYMENTS', 'all_payments', {
        action: 'Cleared entire payment history',
      });
    } catch (_) {}

    return { success: true };
  } catch (err) {
    console.error('deleteAllPayments error:', err);
    throw err;
  }
}

/**
 * Mark a specific student's remaining tuition balance as paid (1-click quick pay).
 */
export async function markStudentAsPaid(studentId, customAmount = null, paymentMethod = 'Naqd pul', notes = 'To‘liq to‘landi (1-bosishda)') {
  try {
    const summaryList = await getTuitionSummary({ status: 'ALL' });
    const normId = localStore.normalizeUserId ? localStore.normalizeUserId(studentId) : String(studentId);
    const target = summaryList.find((s) => (localStore.normalizeUserId ? localStore.normalizeUserId(s.studentId || s.id) : String(s.studentId || s.id)) === normId);

    if (!target) {
      throw new Error('Talaba to‘lov ma‘lumotlari topilmadi');
    }

    const payAmount = customAmount !== null && customAmount !== undefined ? Number(customAmount) : Number(target.balance || 0);

    if (payAmount <= 0) {
      return { success: true, message: 'Ushbu talabaning qarzdorligi yo‘q, to‘lov talab etilmaydi.', alreadyPaid: true, studentName: target.studentName };
    }

    const payment = await recordPayment({
      student_id: target.studentId || studentId,
      course_id: target.courseId || null,
      course_name: target.courseName || '',
      group_id: target.groupId || null,
      amount: payAmount,
      payment_method: paymentMethod || 'Naqd pul',
      notes: notes || 'To‘liq to‘landi (1-bosishda)',
      payment_date: new Date().toISOString().split('T')[0],
    });

    return {
      success: true,
      payment,
      paidAmount: payAmount,
      studentName: target.studentName,
    };
  } catch (err) {
    console.error('markStudentAsPaid error:', err);
    throw err;
  }
}

/**
 * Mark all debtors (or selected debtors) as paid in batch.
 */
export async function markAllStudentsAsPaid(studentIds = 'ALL', notes = 'Dekabr oyigacha qarzdorliklar to‘liq yopildi (Barchasi to‘langan)') {
  try {
    const summaryList = await getTuitionSummary({ status: 'ALL' });
    let debtors = summaryList.filter((s) => Number(s.balance || 0) > 0);

    if (Array.isArray(studentIds) && studentIds.length > 0) {
      const allowedSet = new Set(studentIds.map((id) => (localStore.normalizeUserId ? localStore.normalizeUserId(id) : String(id))));
      debtors = debtors.filter((s) => allowedSet.has(localStore.normalizeUserId ? localStore.normalizeUserId(s.studentId || s.id) : String(s.studentId || s.id)));
    }

    let clearedCount = 0;
    let totalClearedAmount = 0;
    const today = new Date().toISOString().split('T')[0];

    for (const d of debtors) {
      const bal = Number(d.balance || 0);
      if (bal > 0) {
        await recordPayment({
          student_id: d.studentId,
          course_id: d.courseId || null,
          course_name: d.courseName || '',
          group_id: d.groupId || null,
          amount: bal,
          payment_method: 'Naqd pul',
          notes: notes || 'Dekabr oyigacha qarzdorliklar to‘liq yopildi (Barchasi to‘langan)',
          payment_date: today,
        });
        clearedCount += 1;
        totalClearedAmount += bal;
      }
    }

    return {
      success: true,
      clearedCount,
      totalClearedAmount,
    };
  } catch (err) {
    console.error('markAllStudentsAsPaid error:', err);
    throw err;
  }
}

export default {
  getTuitionSummary,
  getTuitionPayments,
  recordPayment,
  markStudentAsPaid,
  markAllStudentsAsPaid,
  exportTuitionCSV,
  deletePayment,
  deleteSelectedPayments,
  deleteAllPayments,
};
