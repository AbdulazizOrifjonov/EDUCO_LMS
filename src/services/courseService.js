import { supabase } from '@/lib/supabase';
import { localStore } from '@/lib/localStore';
import { useAuthStore } from '@/hooks/useAuth';
import { isTeacherUser, teacherCourseIds } from '@/lib/teacherSubjects';
import { ALL_BRANCHES, getActiveBranchId, scopeGroups, scopeUsers } from '@/lib/branches';
import { updateGroup } from '@/services/groupService';

function currentActor() {
  try {
    return useAuthStore.getState().profile || null;
  } catch {
    return null;
  }
}

const isPlaceholder = !import.meta.env.VITE_SUPABASE_URL || import.meta.env.VITE_SUPABASE_URL.includes('placeholder');

/**
 * Get all courses with groups count and filters
 */
export async function getCourses({
  search = '',
  status = 'all',
  page = 1,
  limit = 20,
  branchId = getActiveBranchId(),
} = {}) {
  if (!isPlaceholder) {
    try {
      let query = supabase
        .from('courses')
        .select(`
          id,
          name,
          code,
          description,
          monthly_fee,
          color,
          is_active,
          created_at,
          updated_at,
          groups (
            id,
            name,
            status
          )
        `, { count: 'exact' });

      if (status === 'active') {
        query = query.eq('is_active', true);
      } else if (status === 'archived' || status === 'inactive') {
        query = query.eq('is_active', false);
      }

      if (search && search.trim()) {
        const term = `%${search.trim()}%`;
        query = query.or(`name.ilike.${term},code.ilike.${term},description.ilike.${term}`);
      }

      const from = (page - 1) * limit;
      const to = from + limit - 1;

      query = query.order('created_at', { ascending: false }).range(from, to);

      const { data, count, error } = await query;
      if (!error && data) {
        const courses = data.map((c) => ({
          ...c,
          groupsCount: c.groups?.length || 0,
          activeGroupsCount: c.groups?.filter((g) => g.status === 'active').length || 0,
        }));

        return {
          courses,
          totalCount: count || courses.length,
          page,
          limit,
          totalPages: Math.ceil((count || courses.length) / limit) || 1,
        };
      }
    } catch (err) {
      console.warn('Supabase fetch failed, falling back to local storage:', err);
    }
  }

  const scopedGroups = scopeGroups(localStore.getGroups ? localStore.getGroups() : [], branchId);
  const scopedTeachers = scopeUsers(localStore.getUsers ? localStore.getUsers() : [], branchId).filter(
    (u) => u.role === 'teacher' || u.role === 'mentor'
  );
  const scopedTeacherIds = new Set(scopedTeachers.map((u) => u.id));
  const scopedTeacherNames = new Set(
    scopedTeachers.map((u) => String(u.fullName || `${u.first_name || ''} ${u.last_name || ''}`).trim().toLowerCase()).filter(Boolean)
  );

  // Local fallback
  let list = localStore.getCourses().map((c) => {
    const courseGroups = scopedGroups.filter((g) => {
      const matchesCourse =
        g.course_id === c.id ||
        g.courseId === c.id ||
        (g.course_name && c.name && g.course_name.toLowerCase() === c.name.toLowerCase()) ||
        (g.name && c.name && g.name.toLowerCase().startsWith(c.name.toLowerCase())) ||
        (g.direction && c.name && g.direction.toLowerCase() === c.name.toLowerCase());
      const isActive = g.status === 'active' || g.is_active === true || (!g.status && g.status !== 'archived');
      return matchesCourse && isActive;
    });

    const teachers =
      branchId === ALL_BRANCHES
        ? c.teachers || []
        : (c.teachers || []).filter((t) => {
            const tId = t?.id;
            const tName = String(t?.name || t?.fullName || '').trim().toLowerCase();
            return (tId && scopedTeacherIds.has(tId)) || (tName && scopedTeacherNames.has(tName)) || courseGroups.some((g) => g.teacher_id === tId);
          });

    return {
      ...c,
      groups: courseGroups,
      groupsCount: courseGroups.length,
      activeGroupsCount: courseGroups.length,
      teachers,
    };
  });
  if (status === 'active') {
    list = list.filter((c) => c.is_active);
  } else if (status === 'archived' || status === 'inactive') {
    list = list.filter((c) => !c.is_active);
  }

  if (search && search.trim()) {
    const q = search.trim().toLowerCase();
    list = list.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.code.toLowerCase().includes(q) ||
        (c.description && c.description.toLowerCase().includes(q))
    );
  }

  const from = (page - 1) * limit;
  const paginated = list.slice(from, from + limit);

  return {
    courses: paginated,
    totalCount: list.length,
    page,
    limit,
    totalPages: Math.ceil(list.length / limit) || 1,
  };
}

/**
 * Get single course by ID
 */
export async function getCourseById(id) {
  if (!isPlaceholder) {
    try {
      const { data, error } = await supabase
        .from('courses')
        .select(`
          *,
          groups (
            id,
            name,
            status,
            capacity
          )
        `)
        .eq('id', id)
        .single();

      if (!error && data) {
        return {
          ...data,
          groupsCount: data.groups?.length || 0,
        };
      }
    } catch (err) {
      console.warn('Supabase getCourseById failed, falling back:', err);
    }
  }

  const allCourses = localStore.getCourses();
  let course = allCourses.find((c) => c.id === id);
  if (!course) {
    course = allCourses.find(
      (c) => c.code?.toLowerCase() === id?.toLowerCase() || c.name?.toLowerCase() === id?.toLowerCase()
    );
  }
  if (!course) throw new Error('Course not found');

  const allGroups = scopeGroups(localStore.getGroups(), getActiveBranchId());
  const matchedGroups = allGroups.filter((g) => {
    return (
      g.course_id === course.id ||
      g.courseId === course.id ||
      (g.course_name && course.name && g.course_name.toLowerCase() === course.name.toLowerCase()) ||
      (g.name && course.name && g.name.toLowerCase().startsWith(course.name.toLowerCase()))
    );
  });

  return {
    ...course,
    groups: matchedGroups,
    groupsCount: matchedGroups.length,
    activeGroupsCount: matchedGroups.filter((g) => g.status === 'active' || (!g.status && g.status !== 'archived')).length,
  };
}

