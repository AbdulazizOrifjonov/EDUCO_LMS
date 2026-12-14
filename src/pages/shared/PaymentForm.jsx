import React, { useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useTranslation } from 'react-i18next';
import { BookOpen } from 'lucide-react';
import { getStudents } from '@/services/userService';
import { getCourses } from '@/services/courseService';
import { localStore } from '@/lib/localStore';
import { getActiveBranchId, scopeGroups } from '@/lib/branches';
import { Button, Input, Select, DatePicker } from '@/components/ui';

export default function PaymentForm({
  defaultStudentId,
  defaultCourseId,
  defaultAmount,
  onSubmit,
  onCancel,
  isLoading,
}) {
  const { t } = useTranslation();
  const [students, setStudents] = useState([]);
  const [courses, setCourses] = useState([]);
  const [groups, setGroups] = useState([]);
  const [memberships, setMemberships] = useState([]);
  const [loadingInitial, setLoadingInitial] = useState(true);

  const paymentSchema = useMemo(
    () =>
      z.object({
        student_id: z.string().min(1, t('tuition.selectStudent', 'Iltimos, talabani tanlang')),
        course_id:
          courses.length > 0
            ? z.string().min(1, t('tuition.subjectRequired', 'Iltimos, to‘lov qaysi fan uchun ekanini tanlang'))
            : z.string().optional(),
        amount: z
          .number({ invalid_type_error: 'Summa raqam bo‘lishi kerak' })
          .positive('Summa 0 dan katta bo‘lishi kerak'),
        payment_method: z.string().min(1, 'To‘lov usuli majburiy'),
        reference_number: z.string().optional(),
        payment_date: z.string().min(1, 'To‘lov sanasi majburiy'),
        notes: z.string().optional(),
      }),
    [courses.length, t]
  );

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors, dirtyFields },
  } = useForm({
    resolver: zodResolver(paymentSchema),
    defaultValues: {
      student_id: defaultStudentId || '',
      course_id: defaultCourseId || '',
      amount: defaultAmount && Number(defaultAmount) > 0 ? Number(defaultAmount) : 1200000,
      payment_method: 'Payme',
      reference_number: '',
      payment_date: new Date().toISOString().split('T')[0],
      notes: '',
    },
  });

  useEffect(() => {
    let active = true;
    async function loadFormData() {
      try {
        setLoadingInitial(true);
        const branchId = getActiveBranchId();
        const [studentList, coursesRes] = await Promise.all([
          getStudents(),
          getCourses({ limit: 500, status: 'all' }),
        ]);

        if (!active) return;

        const formattedStudents = (studentList || []).map((s) => ({
          id: s.id,
          full_name: s.fullName || s.full_name || `${s.first_name || ''} ${s.last_name || ''}`.trim() || s.username,
          email: s.email,
          phone_number: s.phone || s.phone_number || '',
        }));

        const rawCoursesAll = coursesRes?.courses || coursesRes || localStore.getCourses?.() || [];
        const rawCourses = (Array.isArray(rawCoursesAll) ? rawCoursesAll : []).filter(
          (c) => c.is_active !== false
        );
        const scopedGroups = scopeGroups(localStore.getGroups ? localStore.getGroups() : [], branchId);
        const allMemberships = localStore.getMemberships ? localStore.getMemberships() : [];

        setStudents(formattedStudents);
        setCourses(rawCourses);
        setGroups(scopedGroups);
        setMemberships(allMemberships);

        if (defaultStudentId) {
          setValue('student_id', defaultStudentId);
          if (defaultCourseId) {
            setValue('course_id', defaultCourseId);
          } else {
            const normStu = localStore.normalizeUserId ? localStore.normalizeUserId(defaultStudentId) : String(defaultStudentId);
            const activeMems = new Set(
              allMemberships
                .filter((m) => (localStore.normalizeUserId ? localStore.normalizeUserId(m.student_id) : String(m.student_id)) === normStu && m.is_active !== false)
                .map((m) => m.group_id)
            );
            const firstGroup = scopedGroups.find(
              (g) =>
                activeMems.has(g.id) ||
                (Array.isArray(g.student_ids) &&
                  g.student_ids.some((id) => (localStore.normalizeUserId ? localStore.normalizeUserId(id) : String(id)) === normStu))
            );
            if (firstGroup?.course_id) {
              setValue('course_id', firstGroup.course_id);
            }
          }
        } else if (defaultCourseId) {
          setValue('course_id', defaultCourseId);
        }
      } catch (err) {
        console.error('Error loading payment form data:', err);
      } finally {
        if (active) setLoadingInitial(false);
      }
    }

    loadFormData();
    return () => {
      active = false;
    };
  }, [defaultStudentId, defaultCourseId, setValue]);

  const selectedStudentId = watch('student_id');
  const selectedCourseId = watch('course_id');

  // Groups and courses the currently selected student is enrolled in
  const studentEnrolledEntries = useMemo(() => {
    if (!selectedStudentId) return [];
    const normStudentId = localStore.normalizeUserId ? localStore.normalizeUserId(selectedStudentId) : String(selectedStudentId);
    const activeMemGroupIds = new Set(
      memberships
        .filter((m) => (localStore.normalizeUserId ? localStore.normalizeUserId(m.student_id) : String(m.student_id)) === normStudentId && m.is_active !== false)
        .map((m) => m.group_id)
    );

    const enrolledGroups = groups.filter((g) => {
      const inList =
        Array.isArray(g.student_ids) &&
        g.student_ids.some((id) => (localStore.normalizeUserId ? localStore.normalizeUserId(id) : String(id)) === normStudentId);
      return inList || activeMemGroupIds.has(g.id);
    });

    return enrolledGroups.map((g) => {
      const matchedCourse = courses.find((c) => c.id === g.course_id);
      const fee = Number(g.monthly_price || g.monthly_fee || matchedCourse?.monthly_fee || 0);
      return {
        courseId: g.course_id || matchedCourse?.id || `group-course:${g.id}`,
        courseName: g.course_name || matchedCourse?.name || g.name,
        groupId: g.id,
        groupName: g.name,
        monthlyFee: fee,
      };
    });
  }, [selectedStudentId, groups, memberships, courses]);

  // Unique enrolled course list for smart ordering and multi-subject guidance
  const enrolledCoursesUnique = useMemo(() => {
    const map = new Map();
    studentEnrolledEntries.forEach((entry) => {
      if (!map.has(entry.courseId)) {
        map.set(entry.courseId, entry);
      }
    });
    return Array.from(map.values());
  }, [studentEnrolledEntries]);

  // Auto-select the student's primary subject/course when selecting a student
  useEffect(() => {
    if (!selectedStudentId || loadingInitial) return;

    if (defaultStudentId && selectedStudentId === defaultStudentId && defaultCourseId) {
      setValue('course_id', defaultCourseId, { shouldValidate: true });
      return;
    }

    if (enrolledCoursesUnique.length > 0) {
      const stillValid = enrolledCoursesUnique.some((e) => e.courseId === selectedCourseId);
      if (!stillValid) {
        const first = enrolledCoursesUnique[0];
        setValue('course_id', first.courseId, { shouldValidate: true });
        if (!dirtyFields.amount && first.monthlyFee > 0) {
          setValue('amount', first.monthlyFee);
        }
      }
    } else if (courses.length === 1) {
      setValue('course_id', courses[0].id, { shouldValidate: true });
    }
  }, [
    selectedStudentId,
    loadingInitial,
    defaultStudentId,
    defaultCourseId,
    enrolledCoursesUnique,
    selectedCourseId,
    courses,
    dirtyFields.amount,
    setValue,
  ]);

  const subjectOptions = useMemo(() => {
    const enrolledIds = new Set(enrolledCoursesUnique.map((e) => e.courseId));
    const enrolledOpts = enrolledCoursesUnique.map((entry) => ({
      value: entry.courseId,
      label: entry.courseName,
      subtitle: `O‘quvchi kursi • ${entry.groupName}${entry.monthlyFee > 0 ? ` (${entry.monthlyFee.toLocaleString()} so‘m)` : ''}`,
      color: '#10b981',
    }));

    const otherOpts = courses
      .filter((c) => !enrolledIds.has(c.id))
      .map((c) => ({
        value: c.id,
        label: c.name,
        subtitle: Number(c.monthly_fee || 0) > 0
          ? `${Number(c.monthly_fee).toLocaleString()} so‘m / oy`
          : c.code || 'Kurs',
        color: '#3b82f6',
      }));

    const combined = [...enrolledOpts, ...otherOpts];
    if (combined.length === 0) {
      return [
        {
          value: '__general__',
          label: 'Umumiy ta’lim',
          subtitle: 'Standart to‘lov',
          color: '#64748b',
        },
      ];
    }
    return combined;
  }, [enrolledCoursesUnique, courses]);

  const handleCourseChange = (e) => {
    const nextCourseId = e.target.value;
    setValue('course_id', nextCourseId, { shouldValidate: true });

    if (!dirtyFields.amount) {
      const enrolledMatch = enrolledCoursesUnique.find((entry) => entry.courseId === nextCourseId);
      const courseMatch = courses.find((c) => c.id === nextCourseId);
      const suggestedFee = Number(enrolledMatch?.monthlyFee || courseMatch?.monthly_fee || 0);
      if (suggestedFee > 0) {
        setValue('amount', suggestedFee);
      }
    }
  };

  const handleFormSubmit = (values) => {
    const matchedCourse = courses.find((c) => c.id === values.course_id);
    const enrolledMatch = enrolledCoursesUnique.find((e) => e.courseId === values.course_id);
    const resolvedCourseName =
      matchedCourse?.name ||
      enrolledMatch?.courseName ||
      (values.course_id === '__general__' ? "Umumiy ta'lim" : '');

    onSubmit({
      ...values,
      course_id: matchedCourse ? matchedCourse.id : values.course_id === '__general__' ? null : values.course_id || null,
      course_name: resolvedCourseName,
      group_id: enrolledMatch?.groupId || null,
    });
  };

  const methodOptions = [
    { value: 'Payme', label: 'Payme' },
    { value: 'Click', label: 'Click' },
    { value: 'Naqd pul', label: 'Naqd pul' },
    { value: 'Bank Transfer', label: 'Bank o‘tkazmasi' },
    { value: 'Uzum Bank', label: 'Uzum Bank' },
    { value: 'Other', label: 'Boshqa' },
  ];

  return (
    <form onSubmit={handleSubmit(handleFormSubmit)} className="space-y-4">
      <div>
        <Select
          label={t('users.student', 'Talaba')}
          required
          searchable={students.length > 5}
          value={selectedStudentId}
          onChange={(e) => setValue('student_id', e.target.value, { shouldValidate: true })}
          disabled={loadingInitial || Boolean(defaultStudentId)}
          placeholder={loadingInitial ? t('common.loading', 'Yuklanmoqda...') : t('tuition.selectStudent', 'Talabani tanlang')}
          headerTitle="Talabalar ro‘yxati"
          error={errors.student_id?.message}
          options={students.map((s) => ({
            value: s.id,
            label: s.full_name || t('users.student', 'Talaba'),
            subtitle: s.email || s.phone_number || s.id.slice(0, 8),
            color: '#10b981',
          }))}
        />
      </div>

      <div>
        <Select
          label={t('tuition.subjectQuestion', 'Qaysi fan (kurs) uchun')}
          required={courses.length > 0}
          searchable={subjectOptions.length > 5}
          value={selectedCourseId || ''}
          onChange={handleCourseChange}
          disabled={loadingInitial}
          placeholder={loadingInitial ? t('common.loading', 'Yuklanmoqda...') : t('tuition.selectSubject', 'Fanni (kursni) tanlang')}
          headerTitle="Fanlar va kurslar"
          error={errors.course_id?.message}
          options={subjectOptions}
        />
        {enrolledCoursesUnique.length > 1 && (
          <p className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-blue-600 dark:text-blue-400">
            <BookOpen className="h-3.5 w-3.5 shrink-0" />
            <span>
              {t('tuition.multiSubjectHint', {
                count: enrolledCoursesUnique.length,
                defaultValue: `Bu o‘quvchi ${enrolledCoursesUnique.length} ta fanda o‘qiydi — to‘lov qaysi biri uchun ekanini tekshiring`,
              })}
            </span>
          </p>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <Input
            type="number"
            label={t('tuition.paymentAmount', 'Payment Amount (UZS)')}
            placeholder="e.g. 1200000"
            required
            error={errors.amount?.message}
            {...register('amount', { valueAsNumber: true })}
          />
        </div>

        <div>
          <Select
            label={t('tuition.paymentMethod', 'To‘lov usuli')}
            required
            value={watch('payment_method')}
            onChange={(e) => setValue('payment_method', e.target.value, { shouldValidate: true })}
            headerTitle="To‘lov usulini tanlang"
            error={errors.payment_method?.message}
            options={methodOptions}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <Input
            type="text"
            label={t('tuition.reference', 'Reference / Transaction ID')}
            placeholder="e.g. TXN-948291"
            error={errors.reference_number?.message}
            {...register('reference_number')}
          />
        </div>

        <div>
          <DatePicker
            label={t('tuition.paymentDate', 'Payment Date')}
            value={watch('payment_date')}
            onChange={(val) => setValue('payment_date', val)}
            className="w-full"
          />
        </div>
      </div>

      <div>
        <label className="text-[13px] font-medium text-gray-700 dark:text-gray-300 block mb-1.5">
          {t('common.notes', 'Notes')}
        </label>
        <textarea
          rows={3}
          placeholder="Receipt notes, cash collector name, or remarks..."
          className="w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-surface-dark-secondary text-gray-900 dark:text-gray-100 text-sm p-3 focus:outline-none focus:ring-2 focus:ring-brand-navy"
          {...register('notes')}
        />
      </div>

      <div className="flex flex-wrap items-center justify-end gap-3 pt-3 border-t border-gray-100 dark:border-gray-800">
        {onCancel && (
          <Button
            type="button"
            variant="outline"
            onClick={onCancel}
            disabled={isLoading}
          >
            {t('common.cancel', 'Cancel')}
          </Button>
        )}
        <Button
          type="submit"
          variant="primary"
          isLoading={isLoading}
        >
          {t('tuition.confirmRecord', 'Confirm & Record Payment')}
        </Button>
      </div>
    </form>
  );
}
