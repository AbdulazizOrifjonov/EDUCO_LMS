import { supabase } from '@/lib/supabase';
import { localStore } from '@/lib/localStore';
import { fileToCompressedDataUrl } from '@/services/settingsService';
import { useAuthStore } from '@/hooks/useAuth';
import { isTeacherOfGroup, samePersonName } from '@/utils/attendanceRules';
import { teacherCourseIds } from '@/lib/teacherSubjects';
import {
  ALL_BRANCHES,
  groupBranchId,
  branchForNewRecords,
  canAccessBranch,
  ensureUserInBranch,
  getActiveBranchId,
  scopeGroups,
} from '@/lib/branches';

const isPlaceholder = !import.meta.env.VITE_SUPABASE_URL || import.meta.env.VITE_SUPABASE_URL.includes('placeholder');

/* ------------------------------------------------------------------------------------------ */
/* Who may change a group                                                                     */
/* ------------------------------------------------------------------------------------------ */

function currentActor() {
  try {
    return useAuthStore.getState().profile || null;
  } catch {
    return null;
  }
}

const roleOf = (user) => String(user?.role || '').toLowerCase();
const isTeacherRole = (user) => ['teacher', 'mentor'].includes(roleOf(user));

/**
 * Refuses group changes the signed-in user may not make: students change nothing, teachers
 * only their own groups, and staff only groups in branches open to them. Without a signed-in
 * user (scripts, tests) nothing is checked.
 */
function assertCanManageGroup(group) {
  const actor = currentActor();
  if (!actor || !group) return;
  if (roleOf(actor) === 'student') throw new Error("O‘quvchi guruhlarni o‘zgartira olmaydi.");
  if (isTeacherRole(actor) && !isTeacherOfGroup(group, actor)) {
    throw new Error('Siz faqat o‘zingizning guruhlaringizni boshqara olasiz.');
  }
  if (!canAccessBranch(actor, groupBranchId(group))) {
    throw new Error('Bu guruh sizga ochiq bo‘lmagan filialda.');
  }
}

/**
 * Get all groups with filters. `branchId` defaults to the branch the user is working in;
 * pass ALL_BRANCHES to list every branch.
 */
export async function getGroups({
  branchId = getActiveBranchId(),
  search = '',
  courseId = 'all',
  teacherId = 'all',
  teacherName = '',
  status = 'all',
  page = 1,
  limit = 20,
} = {}) {
  if (!isPlaceholder) {
    try {
      let query = supabase
        .from('groups')
        .select(`
          id,
          course_id,
          name,
          room,
          capacity,
          status,
          start_date,
          end_date,
          created_at,
          courses (
            id,
            name,
            code,
            color
          ),
          group_memberships (
            id,
            student_id,
            is_active
          ),
          group_teachers (
            id,
            is_primary,
            profiles (
              id,
              first_name,
              last_name,
              username,
              avatar_url
            )
          ),
          lesson_schedules (
            id,
            day_of_week,
            start_time,
            end_time,
            room
          )
        `, { count: 'exact' });

      if (status && status !== 'all') {
        query = query.eq('status', status);
      }

      if (courseId && courseId !== 'all') {
        query = query.eq('course_id', courseId);
      }

      if (search && search.trim()) {
        const term = `%${search.trim()}%`;
        query = query.or(`name.ilike.${term},room.ilike.${term}`);
      }

      const from = (page - 1) * limit;
      const to = from + limit - 1;

      query = query.order('created_at', { ascending: false }).range(from, to);

      const { data, count, error } = await query;
      if (!error && data) {
        let groups = data.map((g) => {
          const activeStudents = (g.group_memberships || []).filter((m) => m.is_active);
          const primaryTeacher = g.group_teachers?.find((t) => t.is_primary)?.profiles ||
            g.group_teachers?.[0]?.profiles || null;

          return {
            ...g,
            courseName: g.courses?.name || 'Unassigned Course',
            courseCode: g.courses?.code || '',
            courseColor: g.courses?.color || '#064e3b',
            monthly_price: Number(g.monthly_price || g.courses?.monthly_fee || 0),
            avatar_url: g.avatar_url || g.image_url || null,
            image_url: g.image_url || g.avatar_url || null,
            studentCount: activeStudents.length,
            capacity: g.capacity || 20,
            primaryTeacher: primaryTeacher
              ? {
                  ...primaryTeacher,
                  fullName: `${primaryTeacher.first_name || ''} ${primaryTeacher.last_name || ''}`.trim() || primaryTeacher.username,
                }
              : null,
            schedules: g.lesson_schedules || [],
          };
        });

        if ((teacherId && teacherId !== 'all') || (teacherName && teacherName.trim())) {
          groups = groups.filter((g) => {
            const matchSupabaseGt = (teacherId && teacherId !== 'all') && g.group_teachers?.some((t) => t.profiles?.id === teacherId);
            const matchTeacherId = (teacherId && teacherId !== 'all') && (g.teacher_id === teacherId || g.teacherId === teacherId || g.primaryTeacher?.id === teacherId);
            const gTeacherFullName = (g.primaryTeacher?.fullName || g.teacher_name || g.teacherName || '').trim();
            const matchName = teacherName && gTeacherFullName && samePersonName(gTeacherFullName, teacherName);
            return matchSupabaseGt || matchTeacherId || matchName;
          });
        }

        return {
          groups,
          totalCount: count || groups.length,
          page,
          limit,
          totalPages: Math.ceil((count || groups.length) / limit) || 1,
        };
      }
    } catch (err) {
      console.warn('Supabase getGroups failed, falling back to localStore:', err);
    }
  }

  // Local fallback: only groups of the branch the user is working in.
  let list = branchId === ALL_BRANCHES ? localStore.getGroups() : scopeGroups(localStore.getGroups(), branchId);

  if (status && status !== 'all') {
    list = list.filter((g) => g.status === status);
  }

  if (courseId && courseId !== 'all') {
    const allCourses = localStore.getCourses();
    const targetCourse = allCourses.find((c) => c.id === courseId || c.code === courseId);
    const targetName = (targetCourse?.name || '').trim().toLowerCase();
    const targetCode = (targetCourse?.code || '').trim().toLowerCase();

    list = list.filter((g) => {
      if (g.course_id === courseId || g.courseId === courseId) return true;
      if (targetName) {
        const gCourseName = (g.course_name || g.courseName || '').trim().toLowerCase();
        if (gCourseName && (gCourseName === targetName || gCourseName.startsWith(targetName) || targetName.startsWith(gCourseName))) return true;
        const gName = (g.name || '').trim().toLowerCase();
        if (gName && (gName.startsWith(targetName) || gName.includes(targetName))) return true;
      }
      if (targetCode && g.code && g.code.toLowerCase().startsWith(targetCode.slice(0, 4))) return true;
      return false;
    });
  }

  if ((teacherId && teacherId !== 'all') || (teacherName && teacherName.trim())) {
    const allUsers = localStore.getUsers ? localStore.getUsers() : [];
    const matchedTeacher = teacherId && teacherId !== 'all' ? allUsers.find((u) => u.id === teacherId) : null;
    const filterTeacher = matchedTeacher || {
      id: teacherId && teacherId !== 'all' ? teacherId : undefined,
      fullName: teacherName || '',
    };
    list = list.filter((g) => isTeacherOfGroup(g, filterTeacher));
  }

  if (search && search.trim()) {
    const q = search.trim().toLowerCase();
    list = list.filter(
      (g) =>
        (g.name || '').toLowerCase().includes(q) ||
        (g.code || '').toLowerCase().includes(q) ||
        (g.course_name || '').toLowerCase().includes(q) ||
        (g.teacher_name || '').toLowerCase().includes(q) ||
        (g.room && g.room.toLowerCase().includes(q))
    );
  }

  const from = (page - 1) * limit;
  const allSchedules = localStore.getSchedules ? localStore.getSchedules() : [];
  const paginated = list.slice(from, from + limit).map((g) => {
    let grpSchedules = allSchedules.filter((s) => s.group_id === g.id || s.groups?.id === g.id);
    if (!grpSchedules.length) {
      const gCName = (g.course_name || g.courseName || '').toLowerCase().trim();
      const gTName = (g.teacher_name || g.teacherName || g.primaryTeacher?.fullName || '').toLowerCase().trim();
      grpSchedules = allSchedules.filter((s) => {
        const sCName = (s.courseName || s.subject || s.groups?.courses?.name || '').toLowerCase().trim();
        const sTName = (s.teacher_name || s.teacherName || '').toLowerCase().trim();
        const courseMatch = (g.course_id && s.course_id === g.course_id) || (gCName && sCName && (gCName.includes(sCName) || sCName.includes(gCName)));
        const teacherMatch = (g.teacher_id && s.teacher_id === g.teacher_id) || (gTName && sTName && (gTName.includes(sTName) || sTName.includes(gTName)));
        return courseMatch && teacherMatch;
      });
    }
    return {
      ...g,
      avatar_url: g.avatar_url || g.image_url || null,
      image_url: g.image_url || g.avatar_url || null,
      courseName: g.course_name || g.courseName || '',
      courseColor: '#064e3b',
      studentCount: g.enrolled_count || 0,
      primaryTeacher: g.teacher_name ? { fullName: g.teacher_name } : null,
      schedules: grpSchedules,
    };
  });

  return {
    groups: paginated,
    totalCount: list.length,
    page,
    limit,
    totalPages: Math.ceil(list.length / limit) || 1,
  };
}

