import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Layers,
  Users,
  Calendar,
  Clock,
  Award,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  ArrowRight,
  UserPlus,
  MessageSquare,
} from 'lucide-react';
import useAuth from '@/hooks/useAuth';
import dashboardService from '@/services/dashboardService';
import Card from '@/components/ui/Card';
import Button from '@/components/ui/Button';
import Badge from '@/components/ui/Badge';
import EmptyState from '@/components/ui/EmptyState';
import PageHeader from '@/components/ui/PageHeader';
import StatCard from '@/components/ui/StatCard';
import QuickActions from '@/components/ui/QuickActions';
import { PageSkeleton } from '@/components/ui/Skeleton';
import { formatToday } from '@/utils/dateLocale';

export default function TeacherDashboard() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { user, profile } = useAuth();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);

  const [teacherData, setTeacherData] = useState({
    myGroupsCount: 0,
    totalStudentsCount: 0,
    pausedStudentsCount: 0,
    archivedStudentsCount: 0,
    overallTotalStudentsCount: 0,
    pendingHomework: 0,
    myGroups: [],
  });

  const [todayLessons, setTodayLessons] = useState([]);
  const [upcomingSchedule, setUpcomingSchedule] = useState([]);
  const [recentGrades, setRecentGrades] = useState([]);

  const teacherName =
    profile?.first_name ||
    profile?.full_name ||
    user?.user_metadata?.first_name ||
    user?.email?.split('@')[0] ||
    'Teacher';

  const loadData = async (isManual = false, isSilent = false) => {
    try {
      if (isManual) setRefreshing(true);
      else if (!isSilent) setLoading(true);
      setError(null);

      const teacherId = user?.id;

      const [statsRes, lessonsRes, upcomingRes, gradesRes] = await Promise.all([
        dashboardService.getTeacherStats(teacherId),
        dashboardService.getTodayLessons(teacherId, 'teacher'),
        dashboardService.getUpcomingSchedule(teacherId, 'teacher', 5),
        dashboardService.getTeacherRecentGrades(teacherId, 5),
      ]);

      setTeacherData(statsRes);
      setTodayLessons(lessonsRes);
      setUpcomingSchedule(upcomingRes);
      setRecentGrades(gradesRes);
    } catch (err) {
      console.error('Teacher dashboard error:', err);
      if (!isSilent) {
        setError(err.message || 'Failed to load teacher workspace');
      }
    } finally {
      if (!isSilent) setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    if (user?.id) {
      loadData();
    }
  }, [user?.id]);

  useEffect(() => {
    const handleSync = () => {
      if (user?.id) {
        loadData(false, true);
      }
    };
    window.addEventListener('educo-data-sync', handleSync);
    return () => window.removeEventListener('educo-data-sync', handleSync);
  }, [user?.id]);



  if (loading) {
    return <PageSkeleton stats={3} />;
  }

  return (
    <div className="space-y-6 sm:space-y-8">
      <PageHeader
        eyebrow={formatToday(i18n.language)}
        title={t('dashboard.welcome', { name: teacherName, defaultValue: `Xush kelibsiz, ${teacherName}` })}
        description={t('dashboard.teacherBannerSubtitle', 'Guruhlarni boshqarish, dars davomati olish, topshiriqlarni tekshirish va baholash portali.')}
        actions={
          <>
            <Button
              variant="secondary"
              aria-label={t('common.refresh', 'Yangilash')}
              onClick={() => loadData(true)}
              disabled={refreshing}
              icon={RefreshCw}
              className={refreshing ? '[&_svg]:animate-spin' : ''}
            >
              <span className="hidden sm:inline">
                {refreshing ? t('common.refreshing', 'Yangilanmoqda...') : t('common.refresh', 'Yangilash')}
              </span>
            </Button>
            <Button onClick={() => navigate('/teacher/attendance')} icon={CheckCircle2}>
              {t('attendance.markAttendance', 'Davomat olish')}
            </Button>
          </>
        }
      />

      {error && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-500/20 dark:bg-red-500/10 dark:text-red-300">
          <div className="flex items-center gap-2.5">
            <AlertCircle className="h-5 w-5 shrink-0" />
            <span>{error}</span>
          </div>
          <Button onClick={() => loadData(true)} size="sm" variant="danger">
            {t('common.retry', 'Retry')}
          </Button>
        </div>
      )}

      <QuickActions
        items={[
          { label: t('dashboard.addNewStudentQuick', "Yangi o'quvchi qo'shish"), icon: UserPlus, onClick: () => navigate('/teacher/students/create') },
          { label: t('grades.addGrade', 'Baho qo‘yish'), icon: Award, onClick: () => navigate('/teacher/grades') },
          { label: t('nav.chat', 'Guruh chatlari'), icon: MessageSquare, onClick: () => navigate('/teacher/chat') },
          { label: t('dashboard.mySchedule', 'Dars jadvali'), icon: Calendar, onClick: () => navigate('/teacher/schedule') },
        ]}
      />

      <div className="stagger grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <StatCard
          label={t('dashboard.assignedGroups', 'Biriktirilgan guruhlar')}
          value={Number(teacherData.myGroupsCount) || 0}
          icon={Layers}
          tone="blue"
          onClick={() => navigate('/teacher/groups')}
        />
        <StatCard
          label={t('dashboard.enrolledStudents', 'Faol o‘quvchilar')}
          value={Number(teacherData.totalStudentsCount) || 0}
          icon={Users}
          tone="emerald"
          onClick={() => navigate('/teacher/students')}
        />
        <StatCard
          label={t('dashboard.yearlyTotalStudents', 'Umumiy yakun (Yillik Itog)')}
          value={Number(teacherData.overallTotalStudentsCount ?? teacherData.totalStudentsCount) || 0}
          hint={`${Number(teacherData.totalStudentsCount) || 0} faol • ${Number(teacherData.pausedStudentsCount) || 0} to‘xtatilgan • ${Number(teacherData.archivedStudentsCount) || 0} arxiv`}
          icon={Award}
          tone="violet"
          onClick={() => navigate('/teacher/students?scope=all')}
        />
        <StatCard
          label={t('dashboard.todayLessons', 'Bugungi darslar')}
          value={todayLessons.length}
          icon={Clock}
          tone="amber"
          onClick={() => navigate('/teacher/schedule')}
        />
      </div>

      {/* Middle Section: My Groups List & Today's Lessons */}
      <div className="grid grid-cols-1 gap-4 sm:gap-6 lg:grid-cols-3">
        {/* My Groups List with Student Counts (2 cols) */}
        <div className="min-w-0 space-y-4 sm:space-y-6 lg:col-span-2">
          <Card
            title={t('dashboard.myGroups', 'Mening guruhlarim')}
            subtitle={t('dashboard.myGroupsSubtitle', 'Sizga biriktirilgan faol o‘quv guruhlari')}
            headerAction={
              <Button
                onClick={() => navigate('/teacher/groups')}
                variant="ghost"
                size="sm"
                className="text-xs text-brand-navy dark:text-blue-400 font-semibold"
              >
                {t('dashboard.manageGroupsLink', 'Guruhlarni boshqarish →')}
              </Button>
            }
          >
            {teacherData.myGroups.length === 0 ? (
              <EmptyState
                icon={Layers}
                title={t('dashboard.noGroupsAssigned', 'Hali guruhlar biriktirilmagan')}
                description={t('dashboard.noGroupsAssignedDesc', 'Ma‘muriyat sizga o‘quv guruhlarini biriktirganda, ular bu yerda ko‘rinadi.')}
              />
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {teacherData.myGroups.map((grp) => (
                  <div
                    key={grp.id}
                    className="p-4 rounded-xl border border-gray-100 dark:border-gray-800 bg-gray-50/40 dark:bg-surface-dark-tertiary/20 hover:border-brand-navy/30 dark:hover:border-blue-500/30 transition-all flex flex-col justify-between"
                  >
                    <div>
                      <div className="flex items-center justify-between mb-2">
                        <span
                          className="px-2 py-0.5 rounded text-[11px] font-semibold text-white"
                          style={{ backgroundColor: grp.courseColor }}
                        >
                          {grp.courseName}
                        </span>
                        <Badge variant="primary" size="sm">
                          {t('dashboard.roomNumber', { room: grp.room, defaultValue: `${grp.room}-xona` })}
                        </Badge>
                      </div>
                      <h4 className="text-base font-bold text-gray-900 dark:text-white">
                        {grp.name}
                      </h4>
                    </div>

                    <div className="mt-4 pt-3 border-t border-gray-100 dark:border-gray-800/80 flex items-center justify-between text-xs">
                      <span className="text-gray-500 dark:text-gray-400 flex items-center gap-1.5 font-medium">
                        <Users className="w-3.5 h-3.5 text-blue-700 dark:text-blue-300" />
                        {t('dashboard.studentsCapacity', { count: grp.studentCount, capacity: grp.capacity, defaultValue: `${grp.studentCount} / ${grp.capacity} talaba` })}
                      </span>
                      <button
                        type="button"
                        onClick={() => navigate(`/teacher/groups/${grp.id}`)}
                        className="text-blue-700 dark:text-blue-300 font-semibold hover:underline flex items-center gap-1 cursor-pointer"
                      >
                        {t('common.details', 'Batafsil')} <ArrowRight className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>

          {/* Today's Lessons */}
          <Card
            title={t('dashboard.todayLessons', "Bugungi darslar")}
            subtitle={t('dashboard.todayLessonsSubtitle', "Bugungi taqvimingizdagi rejalashtirilgan darslar")}
          >
            {todayLessons.length === 0 ? (
              <EmptyState
                icon={Calendar}
                title={t('dashboard.noClassesScheduledToday', "Bugun darslar rejalashtirilmagan")}
                description={t('dashboard.noClassesScheduledTodayDesc', "Bugungi kunda siz uchun o‘quv mashg‘ulotlari belgilanmagan.")}
              />
            ) : (
              <div className="divide-y divide-gray-100 dark:divide-gray-800 -mx-5 -my-5">
                {todayLessons.map((l) => (
                  <div
                    key={l.id}
                    className="p-3.5 sm:p-4.5 flex items-start sm:items-center justify-between gap-3 hover:bg-gray-50/70 dark:hover:bg-surface-dark-tertiary/40 transition-colors"
                  >
                    <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
                      <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-400 flex items-center justify-center font-bold text-xs shrink-0 mt-0.5 sm:mt-0 shadow-2xs">
                        <Clock className="w-4 h-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
                          <h4 className="text-sm font-bold text-gray-900 dark:text-white truncate max-w-[200px] sm:max-w-xs" title={l.groupName || l.title}>
                            {l.groupName || l.title}
                          </h4>
                          {l.courseName && (
                            <span
                              className="px-2 py-0.5 rounded-md text-[10px] font-bold text-white shadow-2xs shrink-0"
                              style={{ backgroundColor: l.courseColor || '#123D78' }}
                            >
                              {l.courseName}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-gray-500 dark:text-gray-400 mt-1 flex items-center gap-1.5 flex-wrap">
                          <span className="font-medium text-gray-700 dark:text-gray-300">
                            {l.room ? (String(l.room).toLowerCase().includes('xona') ? l.room : `${l.room}-xona`) : t('dashboard.noRoom')}
                          </span>
                          <span className="text-gray-300 dark:text-gray-600">&bull;</span>
                          <span className="text-gray-500 dark:text-gray-400">
                            {t('dashboard.regularLesson')}
                          </span>
                        </p>
                      </div>
                    </div>

                    <div className="text-right shrink-0 flex flex-col items-end gap-1">
                      <span className="inline-flex items-center px-2 py-0.5 rounded-lg bg-gray-100 dark:bg-surface-dark-tertiary text-xs font-bold text-gray-800 dark:text-gray-200 font-mono tracking-tight shadow-2xs">
                        {l.startTime} - {l.endTime}
                      </span>
                      <Button
                        onClick={() => navigate(`/teacher/attendance?lessonId=${l.id}`)}
                        size="sm"
                        variant="primary"
                        className="mt-1 text-xs py-1 px-2.5 font-bold shadow-xs cursor-pointer"
                      >
                        {t('dashboard.takeAttendance', 'Davomat olish')}
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>

        {/* Right Column: Upcoming Schedule & Recent Grades Given (1 col) */}
        <div className="min-w-0 space-y-4 sm:space-y-6">
          {/* Upcoming Schedule */}
          <Card
            title={t('dashboard.upcomingLessons', 'Kutilayotgan darslar')}
            subtitle={t('dashboard.upcomingClassesSubtitle', 'Yaqin kunlardagi dars mashg‘ulotlari')}
          >
            {upcomingSchedule.length === 0 ? (
              <EmptyState
                icon={Calendar}
                title={t('dashboard.noUpcomingClasses', 'Kutilayotgan darslar yo‘q')}
                description={t('dashboard.noUpcomingClassesDesc', 'Bu hafta uchun boshqa rejalashtirilgan darslar topilmadi.')}
              />
            ) : (
              <div className="space-y-3">
                {upcomingSchedule.map((item) => (
                  <div
                    key={item.id}
                    className="p-3 rounded-xl border border-gray-100 dark:border-gray-800 bg-gray-50/50 dark:bg-surface-dark-tertiary/20"
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-xs font-bold text-gray-900 dark:text-white">
                        {item.title}
                      </span>
                      <span className="text-[11px] font-semibold text-brand-navy dark:text-blue-400">
                        {item.lesson_date}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-gray-500 dark:text-gray-400">
                      <span className="truncate">{item.groups?.name || t('dashboard.group')}</span>
                      <span>
                        {item.start_time?.slice(0, 5)} - {item.end_time?.slice(0, 5)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>

          {/* Recent Grades Given */}
          <Card
            title={t('dashboard.recentGradesGiven', 'So‘nggi qo‘yilgan baholar')}
            subtitle={t('dashboard.recentGradesSubtitle', 'Baholar jurnaliga kiritilgan so‘nggi ballar')}
            headerAction={
              <Button
                onClick={() => navigate('/teacher/grades')}
                variant="ghost"
                size="sm"
                className="text-xs text-brand-navy dark:text-blue-400 font-semibold"
              >
                {t('dashboard.gradebookLink', 'Baholar jurnali →')}
              </Button>
            }
          >
            {recentGrades.length === 0 ? (
              <EmptyState
                icon={Award}
                title={t('dashboard.noGradesRecorded', 'Hali baholar qayd etilmagan')}
                description={t('dashboard.noGradesRecordedDesc', 'O‘quvchilarga qo‘yilgan baholar bu yerda ko‘rinadi.')}
              />
            ) : (
              <div className="space-y-3">
                {recentGrades.map((g) => {
                  const studentName = g.student
                    ? `${g.student.first_name} ${g.student.last_name}`
                    : t('dashboard.student');
                  return (
                    <div
                      key={g.id}
                      className="p-3 rounded-xl border border-gray-100 dark:border-gray-800 bg-gray-50/50 dark:bg-surface-dark-tertiary/20 flex items-center justify-between"
                    >
                      <div>
                        <h4 className="text-xs font-bold text-gray-900 dark:text-white">
                          {studentName}
                        </h4>
                        <p className="text-[11px] text-gray-500 dark:text-gray-400">
                          {g.lesson?.title || 'Dars'}
                        </p>
                      </div>

                      <div className="flex items-center gap-2">
                        <span className="w-8 h-8 rounded-lg bg-blue-50 dark:bg-blue-900/40 text-brand-navy dark:text-blue-300 font-black text-sm flex items-center justify-center">
                          {g.grade_value}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>
        </div>
      </div>

    </div>
  );
}
