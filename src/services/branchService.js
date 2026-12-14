import { localStore } from '@/lib/localStore';
import { useAuthStore } from '@/hooks/useAuth';
import { cleanUzPhone } from '@/utils/phoneFormat';
import {
  MAIN_BRANCH_ID,
  getBranches,
  getBranchById,
  saveBranches,
  groupBranchId,
  userBranchIds,
  isUserInBranch,
  isOwnerUser,
  setUserBranchIds,
} from '@/lib/branches';

export class BranchError extends Error {
  constructor(message, code) {
    super(message);
    this.name = 'BranchError';
    this.code = code;
  }
}

const roleOf = (user) => String(user?.role || '').toLowerCase();
const nowIso = () => new Date().toISOString();

function currentActor() {
  try {
    return useAuthStore.getState().profile || null;
  } catch {
    return null;
  }
}

function emitSync() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('educo-data-sync', { detail: { key: 'educo_db_branches' } }));
  }
}

/** Only the owner creates, renames, archives branches and appoints their admins. */
function assertOwner() {
  const actor = currentActor();
  if (actor && !isOwnerUser(actor)) {
    throw new BranchError('Filiallarni faqat rahbar (owner) boshqara oladi.', 'forbidden');
  }
}

/** The owner, or an admin of that branch, may add people to it and remove them. */
function assertCanManageMembers(branchId) {
  const actor = currentActor();
  if (!actor || isOwnerUser(actor)) return;
  if (roleOf(actor) === 'admin' && isUserInBranch(actor, branchId)) return;
  throw new BranchError("Bu filial a'zolarini o'zgartirishga ruxsatingiz yo'q.", 'forbidden');
}

const activeMembershipsOf = (studentId) =>
  (localStore.getMemberships ? localStore.getMemberships() : []).filter(
    (m) => String(m.student_id) === String(studentId) && m.is_active !== false && m.status !== 'inactive'
  );

/** People and groups of one branch, for the branch page. */
export function getBranchMembers(branchId) {
  const users = localStore.getUsers();
  const groups = localStore.getGroups().filter((g) => groupBranchId(g) === branchId);
  const inBranch = users.filter((u) => !isOwnerUser(u) && isUserInBranch(u, branchId));
  return {
    admins: inBranch.filter((u) => roleOf(u) === 'admin'),
    teachers: inBranch.filter((u) => roleOf(u) === 'teacher' || roleOf(u) === 'mentor'),
    students: inBranch.filter((u) => roleOf(u) === 'student'),
    groups,
  };
}

/** Branch list with head counts, for the branches page. */
export function getBranchesWithStats({ includeArchived = true } = {}) {
  return getBranches({ includeArchived }).map((b) => {
    const m = getBranchMembers(b.id);
    return {
      ...b,
      stats: {
        admins: m.admins.length,
        teachers: m.teachers.length,
        students: m.students.length,
        groups: m.groups.filter((g) => g.status !== 'archived').length,
      },
      adminUsers: m.admins,
    };
  });
}

function validateName(name, exceptId = null) {
  const clean = String(name || '').trim();
  if (clean.length < 2) throw new BranchError('Filial nomini kiriting.', 'invalid_name');
  const taken = getBranches({ includeArchived: true }).some(
    (b) => b.id !== exceptId && String(b.name || '').trim().toLowerCase() === clean.toLowerCase()
  );
  if (taken) throw new BranchError('Bu nomdagi filial allaqachon bor.', 'duplicate_name');
  return clean;
}

/** Makes the chosen admins members of the branch (they keep their other branches). */
function attachAdmins(branchId, adminIds = []) {
  const users = localStore.getUsers();
  adminIds.forEach((id) => {
    const u = users.find((x) => x.id === id);
    if (u && roleOf(u) === 'admin' && !userBranchIds(u).includes(branchId)) {
      setUserBranchIds(u, [...userBranchIds(u), branchId]);
    }
  });
}

export async function createBranch({ name, address = '', phone = '', adminIds = [] }) {
  assertOwner();
  const cleanName = validateName(name);
  const branch = {
    id: `br-${Date.now()}`,
    name: cleanName,
    address: String(address || '').trim(),
    phone: cleanUzPhone(phone),
    is_main: false,
    status: 'active',
    admin_ids: [...new Set(adminIds.filter(Boolean))],
    created_at: nowIso(),
    updated_at: nowIso(),
  };
  saveBranches([...getBranches({ includeArchived: true }), branch]);
  attachAdmins(branch.id, branch.admin_ids);
  emitSync();
  return branch;
}