/**
 * Get detailed group info by ID
 */
export async function getGroupById(id) {
  const groups = localStore.getGroups();
  const found = groups.find((g) => g.id === id);
  if (found) {
    const allUsers = localStore.getUsers();
    const memberships = localStore.getMemberships ? localStore.getMemberships() : [];
    const isMemActive = (m) => m.is_active !== false && m.status !== 'paused' && m.status !== 'inactive';
    const groupMemberIds = new Set(
      memberships
        .filter((m) => m.group_id === id && isMemActive(m))
        .map((m) => localStore.normalizeUserId(m.student_id || m.user_id))
    );

    let groupStudents = [];
    if (Array.isArray(found.student_ids)) {
      const sIds = new Set(found.student_ids.map(String));
      const normIds = new Set(found.student_ids.map((sid) => localStore.normalizeUserId(sid)));
      groupStudents = allUsers.filter((u) => {
        const uNorm = localStore.normalizeUserId(u.id);
        return sIds.has(String(u.id)) || normIds.has(uNorm);
      });
    } else if (groupMemberIds.size > 0) {
      groupStudents = allUsers.filter((u) => groupMemberIds.has(localStore.normalizeUserId(u.id)));
      found.student_ids = groupStudents.map((s) => s.id);
    } else {
      groupStudents = [];
      found.student_ids = [];
    }

    const activeNormIds = new Set(groupStudents.map((s) => localStore.normalizeUserId(s.id)));
    const studentMemberships = memberships.filter((m) => m.group_id === id && isMemActive(m));
    const baseFee = Number(found.monthly_price || 0);

    const enrichWithMembership = (s, mem) => {
      let effectiveFee = baseFee;
      let discountLabel = '';

      if (mem?.custom_price != null && mem?.custom_price !== '') {
        effectiveFee = Number(mem.custom_price);
        discountLabel = "Kelishilgan maxsus to'lov";
      } else if (Number(mem?.discount_percent) > 0) {
        const pct = Number(mem.discount_percent);
        const discountVal = Math.round(baseFee * (pct / 100));
        effectiveFee = Math.max(0, baseFee - discountVal);
        discountLabel = `${pct}% chegirma (-${discountVal.toLocaleString()} so'm)`;
      } else if (Number(mem?.discount_amount) > 0) {
        const amt = Number(mem.discount_amount);
        effectiveFee = Math.max(0, baseFee - amt);
        discountLabel = `-${amt.toLocaleString()} so'm chegirma`;
      }

      return {
        ...s,
        membership_id: mem?.id || null,
        membership_status: mem?.status || (mem?.left_reason === 'paused' ? 'paused' : mem?.is_active === false ? 'archived' : 'active'),
        enrolled_at: mem?.enrolled_at || mem?.joined_at || mem?.created_at || null,
        paused_at: mem?.paused_at || null,
        pause_reason: mem?.pause_reason || '',
        left_at: mem?.left_at || null,
        left_reason: mem?.left_reason || null,
        custom_price: mem?.custom_price ?? null,
        discount_type: mem?.discount_type || null,
        discount_percent: Number(mem?.discount_percent || 0),
        discount_amount: Number(mem?.discount_amount || 0),
        discount_reason: mem?.discount_reason || '',
        effective_price: effectiveFee,
        discount_label: discountLabel,
      };
    };

    const enrichedStudents = groupStudents.map((s) => {
      const normId = localStore.normalizeUserId(s.id);
      const mem = studentMemberships.find((m) => localStore.normalizeUserId(m.student_id || m.user_id) === normId);
      return enrichWithMembership(s, mem);
    });

    // Latest non-active membership per former/paused student in this group
    const latestInactiveByNormId = new Map();
    memberships
      .filter((m) => m.group_id === id && !isMemActive(m))
      .forEach((m) => {
        const sidNorm = localStore.normalizeUserId(m.student_id || m.user_id);
        if (!sidNorm || activeNormIds.has(sidNorm)) return;
        const prev = latestInactiveByNormId.get(sidNorm);
        const prevTs = new Date(prev?.updated_at || prev?.left_at || prev?.paused_at || prev?.enrolled_at || 0).getTime();
        const currTs = new Date(m.updated_at || m.left_at || m.paused_at || m.enrolled_at || 0).getTime();
        if (!prev || currTs >= prevTs) {
          latestInactiveByNormId.set(sidNorm, m);
        }
      });

    const pausedStudents = [];
    const archivedStudents = [];
    latestInactiveByNormId.forEach((mem, sidNorm) => {
      const userObj = allUsers.find((u) => localStore.normalizeUserId(u.id) === sidNorm);
      if (!userObj) return;
      const enriched = enrichWithMembership(userObj, mem);
      if (mem.status === 'paused' || mem.left_reason === 'paused') {
        pausedStudents.push(enriched);
      } else {
        archivedStudents.push(enriched);
      }
    });

    const capacityVal = found.capacity || 20;
    const isIndividual = Boolean(found.is_individual || found.group_type === 'individual' || Number(capacityVal) === 1);

    return {
      ...found,
      monthly_price: baseFee,
      group_type: found.group_type || (isIndividual ? 'individual' : 'group'),
      is_individual: isIndividual,
      avatar_url: found.avatar_url || found.image_url || null,
      image_url: found.image_url || found.avatar_url || null,
      courseName: found.course_name || 'Course',
      students: enrichedStudents,
      pausedStudents,
      archivedStudents,
      teachers: allUsers.filter(
        (u) => (u.role === 'teacher' || u.role === 'mentor') && isTeacherOfGroup(found, u)
      ),
      studentCount: enrichedStudents.length,
      capacity: capacityVal,
      schedules: (() => {
        const all = localStore.getSchedules ? localStore.getSchedules() : [];
        const own = all.filter((s) => s.group_id === id || s.groups?.id === id);
        if (own.length) return own;
        // Legacy rows without group_id: match on course + teacher only when this group has none of its own.
        return all.filter(
          (s) => !s.group_id && found.course_id && s.course_id === found.course_id && found.teacher_id && s.teacher_id === found.teacher_id
        );
      })(),
    };
  }
  throw new Error('Group not found');
}

