import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Archive,
  ArrowRight,
  Building2,
  Check,
  GraduationCap,
  Layers,
  MapPin,
  Pencil,
  Phone,
  Plus,
  RotateCcw,
  Search,
  ShieldCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import useAuth from '@/hooks/useAuth';
import useBranch from '@/hooks/useBranch';
import PageHeader from '@/components/ui/PageHeader';
import Button from '@/components/ui/Button';
import Input from '@/components/ui/Input';
import Modal from '@/components/ui/Modal';
import Avatar from '@/components/ui/Avatar';
import { toast } from '@/components/ui/Toast';
import { useTwoStepConfirm } from '@/context/ConfirmContext';
import { localStore } from '@/lib/localStore';
import { MAIN_BRANCH_ID, accessibleBranches, getBranchById, isUserInBranch, userBranchIds } from '@/lib/branches';
import {
  addUsersToBranch,
  createBranch,
  getBranchMembers,
  getBranchesWithStats,
  removeUserFromBranch,
  setBranchArchived,
  updateBranch,
} from '@/services/branchService';

const ROLE_TABS = [
  { key: 'teachers', roles: ['teacher', 'mentor'], label: 'Ustozlar', icon: GraduationCap },
  { key: 'students', roles: ['student'], label: 'O‘quvchilar', icon: Users },
  { key: 'admins', roles: ['admin'], label: 'Adminlar', icon: ShieldCheck },
];

const fullName = (u) =>
  u?.fullName || u?.full_name || `${u?.first_name || ''} ${u?.last_name || ''}`.trim() || u?.username || '';

const matches = (u, q) => {
  if (!q) return true;
  const needle = q.toLowerCase();
  const digits = q.replace(/\D/g, '');
  return (
    fullName(u).toLowerCase().includes(needle) ||
    String(u.username || '').toLowerCase().includes(needle) ||
    (digits.length >= 3 && String(u.phone || '').replace(/\D/g, '').includes(digits))
  );
};

/* ------------------------------------------------------------------------------------------ */

function StatTile({ icon: Icon, label, value }) {
  return (
    <div className="min-w-0 rounded-xl border border-gray-100 bg-gray-50/70 px-3 py-2.5 dark:border-white/[0.05] dark:bg-white/[0.02]">
      <p className="flex items-center gap-1.5 truncate text-[11px] font-medium text-gray-500 dark:text-gray-400">
        <Icon className="h-3.5 w-3.5 shrink-0" />
        <span className="truncate">{label}</span>
      </p>
      <p className="mt-0.5 text-lg font-bold tabular-nums text-gray-900 dark:text-white">{value}</p>
    </div>
  );
}

