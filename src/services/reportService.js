import { supabase } from '@/lib/supabase';
import { localStore } from '@/lib/localStore';
import { branchScopeSets, getActiveBranchId, scopeGroups, scopeSchedules, scopeUsers } from '@/lib/branches';
import { exportToCSV, formatDate, formatCurrency } from '@/utils/csvExport';

export { exportToCSV };

const isPlaceholder = !import.meta.env.VITE_SUPABASE_URL || import.meta.env.VITE_SUPABASE_URL.includes('placeholder');
const normId = (id) => (localStore.normalizeUserId ? localStore.normalizeUserId(id) : String(id));
const nameOf = (u) => u?.fullName || u?.full_name || `${u?.first_name || ''} ${u?.last_name || ''}`.trim() || u?.username || 'N/A';

/**
 * Generates Attendance Report.
 * @param {Object} filters - { startDate, endDate, groupId, teacherId, studentId, branchId }
 */
export async function generateAttendanceReport(filters = {}) {
  const { startDate, endDate, groupId, teacherId, studentId, branchId = getActiveBranchId() } = filters;

  if (!isPlaceholder) {
    try {
      let query = supabase
        .from('attendance')
        .select(`
          id,
          date,
          status,
          notes,
          student:student_id(id, full_name, email),
          group:group_id(id, name, teacher:teacher_id(id, full_name))
        `)
        .order('date', { ascending: false });

      if (startDate) query = query.gte('date', startDate);
      if (endDate) query = query.lte('date', endDate);
      if (groupId && groupId !== 'ALL') query = query.eq('group_id', groupId);
      if (studentId && studentId !== 'ALL') query = query.eq('student_id', studentId);

      const { data, error } = await query;
      if (!error && data) {
        let records = data;
        if (teacherId && teacherId !== 'ALL') {
          records = records.filter((r) => r.group?.teacher?.id === teacherId);
        }
        return records.map((r) => ({
          id: r.id,
          date: r.date,
          studentName: r.student?.full_name || 'N/A',
          studentEmail: r.student?.email || 'N/A',
          groupName: r.group?.name || 'N/A',
          teacherName: r.group?.teacher?.full_name || 'N/A',
          status: r.status || 'present',
          notes: r.notes || '',
        }));
      }
    } catch (err) {
      console.error('generateAttendanceReport error:', err);
    }
  }

  const { isAll, groupIds, studentIds } = branchScopeSets(branchId);
  const users = localStore.getUsers ? localStore.getUsers() : [];
  const groups = localStore.getGroups ? localStore.getGroups() : [];
  let records = localStore.getAttendance ? localStore.getAttendance() : [];

  records = records.filter((r) => {
    const rGroupId = r.group_id || (r.lesson_id && r.lesson_id.startsWith('lsn-') ? r.lesson_id.replace(/^lsn-/, '').replace(/-\d{4}-\d{2}-\d{2}$/, '') : null);
    if (!isAll) {
      if (rGroupId && !groupIds.has(rGroupId)) return false;
      if (!rGroupId && r.student_id && !studentIds.has(normId(r.student_id))) return false;
      if (!rGroupId && !r.student_id) return false;
    }
    const rDate = r.date || (r.created_at ? String(r.created_at).slice(0, 10) : '');
    if (startDate && rDate && rDate < startDate) return false;
    if (endDate && rDate && rDate > endDate) return false;
    if (groupId && groupId !== 'ALL' && rGroupId !== groupId) return false;
    if (studentId && studentId !== 'ALL' && normId(r.student_id) !== normId(studentId)) return false;
    if (teacherId && teacherId !== 'ALL') {
      const grp = groups.find((g) => g.id === rGroupId);
      if (!grp || (grp.teacher_id !== teacherId && grp.teacherId !== teacherId)) return false;
    }
    return true;
  });

  return records
    .sort((a, b) => String(b.date || b.created_at || '').localeCompare(String(a.date || a.created_at || '')))
    .map((r) => {
      const rGroupId = r.group_id || (r.lesson_id && r.lesson_id.startsWith('lsn-') ? r.lesson_id.replace(/^lsn-/, '').replace(/-\d{4}-\d{2}-\d{2}$/, '') : null);
      const st = users.find((u) => normId(u.id) === normId(r.student_id));
      const grp = groups.find((g) => g.id === rGroupId);
      const tchr = grp ? users.find((u) => u.id === (grp.teacher_id || grp.teacherId)) : null;
      return {
        id: r.id,
        date: r.date || (r.created_at ? String(r.created_at).slice(0, 10) : ''),
        studentName: st ? nameOf(st) : r.student_name || 'N/A',
        studentEmail: st?.email || 'N/A',
        groupName: grp?.name || 'N/A',
        teacherName: tchr ? nameOf(tchr) : grp?.teacher_name || 'N/A',
        status: r.status || 'present',
        notes: r.remark || r.notes || '',
      };
    });
}

