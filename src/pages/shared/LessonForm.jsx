import React, { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { useTranslation } from 'react-i18next';
import { Calendar, Clock, Building2, CheckCircle2, AlertTriangle } from 'lucide-react';
import Modal from '@/components/ui/Modal';
import Button from '@/components/ui/Button';
import Input from '@/components/ui/Input';
import Select from '@/components/ui/Select';
import TimePicker from '@/components/ui/TimePicker';
import { toast } from '@/components/ui/Toast';
import { localStore } from '@/lib/localStore';
import { getGroups } from '@/services/groupService';
import { findScheduleConflicts, describeScheduleConflict } from '@/utils/scheduleConflict';
import useAuth from '@/hooks/useAuth';

const PATTERN_DAYS = {
  odd: [1, 3, 5],  // Dushanba, Chorshanba, Juma
  even: [2, 4, 6], // Seshanba, Payshanba, Shanba
};

const lessonSchema = z
  .object({
    groupId: z.string().min(1, 'Guruhni tanlash majburiy'),
    dayPattern: z.enum(['odd', 'even']),
    startTime: z.string().min(1, 'Boshlanish vaqti majburiy'),
    endTime: z.string().min(1, 'Tugash vaqti majburiy'),
    room: z.string().optional().or(z.literal('')),
  })
  .refine((data) => data.endTime > data.startTime, {
    message: 'Tugash vaqti boshlanish vaqtidan keyin bo‘lishi kerak',
    path: ['endTime'],
  });

export default function LessonForm({
  isOpen,
  onClose,
  lesson = null,
  initialDay = 1,
  initialTime = '09:00',
  existingLessons = [],
  availableGroups = [],
  isTeacher = false,
  onSuccess,
}) {
  const { t } = useTranslation();
  const { profile } = useAuth();
  const userIsTeacher = isTeacher || profile?.role === 'teacher';
  const teacherFullName = `${profile?.first_name || ''} ${profile?.last_name || ''}`.trim() || profile?.name || profile?.full_name || '';

  const isEditing = Boolean(lesson?.id);
  const [groups, setGroups] = useState(availableGroups || []);
  const [conflictWarning, setConflictWarning] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const getDefaultPattern = (dayNum) => ([2, 4, 6].includes(Number(dayNum)) ? 'even' : 'odd');

  const {
    register,
    handleSubmit,
    reset,
    watch,
    setValue,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(lessonSchema),
    defaultValues: {
      groupId: '',
      dayPattern: getDefaultPattern(initialDay),
      startTime: initialTime || '09:00',
      endTime: '10:30',
      room: '',
    },
  });

  const selectedPattern = watch('dayPattern');
  const selectedStart = watch('startTime');
  const selectedEnd = watch('endTime');
  const selectedRoom = watch('room');
  const selectedGroup = watch('groupId');

  useEffect(() => {
    if (!isOpen) return;

    const loadGroups = async () => {
      try {
        if (availableGroups && availableGroups.length > 0) {
          setGroups(availableGroups);
          return;
        }

        const res = await getGroups({
          status: 'active',
          limit: 100,
          teacherId: userIsTeacher ? profile?.id : undefined,
          teacherName: userIsTeacher ? teacherFullName : undefined,
        });

        let gList = res.groups || [];
        if (userIsTeacher) {
          const myName = teacherFullName.trim().toLowerCase();
          const myId = profile?.id;
          const filtered = gList.filter((g) => {
            const matchId = (myId && (g.teacher_id === myId || g.teacherId === myId || g.primaryTeacher?.id === myId));
            const matchGt = Array.isArray(g.group_teachers) && g.group_teachers.some(t => (t.teacher_id || t.id || t.profiles?.id) === myId);
            const gName = (g.teacher_name || g.teacherName || g.primaryTeacher?.fullName || '').trim().toLowerCase();
            const matchName = myName && gName && (gName.includes(myName) || myName.includes(gName));
            return matchId || matchGt || matchName;
          });
          if (filtered.length > 0) {
            gList = filtered;
          }
        }
        // If editing an existing lesson, ensure that lesson's group is preserved in the list
        const activeGid = lesson?.group_id || lesson?.groupId;
        if (activeGid && !gList.some((g) => g.id === activeGid)) {
          const allLocal = localStore.getGroups ? localStore.getGroups() : [];
          const found = allLocal.find((g) => g.id === activeGid);
          if (found) {
            gList = [found, ...gList];
          }
        }
        setGroups(gList);
      } catch (err) {
        console.error(err);
      }
    };
    loadGroups();

    if (lesson) {
      const lessonDay = lesson.day_of_week || lesson.dayOfWeek || 1;
      reset({
        groupId: lesson.group_id || lesson.groupId || '',
        dayPattern: getDefaultPattern(lessonDay),
        startTime: lesson.start_time?.slice(0, 5) || '09:00',
        endTime: lesson.end_time?.slice(0, 5) || '10:30',
        room: lesson.room || '',
      });
    } else {
      const defaultGroup = availableGroups[0] || groups[0];
      reset({
        groupId: defaultGroup ? defaultGroup.id : '',
        dayPattern: getDefaultPattern(initialDay),
        startTime: initialTime || '09:00',
        endTime: '10:30',
        room: defaultGroup?.room || '',
      });
    }
  }, [lesson, isOpen, initialDay, initialTime, reset, availableGroups, userIsTeacher, profile?.id, teacherFullName]);

  // Auto-select group for teacher or single-group context
  useEffect(() => {
    if (!lesson && groups.length > 0 && !selectedGroup) {
      setValue('groupId', groups[0].id, { shouldValidate: true });
      if (groups[0].room && !selectedRoom) {
        setValue('room', groups[0].room);
      }
    }
  }, [groups, lesson, selectedGroup, selectedRoom, setValue]);

  // Auto-fill room if group is selected and room is empty
  useEffect(() => {
    if (!selectedGroup || isEditing) return;
    const foundGroup = groups.find((g) => g.id === selectedGroup);
    if (foundGroup?.room && !selectedRoom) {
      setValue('room', foundGroup.room);
    }
  }, [selectedGroup, groups, isEditing, selectedRoom, setValue]);

  // Real-time conflict detection (same group, same teacher or same room) across the pattern's days.
  // The same rule is enforced when saving, so a clash can never be stored.
  useEffect(() => {
    if (!selectedPattern || !selectedStart || !selectedEnd || !selectedGroup) {
      setConflictWarning(null);
      return;
    }
    const targetDays = PATTERN_DAYS[selectedPattern] || [1, 3, 5];
    const group = groups.find((g) => g.id === selectedGroup);
    const prevGroupId = lesson?.group_id || lesson?.groupId;
    const prevStart = String(lesson?.start_time || '').slice(0, 5);
    const prevDays = [2, 4, 6].includes(Number(lesson?.day_of_week)) ? [2, 4, 6] : [1, 3, 5];
    const candidates = existingLessons.filter((l) => {
      if (lesson && l.id === lesson.id) return false;
      const lStart = String(l.start_time || '').slice(0, 5);
      // rows of the lesson being edited, and rows this save would overwrite, are not clashes
      if (lesson && l.group_id === prevGroupId && lStart === prevStart && prevDays.includes(Number(l.day_of_week))) return false;
      if (l.group_id === selectedGroup && lStart === selectedStart && targetDays.includes(Number(l.day_of_week))) return false;
      return true;
    });
    const conflicts = findScheduleConflicts(
      {
        groupId: selectedGroup,
        teacherId: group?.teacher_id || group?.teacherId,
        room: selectedRoom || group?.room,
        branchId: group?.branch_id,
        days: targetDays,
        startTime: selectedStart,
        endTime: selectedEnd,
      },
      candidates
    );
    setConflictWarning(
      conflicts.length ? describeScheduleConflict(conflicts[0], (id) => groups.find((g) => g.id === id)?.name) : null
    );
  }, [selectedPattern, selectedStart, selectedEnd, selectedRoom, selectedGroup, existingLessons, lesson, groups]);

  const onSubmit = async (data) => {
    setIsSubmitting(true);
    try {
      localStore.saveSchedulePattern({
        groupId: data.groupId,
        pattern: data.dayPattern,
        startTime: data.startTime,
        endTime: data.endTime,
        room: data.room?.trim() || '',
        existingLesson: isEditing ? lesson : null,
      });

      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('educo-data-sync'));
      }

      const patternText =
        data.dayPattern === 'even'
          ? 'Juft kunlar (Seshanba, Payshanba, Shanba)'
          : 'Toq kunlar (Dushanba, Chorshanba, Juma)';

      toast.success(
        isEditing
          ? `Dars jadvali (${patternText}) muvaffaqiyatli yangilandi!`
          : `Dars ${patternText} kunlariga muvaffaqiyatli qo'shildi!`
      );

      onSuccess?.();
      onClose();
    } catch (err) {
      console.error(err);
      toast.error(err.message || t('common.error', 'Failed to save timetable slot'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const patternOptions = [
    {
      id: 'odd',
      title: t('schedule.oddDays', 'Toq kunlar (Dushanbalik)'),
      subtitle: 'Dushanba • Chorshanba • Juma',
      days: [
        t('schedule.monday', 'Dushanba'),
        t('schedule.wednesday', 'Chorshanba'),
        t('schedule.friday', 'Juma'),
      ],
    },
    {
      id: 'even',
      title: t('schedule.evenDays', 'Juft kunlar (Seshanbalik)'),
      subtitle: 'Seshanba • Payshanba • Shanba',
      days: [
        t('schedule.tuesday', 'Seshanba'),
        t('schedule.thursday', 'Payshanba'),
        t('schedule.saturday', 'Shanba'),
      ],
    },
  ];

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isEditing ? t('schedule.editLesson', 'Dars vaqtini tahrirlash') : t('schedule.addLesson', 'Yangi darsni rejalashtirish')}
      subtitle={t('schedule.modalSubtitle', 'Guruh, dars kunlari (Toq yoki Juft kunlar), vaqt va xonani belgilang')}
      size="md"
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        {/* Conflict Alert */}
        {conflictWarning && (
          <div className="p-3 rounded-xl border border-amber-300 bg-amber-50 dark:bg-amber-950/60 text-amber-900 dark:text-amber-200 flex items-start gap-2.5 text-xs">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div className="leading-relaxed">
              <span className="font-semibold">Vaqt to&apos;qnashuvi:</span> {conflictWarning}
            </div>
          </div>
        )}

        {/* Group Selector */}
        <Select
          label={t('groups.group', 'O‘quv guruhi')}
          required
          options={[
            { value: '', label: t('groups.selectGroup', 'Guruhni tanlang...') },
            ...groups.map((g) => ({
              value: g.id,
              label: g.name + (g.courseName ? ` (${g.courseName})` : ''),
            })),
          ]}
          value={selectedGroup || ''}
          onChange={(e) => setValue('groupId', e.target.value, { shouldValidate: true })}
          error={errors.groupId?.message}
          color="emerald"
          searchable
        />

        {/* 2-Option Day Pattern Selector: Toq kunlar vs Juft kunlar */}
        <div className="flex flex-col gap-2">
          <label className="text-[13px] font-medium text-gray-700 dark:text-gray-300">
            {t('schedule.dayPattern', 'Dars kunlari (Hafta kunlari)')} <span className="text-brand-red">*</span>
          </label>
          <input type="hidden" {...register('dayPattern')} />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {patternOptions.map((opt) => {
              const isSelected = selectedPattern === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setValue('dayPattern', opt.id, { shouldValidate: true })}
                  className={`text-left p-3.5 rounded-xl border-2 transition-all relative flex flex-col justify-between gap-2.5 ${
                    isSelected
                      ? 'border-brand-navy bg-brand-navy/5 dark:border-blue-500 dark:bg-blue-950/40 shadow-sm'
                      : 'border-gray-200 dark:border-gray-700 bg-white dark:bg-surface-dark-secondary hover:border-gray-300 dark:hover:border-gray-600'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2 w-full">
                    <div className="flex items-center gap-2">
                      <div
                        className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                          isSelected
                            ? 'bg-brand-navy text-white dark:bg-blue-600'
                            : 'bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-400'
                        }`}
                      >
                        <Calendar className="w-4 h-4" />
                      </div>
                      <div>
                        <p
                          className={`text-xs font-bold leading-snug ${
                            isSelected
                              ? 'text-brand-navy dark:text-blue-300'
                              : 'text-gray-800 dark:text-gray-200'
                          }`}
                        >
                          {opt.title}
                        </p>
                      </div>
                    </div>
                    {isSelected && (
                      <CheckCircle2 className="w-4 h-4 text-brand-navy dark:text-blue-400 shrink-0" />
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1 pt-0.5">
                    {opt.days.map((dName) => (
                      <span
                        key={dName}
                        className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                          isSelected
                            ? 'bg-brand-navy/15 text-brand-navy dark:bg-blue-500/20 dark:text-blue-200'
                            : 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400'
                        }`}
                      >
                        {dName}
                      </span>
                    ))}
                  </div>
                </button>
              );
            })}
          </div>

          <p className="text-[11px] text-gray-500 dark:text-gray-400 flex items-center gap-1.5">
            <Calendar className="w-3.5 h-3.5 text-brand-navy dark:text-blue-400 shrink-0" />
            {selectedPattern === 'even'
              ? 'Dars avtomatik ravishda Seshanba, Payshanba va Shanba kunlariga qo‘yiladi.'
              : 'Dars avtomatik ravishda Dushanba, Chorshanba va Juma kunlariga qo‘yiladi.'}
          </p>
        </div>

        {/* Quick Time Presets */}
        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-gray-700 dark:text-gray-300">
            Tezkor dars vaqtlari (1 marta bosishda):
          </label>
          <div className="flex flex-wrap gap-1.5">
            {[
              { start: '07:00', end: '08:30' },
              { start: '08:30', end: '10:00' },
              { start: '09:00', end: '10:30' },
              { start: '09:30', end: '11:00' },
              { start: '10:00', end: '11:30' },
              { start: '10:30', end: '12:00' },
              { start: '11:00', end: '12:30' },
              { start: '14:00', end: '15:30' },
              { start: '15:30', end: '17:00' },
              { start: '16:00', end: '17:30' },
              { start: '17:00', end: '18:30' },
              { start: '17:30', end: '19:00' },
              { start: '18:00', end: '19:30' },
            ].map((slot) => {
              const active = selectedStart === slot.start && selectedEnd === slot.end;
              return (
                <button
                  key={`${slot.start}-${slot.end}`}
                  type="button"
                  onClick={() => {
                    setValue('startTime', slot.start, { shouldValidate: true, shouldDirty: true });
                    setValue('endTime', slot.end, { shouldValidate: true, shouldDirty: true });
                  }}
                  className={`text-[11px] px-2 py-1 rounded-lg font-mono font-medium border transition-colors ${
                    active
                      ? 'bg-brand-navy text-white border-brand-navy dark:bg-blue-600 dark:border-blue-500 shadow-xs'
                      : 'bg-gray-100 hover:bg-gray-200 dark:bg-gray-800 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-300 border-gray-200 dark:border-gray-700'
                  }`}
                >
                  {slot.start} - {slot.end}
                </button>
              );
            })}
          </div>
        </div>

        {/* Start & End Times */}
        <div className="grid grid-cols-2 gap-4">
          <TimePicker
            label={t('schedule.startTime', 'Boshlanish vaqti')}
            value={selectedStart || '09:00'}
            onChange={(val) => setValue('startTime', val, { shouldValidate: true, shouldDirty: true })}
            error={errors.startTime?.message}
          />
          <TimePicker
            label={t('schedule.endTime', 'Tugash vaqti')}
            value={selectedEnd || '10:30'}
            onChange={(val) => setValue('endTime', val, { shouldValidate: true, shouldDirty: true })}
            error={errors.endTime?.message}
          />
        </div>

        {/* Room */}
        <Input
          label={t('groups.room', 'Xona / Joylashuv')}
          icon={Building2}
          placeholder="Masalan: 101-xona yoki Lab 202"
          error={errors.room?.message}
          {...register('room')}
        />

        <div className="flex flex-wrap items-center justify-end gap-3 pt-4 border-t border-gray-100 dark:border-gray-800">
          <Button
            variant="secondary"
            size="md"
            className="h-10 !rounded-xl px-5 font-semibold bg-gray-100 hover:bg-gray-200 dark:bg-gray-800 dark:hover:bg-gray-700 text-gray-800 dark:text-gray-200 border border-gray-300 dark:border-gray-700 shadow-xs"
            onClick={onClose}
            disabled={isSubmitting}
          >
            {t('common.cancel', 'Bekor qilish')}
          </Button>
          <Button type="submit" variant="primary" size="md" className="h-10 !rounded-xl px-5 font-bold" isLoading={isSubmitting} disabled={Boolean(conflictWarning)}>
            {isEditing ? t('common.save', 'Saqlash') : t('schedule.scheduleLesson', 'Jadvalga kiritish')}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

