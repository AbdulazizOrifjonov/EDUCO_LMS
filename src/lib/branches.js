/**
 * Branches (filiallar).
 *
 * Data model
 * - `educo_db_branches`: [{ id, name, address, phone, is_main, status, admin_ids, created_at, updated_at }]
 * - group.branch_id: the branch a group runs in.
 * - user.branch_ids: the branches a person works or studies in. A teacher can teach in several.
 *
 * Everything saved before branches existed has no branch fields; it belongs to the main
 * branch (`br-main`), so no migration of old records is needed.
 *
 * The owner may work in one branch or in "all branches" (the combined view). Everyone else
 * works in one of the branches they belong to at a time. The choice is kept per user on this
 * device and lists (users, groups, timetable, dashboards) are filtered by it.
 */
import { localStore, STORAGE_KEYS } from './localStore';
import { MAIN_BRANCH_ID, ALL_BRANCHES } from './constants';

export { MAIN_BRANCH_ID, ALL_BRANCHES };

const ACTIVE_KEY = 'educo_active_branch';
const LEGACY_TIMESTAMP = '2024-01-01T00:00:00.000Z';

const roleOf = (user) => String(user?.role || '').toLowerCase();
export const isOwnerUser = (user) => roleOf(user) === 'owner';

/** Every branch; the main branch is always present, even before it is first saved. */
export function getBranches({ includeArchived = false } = {}) {
  const raw = localStore.getItem(STORAGE_KEYS.BRANCHES, []);
  const list = Array.isArray(raw) ? raw.filter((b) => b && b.id) : [];
  if (!list.some((b) => b.id === MAIN_BRANCH_ID)) {
    list.unshift({
      id: MAIN_BRANCH_ID,
      name: 'Asosiy filial',
      address: '',
      phone: '',
      is_main: true,
      status: 'active',
      admin_ids: [],
      created_at: LEGACY_TIMESTAMP,
      updated_at: LEGACY_TIMESTAMP,
    });
  }
  const sorted = [...list].sort(
    (a, b) =>
      Number(b.id === MAIN_BRANCH_ID) - Number(a.id === MAIN_BRANCH_ID) ||
      String(a.created_at || '').localeCompare(String(b.created_at || ''))
  );
  return includeArchived ? sorted : sorted.filter((b) => b.status !== 'archived');
}

export function getBranchById(id) {
  return getBranches({ includeArchived: true }).find((b) => b.id === id) || null;
}

export function saveBranches(list) {
  localStore.setItem(STORAGE_KEYS.BRANCHES, list);
}

export const groupBranchId = (group) => group?.branch_id || MAIN_BRANCH_ID;

/** The branches a person belongs to; people saved before branches existed are in the main one. */
export function userBranchIds(user) {
  if (!user) return [];
  const ids = Array.isArray(user.branch_ids) ? user.branch_ids.filter(Boolean) : [];
  return ids.length ? [...new Set(ids)] : [MAIN_BRANCH_ID];
}

/** Latest stored copy of a user, so branch changes made by others apply without signing in again. */
function freshUser(user) {
  if (!user?.id) return user;
  const users = localStore.getItem(STORAGE_KEYS.USERS, []);
  return (Array.isArray(users) && users.find((u) => u.id === user.id)) || user;
}

/** Whether a person belongs to a branch. The owner belongs to every branch. */
export function isUserInBranch(user, branchId) {
  if (!user) return false;
  if (!branchId || branchId === ALL_BRANCHES || isOwnerUser(user)) return true;
  if (userBranchIds(user).includes(branchId)) return true;
  return roleOf(user) === 'admin' && (getBranchById(branchId)?.admin_ids || []).includes(user.id);
}

/** Branches the user may work in: the owner sees all, everyone else only their own. */
export function accessibleBranches(user) {
  if (!user) return [];
  const branches = getBranches();
  if (isOwnerUser(user)) return branches;
  const me = freshUser(user);
  return branches.filter((b) => isUserInBranch(me, b.id));
}

export function canAccessBranch(user, branchId) {
  if (!user) return false;
  if (isOwnerUser(user)) return true;
  return accessibleBranches(user).some((b) => b.id === branchId);
}

/* ------------------------------------------------------------------------------------------ */
/* Active branch                                                                              */
/* ------------------------------------------------------------------------------------------ */

let sessionUser = null;

/** Called by the app shell when the signed-in profile changes. */
export function setBranchSessionUser(user) {
  sessionUser = user && user.id ? user : null;
}

export function getBranchSessionUser() {
  return sessionUser;
}

function readStoredChoice(userId) {
  try {
    const raw = JSON.parse(window.localStorage.getItem(ACTIVE_KEY) || 'null');
    return raw && raw.userId === userId ? raw.branchId : null;
  } catch {
    return null;
  }
}

/**
 * The branch the signed-in user is working in, or ALL_BRANCHES for the owner's combined view.
 * Without a signed-in user (tests, scripts) nothing is filtered.
 */
