import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Check, DollarSign } from 'lucide-react';
import Modal from '@/components/ui/Modal';
import Input from '@/components/ui/Input';
import Button from '@/components/ui/Button';
import { toast } from '@/components/ui/Toast';
import { localStore } from '@/lib/localStore';
import { updateCoursePrice } from '@/services/courseService';

const formatSum = (n) => `${Number(n || 0).toLocaleString('ru-RU')} so‘m`;
const digitsOnly = (s) => String(s || '').replace(/\D/g, '').slice(0, 12);

/**
 * Change the monthly price of a course. A teacher uses it for a course of their own subject and
 * may apply the new price to their own running groups of that course.
 */
export default function CoursePriceModal({ course, teacherId, onClose, onSaved = () => {} }) {
  const currentFee = Number(course?.monthly_fee ?? course?.monthlyFee ?? 0);
  const [value, setValue] = useState('');
  const [applyToGroups, setApplyToGroups] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (course) {
      setValue(String(currentFee || ''));
      setApplyToGroups(true);
    }
  }, [course, currentFee]);

  const myGroups = useMemo(() => {
    if (!course) return [];
    return (localStore.getGroups ? localStore.getGroups() : []).filter(
      (g) =>
        (g.course_id || g.courseId) === course.id &&
        g.status !== 'archived' &&
        (!teacherId || (g.teacher_id || g.teacherId) === teacherId)
    );
  }, [course, teacherId]);

  const nextFee = Number(digitsOnly(value) || 0);
  const changed = value !== '' && nextFee !== currentFee;
  const groupsToChange = myGroups.filter((g) => Number(g.monthly_price || 0) !== nextFee);

  const save = async (e) => {
    e.preventDefault();
    if (value === '') {
      toast.error('Yangi narxni kiriting');
      return;
    }
    setSaving(true);
    try {
      const { updatedGroups } = await updateCoursePrice(course.id, nextFee, { applyToGroups });
      toast.success(
        updatedGroups.length
          ? `«${course.name}» narxi ${formatSum(nextFee)}. ${updatedGroups.length} ta guruh ham yangilandi.`
          : `«${course.name}» narxi ${formatSum(nextFee)} qilib saqlandi.`
      );
      onSaved();
      onClose();
    } catch (err) {
      toast.error(err?.message || 'Narxni saqlab bo‘lmadi');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      isOpen={Boolean(course)}
      onClose={saving ? () => {} : onClose}
      title="Kurs narxini o‘zgartirish"
      subtitle={course?.name}
      size="md"
    >
      {course && (
        <form onSubmit={save} className="space-y-4">
          <div className="flex items-center justify-between rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 text-sm dark:border-white/[0.08] dark:bg-white/[0.03]">
            <span className="text-gray-500 dark:text-gray-400">Hozirgi narx</span>
            <span className="font-semibold text-gray-900 dark:text-white">{formatSum(currentFee)} / oy</span>
          </div>

          <Input
            label="Yangi oylik narx (so‘m)"
            required
            icon={DollarSign}
            inputMode="numeric"
            autoFocus
            value={value === '' ? '' : Number(digitsOnly(value)).toLocaleString('ru-RU')}
            onChange={(e) => setValue(digitsOnly(e.target.value))}
            placeholder="Masalan: 600 000"
          />

          {changed && (
            <div className="flex items-center gap-2 rounded-xl bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-300">
              <span className="tabular-nums">{formatSum(currentFee)}</span>
              <ArrowRight className="h-4 w-4 shrink-0" />
              <span className="font-semibold tabular-nums">{formatSum(nextFee)}</span>
            </div>
          )}

          {myGroups.length > 0 && (
            <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-gray-200 px-4 py-3 dark:border-white/[0.08]">
              <input
                type="checkbox"
                className="mt-0.5 h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                checked={applyToGroups}
                onChange={(e) => setApplyToGroups(e.target.checked)}
              />
              <span className="min-w-0 text-sm">
                <span className="block font-medium text-gray-900 dark:text-white">
                  {teacherId ? 'Guruhlarimga ham qo‘llash' : 'Shu kursning guruhlariga ham qo‘llash'}
                  {applyToGroups && changed && groupsToChange.length > 0 && (
                    <span className="ml-1.5 text-gray-500 dark:text-gray-400">({groupsToChange.length} ta guruh o‘zgaradi)</span>
                  )}
                </span>
                <span className="mt-0.5 block truncate text-xs text-gray-500 dark:text-gray-400">
                  {myGroups.map((g) => g.name).join(', ')}
                </span>
              </span>
            </label>
          )}

          <p className="text-xs leading-relaxed text-gray-500 dark:text-gray-400">
            Yangi ochiladigan guruhlar shu narxdan boshlanadi.
            {teacherId ? ' Boshqa ustozlarning guruhlari o‘zgarmaydi.' : ''} Kelishilgan maxsus narxdagi o‘quvchilar o‘z
            narxida qoladi, foizli chegirmalar yangi narxdan hisoblanadi.
          </p>

          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="ghost" onClick={onClose} disabled={saving}>
              Bekor qilish
            </Button>
            <Button type="submit" icon={Check} isLoading={saving} disabled={!changed && !(applyToGroups && groupsToChange.length)}>
              Saqlash
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
}
