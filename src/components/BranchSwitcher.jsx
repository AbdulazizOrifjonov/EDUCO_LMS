import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Building2, Check, ChevronsUpDown, Layers, Settings2 } from 'lucide-react';
import useBranch from '@/hooks/useBranch';
import { ALL_BRANCHES } from '@/lib/branches';
import { toast } from '@/components/ui/Toast';

/**
 * Sidebar panel showing the branch (filial) the user is working in. People who belong to more
 * than one branch — and the owner, who also has the combined "all branches" view — can switch.
 */
export default function BranchSwitcher({ compact = false, role = 'student', onNavigate = () => {} }) {
  const navigate = useNavigate();
  const { branches, activeBranchId, activeBranch, isAll, canSeeAll, canSwitch, switchBranch } = useBranch();
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => {
      if (rootRef.current && !rootRef.current.contains(e.target)) setOpen(false);
    };
    const onKey = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const label = isAll ? 'Barcha filiallar' : activeBranch?.name || 'Asosiy filial';
  const canManage = role === 'owner' || role === 'admin';

  const choose = (id, name) => {
    setOpen(false);
    if (id === activeBranchId) return;
    switchBranch(id);
    toast.success(id === ALL_BRANCHES ? 'Barcha filiallar jami ko‘rsatilmoqda' : `Filial: ${name}`);
  };

  const trigger = (
    <button
      type="button"
      onClick={() => canSwitch && setOpen((v) => !v)}
      aria-haspopup={canSwitch ? 'listbox' : undefined}
      aria-expanded={canSwitch ? open : undefined}
      title={compact ? `Filial: ${label}` : undefined}
      className={`flex w-full items-center rounded-xl border border-white/10 bg-white/[0.05] text-left transition-colors ${
        canSwitch ? 'hover:bg-white/[0.09]' : 'cursor-default'
      } ${compact ? 'h-10 justify-center' : 'gap-2.5 px-2.5 py-2'}`}
    >
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white/10 text-white">
        {isAll ? <Layers className="h-4 w-4" /> : <Building2 className="h-4 w-4" />}
      </span>
      {!compact && (
        <>
          <span className="min-w-0 flex-1">
            <span className="block text-[10px] font-semibold uppercase tracking-[0.08em] text-white/45">Filial</span>
            <span className="block truncate text-[13px] font-semibold text-white">{label}</span>
          </span>
          {canSwitch && <ChevronsUpDown className="h-4 w-4 shrink-0 text-white/50" />}
        </>
      )}
    </button>
  );

  return (
    <div ref={rootRef} className="relative">
      {trigger}

      {open && (
        <div
          role="listbox"
          aria-label="Filialni tanlash"
          className={`animate-menu absolute z-50 w-60 rounded-xl border border-white/10 bg-[#152B52] p-1.5 text-white shadow-2xl dark:bg-[#121B2E] ${
            compact ? 'left-full top-0 ml-2' : 'left-0 right-0 top-full mt-1.5 w-auto'
          }`}
        >
          {canSeeAll && (
            <>
              <button
                type="button"
                role="option"
                aria-selected={isAll}
                onClick={() => choose(ALL_BRANCHES, 'Barcha filiallar')}
                className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] transition-colors ${
                  isAll ? 'bg-white/15' : 'hover:bg-white/10'
                }`}
              >
                <Layers className="h-4 w-4 shrink-0 text-white/70" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">Barcha filiallar</span>
                  <span className="block text-[11px] text-white/50">Jami hisob</span>
                </span>
                {isAll && <Check className="h-4 w-4 shrink-0" />}
              </button>
              <div className="my-1 h-px bg-white/10" />
            </>
          )}

          <div className="max-h-64 space-y-0.5 overflow-y-auto">
            {branches.map((b) => {
              const selected = b.id === activeBranchId;
              return (
                <button
                  key={b.id}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  onClick={() => choose(b.id, b.name)}
                  className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] transition-colors ${
                    selected ? 'bg-white/15' : 'hover:bg-white/10'
                  }`}
                >
                  <Building2 className="h-4 w-4 shrink-0 text-white/70" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{b.name}</span>
                    {b.address && <span className="block truncate text-[11px] text-white/50">{b.address}</span>}
                  </span>
                  {selected && <Check className="h-4 w-4 shrink-0" />}
                </button>
              );
            })}
          </div>

          {canManage && (
            <>
              <div className="my-1 h-px bg-white/10" />
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onNavigate();
                  navigate(`/${role}/branches`);
                }}
                className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] text-white/80 transition-colors hover:bg-white/10 hover:text-white"
              >
                <Settings2 className="h-4 w-4 shrink-0" />
                Filiallarni boshqarish
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
