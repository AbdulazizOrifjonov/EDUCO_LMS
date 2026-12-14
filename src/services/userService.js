import { supabase } from '@/lib/supabase';
import { localStore } from '@/lib/localStore';
import { enrollStudent } from '@/services/groupService';
import { cleanUzPhone } from '@/utils/phoneFormat';
import { branchForNewRecords, getActiveBranchId, scopeUsers } from '@/lib/branches';
import { isTeacherOfGroup } from '@/utils/attendanceRules';

const isPlaceholder = !import.meta.env.VITE_SUPABASE_URL || import.meta.env.VITE_SUPABASE_URL.includes('placeholder');

const normUserKey = (id) => (localStore.normalizeUserId ? localStore.normalizeUserId(id) : String(id || ''));

/**
 * Classifies all students linked to a teacher's groups into active, paused, archived,
 * and combined (all / Itog) sets using unified teacher-group matching.
 */
export function getTeacherStudentBuckets(teacherId, teacherUser = null) {
  const groups = localStore.getGroups ? localStore.getGroups() : [];
  const memberships = localStore.getMemberships ? localStore.getMemberships() : [];
  const users = localStore.getUsers ? localStore.getUsers() : [];

  const normTeacherId = normUserKey(teacherId);
  const teacher =
    teacherUser ||
    users.find(
      (u) =>
        u.id === normTeacherId ||
        u.id === teacherId ||
        (teacherId && (u.phone || '').replace(/\D/g, '').slice(-9) === String(teacherId).replace(/\D/g, '').slice(-9))
    ) ||
    (teacherId ? { id: teacherId } : null);

  const teacherGroups = teacher ? groups.filter((g) => isTeacherOfGroup(g, teacher)) : [];
  const teacherGroupIds = new Set(teacherGroups.map((g) => g.id));
  const groupById = new Map(teacherGroups.map((g) => [g.id, g]));

  // Track latest explicit membership per (studentNormId, groupId)
  const latestMemByPair = new Map();
  memberships.forEach((m) => {
    if (!teacherGroupIds.has(m.group_id)) return;
    const rawSid = m.student_id || m.user_id;
    if (!rawSid) return;
    const key = `${normUserKey(rawSid)}::${m.group_id}`;
    const prev = latestMemByPair.get(key);
    const prevTs = new Date(prev?.updated_at || prev?.left_at || prev?.paused_at || prev?.enrolled_at || 0).getTime();
    const currTs = new Date(m.updated_at || m.left_at || m.paused_at || m.enrolled_at || 0).getTime();
    if (!prev || currTs >= prevTs) {
      latestMemByPair.set(key, { ...m, _rawSid: String(rawSid) });
    }
  });

  const active = new Set();
  const pausedRaw = new Set();
  const archivedRaw = new Set();
  const allByYear = new Map();
  const metaByStudent = new Map();

  const ensureMeta = (sidNorm) => {
    if (!metaByStudent.has(sidNorm)) {
      metaByStudent.set(sidNorm, { activeGroups: [], pausedEntries: [], archivedEntries: [], allGroupIds: new Set() });
    }
    return metaByStudent.get(sidNorm);
  };

  // 1. Active from group.student_ids (canonical group roster)
  teacherGroups.forEach((g) => {
    (g.student_ids || []).forEach((sId) => {
      const k = normUserKey(sId);
      active.add(k);
      active.add(String(sId));
      const meta = ensureMeta(k);
      meta.allGroupIds.add(g.id);
      if (!meta.activeGroups.some((x) => x.id === g.id)) meta.activeGroups.push(g);
    });
  });

  // 2. Latest membership states per (student, group)
  latestMemByPair.forEach((m) => {
    const k = normUserKey(m._rawSid);
    const grp = groupById.get(m.group_id);
    const meta = ensureMeta(k);
    meta.allGroupIds.add(m.group_id);

    const ts = m.enrolled_at || m.joined_at || m.created_at || m.paused_at || m.left_at || null;
    if (ts) {
      const y = new Date(ts).getFullYear();
      if (!Number.isNaN(y)) {
        if (!allByYear.has(y)) allByYear.set(y, new Set());
        allByYear.get(y).add(k);
      }
    }

    const isAct = m.is_active !== false && m.status !== 'paused' && m.status !== 'inactive';
    if (isAct) {
      active.add(k);
      active.add(m._rawSid);
      if (grp && !meta.activeGroups.some((x) => x.id === grp.id)) meta.activeGroups.push(grp);
    } else if (m.status === 'paused' || m.left_reason === 'paused') {
      pausedRaw.add(k);
      pausedRaw.add(m._rawSid);
      meta.pausedEntries.push({
        group_id: m.group_id,
        group_name: grp?.name || m.group_name || m.group_id,
        paused_at: m.paused_at || m.updated_at || null,
        pause_reason: m.pause_reason || '',
      });
    } else if (m.left_reason !== 'resumed') {
      archivedRaw.add(k);
      archivedRaw.add(m._rawSid);
      meta.archivedEntries.push({
        group_id: m.group_id,
        group_name: grp?.name || m.group_name || m.group_id,
        left_at: m.left_at || m.updated_at || null,
        left_reason: m.left_reason || 'removed',
      });
    }
  });

  // 3. Student user group_ids fallback (only if not explicitly paused/removed in that group)
  users
    .filter((u) => u.role === 'student')
    .forEach((s) => {
      const k = normUserKey(s.id);
      const sGids = s.group_ids || (s.group_id ? [s.group_id] : []);
      sGids.forEach((gid) => {
        if (!teacherGroupIds.has(gid)) return;
        const latest = latestMemByPair.get(`${k}::${gid}`);
        if (latest && (latest.is_active === false || latest.status === 'paused' || latest.status === 'inactive')) return;
        active.add(k);
        active.add(String(s.id));
        const grp = groupById.get(gid);
        const meta = ensureMeta(k);
        meta.allGroupIds.add(gid);
        if (grp && !meta.activeGroups.some((x) => x.id === grp.id)) meta.activeGroups.push(grp);
      });
    });

  // Match student records by both exact id and normalized id
  const toMatchingIdSet = (normKeys) => {
    const out = new Set();
    users.forEach((u) => {
      const k = normUserKey(u.id);
      if (normKeys.has(k) || normKeys.has(String(u.id))) {
        out.add(String(u.id));
        out.add(k);
      }
    });
    normKeys.forEach((v) => out.add(v));
    return out;
  };

  const activeNorms = new Set([...users.filter((u) => active.has(String(u.id)) || active.has(normUserKey(u.id))).map((u) => normUserKey(u.id)), ...[...active].map(normUserKey)]);
  const pausedOnlyNorms = new Set([...pausedRaw].map(normUserKey).filter((k) => !activeNorms.has(k)));
  const archivedOnlyNorms = new Set([...archivedRaw].map(normUserKey).filter((k) => !activeNorms.has(k) && !pausedOnlyNorms.has(k)));
  const allNorms = new Set([...activeNorms, ...pausedOnlyNorms, ...archivedOnlyNorms]);

  return {
    teacherGroups,
    active: toMatchingIdSet(activeNorms),
    paused: toMatchingIdSet(pausedOnlyNorms),
    archived: toMatchingIdSet(archivedOnlyNorms),
    all: toMatchingIdSet(allNorms),
    activeCount: activeNorms.size,
    pausedCount: pausedOnlyNorms.size,
    archivedCount: archivedOnlyNorms.size,
    allCount: allNorms.size,
    allByYear,
    metaByStudent,
  };
}