/**
 * Create a new group
 */
export async function createGroup({
  name,
  courseId,
  teacherId,
  room,
  capacity = 20,
  group_type,
  groupType,
  is_individual,
  isIndividual,
  status = 'active',
  monthly_price,
  monthlyPrice,
  startDate,
  endDate,
  avatar_url,
  image_url,
  days,
  startTime,
  endTime,
  schedule,
  studentIds,
  student_ids,
  teacher_name,
  branch_id,
  branchId,
}) {
  const actor = currentActor();
  if (actor && roleOf(actor) === 'student') throw new Error("O‘quvchi guruh ocha olmaydi.");
  // A teacher always opens the group for themself, and only in their own subject.
  if (actor && isTeacherRole(actor)) {
    teacherId = actor.id;
    if (courseId && !teacherCourseIds(actor).has(courseId)) {
      throw new Error('Siz faqat o‘z faningiz bo‘yicha guruh ocha olasiz.');
    }
  }
  const targetBranchId = branch_id || branchId || branchForNewRecords();
  if (actor && !canAccessBranch(actor, targetBranchId)) {
    throw new Error('Bu filialda guruh ochishga ruxsatingiz yo‘q.');
  }

  const allCourses = localStore.getCourses();
  const allUsers = localStore.getUsers();
  const course = allCourses.find((c) => c.id === courseId);
  const teacher = allUsers.find((u) => u.id === teacherId);

  const groupAvatar = avatar_url || image_url || null;
  const price = Number(monthly_price !== undefined ? monthly_price : (monthlyPrice !== undefined ? monthlyPrice : (course?.monthly_fee || 0)));

  if (!isPlaceholder) {
    try {
      const { data: newGroup, error } = await supabase
        .from('groups')
        .insert({
          name,
          course_id: courseId,
          room,
          capacity: Number(capacity) || 20,
          status: status || 'active',
          monthly_price: price,
          start_date: startDate || null,
          end_date: endDate || null,
          avatar_url: groupAvatar,
        })
        .select()
        .single();

      if (!error && newGroup) {
        if (teacherId && newGroup?.id) {
          await supabase.from('group_teachers').insert({
            group_id: newGroup.id,
            teacher_id: teacherId,
            is_primary: true,
          });
        }
        localStore.saveGroup({
          ...newGroup,
          monthly_price: price,
          avatar_url: groupAvatar,
          image_url: groupAvatar,
          course_name: course?.name,
          teacher_name: teacher?.fullName,
        });

        if (days && days.length > 0 && startTime && endTime) {
          localStore.saveGroupSchedule({
            groupId: newGroup.id,
            days,
            startTime,
            endTime,
            room: room || '',
          });
        }

        const enrolledIds = Array.isArray(studentIds) ? studentIds : (Array.isArray(student_ids) ? student_ids : []);
        for (const sid of enrolledIds) {
          await enrollStudent(newGroup.id, sid);
        }

        return newGroup;
      }
    } catch (err) {
      console.warn('Supabase createGroup failed, saving locally:', err);
    }
  }

  const resolvedGroupType = group_type || groupType || (is_individual || isIndividual || Number(capacity) === 1 ? 'individual' : 'group');
  const resolvedIsIndividual = resolvedGroupType === 'individual';

  const created = localStore.saveGroup({
    name,
    course_id: courseId,
    course_name: course?.name || '',
    teacher_id: teacherId,
    teacher_name: teacher?.fullName || teacher_name || '',
    branch_id: targetBranchId,
    room: room || '',
    capacity: resolvedIsIndividual ? 1 : (Number(capacity) || 20),
    group_type: resolvedGroupType,
    is_individual: resolvedIsIndividual,
    status: status || 'active',
    monthly_price: price,
    enrolled_count: 0,
    start_date: startDate,
    end_date: endDate,
    avatar_url: groupAvatar,
    image_url: groupAvatar,
    schedule: schedule || undefined,
  });

  // The teacher now works in this branch too, so the group shows up in their branch list.
  if (teacherId) ensureUserInBranch(teacherId, targetBranchId);

  if (days && days.length > 0 && startTime && endTime) {
    localStore.saveGroupSchedule({
      groupId: created.id,
      days,
      startTime,
      endTime,
      room: room || created.room,
    });
  }

  const enrolledIds = Array.isArray(studentIds) ? studentIds : (Array.isArray(student_ids) ? student_ids : []);
  for (const sid of enrolledIds) {
    await enrollStudent(created.id, sid);
  }

  try {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('educo_group_updated', {
          detail: { groupId: created.id, group: created },
        })
      );
    }
  } catch (e) {}

  return created;
}