/**
 * Generates Grade Report.
 * @param {Object} filters - { startDate, endDate, groupId, studentId, teacherId, branchId }
 */
export async function generateGradeReport(filters = {}) {
  const { startDate, endDate, groupId, studentId, teacherId, branchId = getActiveBranchId() } = filters;

  if (!isPlaceholder) {
    try {
      let query = supabase
        .from('grades')
        .select(`
          id,
          score,
          max_score,
          assessment_type,
          created_at,
          feedback,
          student:student_id(id, full_name, email),
          group:group_id(id, name, teacher:teacher_id(id, full_name))
        `)
        .order('created_at', { ascending: false });

      if (startDate) query = query.gte('created_at', new Date(startDate).toISOString());
      if (endDate) {
        const end = new Date(endDate);
        end.setHours(23, 59, 59, 999);
        query = query.lte('created_at', end.toISOString());
      }
      if (groupId && groupId !== 'ALL') query = query.eq('group_id', groupId);
      if (studentId && studentId !== 'ALL') query = query.eq('student_id', studentId);

      const { data, error } = await query;
      if (!error && data) {
        let records = data;
        if (teacherId && teacherId !== 'ALL') {
          records = records.filter((r) => r.group?.teacher?.id === teacherId);
        }
        return records.map((r) => {
          const score = Number(r.score || 0);
          const maxScore = Number(r.max_score || 100);
          const percentage = maxScore > 0 ? Math.round((score / maxScore) * 100) : 0;
          return {
            id: r.id,
            date: formatDate(r.created_at),
            studentName: r.student?.full_name || 'N/A',
            studentEmail: r.student?.email || 'N/A',
            groupName: r.group?.name || 'N/A',
            teacherName: r.group?.teacher?.full_name || 'N/A',
            assessmentType: r.assessment_type || 'Exam',
            score,
            maxScore,
            percentage: `${percentage}%`,
            feedback: r.feedback || '',
          };
        });
      }
    } catch (err) {
      console.error('generateGradeReport error:', err);
    }
  }

  const { isAll, groupIds, studentIds } = branchScopeSets(branchId);
  const users = localStore.getUsers ? localStore.getUsers() : [];
  const groups = localStore.getGroups ? localStore.getGroups() : [];
  let records = localStore.getGrades ? localStore.getGrades() : [];

  records = records.filter((r) => {
    const rGroupId = r.group_id || (r.lesson_id && r.lesson_id.startsWith('lsn-') ? r.lesson_id.replace(/^lsn-/, '').replace(/-\d{4}-\d{2}-\d{2}$/, '') : null);
    if (!isAll) {
      if (rGroupId && !groupIds.has(rGroupId)) return false;
      if (!rGroupId && r.student_id && !studentIds.has(normId(r.student_id))) return false;
      if (!rGroupId && !r.student_id) return false;
    }
    const rDate = r.created_at ? String(r.created_at).slice(0, 10) : '';
    if (startDate && rDate && rDate < startDate) return false;
    if (endDate && rDate && rDate > endDate) return false;
    if (groupId && groupId !== 'ALL' && rGroupId !== groupId) return false;
    if (studentId && studentId !== 'ALL' && normId(r.student_id) !== normId(studentId)) return false;
    if (teacherId && teacherId !== 'ALL') {
      const grp = groups.find((g) => g.id === rGroupId);
      if (!grp || (grp.teacher_id !== teacherId && grp.teacherId !== teacherId)) return false;
    }
    return true;
  });

  return records
    .sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0))
    .map((r) => {
      const rGroupId = r.group_id || (r.lesson_id && r.lesson_id.startsWith('lsn-') ? r.lesson_id.replace(/^lsn-/, '').replace(/-\d{4}-\d{2}-\d{2}$/, '') : null);
      const st = users.find((u) => normId(u.id) === normId(r.student_id));
      const grp = groups.find((g) => g.id === rGroupId);
      const tchr = grp ? users.find((u) => u.id === (grp.teacher_id || grp.teacherId)) : null;
      const hasScale5 = r.grade_value !== undefined || r.grade !== undefined;
      const score = Number(r.score ?? r.grade_value ?? r.grade ?? 0);
      const maxScore = Number(r.max_score || (hasScale5 ? 5 : 100));
      const percentage = maxScore > 0 ? Math.round((score / maxScore) * 100) : 0;
      return {
        id: r.id,
        date: formatDate(r.created_at),
        studentName: st ? nameOf(st) : r.student_name || 'N/A',
        studentEmail: st?.email || 'N/A',
        groupName: grp?.name || r.group_name || 'N/A',
        teacherName: tchr ? nameOf(tchr) : grp?.teacher_name || 'N/A',
        assessmentType: r.assessment_type || r.topic || 'Dars bahosi',
        score,
        maxScore,
        percentage: `${percentage}%`,
        feedback: r.feedback || '',
      };
    });
}