/**
 * Helper to get the set of student IDs enrolled in groups taught by a specific teacher
 */
export function getTeacherStudentIds(teacherId, teacherUser = null, statusScope = 'active') {
  const buckets = getTeacherStudentBuckets(teacherId, teacherUser);
  if (statusScope === 'paused') return buckets.paused;
  if (statusScope === 'archived') return buckets.archived;
  if (statusScope === 'all' || statusScope === 'teacher_all') return buckets.all;
  return buckets.active;
}

/**
 * Get users with filtering, search, pagination, and role-based permissions
 */
export async function getUsers({
  role = 'all',
  status = 'all',
  search = '',
  page = 1,
  limit = 10,
  currentUserRole = 'owner',
  currentUserId = null,
  currentUser = null,
  branchId = getActiveBranchId(),
} = {}) {
  if (!isPlaceholder) {
    try {
      let query = supabase
        .from('profiles')
        .select(`
          id,
          username,
          first_name,
          last_name,
          avatar_url,
          phone,
          is_active,
          created_at,
          updated_at,
          user_roles (
            role
          )
        `, { count: 'exact' });

      if (status === 'active') {
        query = query.eq('is_active', true);
      } else if (status === 'inactive') {
        query = query.eq('is_active', false);
      }

      if (search && search.trim()) {
        const term = `%${search.trim()}%`;
        query = query.or(`username.ilike.${term},first_name.ilike.${term},last_name.ilike.${term}`);
      }

      const from = (page - 1) * limit;
      const to = from + limit - 1;

      query = query.order('created_at', { ascending: false }).range(from, to);

      const { data, count, error } = await query;
      if (!error && data) {
        let users = data.map((p) => {
          const primaryRole = p.user_roles?.[0]?.role || 'student';
          return {
            ...p,
            role: primaryRole,
            fullName: `${p.first_name || ''} ${p.last_name || ''}`.trim() || p.username,
          };
        });

        if (currentUserRole === 'admin') {
          users = users.filter((u) => u.role !== 'owner');
        } else if (currentUserRole === 'teacher') {
          const teacherScope = ['paused', 'archived', 'teacher_all'].includes(status) ? status : 'active';
          const teacherStudentIds = getTeacherStudentIds(currentUserId, currentUser, teacherScope);
          users = users.filter((u) => u.role === 'student' && teacherStudentIds.has(String(u.id)));
        }

        if (role && role !== 'all') {
          users = users.filter((u) => u.role === role);
        }

        return {
          users,
          totalCount: count || users.length,
          page,
          limit,
          totalPages: Math.ceil((count || users.length) / limit) || 1,
        };
      }
    } catch (err) {
      console.warn('Supabase getUsers failed, using localStore:', err);
    }
  }

  // Local fallback: only people of the branch the user is working in.
  let list = scopeUsers(localStore.getUsers(), branchId);

  if (currentUserRole === 'admin') {
    list = list.filter((u) => u.role !== 'owner');
  } else if (currentUserRole === 'teacher') {
    // For teachers, status filters per-group membership state ('active' | 'paused' | 'archived' | 'teacher_all')
    const teacherScope = ['paused', 'archived', 'teacher_all'].includes(status) ? status : status === 'inactive' ? 'paused' : 'active';
    const teacherStudentIds = getTeacherStudentIds(currentUserId, currentUser, teacherScope);
    list = list.filter((u) => u.role === 'student' && teacherStudentIds.has(String(u.id)));
  } else {
    if (status === 'active') {
      list = list.filter((u) => u.is_active);
    } else if (status === 'inactive') {
      list = list.filter((u) => !u.is_active);
    }
  }

  if (role && role !== 'all') {
    list = list.filter((u) => u.role === role);
  }

  if (search && search.trim()) {
    const q = search.trim().toLowerCase();
    const qDigits = q.replace(/\D/g, '');
    list = list.filter((u) => {
      const full = (u.fullName || `${u.first_name || ''} ${u.last_name || ''}`).toLowerCase();
      const first = (u.first_name || '').toLowerCase();
      const last = (u.last_name || '').toLowerCase();
      const user = (u.username || '').toLowerCase();
      const phone = (u.phone || '').toLowerCase();
      const father = (u.father_phone || '').toLowerCase();
      const mother = (u.mother_phone || '').toLowerCase();

      const matchText =
        full.includes(q) ||
        first.includes(q) ||
        last.includes(q) ||
        user.includes(q) ||
        phone.includes(q) ||
        father.includes(q) ||
        mother.includes(q);

      const matchDigits =
        qDigits.length >= 3 &&
        ((u.phone || '').replace(/\D/g, '').includes(qDigits) ||
          (u.father_phone || '').replace(/\D/g, '').includes(qDigits) ||
          (u.mother_phone || '').replace(/\D/g, '').includes(qDigits));

      return matchText || matchDigits;
    });
  }

  const from = (page - 1) * limit;
  const paginated = list.slice(from, from + limit);

  return {
    users: paginated,
    totalCount: list.length,
    page,
    limit,
    totalPages: Math.ceil(list.length / limit) || 1,
  };
}