/**
 * Update an existing group
 */
export async function updateGroup(id, payload) {
  const existing = localStore.getGroups().find((g) => g.id === id);
  assertCanManageGroup(existing);
  const actor = currentActor();
  if (actor && isTeacherRole(actor)) {
    // A teacher cannot hand their group to someone else or move it to another branch.
    payload = { ...payload };
    ['teacherId', 'teacher_id', 'teacher_name', 'teacherName', 'branch_id', 'branchId'].forEach((k) => delete payload[k]);
  }
  const nextBranchId = payload.branch_id || payload.branchId;
  if (nextBranchId && actor && !canAccessBranch(actor, nextBranchId)) {
    throw new Error('Bu filialga guruh o‘tkazishga ruxsatingiz yo‘q.');
  }

  if (payload.days && payload.days.length > 0 && payload.startTime && payload.endTime) {
    localStore.saveGroupSchedule({
      groupId: id,
      days: payload.days,
      startTime: payload.startTime,
      endTime: payload.endTime,
      room: payload.room,
    });
  }

  if (Array.isArray(payload.studentIds) || Array.isArray(payload.student_ids)) {
    const newIds = payload.studentIds || payload.student_ids || [];
    try {
      const currentGroup = await getGroupById(id);
      const currentIds = (currentGroup?.students || []).map((s) => s.id);
      for (const sid of newIds) {
        if (!currentIds.includes(sid)) {
          await enrollStudent(id, sid);
        }
      }
      for (const sid of currentIds) {
        if (!newIds.includes(sid)) {
          await removeStudent(id, sid);
        }
      }
    } catch (_) {}
  }

  const updated = localStore.saveGroup({ id, ...payload });
  const teacherOfUpdated = updated.teacher_id || updated.teacherId;
  if (teacherOfUpdated) ensureUserInBranch(teacherOfUpdated, groupBranchId(updated));
  try {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('educo_group_updated', {
          detail: { groupId: id, group: updated },
        })
      );
    }
  } catch (e) {}
  return updated;
}

/**
 * Upload an avatar/picture for a group and update it everywhere.
 * @param {string} groupId 
 * @param {File|null} file - Pass null to remove avatar
 * @returns {Promise<string>}
 */
export async function uploadGroupAvatar(groupId, file) {
  if (!groupId) throw new Error('Group ID is required');
  const avatarUrl = file ? await fileToCompressedDataUrl(file, 320) : '';
  const groups = localStore.getGroups();
  const target = groups.find((g) => g.id === groupId);
  if (target) {
    target.avatar_url = avatarUrl;
    target.image_url = avatarUrl;
    localStore.saveGroup(target);
  }

  if (!isPlaceholder) {
    try {
      await supabase
        .from('groups')
        .update({ avatar_url: avatarUrl })
        .eq('id', groupId);
    } catch (e) {
      console.warn('Supabase group avatar update note:', e);
    }
  }

  try {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('educo_group_updated', {
          detail: { groupId, avatar_url: avatarUrl },
        })
      );
    }
  } catch (e) {}

  return avatarUrl;
}

const sameStudent = (a, b) => String(a) === String(b) || localStore.normalizeUserId(a) === localStore.normalizeUserId(b);

/** The single active membership of a student in a group, if any. */
function findActiveMembership(memberships, groupId, studentId) {
  return memberships.find((m) => m.group_id === groupId && sameStudent(m.student_id || m.user_id, studentId) && m.is_active !== false);
}

/** Closes an active membership but keeps the row as enrollment history. */
function closeMembership(membership, reason, extra = {}) {
  const now = new Date().toISOString();
  return { ...membership, ...extra, is_active: false, status: 'inactive', left_at: now, left_reason: reason, updated_at: now };
}

function persistMemberships(list) {
  localStore.setItem('educo_db_memberships', list);
  if (localStore.pushToServer) {
    localStore.pushToServer({ educo_db_memberships: list }).catch(() => {});
  }
}

/**
 * Keeps a student's denormalised group fields in step with their active groups.
 * A student can study several subjects, so `course_ids` lists every subject and the
 * primary `group_id` / `course_id` only changes when the primary group is left.
 */
