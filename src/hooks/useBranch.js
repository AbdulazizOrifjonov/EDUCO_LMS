import { useCallback, useEffect, useMemo, useState } from 'react';
import useAuth from '@/hooks/useAuth';
import {
  ALL_BRANCHES,
  accessibleBranches,
  getActiveBranchId,
  getBranchById,
  isOwnerUser,
  setActiveBranchId,
  setBranchSessionUser,
} from '@/lib/branches';

/**
 * The branch the signed-in user works in, the branches they may switch to, and a switcher.
 * Lists refresh by themselves: switching fires the `educo-data-sync` event pages already follow.
 */
export default function useBranch() {
  const { profile } = useAuth();
  // Keep services in step during render, before child pages run their data effects.
  if (profile?.id) setBranchSessionUser(profile);

  const [version, setVersion] = useState(0);
  useEffect(() => {
    const bump = () => setVersion((v) => v + 1);
    window.addEventListener('educo-branch-change', bump);
    window.addEventListener('educo-data-sync', bump);
    return () => {
      window.removeEventListener('educo-branch-change', bump);
      window.removeEventListener('educo-data-sync', bump);
    };
  }, []);

  const branches = useMemo(() => accessibleBranches(profile), [profile, version]);
  const activeBranchId = useMemo(() => getActiveBranchId(profile), [profile, version]);
  const isAll = activeBranchId === ALL_BRANCHES;
  const activeBranch = isAll ? null : branches.find((b) => b.id === activeBranchId) || getBranchById(activeBranchId);

  const switchBranch = useCallback((branchId) => setActiveBranchId(branchId, profile), [profile]);

  return {
    branches,
    activeBranchId,
    activeBranch,
    isAll,
    canSeeAll: isOwnerUser(profile),
    canSwitch: isOwnerUser(profile) || branches.length > 1,
    switchBranch,
  };
}