/**
 * Create course
 */
export async function createCourse({
  name,
  code,
  description,
  monthlyFee = 500000,
  color = '#064e3b',
  isActive = true,
}) {
  if (!isPlaceholder) {
    try {
      const { data, error } = await supabase
        .from('courses')
        .insert({
          name,
          code: code || `CRS-${Math.floor(1000 + Math.random() * 9000)}`,
          description,
          monthly_fee: Number(monthlyFee) || 0,
          color: color || '#064e3b',
          is_active: isActive,
        })
        .select()
        .single();

      if (!error && data) {
        // Also save to localStore cache
        localStore.saveCourse(data);
        return data;
      }
    } catch (err) {
      console.warn('Supabase createCourse failed, using localStore:', err);
    }
  }

  // Local creation
  const created = localStore.saveCourse({
    name,
    code,
    description,
    monthly_fee: monthlyFee,
    color,
    is_active: isActive,
  });
  return created;
}

/**
 * Update course
 */
export async function updateCourse(id, {
  name,
  code,
  description,
  monthlyFee,
  color,
  isActive,
}) {
  const actor = currentActor();
  if (actor && String(actor.role || '').toLowerCase() === 'student') {
    throw new Error('O‘quvchi kursni o‘zgartira olmaydi.');
  }
  // A teacher may change only the price, and only of a course in their own subject.
  if (actor && isTeacherUser(actor)) {
    if ([name, code, description, color, isActive].some((v) => v !== undefined)) {
      throw new Error('Ustoz kursning faqat narxini o‘zgartira oladi.');
    }
    if (!teacherCourseIds(actor).has(id)) {
      throw new Error('Siz faqat o‘z faningiz narxini o‘zgartira olasiz.');
    }
  }

  if (!isPlaceholder) {
    try {
      const payload = {
        updated_at: new Date().toISOString(),
      };
      if (name !== undefined) payload.name = name;
      if (code !== undefined) payload.code = code;
      if (description !== undefined) payload.description = description;
      if (monthlyFee !== undefined) payload.monthly_fee = Number(monthlyFee);
      if (color !== undefined) payload.color = color;
      if (isActive !== undefined) payload.is_active = isActive;

      const { data, error } = await supabase
        .from('courses')
        .update(payload)
        .eq('id', id)
        .select()
        .single();

      if (!error && data) {
        localStore.saveCourse(data);
        return data;
      }
    } catch (err) {
      console.warn('Supabase updateCourse failed, updating locally:', err);
    }
  }

  // Only the fields given change; the rest of the stored course is kept as it is.
  const existing = localStore.getCourses().find((c) => c.id === id) || {};
  const changes = Object.fromEntries(
    Object.entries({
      name,
      code,
      description,
      monthly_fee: monthlyFee,
      price: monthlyFee,
      color,
      is_active: isActive,
    }).filter(([, v]) => v !== undefined)
  );
  return localStore.saveCourse({ ...existing, id, ...changes });
}

/**
 * Sets a course's monthly price. With `applyToGroups`, the groups the person runs in that course
 * get the new price too: a teacher's own groups, or every running group for the owner and admins.
 * Students on an agreed (custom) price keep it; percentage discounts follow the new price.
 */
export async function updateCoursePrice(courseId, monthlyFee, { applyToGroups = false } = {}) {
  const fee = Math.round(Number(monthlyFee));
  if (!Number.isFinite(fee) || fee < 0) {
    throw new Error('Narx 0 yoki undan katta son bo‘lishi kerak.');
  }
  const course = await updateCourse(courseId, { monthlyFee: fee });

  const updatedGroups = [];
  if (applyToGroups) {
    const actor = currentActor();
    const groups = localStore.getGroups().filter(
      (g) =>
        (g.course_id || g.courseId) === courseId &&
        g.status !== 'archived' &&
        (!actor || !isTeacherUser(actor) || (g.teacher_id || g.teacherId) === actor.id)
    );
    for (const g of groups) {
      if (Number(g.monthly_price) === fee) continue;
      await updateGroup(g.id, { monthly_price: fee });
      updatedGroups.push(g);
    }
  }
  return { course, updatedGroups };
}

/**
 * Archive or activate course
 */
export async function archiveCourse(id, isActive = false) {
  return updateCourse(id, { isActive });
}

/**
 * Delete course
 */
export async function deleteCourse(id) {
  if (!isPlaceholder) {
    try {
      const { error } = await supabase
        .from('courses')
        .delete()
        .eq('id', id);

      if (!error) {
        localStore.deleteCourse(id);
        return { success: true };
      }
    } catch (err) {
      console.warn('Supabase deleteCourse failed, deleting locally:', err);
    }
  }

  localStore.deleteCourse(id);
  return { success: true };
}

/**
 * Get distinct learning directions or categories
 */
export async function getLearningDirections() {
  return [
    { id: 'it', name: 'Software & IT', code: 'DEV' },
    { id: 'languages', name: 'Foreign Languages', code: 'LANG' },
    { id: 'design', name: 'Graphic & UI/UX Design', code: 'DSGN' },
    { id: 'business', name: 'Business & Management', code: 'MGMT' },
    { id: 'science', name: 'Mathematics & Science', code: 'SCI' },
  ];
}