/**
 * Get single user by ID
 */
export async function getUserById(id) {
  const user = localStore.getUsers().find((u) => u.id === id);
  if (user) return user;
  throw new Error('User not found');
}

/**
 * Create a new user account (Teacher, Student, Admin)
 */
export async function createUser({
  firstName,
  lastName,
  fullName,
  full_name,
  username,
  phone = '',
  fatherPhone = '',
  motherPhone = '',
  role = 'student',
  password = 'password123',
  isActive = true,
  courseId = null,
  subject = '',
  monthly_salary = 0,
  custom_price = null,
  discount_percent = 0,
  discount_amount = 0,
  discount_type = null,
  discount_reason = '',
  group_id = null,
  group_ids = [],
  branch_ids = null,
}) {
  if (role === 'owner') {
    throw new Error('Tizimda faqat 1 ta Boshliq (Owner) bo‘lishi mumkin!');
  }
  // New people join the branch the creator is working in (the main one in the combined view).
  const newUserBranchIds =
    Array.isArray(branch_ids) && branch_ids.length ? [...new Set(branch_ids)] : [branchForNewRecords()];

  const rawFullName = (fullName || full_name || '').trim();
  const rawFirst = (firstName || '').trim();
  if (!rawFullName && !rawFirst && !(username && username.trim())) {
    throw new Error('Foydalanuvchi ismi yoki to‘liq ismi kiritilishi shart');
  }

  let resolvedFirst = firstName;
  let resolvedLast = lastName;
  if (!resolvedFirst && rawFullName) {
    const parts = rawFullName.split(/\s+/);
    resolvedFirst = parts[0] || '';
    resolvedLast = parts.slice(1).join(' ') || '';
  }

  const cleanFirst = (resolvedFirst || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
  const cleanLast = (resolvedLast || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
  const rand = Math.floor(1000 + Math.random() * 9000);
  const resolvedUsername =
    username && username.trim()
      ? username.trim()
      : `${cleanFirst || 'user'}_${cleanLast || rand}`;

  const normalizedPhone = cleanUzPhone(phone);
  const normalizedFather = cleanUzPhone(fatherPhone);
  const normalizedMother = cleanUzPhone(motherPhone);
  const finalPhone = normalizedPhone || normalizedFather || normalizedMother;

  // Strict personal phone uniqueness check:
  // A personal login phone must belong to only 1 profile across the whole system.
  if (normalizedPhone) {
    const allUsers = localStore.getUsers();
    const phoneConflict = allUsers.find((u) => {
      const uPhone = cleanUzPhone(u.phone);
      if (!uPhone || uPhone !== normalizedPhone) return false;

      // Allow if both are students sharing a parent contact without their own distinct personal phones
      const isSharedParentContact =
        role === 'student' &&
        u.role === 'student' &&
        (!phone || cleanUzPhone(phone) === normalizedFather || cleanUzPhone(phone) === normalizedMother) &&
        (cleanUzPhone(u.father_phone) === normalizedPhone || cleanUzPhone(u.mother_phone) === normalizedPhone);

      if (isSharedParentContact) {
        return false;
      }

      return true;
    });

    if (phoneConflict) {
      throw new Error(
        `Bu telefon raqam (+${normalizedPhone}) bilan tizimda allaqachon boshqa foydalanuvchi (${phoneConflict.full_name || phoneConflict.fullName || phoneConflict.username}) ro‘yxatdan o‘tgan! Har bir talaba faqat o‘zining shaxsiy raqami orqali o‘z profiliga kirishi mumkin.`
      );
    }
  }

  const email = resolvedUsername.includes('@') ? resolvedUsername : `${resolvedUsername.toLowerCase()}@educo.app`;

  if (!isPlaceholder) {
    try {
      const { data: authData, error: authError } = await supabase.auth.signUp({
        email,
        password: password || 'password123',
        options: {
          data: {
            first_name: firstName,
            last_name: lastName,
            username: resolvedUsername,
            role,
          },
        },
      });

      if (!authError && authData?.user) {
        const userId = authData.user.id;
        await supabase.from('profiles').upsert({
          id: userId,
          username: resolvedUsername,
          first_name: firstName,
          last_name: lastName,
          phone: finalPhone,
          father_phone: normalizedFather,
          mother_phone: normalizedMother,
          is_active: isActive,
        });

        await supabase.from('user_roles').upsert({
          user_id: userId,
          role,
        });

        const created = {
          id: userId,
          username: resolvedUsername,
          firstName,
          lastName,
          role,
          phone: finalPhone,
          father_phone: normalizedFather,
          mother_phone: normalizedMother,
          password: password || 'Educo#2026!',
          is_active: isActive,
          course_id: courseId || null,
          subject: subject || '',
          custom_price: custom_price !== undefined ? custom_price : null,
          discount_percent: discount_percent !== undefined ? Number(discount_percent || 0) : 0,
          discount_amount: discount_amount !== undefined ? Number(discount_amount || 0) : 0,
          discount_type: discount_type || null,
          discount_reason: discount_reason || '',
        };
        localStore.saveUser(created);
        return created;
      }
    } catch (err) {
      console.warn('Supabase createUser failed, saving locally:', err);
    }
  }

  // Local creation
  const created = localStore.saveUser({
    first_name: resolvedFirst,
    last_name: resolvedLast,
    full_name: `${resolvedFirst || ''} ${resolvedLast || ''}`.trim() || resolvedUsername,
    username: resolvedUsername,
    email,
    phone: finalPhone,
    father_phone: normalizedFather,
    mother_phone: normalizedMother,
    password: password || 'Educo#2026!',
    role,
    is_active: isActive,
    course_id: courseId || null,
    subject: subject || '',
    monthly_salary: monthly_salary || 0,
    group_id: group_id || (Array.isArray(group_ids) && group_ids[0]) || null,
    group_ids: Array.isArray(group_ids) && group_ids.length > 0 ? group_ids : (group_id ? [group_id] : []),
    custom_price: custom_price !== undefined ? custom_price : null,
    discount_percent: discount_percent !== undefined ? Number(discount_percent || 0) : 0,
    discount_amount: discount_amount !== undefined ? Number(discount_amount || 0) : 0,
    discount_type: discount_type || null,
    discount_reason: discount_reason || '',
    branch_ids: newUserBranchIds,
  });
  return created;
}

/**
 * Helper to quickly create a student with parent contacts (Father, Mother, or both)
 * Can be called by Owner, Admin, or Teacher
 */
export async function createStudent({
  firstName,
  lastName,
  fatherPhone = '',
  motherPhone = '',
  phone = '',
  password = '',
  groupId = null,
  isActive = true,
}) {
  if (!firstName?.trim() || !lastName?.trim()) {
    throw new Error('Talabaning ismi va familiyasi kiritilishi shart');
  }

  const cleanFather = cleanUzPhone(fatherPhone);
  const cleanMother = cleanUzPhone(motherPhone);
  const cleanPhone = cleanUzPhone(phone);

  if (!cleanFather && !cleanMother && !cleanPhone) {
    throw new Error('Otasining yoki onasining telefon raqamini kiritish shart');
  }

  const cleanFirst = firstName.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
  const cleanLast = lastName.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
  const base = cleanLast ? `${cleanFirst}_${cleanLast}` : cleanFirst;
  const rand = Math.floor(1000 + Math.random() * 9000);
  const username = `st_${base || 'talaba'}_${rand}`;

  const student = await createUser({
    firstName: firstName.trim(),
    lastName: lastName.trim(),
    username,
    phone: cleanPhone || cleanFather || cleanMother,
    fatherPhone: cleanFather,
    motherPhone: cleanMother,
    role: 'student',
    password: password?.trim() || 'Talaba#2026!',
    isActive,
  });

  if (groupId) {
    await enrollStudent(groupId, student.id);
  }

  return student;
}

/**
 * Update user details
 */
export async function updateUser(id, { firstName, lastName, fullName, full_name, username, phone, fatherPhone, motherPhone, role, isActive, password, courseId, subject, status, custom_price, discount_percent, discount_amount, discount_type, discount_reason, group_id, group_ids }) {
  let resolvedFirst = firstName;
  let resolvedLast = lastName;
  const rawFullName = fullName || full_name;
  if (!resolvedFirst && rawFullName) {
    const parts = rawFullName.trim().split(/\s+/);
    resolvedFirst = parts[0] || '';
    resolvedLast = parts.slice(1).join(' ') || '';
  }

  const normalizedPhone = phone !== undefined ? cleanUzPhone(phone) : undefined;
  const normalizedFather = fatherPhone !== undefined ? cleanUzPhone(fatherPhone) : undefined;
  const normalizedMother = motherPhone !== undefined ? cleanUzPhone(motherPhone) : undefined;

  if (normalizedPhone) {
    const allUsers = localStore.getUsers();
    const phoneConflict = allUsers.find((u) => {
      if (u.id === id || localStore.normalizeUserId(u.id) === localStore.normalizeUserId(id)) return false;
      const uPhone = cleanUzPhone(u.phone);
      return uPhone && uPhone === normalizedPhone;
    });
    if (phoneConflict) {
      throw new Error(
        `Bu telefon raqam (+${normalizedPhone}) bilan allaqachon boshqa foydalanuvchi (${phoneConflict.full_name || phoneConflict.fullName || phoneConflict.username}) ro‘yxatdan o‘tgan! Har bir foydalanuvchi o‘zining unikal raqamiga ega bo‘lishi shart.`
      );
    }
  }

  if (!isPlaceholder) {
    try {
      const profileUpdate = {
        first_name: resolvedFirst,
        last_name: resolvedLast,
        phone: normalizedPhone,
        updated_at: new Date().toISOString(),
      };

      if (normalizedFather !== undefined) profileUpdate.father_phone = normalizedFather;
      if (normalizedMother !== undefined) profileUpdate.mother_phone = normalizedMother;
      if (username) profileUpdate.username = username;
      if (typeof isActive === 'boolean') profileUpdate.is_active = isActive;
      if (courseId !== undefined) profileUpdate.course_id = courseId;
      if (subject !== undefined) profileUpdate.subject = subject;

      await supabase.from('profiles').update(profileUpdate).eq('id', id);
      if (role) {
        await supabase.from('user_roles').upsert({ user_id: id, role }, { onConflict: 'user_id,role' });
      }
    } catch (err) {
      console.warn('Supabase updateUser failed, updating locally:', err);
    }
  }

  const localUser = localStore.getUsers().find((u) => u.id === id) || {};
  const newFirst = resolvedFirst !== undefined ? resolvedFirst : localUser.first_name;
  const newLast = resolvedLast !== undefined ? resolvedLast : localUser.last_name;
  const computedFullName = `${newFirst || ''} ${newLast || ''}`.trim() || localUser.full_name || localUser.username;

  const resolvedGroupIds = Array.isArray(group_ids)
    ? group_ids
    : (group_id !== undefined ? (group_id ? [group_id] : []) : (localUser.group_ids || []));
  const resolvedGroupId = group_id !== undefined
    ? (group_id || null)
    : (resolvedGroupIds.length > 0 ? resolvedGroupIds[0] : (localUser.group_id || null));

  const updated = localStore.saveUser({
    ...localUser,
    id,
    first_name: newFirst,
    last_name: newLast,
    full_name: computedFullName,
    username: username !== undefined ? username : localUser.username,
    phone: normalizedPhone !== undefined ? normalizedPhone : localUser.phone,
    father_phone: normalizedFather !== undefined ? normalizedFather : localUser.father_phone,
    mother_phone: normalizedMother !== undefined ? normalizedMother : localUser.mother_phone,
    password: password?.trim() || localUser.password,
    role: role || localUser.role,
    is_active: isActive !== undefined ? isActive : localUser.is_active,
    course_id: courseId !== undefined ? courseId : localUser.course_id,
    subject: subject !== undefined ? subject : localUser.subject,
    group_id: resolvedGroupId,
    group_ids: resolvedGroupIds,
    custom_price: custom_price !== undefined ? custom_price : localUser.custom_price,
    discount_percent: discount_percent !== undefined ? Number(discount_percent || 0) : localUser.discount_percent,
    discount_amount: discount_amount !== undefined ? Number(discount_amount || 0) : localUser.discount_amount,
    discount_type: discount_type !== undefined ? discount_type : localUser.discount_type,
    discount_reason: discount_reason !== undefined ? discount_reason : localUser.discount_reason,
  });
  return updated;
}

/**
 * Directly update a user's password (by Owner, Admin, or self)
 */
export async function adminSetUserPassword(userId, newPassword) {
  if (!newPassword || String(newPassword).trim().length < 6) {
    throw new Error('Parol kamida 6 ta belgidan iborat bo‘lishi kerak');
  }
  const updated = localStore.updateUserPassword(userId, String(newPassword).trim());
  return updated;
}

/**
 * Toggle user active/suspended status
 */
export async function toggleUserStatus(id, isActive) {
  return updateUser(id, { isActive });
}

/**
 * Delete user
 */
export async function deleteUser(id) {
  const result = localStore.deleteUser(id);
  if (result === false) {
    throw new Error('Root owner account cannot be deleted');
  }
  return { success: true };
}

/**
 * Request password reset
 */
export async function resetUserPassword(email) {
  return { success: true, message: 'Password reset link sent' };
}

/**
 * Get all teachers helper
 */
export async function getTeachers(options = {}) {
  const res = await getUsers({ role: 'teacher', limit: 100, ...options });
  return res.users || [];
}

/**
 * Get all students helper
 */
export async function getStudents(options = {}) {
  const res = await getUsers({ role: 'student', limit: 100000, ...options });
  return res.users || [];
}

/**
 * Export users to full professional Excel workbook with dashboard & formulas.
 * The XLSX writer is loaded on demand so it stays out of the main bundle.
 */
export async function exportUsersToExcel(users) {
  const { exportUsersMasterExcel } = await import('@/utils/excelExport');
  return exportUsersMasterExcel(users);
}

/**
 * Export users to CSV string
 */
export function exportUsersToCSV(users) {
  const headers = ['ID', 'Username', 'First Name', 'Last Name', 'Role', 'Status', 'Phone', 'Created At'];
  const rows = users.map((u) => [
    u.id,
    u.username,
    u.first_name || '',
    u.last_name || '',
    u.role || '',
    u.is_active ? 'Active' : 'Inactive',
    u.phone || '',
    u.created_at || '',
  ]);

  const csvContent = [
    headers.join(','),
    ...rows.map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(',')),
  ].join('\n');

  return csvContent;
}