function BranchCard({ branch, isOwner, isActive, onMembers, onEdit, onToggleArchive, onOpen }) {
  const archived = branch.status === 'archived';
  const isMain = branch.id === MAIN_BRANCH_ID;
  return (
    <article
      className={`flex flex-col rounded-2xl border bg-white p-5 dark:bg-surface-dark-secondary ${
        isActive ? 'border-blue-300 ring-1 ring-blue-500/20 dark:border-blue-500/40' : 'border-gray-200/80 dark:border-white/[0.07]'
      } ${archived ? 'opacity-70' : ''}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600 dark:bg-blue-500/10 dark:text-blue-300">
            <Building2 className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <h3 className="truncate text-base font-semibold text-gray-900 dark:text-white">{branch.name}</h3>
              {isMain && (
                <span className="rounded-md bg-gray-100 px-1.5 py-0.5 text-[10px] font-semibold text-gray-600 dark:bg-white/[0.06] dark:text-gray-300">
                  Asosiy
                </span>
              )}
              {isActive && (
                <span className="rounded-md bg-blue-50 px-1.5 py-0.5 text-[10px] font-semibold text-blue-700 dark:bg-blue-500/10 dark:text-blue-300">
                  Hozir ochiq
                </span>
              )}
              {archived && (
                <span className="rounded-md bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700 dark:bg-amber-500/10 dark:text-amber-300">
                  Arxivda
                </span>
              )}
            </div>
            <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-gray-500 dark:text-gray-400">
              <span className="inline-flex min-w-0 items-center gap-1">
                <MapPin className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{branch.address || 'Manzil kiritilmagan'}</span>
              </span>
              {branch.phone && (
                <span className="inline-flex items-center gap-1 tabular-nums">
                  <Phone className="h-3.5 w-3.5 shrink-0" />
                  {branch.phone}
                </span>
              )}
            </div>
          </div>
        </div>

        {isOwner && (
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={onEdit}
              className="rounded-lg p-1.5 text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-900 dark:hover:bg-white/[0.06] dark:hover:text-white"
              title="Tahrirlash"
              aria-label={`${branch.name}: tahrirlash`}
            >
              <Pencil className="h-4 w-4" />
            </button>
            {!isMain && (
              <button
                type="button"
                onClick={onToggleArchive}
                className="rounded-lg p-1.5 text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-900 dark:hover:bg-white/[0.06] dark:hover:text-white"
                title={archived ? 'Qayta faollashtirish' : 'Arxivlash'}
                aria-label={`${branch.name}: ${archived ? 'qayta faollashtirish' : 'arxivlash'}`}
              >
                {archived ? <RotateCcw className="h-4 w-4" /> : <Archive className="h-4 w-4" />}
              </button>
            )}
          </div>
        )}
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <StatTile icon={Users} label="O‘quvchilar" value={branch.stats.students} />
        <StatTile icon={GraduationCap} label="Ustozlar" value={branch.stats.teachers} />
        <StatTile icon={Layers} label="Guruhlar" value={branch.stats.groups} />
        <StatTile icon={ShieldCheck} label="Adminlar" value={branch.stats.admins} />
      </div>

      <p className="mt-3 truncate text-xs text-gray-500 dark:text-gray-400">
        <span className="font-medium text-gray-700 dark:text-gray-300">Admin: </span>
        {branch.adminUsers.length ? branch.adminUsers.map(fullName).join(', ') : 'tayinlanmagan'}
      </p>

      <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-gray-100 pt-4 dark:border-white/[0.06]">
        <Button size="sm" variant="secondary" icon={Users} onClick={onMembers}>
          A‘zolar
        </Button>
        <Button size="sm" icon={ArrowRight} iconPosition="right" disabled={archived || isActive} onClick={onOpen}>
          {isActive ? 'Siz shu filialdasiz' : 'Filialga o‘tish'}
        </Button>
      </div>
    </article>
  );
}

/* ------------------------------------------------------------------------------------------ */

function BranchFormModal({ state, onClose }) {
  const editing = state?.mode === 'edit';
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('');
  const [adminIds, setAdminIds] = useState([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!state) return;
    setName(state.branch?.name || '');
    setAddress(state.branch?.address || '');
    setPhone(state.branch?.phone || '');
    setAdminIds(state.branch?.admin_ids || []);
  }, [state]);

  const admins = useMemo(
    () => (state ? localStore.getUsers().filter((u) => String(u.role).toLowerCase() === 'admin' && u.is_active !== false) : []),
    [state]
  );

  const toggleAdmin = (id) => setAdminIds((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]));

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (editing) {
        await updateBranch(state.branch.id, { name, address, phone, adminIds });
        toast.success('Filial ma’lumotlari saqlandi');
      } else {
        const created = await createBranch({ name, address, phone, adminIds });
        toast.success(`«${created.name}» filiali yaratildi`);
      }
      onClose(true);
    } catch (err) {
      toast.error(err.message || 'Filialni saqlab bo‘lmadi');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      isOpen={Boolean(state)}
      onClose={() => onClose(false)}
      title={editing ? 'Filialni tahrirlash' : 'Yangi filial'}
      subtitle={editing ? state?.branch?.name : 'Filial yarating va unga admin tayinlang'}
      size="md"
    >
      <form onSubmit={submit} className="space-y-4">
        <Input label="Filial nomi" required value={name} onChange={(e) => setName(e.target.value)} placeholder="Masalan: Chilonzor filiali" />
        <Input label="Manzil" value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Shahar, ko‘cha, uy" />
        <Input label="Telefon" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+998 __ ___ __ __" />

        <fieldset>
          <legend className="mb-1.5 text-[13px] font-medium text-gray-700 dark:text-gray-300">Filial admini</legend>
          {admins.length === 0 ? (
            <p className="rounded-xl border border-dashed border-gray-200 px-3 py-3 text-xs text-gray-500 dark:border-white/[0.08] dark:text-gray-400">
              Tizimda admin yo‘q. «Foydalanuvchilar» bo‘limida admin yarating, so‘ng shu yerda tanlang.
            </p>
          ) : (
            <div className="max-h-52 space-y-1 overflow-y-auto rounded-xl border border-gray-200 p-1.5 dark:border-white/[0.08]">
              {admins.map((a) => {
                const checked = adminIds.includes(a.id);
                return (
                  <label
                    key={a.id}
                    className={`flex cursor-pointer items-center gap-3 rounded-lg px-2.5 py-2 transition-colors ${
                      checked ? 'bg-blue-50 dark:bg-blue-500/10' : 'hover:bg-gray-50 dark:hover:bg-white/[0.04]'
                    }`}
                  >
                    <input
                      type="checkbox"
                      className="h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                      checked={checked}
                      onChange={() => toggleAdmin(a.id)}
                    />
                    <Avatar name={fullName(a)} src={a.avatar_url} size="sm" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-gray-900 dark:text-white">{fullName(a)}</span>
                      <span className="block truncate text-xs text-gray-500 dark:text-gray-400">
                        {userBranchIds(a)
                          .map((id) => getBranchById(id)?.name)
                          .filter(Boolean)
                          .join(', ')}
                      </span>
                    </span>
                  </label>
                );
              })}
            </div>
          )}
          <p className="mt-1.5 text-xs text-gray-500 dark:text-gray-400">
            Admin bir nechta filialni boshqarishi mumkin; u faqat o‘z filiallarini ko‘radi.
          </p>
        </fieldset>

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" onClick={() => onClose(false)}>
            Bekor qilish
          </Button>
          <Button type="submit" isLoading={saving} icon={editing ? Check : Plus}>
            {editing ? 'Saqlash' : 'Filial yaratish'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

/* ------------------------------------------------------------------------------------------ */

function BranchMembersModal({ branchId, version, canManage, onClose }) {
  const { confirmDelete } = useTwoStepConfirm();
  const [tab, setTab] = useState(ROLE_TABS[0].key);
  const [adding, setAdding] = useState(false);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState([]);
  const [busy, setBusy] = useState(false);

  const branch = branchId ? getBranchById(branchId) : null;
  const current = ROLE_TABS.find((t) => t.key === tab) || ROLE_TABS[0];

  useEffect(() => {
    setAdding(false);
    setQuery('');
    setSelected([]);
  }, [tab, branchId]);

  const members = useMemo(() => (branchId ? getBranchMembers(branchId) : null), [branchId, version]); // refresh on sync
  const list = useMemo(() => (members ? members[current.key].filter((u) => matches(u, query)) : []), [members, current, query]);

  const candidates = useMemo(() => {
    if (!branchId || !adding) return [];
    return localStore
      .getUsers()
      .filter((u) => current.roles.includes(String(u.role).toLowerCase()) && u.is_active !== false)
      .filter((u) => !isUserInBranch(u, branchId))
      .filter((u) => matches(u, query))
      .slice(0, 200);
  }, [branchId, adding, current, query, version]);

  const branchNames = (u) =>
    userBranchIds(u)
      .filter((id) => id !== branchId)
      .map((id) => getBranchById(id)?.name)
      .filter(Boolean);

  const addSelected = async () => {
    if (!selected.length) return;
    setBusy(true);
    try {
      const { added } = await addUsersToBranch(branchId, selected);
      toast.success(`${added} ta ${current.label.toLowerCase()} filialga qo‘shildi`);
      setSelected([]);
      setAdding(false);
    } catch (err) {
      toast.error(err.message || 'Qo‘shib bo‘lmadi');
    } finally {
      setBusy(false);
    }
  };

  const remove = async (u) => {
    const ok = await confirmDelete({
      title: 'Filialdan chiqarish',
      itemName: fullName(u),
      description: `${fullName(u)} «${branch?.name}» filialidan chiqariladi. Hisobi va boshqa filiallari saqlanadi.`,
      step2Description: `${fullName(u)} faqat «${branch?.name}» filialidan chiqariladi. Foydalanuvchi hisobi va boshqa filiallardagi ma’lumotlari saqlanib qoladi.`,
      confirmButtonText: 'Ha, chiqarilsin',
    });
    if (!ok) return;
    try {
      await removeUserFromBranch(branchId, u.id);
      toast.success('Filialdan chiqarildi');
    } catch (err) {
      toast.error(err.message || 'Chiqarib bo‘lmadi');
    }
  };

  return (
    <Modal isOpen={Boolean(branchId)} onClose={onClose} title={branch ? `${branch.name}: a‘zolar` : 'A‘zolar'} size="lg">
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-1 rounded-xl bg-gray-100 p-1 dark:bg-white/[0.05]" role="tablist">
          {ROLE_TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={tab === t.key}
              onClick={() => setTab(t.key)}
              className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                tab === t.key
                  ? 'bg-white text-gray-900 shadow-xs dark:bg-surface-dark-tertiary dark:text-white'
                  : 'text-gray-500 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white'
              }`}
            >
              <t.icon className="h-3.5 w-3.5" />
              {t.label}
              <span className="tabular-nums text-gray-400">{members ? members[t.key].length : 0}</span>
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="min-w-[200px] flex-1">
            <Input
              icon={Search}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={adding ? 'Qo‘shish uchun qidirish (ism yoki telefon)' : 'Filial a‘zolarini qidirish'}
              size="sm"
            />
          </div>
          {canManage &&
            (adding ? (
              <Button size="sm" variant="secondary" icon={X} onClick={() => setAdding(false)}>
                Bekor qilish
              </Button>
            ) : (
              <Button size="sm" icon={UserPlus} onClick={() => setAdding(true)}>
                Mavjudlardan qo‘shish
              </Button>
            ))}
        </div>

        {adding ? (
          <div className="space-y-3">
            <p className="text-xs text-gray-500 dark:text-gray-400">
              Tizimda bor {current.label.toLowerCase()}ni tanlang — yangi hisob yaratilmaydi. Ular boshqa filiallarida ham qoladi.
            </p>
            <ul className="max-h-80 divide-y divide-gray-100 overflow-y-auto rounded-xl border border-gray-200 dark:divide-white/[0.05] dark:border-white/[0.08]">
              {candidates.length === 0 ? (
                <li className="px-4 py-8 text-center text-sm text-gray-500 dark:text-gray-400">Qo‘shish uchun hech kim topilmadi</li>
              ) : (
                candidates.map((u) => {
                  const checked = selected.includes(u.id);
                  return (
                    <li key={u.id}>
                      <label className="flex cursor-pointer items-center gap-3 px-3 py-2.5 hover:bg-gray-50 dark:hover:bg-white/[0.03]">
                        <input
                          type="checkbox"
                          className="h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                          checked={checked}
                          onChange={() =>
                            setSelected((ids) => (ids.includes(u.id) ? ids.filter((x) => x !== u.id) : [...ids, u.id]))
                          }
                        />
                        <Avatar name={fullName(u)} src={u.avatar_url} size="sm" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium text-gray-900 dark:text-white">{fullName(u)}</span>
                          <span className="block truncate text-xs text-gray-500 dark:text-gray-400">
                            {[u.phone, branchNames(u).join(', ')].filter(Boolean).join(' · ')}
                          </span>
                        </span>
                      </label>
                    </li>
                  );
                })
              )}
            </ul>
            <div className="flex justify-end">
              <Button size="sm" icon={Check} disabled={!selected.length} isLoading={busy} onClick={addSelected}>
                Qo‘shish{selected.length ? ` (${selected.length})` : ''}
              </Button>
            </div>
          </div>
        ) : (
          <ul className="max-h-96 divide-y divide-gray-100 overflow-y-auto rounded-xl border border-gray-200 dark:divide-white/[0.05] dark:border-white/[0.08]">
            {list.length === 0 ? (
              <li className="px-4 py-8 text-center text-sm text-gray-500 dark:text-gray-400">
                Bu filialda hali {current.label.toLowerCase()} yo‘q
              </li>
            ) : (
              list.map((u) => {
                const others = branchNames(u);
                return (
                  <li key={u.id} className="flex items-center gap-3 px-3 py-2.5">
                    <Avatar name={fullName(u)} src={u.avatar_url} size="sm" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-gray-900 dark:text-white">{fullName(u)}</span>
                      <span className="block truncate text-xs text-gray-500 dark:text-gray-400">
                        {[u.phone, others.length ? `Yana: ${others.join(', ')}` : ''].filter(Boolean).join(' · ')}
                      </span>
                    </span>
                    {canManage && (
                      <button
                        type="button"
                        onClick={() => remove(u)}
                        className="shrink-0 rounded-lg p-1.5 text-gray-400 transition-colors hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/10"
                        title="Filialdan chiqarish"
                        aria-label={`${fullName(u)}: filialdan chiqarish`}
                      >
                        <X className="h-4 w-4" />
                      </button>
                    )}
                  </li>
                );
              })
            )}
          </ul>
        )}
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------------------------------ */

export default function BranchManagement() {
  const { profile } = useAuth();
  const navigate = useNavigate();
  const { confirmDelete } = useTwoStepConfirm();
  const role = String(profile?.role || '').toLowerCase();
  const isOwner = role === 'owner';
  const { activeBranchId, switchBranch } = useBranch();

  const [version, setVersion] = useState(0);
  const [showArchived, setShowArchived] = useState(false);
  const [formState, setFormState] = useState(null);
  const [membersOf, setMembersOf] = useState(null);

  useEffect(() => {
    const bump = () => setVersion((v) => v + 1);
    window.addEventListener('educo-data-sync', bump);
    return () => window.removeEventListener('educo-data-sync', bump);
  }, []);

  const branches = useMemo(() => {
    const allowed = new Set(accessibleBranches(profile).map((b) => b.id));
    return getBranchesWithStats({ includeArchived: true }).filter((b) => isOwner || allowed.has(b.id));
  }, [profile, isOwner, version]);

  const archivedCount = branches.filter((b) => b.status === 'archived').length;
  const shown = branches.filter((b) => showArchived || b.status !== 'archived');

  const totals = useMemo(() => {
    const users = localStore.getUsers();
    return {
      students: users.filter((u) => u.role === 'student').length,
      teachers: users.filter((u) => u.role === 'teacher' || u.role === 'mentor').length,
    };
  }, [version]);

  const toggleArchive = async (b) => {
    const archiving = b.status !== 'archived';
    if (archiving) {
      const ok = await confirmDelete({
        title: 'Filialni arxivlash',
        itemName: b.name,
        description: 'Filial ro‘yxatlardan yashiriladi. Ma’lumotlari o‘chmaydi, istalgan payt qayta faollashtirish mumkin.',
        confirmButtonText: 'Ha, arxivlansin',
      });
      if (!ok) return;
    }
    try {
      await setBranchArchived(b.id, archiving);
      toast.success(archiving ? 'Filial arxivlandi' : 'Filial qayta faollashtirildi');
    } catch (err) {
      toast.error(err.message || 'Amalni bajarib bo‘lmadi');
    }
  };

  const openBranch = (b) => {
    switchBranch(b.id);
    toast.success(`Filial: ${b.name}`);
    navigate(`/${role}/dashboard`);
  };

  return (
    <div className="space-y-6 animate-fade-in">
      <PageHeader
        icon={Building2}
        title="Filiallar"
        description={
          isOwner
            ? 'Har bir filialning o‘z ustozlari, o‘quvchilari va guruhlari bor. Chap paneldagi «Filial» tugmasi orqali filiallar orasida o‘tasiz yoki barchasini jami ko‘rasiz.'
            : 'Siz boshqaradigan filiallar va ularning a‘zolari.'
        }
        actions={
          isOwner && (
            <Button icon={Plus} onClick={() => setFormState({ mode: 'create' })}>
              Yangi filial
            </Button>
          )
        }
      />

      {isOwner && (
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-2xl border border-gray-200/80 bg-white px-5 py-3.5 text-sm dark:border-white/[0.07] dark:bg-surface-dark-secondary">
          <span className="font-medium text-gray-900 dark:text-white">Jami hisob:</span>
          <span className="text-gray-600 dark:text-gray-300">
            <b className="tabular-nums text-gray-900 dark:text-white">{branches.length - archivedCount}</b> ta filial
          </span>
          <span className="text-gray-600 dark:text-gray-300">
            <b className="tabular-nums text-gray-900 dark:text-white">{totals.students}</b> ta o‘quvchi
          </span>
          <span className="text-gray-600 dark:text-gray-300">
            <b className="tabular-nums text-gray-900 dark:text-white">{totals.teachers}</b> ta ustoz
          </span>
          {archivedCount > 0 && (
            <label className="ml-auto inline-flex cursor-pointer items-center gap-2 text-xs text-gray-500 dark:text-gray-400">
              <input
                type="checkbox"
                className="h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                checked={showArchived}
                onChange={(e) => setShowArchived(e.target.checked)}
              />
              Arxivdagilarni ko‘rsatish ({archivedCount})
            </label>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 2xl:grid-cols-3">
        {shown.map((b) => (
          <BranchCard
            key={b.id}
            branch={b}
            isOwner={isOwner}
            isActive={activeBranchId === b.id}
            onMembers={() => setMembersOf(b.id)}
            onEdit={() => setFormState({ mode: 'edit', branch: b })}
            onToggleArchive={() => toggleArchive(b)}
            onOpen={() => openBranch(b)}
          />
        ))}
      </div>

      <BranchFormModal state={formState} onClose={() => setFormState(null)} />
      <BranchMembersModal
        branchId={membersOf}
        version={version}
        canManage={isOwner || role === 'admin'}
        onClose={() => setMembersOf(null)}
      />
    </div>
  );
}