function syncStudentGroupFields(user, activeGroupIds, groups) {
  const ids = [...new Set(activeGroupIds.filter(Boolean))];
  user.group_ids = ids;
  if (!ids.includes(user.group_id)) user.group_id = ids[0] || null;
  const byId = new Map(groups.map((g) => [g.id, g]));
  user.course_ids = [...new Set(ids.map((id) => byId.get(id)?.course_id).filter(Boolean))];
  const primary = byId.get(user.group_id);
  if (primary?.course_id) {
    user.course_id = primary.course_id;
    user.subject = primary.course_name || primary.courseName || user.subject;
  }
  user.updated_at = new Date().toISOString();
  return user;
}

function setGroupRoster(group, studentId, include) {
  const ids = (Array.isArray(group.student_ids) ? group.student_ids : []).filter((id) => !sameStudent(id, studentId));
  if (include) ids.push(studentId);
  group.student_ids = ids;
  group.enrolled_count = ids.length;
  localStore.saveGroup(group);
}

function emitSync(detail) {
  try {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('educo-data-sync', { detail }));
    }
  } catch (_) {}
}

/**
 * Enroll student into group with optional discount / custom pricing.
 * Never creates a second active membership for the same group; re-joining after
 * leaving opens a new membership so the earlier period stays in the history.
 */
export async function enrollStudent(groupId, studentId, options = {}) {
  const groups = localStore.getGroups();
  const target = groups.find((g) => g.id === groupId);
  assertCanManageGroup(target);
  if (target?.status === 'archived') throw new Error("Arxivlangan guruhga o'quvchi qo'shib bo'lmaydi");
  if (target) setGroupRoster(target, studentId, true);
  // Studying in a group of a branch makes the student a member of that branch.
  if (target) ensureUserInBranch(studentId, groupBranchId(target));

  const allUsers = localStore.getUsers ? localStore.getUsers() : [];
  const targetUser = allUsers.find((u) => sameStudent(u.id, studentId));
  if (targetUser) {
    const current = Array.isArray(targetUser.group_ids) ? targetUser.group_ids : targetUser.group_id ? [targetUser.group_id] : [];
    localStore.saveUser(syncStudentGroupFields(targetUser, [...current, groupId], groups));
  }

  if (localStore.getMemberships) {
    const list = localStore.getMemberships();
    const active = findActiveMembership(list, groupId, studentId);
    const pausedMem = list
      .filter((m) => m.group_id === groupId && sameStudent(m.student_id || m.user_id, studentId) && (m.status === 'paused' || m.left_reason === 'paused'))
      .pop();
    const carryFrom = active || pausedMem || null;
    const pricing = {
      custom_price: options.custom_price !== undefined ? options.custom_price : carryFrom?.custom_price ?? null,
      discount_type: options.discount_type || carryFrom?.discount_type || null,
      discount_percent: Number(options.discount_percent ?? carryFrom?.discount_percent ?? 0),
      discount_amount: Number(options.discount_amount ?? carryFrom?.discount_amount ?? 0),
      discount_reason: options.discount_reason ?? carryFrom?.discount_reason ?? '',
    };
    if (active) {
      Object.assign(active, pricing, { updated_at: new Date().toISOString() });
    } else {
      // Close any previous paused marker cleanly before opening a new active period
      list.forEach((m) => {
        if (m.group_id === groupId && sameStudent(m.student_id || m.user_id, studentId) && m.status === 'paused') {
          m.status = 'inactive';
          m.left_reason = 'resumed';
          m.left_at = m.left_at || new Date().toISOString();
          m.updated_at = new Date().toISOString();
        }
      });
      const hadEarlier = list.some((m) => m.group_id === groupId && sameStudent(m.student_id || m.user_id, studentId));
      list.push({
        id: hadEarlier ? `mem-${groupId}-${studentId}-${Date.now()}` : `mem-${groupId}-${studentId}`,
        group_id: groupId,
        group_name: target?.name || null,
        course_id: target?.course_id || null,
        student_id: studentId,
        user_id: studentId,
        is_active: true,
        status: 'active',
        ...pricing,
        transferred_from: options.transferred_from || null,
        enrolled_at: new Date().toISOString(),
      });
    }
    persistMemberships(list);
  }

  emitSync({ type: 'student_enrolled', groupId, studentId });
  return { success: true };
}

/**
 * Update student's tuition discount or custom price in a group
 */
export async function updateStudentDiscount(groupId, studentId, discountData) {
  const memberships = localStore.getMemberships ? localStore.getMemberships() : [];
  const normalizedStudentId = localStore.normalizeUserId(studentId);
  let mem = memberships.find(
    (m) => m.group_id === groupId && localStore.normalizeUserId(m.student_id) === normalizedStudentId
  );

  const updatedMembership = {
    ...(mem || {}),
    id: mem?.id || `mem-${groupId}-${studentId}`,
    group_id: groupId,
    student_id: studentId,
    is_active: true,
    custom_price: discountData.custom_price !== undefined ? discountData.custom_price : (mem?.custom_price ?? null),
    discount_type: discountData.discount_type !== undefined ? discountData.discount_type : (mem?.discount_type ?? null),
    discount_percent: discountData.discount_percent !== undefined ? Number(discountData.discount_percent || 0) : Number(mem?.discount_percent || 0),
    discount_amount: discountData.discount_amount !== undefined ? Number(discountData.discount_amount || 0) : Number(mem?.discount_amount || 0),
    discount_reason: discountData.discount_reason !== undefined ? discountData.discount_reason : (mem?.discount_reason || ''),
    updated_at: new Date().toISOString(),
  };

  localStore.saveMembership(updatedMembership);

  if (!isPlaceholder) {
    try {
      await supabase
        .from('group_memberships')
        .upsert({
          id: updatedMembership.id,
          group_id: groupId,
          student_id: studentId,
          custom_price: updatedMembership.custom_price,
          discount_percent: updatedMembership.discount_percent,
          discount_amount: updatedMembership.discount_amount,
          discount_reason: updatedMembership.discount_reason,
          is_active: true,
        });
    } catch (e) {
      console.warn('Supabase updateStudentDiscount note:', e);
    }
  }

  try {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('educo_student_discount_updated', {
          detail: { groupId, studentId, membership: updatedMembership },
        })
      );
    }
  } catch (_) {}

  return updatedMembership;
}