/**
 * Generates Teacher Workload Report.
 * @param {Object} filters - { teacherId, startDate, endDate, branchId }
 */
export async function generateTeacherReport(filters = {}) {
  const { teacherId, branchId = getActiveBranchId() } = filters;

  if (!isPlaceholder) {
    try {
      let teacherQuery = supabase
        .from('profiles')
        .select('id, full_name, email, role')
        .in('role', ['teacher', 'admin']);

      if (teacherId && teacherId !== 'ALL') {
        teacherQuery = teacherQuery.eq('id', teacherId);
      }

      const { data: teachers, error: teacherErr } = await teacherQuery;
      if (!teacherErr && teachers) {
        const { data: groups } = await supabase.from('groups').select('id, name, teacher_id, student_count, status');
        const { data: lessons } = await supabase.from('lessons').select('id, teacher_id, group_id, status');
        return teachers.map((t) => {
          const teacherGroups = (groups || []).filter((g) => g.teacher_id === t.id);
          const activeGroups = teacherGroups.filter((g) => g.status !== 'archived').length;
          const totalStudents = teacherGroups.reduce((acc, g) => acc + (Number(g.student_count) || 0), 0);
          const teacherLessons = (lessons || []).filter((l) => l.teacher_id === t.id);
          return {
            id: t.id,
            teacherName: t.full_name || 'N/A',
            email: t.email || 'N/A',
            role: t.role,
            assignedGroupsCount: teacherGroups.length,
            activeGroupsCount: activeGroups,
            totalStudents,
            totalLessonsTaught: teacherLessons.length || teacherGroups.length * 12,
            weeklyHours: teacherGroups.length * 4.5,
          };
        });
      }
    } catch (err) {
      console.error('generateTeacherReport error:', err);
    }
  }

  let teachers = scopeUsers(localStore.getUsers ? localStore.getUsers() : [], branchId).filter(
    (u) => u.role === 'teacher' || u.role === 'mentor'
  );
  if (teacherId && teacherId !== 'ALL') {
    teachers = teachers.filter((t) => t.id === teacherId);
  }
  const groups = scopeGroups(localStore.getGroups ? localStore.getGroups() : [], branchId);
  const schedules = scopeSchedules(localStore.getSchedules ? localStore.getSchedules() : [], branchId);

  return teachers.map((t) => {
    const teacherGroups = groups.filter((g) => g.teacher_id === t.id || g.teacherId === t.id);
    const activeGroups = teacherGroups.filter((g) => g.status !== 'archived').length;
    const tGroupIds = new Set(teacherGroups.map((g) => g.id));
    const totalStudents = teacherGroups.reduce(
      (acc, g) => acc + (Array.isArray(g.student_ids) ? g.student_ids.length : Number(g.enrolled_count || g.student_count || 0)),
      0
    );
    const weeklySlots = schedules.filter((s) => s.teacher_id === t.id || tGroupIds.has(s.group_id));
    return {
      id: t.id,
      teacherName: nameOf(t),
      email: t.email || 'N/A',
      role: t.role,
      assignedGroupsCount: teacherGroups.length,
      activeGroupsCount: activeGroups,
      totalStudents,
      totalLessonsTaught: weeklySlots.length * 4 || teacherGroups.length * 12,
      weeklyHours: weeklySlots.length ? Number((weeklySlots.length * 1.5).toFixed(1)) : teacherGroups.length * 4.5,
    };
  });
}

/**
 * Generates Student Progress Report.
 * @param {Object} filters - { studentId, groupId, branchId }
 */