export function getActiveBranchId(user = sessionUser) {
  if (!user || typeof window === 'undefined') return ALL_BRANCHES;
  const allowed = accessibleBranches(user);
  const stored = readStoredChoice(user.id);
  if (isOwnerUser(user)) {
    return stored && stored !== ALL_BRANCHES && allowed.some((b) => b.id === stored) ? stored : ALL_BRANCHES;
  }
  if (stored && allowed.some((b) => b.id === stored)) return stored;
  return allowed[0]?.id || MAIN_BRANCH_ID;
}

export function setActiveBranchId(branchId, user = sessionUser) {
  if (typeof window === 'undefined' || !user) return;
  try {
    window.localStorage.setItem(ACTIVE_KEY, JSON.stringify({ userId: user.id, branchId }));
  } catch {
    /* storage unavailable: the choice lasts until reload */
  }
  window.dispatchEvent(new CustomEvent('educo-branch-change', { detail: { branchId } }));
  // Pages already refresh their lists on this event.
  window.dispatchEvent(new CustomEvent('educo-data-sync', { detail: { branchChange: branchId } }));
}

/** Branch that new groups and people are created in: the active one, or main in the combined view. */
export function branchForNewRecords(user = sessionUser) {
  const id = getActiveBranchId(user);
  return id === ALL_BRANCHES ? MAIN_BRANCH_ID : id;
}

/* ------------------------------------------------------------------------------------------ */
/* Filtering lists by the active branch                                                       */
/* ------------------------------------------------------------------------------------------ */

export function scopeGroups(groups = [], branchId = getActiveBranchId()) {
  if (branchId === ALL_BRANCHES) return groups;
  return groups.filter((g) => groupBranchId(g) === branchId);
}

export function scopeUsers(users = [], branchId = getActiveBranchId()) {
  if (branchId === ALL_BRANCHES) return users;
  return users.filter((u) => isUserInBranch(u, branchId));
}

/** Timetable rows of groups in the branch (rows from getSchedules carry the group's branch). */
export function scopeSchedules(rows = [], branchId = getActiveBranchId()) {
  if (branchId === ALL_BRANCHES) return rows;
  const groups = localStore.getGroups ? localStore.getGroups() : [];
  const branchGroupIds = new Set(scopeGroups(groups, branchId).map((g) => g.id));
  return rows.filter((s) => {
    if (s.branch_id || s.groups?.branch_id) {
      return (s.branch_id || s.groups?.branch_id) === branchId;
    }
    if (s.group_id) return branchGroupIds.has(s.group_id);
    return MAIN_BRANCH_ID === branchId;
  });
}

/**
 * Resolves branch-scoping sets for the active branch so services can filter
 * group-bound and student-bound records uniformly.
 */
export function branchScopeSets(branchId = getActiveBranchId()) {
  if (branchId === ALL_BRANCHES) {
    return { isAll: true, branchId, groupIds: null, userIds: null, studentIds: null };
  }
  const groups = scopeGroups(localStore.getGroups ? localStore.getGroups() : [], branchId);
  const users = scopeUsers(localStore.getUsers ? localStore.getUsers() : [], branchId);
  const norm = (id) => (localStore.normalizeUserId ? localStore.normalizeUserId(id) : String(id));
  return {
    isAll: false,
    branchId,
    groups,
    users,
    groupIds: new Set(groups.map((g) => g.id)),
    userIds: new Set(users.map((u) => norm(u.id))),
    studentIds: new Set(users.filter((u) => u.role === 'student').map((u) => norm(u.id))),
  };
}

/** Filters tuition payments so another branch's payments never leak into a branch view. */
export function scopePayments(payments = [], branchId = getActiveBranchId()) {
  if (branchId === ALL_BRANCHES) return payments;
  const { groupIds, studentIds } = branchScopeSets(branchId);
  const norm = (id) => (localStore.normalizeUserId ? localStore.normalizeUserId(id) : String(id));
  return payments.filter((p) => {
    if (p.branch_id) return p.branch_id === branchId;
    if (p.group_id) return groupIds.has(p.group_id);
    return branchId === MAIN_BRANCH_ID && studentIds.has(norm(p.student_id));
  });
}

/* ------------------------------------------------------------------------------------------ */
/* Membership changes                                                                         */
/* ------------------------------------------------------------------------------------------ */

/**
 * Adds a branch to a person's branches if missing (e.g. a student joins a group in another
 * branch, or a teacher is given a group there). Returns the saved user, or null.
 */
export function ensureUserInBranch(userId, branchId) {
  if (!userId || !branchId || branchId === ALL_BRANCHES) return null;
  const users = localStore.getUsers ? localStore.getUsers() : [];
  const user = users.find((u) => u.id === userId);
  if (!user || isOwnerUser(user)) return user || null;
  const current = userBranchIds(user);
  if (current.includes(branchId)) return user;
  return setUserBranchIds(user, [...current, branchId]);
}

/** Saves a person's branch list without touching their password. */
export function setUserBranchIds(user, branchIds) {
  const { password, ...rest } = user;
  return localStore.saveUser({ ...rest, branch_ids: [...new Set(branchIds.filter(Boolean))] });
}