/**
 * Temporarily pause/freeze a student in ONE group without affecting their global LMS
 * account or their other enrolled subjects. Keeps discounts and history intact.
 */
export async function pauseStudent(groupId, studentId, reason = '') {
  const groups = localStore.getGroups();
  const target = groups.find((g) => g.id === groupId);
  assertCanManageGroup(target);
  if (target) setGroupRoster(target, studentId, false);

  try {
    const allUsers = localStore.getUsers ? localStore.getUsers() : [];
    const targetUser = allUsers.find((u) => sameStudent(u.id, studentId));
    if (targetUser) {
      const current = Array.isArray(targetUser.group_ids) ? targetUser.group_ids : targetUser.group_id ? [targetUser.group_id] : [];
      localStore.saveUser(syncStudentGroupFields(targetUser, current.filter((gid) => gid !== groupId), groups));
    }
  } catch (_) {}

  if (localStore.getMemberships) {
    const now = new Date().toISOString();
    let matched = false;
    const list = localStore.getMemberships().map((m) => {
      if (m.group_id === groupId && sameStudent(m.student_id || m.user_id, studentId) && m.is_active !== false) {
        matched = true;
        return {
          ...m,
          is_active: false,
          status: 'paused',
          left_reason: 'paused',
          paused_at: now,
          left_at: null,
          pause_reason: reason || m.pause_reason || '',
          updated_at: now,
        };
      }
      return m;
    });
    if (!matched) {
      list.push({
        id: `mem-paused-${groupId}-${studentId}-${Date.now()}`,
        group_id: groupId,
        group_name: target?.name || null,
        course_id: target?.course_id || null,
        student_id: studentId,
        user_id: studentId,
        is_active: false,
        status: 'paused',
        left_reason: 'paused',
        paused_at: now,
        pause_reason: reason || '',
        enrolled_at: now,
        updated_at: now,
      });
    }
    persistMemberships(list);
  }

  emitSync({ type: 'student_paused', groupId, studentId });
  return { success: true };
}

/**
 * Remove student from group. Attendance and grades are kept; the membership is
 * closed (not deleted) so it stays in the student's enrollment history & teacher Archive.
 */
export async function removeStudent(groupId, studentId) {
  const groups = localStore.getGroups();
  const target = groups.find((g) => g.id === groupId);
  assertCanManageGroup(target);
  if (target) setGroupRoster(target, studentId, false);

  try {
    const allUsers = localStore.getUsers ? localStore.getUsers() : [];
    const targetUser = allUsers.find((u) => sameStudent(u.id, studentId));
    if (targetUser) {
      const current = Array.isArray(targetUser.group_ids) ? targetUser.group_ids : targetUser.group_id ? [targetUser.group_id] : [];
      localStore.saveUser(syncStudentGroupFields(targetUser, current.filter((gid) => gid !== groupId), groups));
    }
  } catch (_) {}

  if (localStore.getMemberships) {
    let closedAny = false;
    const list = localStore.getMemberships().map((m) => {
      if (m.group_id === groupId && sameStudent(m.student_id || m.user_id, studentId) && (m.is_active !== false || m.status === 'paused')) {
        closedAny = true;
        return closeMembership(m, 'removed');
      }
      return m;
    });
    if (!closedAny) {
      const hasAnyHistory = list.some((m) => m.group_id === groupId && sameStudent(m.student_id || m.user_id, studentId));
      if (!hasAnyHistory) {
        list.push(
          closeMembership(
            {
              id: `mem-removed-${groupId}-${studentId}-${Date.now()}`,
              group_id: groupId,
              group_name: target?.name || null,
              course_id: target?.course_id || null,
              student_id: studentId,
              user_id: studentId,
              enrolled_at: new Date().toISOString(),
            },
            'removed'
          )
        );
      }
    }
    persistMemberships(list);
  }

  emitSync({ type: 'student_removed', groupId, studentId });
  return { success: true };
}

/**
 * Transfer a student from one group to another. Only the source group's enrollment
 * changes: the student's other subjects/groups, attendance and grades are untouched,
 * and the source membership is kept as history with `transferred_to`.
 */