export async function updateBranch(id, { name, address, phone, adminIds } = {}) {
  assertOwner();
  const list = getBranches({ includeArchived: true });
  const idx = list.findIndex((b) => b.id === id);
  if (idx < 0) throw new BranchError('Filial topilmadi.', 'not_found');
  const next = {
    ...list[idx],
    ...(name !== undefined ? { name: validateName(name, id) } : {}),
    ...(address !== undefined ? { address: String(address || '').trim() } : {}),
    ...(phone !== undefined ? { phone: cleanUzPhone(phone) } : {}),
    ...(Array.isArray(adminIds) ? { admin_ids: [...new Set(adminIds.filter(Boolean))] } : {}),
    updated_at: nowIso(),
  };
  list[idx] = next;
  saveBranches(list);
  if (Array.isArray(adminIds)) attachAdmins(id, next.admin_ids);
  emitSync();
  return next;
}

/** Archiving hides a branch; it is refused while the branch still has running groups. */
export async function setBranchArchived(id, archived = true) {
  assertOwner();
  if (id === MAIN_BRANCH_ID && archived) throw new BranchError('Asosiy filialni arxivlab bo‘lmaydi.', 'main_branch');
  const list = getBranches({ includeArchived: true });
  const idx = list.findIndex((b) => b.id === id);
  if (idx < 0) throw new BranchError('Filial topilmadi.', 'not_found');
  if (archived) {
    const running = localStore.getGroups().filter((g) => groupBranchId(g) === id && g.status !== 'archived');
    if (running.length) {
      throw new BranchError(
        `Filialda ${running.length} ta faol guruh bor. Avval ularni arxivlang yoki boshqa filialga o‘tkazing.`,
        'has_groups'
      );
    }
  }
  list[idx] = { ...list[idx], status: archived ? 'archived' : 'active', updated_at: nowIso() };
  saveBranches(list);
  emitSync();
  return list[idx];
}

/** Adds existing people (teachers, students, admins) to a branch without creating new accounts. */
export async function addUsersToBranch(branchId, userIds = []) {
  if (!getBranchById(branchId)) throw new BranchError('Filial topilmadi.', 'not_found');
  assertCanManageMembers(branchId);
  const users = localStore.getUsers();
  let added = 0;
  userIds.forEach((id) => {
    const u = users.find((x) => x.id === id);
    if (!u || isOwnerUser(u)) return;
    const current = userBranchIds(u);
    if (current.includes(branchId)) return;
    setUserBranchIds(u, [...current, branchId]);
    added += 1;
  });
  emitSync();
  return { added };
}

/**
 * Takes a person out of a branch. Refused while they still teach or study in a group there,
 * so nobody's lessons, attendance or payments are left orphaned, and when it is their only branch.
 */
export async function removeUserFromBranch(branchId, userId) {
  assertCanManageMembers(branchId);
  const user = localStore.getUsers().find((u) => u.id === userId);
  if (!user) throw new BranchError('Foydalanuvchi topilmadi.', 'not_found');
  const current = userBranchIds(user);
  if (!current.includes(branchId)) return user;
  if (current.length === 1) {
    throw new BranchError('Bu uning yagona filiali. Avval boshqa filialga qo‘shing.', 'last_branch');
  }
  const branchGroups = localStore.getGroups().filter((g) => groupBranchId(g) === branchId && g.status !== 'archived');
  const role = roleOf(user);
  if ((role === 'teacher' || role === 'mentor') && branchGroups.some((g) => (g.teacher_id || g.teacherId) === userId)) {
    throw new BranchError('Ustozning bu filialda guruhlari bor. Avval guruhlarni boshqa ustozga bering.', 'has_groups');
  }
  if (role === 'student') {
    const groupIds = new Set(branchGroups.map((g) => g.id));
    if (activeMembershipsOf(userId).some((m) => groupIds.has(m.group_id))) {
      throw new BranchError('O‘quvchi bu filialdagi guruhda o‘qiydi. Avval guruhdan chiqaring.', 'has_groups');
    }
  }
  const branch = getBranchById(branchId);
  if (role === 'admin' && (branch?.admin_ids || []).includes(userId)) {
    const list = getBranches({ includeArchived: true }).map((b) =>
      b.id === branchId ? { ...b, admin_ids: (b.admin_ids || []).filter((id) => id !== userId), updated_at: nowIso() } : b
    );
    saveBranches(list);
  }
  const saved = setUserBranchIds(user, current.filter((id) => id !== branchId));
  emitSync();
  return saved;
}
