import { localStore } from '@/lib/localStore';
import { ALL_BRANCHES, MAIN_BRANCH_ID, branchForNewRecords, getActiveBranchId, scopeGroups } from '@/lib/branches';

/**
 * Service for managing Student Call / Follow-up Reminders
 */

function filterRemindersByBranch(list = [], branchId = getActiveBranchId()) {
  if (branchId === ALL_BRANCHES) return list;
  const branchGroupIds = new Set(scopeGroups(localStore.getGroups ? localStore.getGroups() : [], branchId).map((g) => g.id));
  return list.filter((r) => {
    if (r.branch_id) return r.branch_id === branchId;
    if (r.group_id) return branchGroupIds.has(r.group_id);
    return branchId === MAIN_BRANCH_ID;
  });
}

export async function getStudentReminders() {
  return filterRemindersByBranch(localStore.getStudentReminders());
}

export async function getDueReminders() {
  const list = filterRemindersByBranch(localStore.getStudentReminders());
  const todayStr = new Date().toISOString().split('T')[0];

  return list.filter((r) => {
    if (r.status !== 'pending') return false;
    // due if due_date <= todayStr
    return r.due_date <= todayStr;
  });
}

export async function createStudentReminder(reminderData) {
  const saved = localStore.saveStudentReminder({
    ...reminderData,
    branch_id: reminderData?.branch_id || branchForNewRecords(),
  });
  return saved;
}

export async function completeStudentReminder(id, note = '') {
  const updated = localStore.completeStudentReminder(id, note);
  return updated;
}

export async function postponeStudentReminder(id, days = 1) {
  const updated = localStore.postponeStudentReminder(id, days);
  return updated;
}

export async function deleteStudentReminder(id) {
  const deleted = localStore.deleteStudentReminder(id);
  return deleted;
}