export async function transferStudent(fromGroupId, toGroupId, studentId) {
  if (!fromGroupId || !toGroupId) throw new Error('Guruh tanlanmagan');
  if (fromGroupId === toGroupId) throw new Error("O'quvchi allaqachon shu guruhda");

  const groups = localStore.getGroups();
  const fromGroup = groups.find((g) => g.id === fromGroupId);
  const toGroup = groups.find((g) => g.id === toGroupId);
  if (!toGroup) throw new Error('Yangi guruh topilmadi');
  if (toGroup.status === 'archived') throw new Error("Arxivlangan guruhga o'tkazib bo'lmaydi");
  assertCanManageGroup(fromGroup);
  assertCanManageGroup(toGroup);

  if (fromGroup) setGroupRoster(fromGroup, studentId, false);
  setGroupRoster(toGroup, studentId, true);
  ensureUserInBranch(studentId, groupBranchId(toGroup));

  const allUsers = localStore.getUsers ? localStore.getUsers() : [];
  const targetUser = allUsers.find((u) => sameStudent(u.id, studentId));
  if (targetUser) {
    const current = Array.isArray(targetUser.group_ids) ? targetUser.group_ids : targetUser.group_id ? [targetUser.group_id] : [];
    // The new group takes the old one's place as primary only if the old one was primary.
    if (targetUser.group_id === fromGroupId) targetUser.group_id = toGroupId;
    localStore.saveUser(
      syncStudentGroupFields(targetUser, [...current.filter((gid) => gid !== fromGroupId), toGroupId], groups)
    );
  }

  if (localStore.getMemberships) {
    let carriedPricing = {};
    let list = localStore.getMemberships().map((m) => {
      if (m.group_id === fromGroupId && sameStudent(m.student_id || m.user_id, studentId) && m.is_active !== false) {
        // A discount agreed for a subject follows the student to another group of the same subject.
        if (fromGroup?.course_id && fromGroup.course_id === toGroup.course_id) {
          carriedPricing = {
            custom_price: m.custom_price ?? null,
            discount_type: m.discount_type || null,
            discount_percent: Number(m.discount_percent || 0),
            discount_amount: Number(m.discount_amount || 0),
            discount_reason: m.discount_reason || '',
          };
        }
        return closeMembership(m, 'transferred', { transferred_to: toGroupId });
      }
      return m;
    });

    if (!findActiveMembership(list, toGroupId, studentId)) {
      const hadEarlier = list.some((m) => m.group_id === toGroupId && sameStudent(m.student_id || m.user_id, studentId));
      list = [
        ...list,
        {
          id: hadEarlier ? `mem-${toGroupId}-${studentId}-${Date.now()}` : `mem-${toGroupId}-${studentId}`,
          group_id: toGroupId,
          group_name: toGroup.name,
          course_id: toGroup.course_id || null,
          student_id: studentId,
          user_id: studentId,
          is_active: true,
          status: 'active',
          custom_price: null,
          discount_type: null,
          discount_percent: 0,
          discount_amount: 0,
          discount_reason: '',
          ...carriedPricing,
          transferred_from: fromGroupId,
          enrolled_at: new Date().toISOString(),
        },
      ];
    }
    persistMemberships(list);
  }

  emitSync({ type: 'student_transferred', fromGroupId, toGroupId, studentId });
  return { success: true };
}

/**
 * Every enrollment of a student, newest first: active subjects/groups and the ones
 * they left or were transferred from.
 */
export function getStudentEnrollmentHistory(studentId) {
  const groups = localStore.getGroups();
  const byId = new Map(groups.map((g) => [g.id, g]));
  const memberships = localStore.getMemberships ? localStore.getMemberships() : [];
  return memberships
    .filter((m) => sameStudent(m.student_id || m.user_id, studentId))
    .map((m) => {
      const g = byId.get(m.group_id);
      return {
        id: m.id,
        group_id: m.group_id,
        group_name: g?.name || m.group_name || m.group_id,
        course_name: g?.course_name || g?.courseName || '',
        is_active: m.is_active !== false && m.status !== 'inactive',
        enrolled_at: m.enrolled_at || m.joined_at || m.created_at || null,
        left_at: m.left_at || null,
        left_reason: m.left_reason || null,
        transferred_to: m.transferred_to ? byId.get(m.transferred_to)?.name || m.transferred_to : null,
        transferred_from: m.transferred_from ? byId.get(m.transferred_from)?.name || m.transferred_from : null,
      };
    })
    .sort((a, b) => String(b.enrolled_at || '').localeCompare(String(a.enrolled_at || '')));
}

// Aliases for comprehensive API consistency
export const addStudentToGroup = enrollStudent;
export const removeStudentFromGroup = removeStudent;

/**
 * Save weekly lesson schedule for group
 */
export async function saveGroupSchedule(groupId, scheduleItems = []) {
  return scheduleItems;
}

/**
 * Helper to generate smart subgroup suggestions
 * e.g., course "Ingliz tili" -> prefix "ENG" -> "ENG-1.1", "ENG-1.2", "ENG-1.3"
 */
export function generateSubgroupSuggestions(courseName = '', existingGroupsCount = 0) {
  const norm = (courseName || '').toLowerCase();
  let prefix = 'GRP';
  if (norm.includes('ingliz') || norm.includes('english')) prefix = 'ENG';
  else if (norm.includes('rus')) prefix = 'RUS';
  else if (norm.includes('matem') || norm.includes('math')) prefix = 'MAT';
  else if (norm.includes('arab') || norm.includes('arabic')) prefix = 'ARB';
  else if (norm.includes('it') || norm.includes('dastur') || norm.includes('frontend') || norm.includes('backend')) prefix = 'IT';
  else if (norm.includes('mental')) prefix = 'MNT';
  else if (norm.includes('shaxmat') || norm.includes('chess')) prefix = 'CHS';
  else if (norm.includes('fizik') || norm.includes('physic')) prefix = 'FIZ';
  else if (norm.includes('kimyo') || norm.includes('chem')) prefix = 'KIM';
  else if (norm.includes('biolog')) prefix = 'BIO';
  else if (courseName && courseName.trim().length >= 3) {
    prefix = courseName.trim().slice(0, 3).toUpperCase();
  }

  const cleanCourse = courseName.trim() || 'Kurs';
  const nextNum = Math.max(1, existingGroupsCount + 1);

  return {
    prefix,
    nextSubgroupCode: `${prefix}-1.${nextNum}`,
    nextSubgroupName: `${cleanCourse} 1.${nextNum} (${prefix}-1.${nextNum})`,
    suggestions: [
      {
        code: `${prefix}-1.1`,
        name: `${cleanCourse} 1.1 (${prefix}-1.1)`,
        label: `${prefix}-1.1`,
      },
      {
        code: `${prefix}-1.2`,
        name: `${cleanCourse} 1.2 (${prefix}-1.2)`,
        label: `${prefix}-1.2`,
      },
      {
        code: `${prefix}-1.3`,
        name: `${cleanCourse} 1.3 (${prefix}-1.3)`,
        label: `${prefix}-1.3`,
      },
      {
        code: `${prefix}-1.4`,
        name: `${cleanCourse} 1.4 (${prefix}-1.4)`,
        label: `${prefix}-1.4`,
      },
      {
        code: `${prefix}-A1`,
        name: `${cleanCourse} (Boshlang‘ich / A1)`,
        label: `A1 (Boshlang‘ich)`,
      },
      {
        code: `${prefix}-B1`,
        name: `${cleanCourse} (O‘rta / B1)`,
        label: `B1 (O‘rta)`,
      },
    ],
  };
}

/**
 * Split an existing group into two (e.g. ENG-1.1 and ENG-1.2)
 * Distributes students between the source group and the newly created second group.
 */