export async function generateStudentProgressReport(filters = {}) {
  const { studentId, groupId, branchId = getActiveBranchId() } = filters;

  if (!isPlaceholder) {
    try {
      let query = supabase.from('profiles').select('id, full_name, email, role').eq('role', 'student');
      if (studentId && studentId !== 'ALL') {
        query = query.eq('id', studentId);
      }
      const { data: students, error } = await query;
      if (!error && students) {
        const { data: attendances } = await supabase.from('attendance').select('student_id, status, group_id');
        const { data: grades } = await supabase.from('grades').select('student_id, score, max_score, group_id');
        return students.map((st) => {
          const studentAtt = (attendances || []).filter(
            (a) => a.student_id === st.id && (!groupId || groupId === 'ALL' || a.group_id === groupId)
          );
          const studentGr = (grades || []).filter(
            (g) => g.student_id === st.id && (!groupId || groupId === 'ALL' || g.group_id === groupId)
          );
          const totalClasses = studentAtt.length;
          const presentClasses = studentAtt.filter((a) => a.status === 'present').length;
          const attendanceRate = totalClasses > 0 ? Math.round((presentClasses / totalClasses) * 100) : 100;
          const avgScore =
            studentGr.length > 0
              ? Math.round(
                  studentGr.reduce((sum, g) => {
                    const s = Number(g.score || 0);
                    const max = Number(g.max_score || 100);
                    return sum + (max > 0 ? (s / max) * 100 : s);
                  }, 0) / studentGr.length
                )
              : 0;
          return {
            id: st.id,
            studentName: st.full_name || 'N/A',
            studentEmail: st.email || 'N/A',
            totalClasses,
            attendedClasses: presentClasses,
            attendanceRate: `${attendanceRate}%`,
            averageGrade: `${avgScore}%`,
            performanceStatus: avgScore >= 80 ? 'Excellent' : avgScore >= 60 ? 'Satisfactory' : 'Needs Attention',
          };
        });
      }
    } catch (err) {
      console.error('generateStudentProgressReport error:', err);
    }
  }

  let students = scopeUsers(localStore.getUsers ? localStore.getUsers() : [], branchId).filter((u) => u.role === 'student');
  if (studentId && studentId !== 'ALL') {
    students = students.filter((s) => normId(s.id) === normId(studentId));
  }
  const { isAll, groupIds } = branchScopeSets(branchId);
  const attendances = localStore.getAttendance ? localStore.getAttendance() : [];
  const grades = localStore.getGrades ? localStore.getGrades() : [];

  return students.map((st) => {
    const sNorm = normId(st.id);
    const studentAtt = attendances.filter((a) => {
      if (normId(a.student_id) !== sNorm) return false;
      const gId = a.group_id || (a.lesson_id && a.lesson_id.startsWith('lsn-') ? a.lesson_id.replace(/^lsn-/, '').replace(/-\d{4}-\d{2}-\d{2}$/, '') : null);
      if (!isAll && gId && !groupIds.has(gId)) return false;
      if (groupId && groupId !== 'ALL' && gId !== groupId) return false;
      return true;
    });
    const studentGr = grades.filter((g) => {
      if (normId(g.student_id) !== sNorm) return false;
      const gId = g.group_id || (g.lesson_id && g.lesson_id.startsWith('lsn-') ? g.lesson_id.replace(/^lsn-/, '').replace(/-\d{4}-\d{2}-\d{2}$/, '') : null);
      if (!isAll && gId && !groupIds.has(gId)) return false;
      if (groupId && groupId !== 'ALL' && gId !== groupId) return false;
      return true;
    });

    const totalClasses = studentAtt.length;
    const presentClasses = studentAtt.filter((a) => a.status === 'present' || a.status === 'late').length;
    const attendanceRate = totalClasses > 0 ? Math.round((presentClasses / totalClasses) * 100) : 0;

    const avgScore =
      studentGr.length > 0
        ? Math.round(
            studentGr.reduce((sum, g) => {
              const hasScale5 = g.grade_value !== undefined || g.grade !== undefined;
              const s = Number(g.score ?? g.grade_value ?? g.grade ?? 0);
              const max = Number(g.max_score || (hasScale5 ? 5 : 100));
              return sum + (max > 0 ? (s / max) * 100 : s);
            }, 0) / studentGr.length
          )
        : 0;

    return {
      id: st.id,
      studentName: nameOf(st),
      studentEmail: st.email || 'N/A',
      totalClasses,
      attendedClasses: presentClasses,
      attendanceRate: totalClasses > 0 ? `${attendanceRate}%` : '—',
      averageGrade: studentGr.length > 0 ? `${avgScore}%` : '—',
      performanceStatus:
        studentGr.length === 0
          ? 'Baholanmagan'
          : avgScore >= 80
          ? "A'lo"
          : avgScore >= 60
          ? 'Qoniqarli'
          : "E'tibor talab",
    };
  });
}

export default {
  generateAttendanceReport,
  generateGradeReport,
  generateTeacherReport,
  generateStudentProgressReport,
  exportToCSV,
};