export async function splitGroup({
  sourceGroupId,
  renameSourceGroupTo,
  newGroupName,
  newGroupCode,
  room,
  teacherId,
  capacity,
  studentIdsToMove = [],
}) {
  const groups = localStore.getGroups();
  const sourceGroup = groups.find((g) => g.id === sourceGroupId);
  if (!sourceGroup) {
    throw new Error('Asosiy guruh topilmadi');
  }

  // 1. Rename source group if requested (e.g. "Ingliz tili 1.1 (ENG-1.1)")
  if (renameSourceGroupTo && renameSourceGroupTo.trim()) {
    sourceGroup.name = renameSourceGroupTo.trim();
  }

  // 2. Create the new second group (e.g. "Ingliz tili 1.2 (ENG-1.2)")
  const newGroupId = `grp-${Date.now()}`;
  const allCourses = localStore.getCourses ? localStore.getCourses() : [];
  const allUsers = localStore.getUsers ? localStore.getUsers() : [];
  const course = allCourses.find((c) => c.id === (sourceGroup.course_id || sourceGroup.courseId));
  const teacher = allUsers.find((u) => u.id === (teacherId || sourceGroup.teacher_id || sourceGroup.teacherId));

  const newGroupObj = {
    id: newGroupId,
    name: newGroupName || `${sourceGroup.name} (2-guruh)`,
    code: newGroupCode || `${sourceGroup.code || 'GRP'}.2`,
    course_id: sourceGroup.course_id || sourceGroup.courseId || '',
    courseId: sourceGroup.course_id || sourceGroup.courseId || '',
    course_name: sourceGroup.course_name || sourceGroup.courseName || course?.name || 'Kurs',
    courseName: sourceGroup.course_name || sourceGroup.courseName || course?.name || 'Kurs',
    teacher_id: teacherId || sourceGroup.teacher_id || sourceGroup.teacherId || '',
    teacherId: teacherId || sourceGroup.teacher_id || sourceGroup.teacherId || '',
    teacher_name: teacher?.fullName || (teacher?.first_name ? `${teacher.first_name} ${teacher.last_name || ''}`.trim() : (sourceGroup.teacher_name || '')),
    teacherName: teacher?.fullName || (teacher?.first_name ? `${teacher.first_name} ${teacher.last_name || ''}`.trim() : (sourceGroup.teacher_name || '')),
    room: room || sourceGroup.room || 'Xona 102',
    capacity: Number(capacity || sourceGroup.capacity || 20),
    monthly_price: Number(sourceGroup.monthly_price || 0),
    monthlyPrice: Number(sourceGroup.monthly_price || 0),
    status: 'active',
    student_ids: [],
    enrolled_count: 0,
    avatar_url: sourceGroup.avatar_url || '',
    image_url: sourceGroup.image_url || '',
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };

  // 3. Move selected student IDs from source group to new group
  const moveSet = new Set(studentIdsToMove.map((id) => localStore.normalizeUserId(id)));
  const currentSourceStudentIds = sourceGroup.student_ids || [];

  const remainingSourceIds = [];
  const movedIds = [];

  for (const sId of currentSourceStudentIds) {
    if (moveSet.has(localStore.normalizeUserId(sId))) {
      movedIds.push(sId);
    } else {
      remainingSourceIds.push(sId);
    }
  }

  for (const sId of studentIdsToMove) {
    if (!movedIds.some((id) => localStore.normalizeUserId(id) === localStore.normalizeUserId(sId))) {
      movedIds.push(sId);
    }
  }

  sourceGroup.student_ids = remainingSourceIds;
  sourceGroup.enrolled_count = remainingSourceIds.length;
  newGroupObj.student_ids = movedIds;
  newGroupObj.enrolled_count = movedIds.length;

  localStore.saveGroup(sourceGroup);
  const createdGroup = localStore.saveGroup(newGroupObj);

  // 4. Update student users' group_id and memberships
  const users = localStore.getUsers();
  let usersChanged = false;
  for (const u of users) {
    const norm = localStore.normalizeUserId(u.id);
    if (moveSet.has(norm)) {
      u.group_id = newGroupId;
      u.groupId = newGroupId;
      u.groupName = newGroupObj.name;
      usersChanged = true;
    } else if (u.group_id === sourceGroupId || u.groupId === sourceGroupId) {
      if (renameSourceGroupTo && renameSourceGroupTo.trim()) {
        u.groupName = renameSourceGroupTo.trim();
        usersChanged = true;
      }
    }
  }
  if (usersChanged) {
    localStore.saveUsers(users);
  }

  // 5. Update memberships if exists
  if (localStore.getMemberships) {
    const mems = localStore.getMemberships();
    for (const m of mems) {
      if (m.group_id === sourceGroupId && moveSet.has(localStore.normalizeUserId(m.student_id))) {
        m.group_id = newGroupId;
      }
    }
    localStore.setItem('educo_db_memberships', mems);
  }

  // 6. Broadcast updates
  try {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('educo_group_updated', {
          detail: { groupId: sourceGroupId, group: sourceGroup },
        })
      );
      window.dispatchEvent(
        new CustomEvent('educo_group_updated', {
          detail: { groupId: newGroupId, group: createdGroup },
        })
      );
    }
  } catch (_) {}

  // 7. Auto sync to remote if connected
  try {
    if (typeof window !== 'undefined' && window.educoSyncRemote) {
      window.educoSyncRemote();
    }
  } catch (_) {}

  return {
    success: true,
    sourceGroup,
    newGroup: createdGroup,
    movedCount: movedIds.length,
    remainingCount: remainingSourceIds.length,
  };
}

/**
 * Delete a group
 */
export async function deleteGroup(id) {
  const actor = currentActor();
  if (actor && (roleOf(actor) === 'student' || isTeacherRole(actor))) {
    throw new Error('Guruhni faqat rahbar yoki administrator o‘chira oladi.');
  }
  assertCanManageGroup(localStore.getGroups().find((g) => g.id === id));
  localStore.deleteGroup(id);
  return { success: true };
}
