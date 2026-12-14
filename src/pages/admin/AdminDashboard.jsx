import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Users,
  GraduationCap,
  Layers,
  BookOpen,
  Calendar,
  Clock,
  UserPlus,
  PlusCircle,
  FileSpreadsheet,
  AlertCircle,
  RefreshCw,
  Megaphone,
} from 'lucide-react';
import useAuth from '@/hooks/useAuth';
import dashboardService from '@/services/dashboardService';
import { localStore } from '@/lib/localStore';
import Card from '@/components/ui/Card';
import Button from '@/components/ui/Button';
import Badge from '@/components/ui/Badge';
import EmptyState from '@/components/ui/EmptyState';
import PageHeader from '@/components/ui/PageHeader';
import StatCard from '@/components/ui/StatCard';
import QuickActions from '@/components/ui/QuickActions';
import { PageSkeleton } from '@/components/ui/Skeleton';
import { formatToday } from '@/utils/dateLocale';

export default function AdminDashboard() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { user, profile } = useAuth();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);

  const [stats, setStats] = useState({
    totalStudents: 0,
    totalTeachers: 0,
    totalGroups: 0,
    activeGroups: 0,
    totalCourses: 0,
  });

  const [todaySchedule, setTodaySchedule] = useState([]);
  const [recentEnrollments, setRecentEnrollments] = useState([]);

  const userName =
    profile?.first_name ||
    profile?.full_name ||
    user?.user_metadata?.first_name ||
    user?.email?.split('@')[0] ||
    'Administrator';

  const loadData = async (isManual = false, isSilent = false) => {
    try {
      if (isManual) setRefreshing(true);
      else if (!isSilent) setLoading(true);
      setError(null);

      if (!isSilent) {
        await localStore.syncWithServer(isManual).catch(() => {});
      }

      const [adminStats, lessons, enrollments] = await Promise.all([
        dashboardService.getAdminStats(),
        dashboardService.getTodayLessons(user?.id, 'admin'),
        dashboardService.getRecentEnrollments(5),
      ]);

      setStats(adminStats);
      setTodaySchedule(lessons);
      setRecentEnrollments(enrollments);
    } catch (err) {
      console.error('Admin dashboard error:', err);
      if (!isSilent) {
        setError(err.message || 'Failed to load administrator metrics');
      }
    } finally {
      if (!isSilent) setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [user?.id]);

  useEffect(() => {
    const handleSync = () => {
      loadData(false, true);
    };
    window.addEventListener('educo-data-sync', handleSync);
    window.addEventListener('educo-branch-change', handleSync);
    return () => {
      window.removeEventListener('educo-data-sync', handleSync);
      window.removeEventListener('educo-branch-change', handleSync);
    };
  }, []);

  if (loading) {
    return <PageSkeleton stats={4} />;
  }

  const statCards = [
    {
      title: t('dashboard.totalStudents', 'Jami talabalar'),
      value: stats.totalStudents,
      icon: GraduationCap,
      tone: 'blue',
      trend: t('dashboard.activeStudentsTrend', 'Faol o‘quvchilar'),
      onClick: () => navigate('/admin/users?role=student'),
    },
    {
      title: t('dashboard.totalTeachers', "Jami o'qituvchilar"),
      value: stats.totalTeachers,
      icon: Users,
      tone: 'amber',
      trend: t('dashboard.activeTeachersTrend', 'Guruhlarga biriktirilgan'),
      onClick: () => navigate('/admin/users?role=teacher'),
    },
    {
      title: t('dashboard.totalGroups', 'Jami guruhlar'),
      value: stats.totalGroups,
      icon: Layers,
      tone: 'violet',
      trend: `${stats.activeGroups} ${t('common.active', 'faol').toLowerCase()}`,
      onClick: () => navigate('/admin/groups'),
    },
    {
      title: t('dashboard.totalCourses', 'Jami kurslar'),
      value: stats.totalCourses,
      icon: BookOpen,
      tone: 'sky',
      trend: t('dashboard.coursesTrend', 'Barcha yo‘nalishlar'),
      onClick: () => navigate('/admin/courses'),
    },
  ];

  return (
    <div className="space-y-6 sm:space-y-8">
      <PageHeader
        eyebrow={formatToday(i18n.language)}
        title={t('dashboard.welcome', { name: userName, defaultValue: `Xush kelibsiz, ${userName}` })}
        description={t('dashboard.adminBannerSubtitle', 'Akademik jarayonlar, o‘qituvchilar dars jadvali va talabalar qabuli markazi.')}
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
            <Button onClick={() => navigate('/admin/groups/create')} icon={PlusCircle}>
              {t('groups.createGroup', 'Yangi guruh yaratish')}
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
          { label: t('users.createStudent', "Yangi o'quvchi qo'shish"), icon: UserPlus, onClick: () => navigate('/admin/users/create?role=student') },
          { label: t('users.createTeacher', "O'qituvchi qo'shish"), icon: UserPlus, onClick: () => navigate('/admin/users/create?role=teacher') },
          { label: t('schedule.title', 'Dars jadvali'), icon: Calendar, onClick: () => navigate('/admin/schedule') },
          { label: t('attendance.title', 'Davomat markazi'), icon: FileSpreadsheet, onClick: () => navigate('/admin/attendance') },
          { label: t('announcements.newAnnouncement', "E'lon berish"), icon: Megaphone, onClick: () => navigate('/admin/announcements') },
        ]}
      />

      <div className="stagger grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {statCards.map((item) => (
          <StatCard
            key={item.title}
            label={item.title}
            value={Number(item.value) || 0}
            hint={item.trend}
            icon={item.icon}
            tone={item.tone}
            onClick={item.onClick}
          />
        ))}
      </div>

      {/* Main Grid: Today's Schedule & Recent Enrollments */}
      <div className="grid grid-cols-1 gap-4 sm:gap-6 lg:grid-cols-3">
        {/* Today's Schedule (2 cols) - Glides in from Left */}
        <div className="lg:col-span-2 space-y-4 animate-slide-up-soft [animation-delay:120ms]">
          <Card
            title={t('dashboard.todayLessons', 'Bugungi darslar')}
            subtitle={t('dashboard.todayTimelineSubtitle', 'Bugungi kunda o‘tkaziladigan darslar grafigi')}
            headerAction={
              <Button
                onClick={() => navigate('/admin/schedule')}
                variant="ghost"
                size="sm"
                className="text-xs text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 font-semibold"
              >
                {t('dashboard.scheduleGrid', 'To‘liq jadval →')}
              </Button>
            }
          >
            {todaySchedule.length === 0 ? (
              <EmptyState
                icon={Calendar}
                title={t('dashboard.noLessonsToday', 'Bugun darslar rejalashtirilmagan')}
                description={t('dashboard.noLessonsFoundDesc', 'Bugungi sana uchun faol dars mashg‘ulotlari topilmadi.')}
                actionText={t('schedule.addLesson', 'Dars rejalashtirish')}
                onAction={() => navigate('/admin/schedule')}
              />
            ) : (
              <div className="divide-y divide-gray-100 dark:divide-gray-800 -mx-5 -my-5">
                {todaySchedule.map((lesson) => (
                  <div
                    key={lesson.id}
                    className="p-3.5 sm:p-4.5 flex items-start sm:items-center justify-between gap-3 hover:bg-gray-50/70 dark:hover:bg-surface-dark-tertiary/40 transition-colors"
                  >
                    <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
                      <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-blue-500/10 dark:bg-blue-500/20 text-blue-600 dark:text-blue-400 flex items-center justify-center font-bold text-xs shrink-0 mt-0.5 sm:mt-0 shadow-2xs">
                        <Clock className="w-4 h-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
                          <h4 className="text-sm font-bold text-gray-900 dark:text-white truncate max-w-[200px] sm:max-w-xs" title={lesson.groupName || lesson.title}>
                            {lesson.groupName || lesson.title}
                          </h4>
                          {lesson.courseName && (
                            <span
                              className="px-2 py-0.5 rounded-md text-[10px] font-bold text-white shadow-2xs shrink-0"
                              style={{ backgroundColor: lesson.courseColor || '#123D78' }}
                            >
                              {lesson.courseName}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-gray-500 dark:text-gray-400 mt-1 flex items-center gap-1.5 flex-wrap">
                          <span className="font-medium text-gray-700 dark:text-gray-300">
                            {lesson.room ? (lesson.room.toLowerCase().includes('xona') ? lesson.room : `${lesson.room}-xona`) : t('dashboard.noRoom')}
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
                        {lesson.startTime} - {lesson.endTime}
                      </span>
                      <Badge
                        variant={lesson.status === 'completed' ? 'success' : 'primary'}
                        size="sm"
                        className="font-bold text-[10px]"
                      >
                        {lesson.status === 'completed' ? t('common.completed', 'Tugallangan') : t('common.active', 'Faol')}
                      </Badge>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>

        {/* Recent Enrollments (1 col) - Glides in from Right */}
        <div className="animate-slide-up-soft [animation-delay:160ms]">
          <Card
            title={t('dashboard.recentEnrollments', 'So‘nggi qabullar')}
            subtitle={t('dashboard.enrollmentSubtitle', 'Guruhlarga qabul qilingan so‘nggi o‘quvchilar')}
            headerAction={
              <Button
                onClick={() => navigate('/admin/groups')}
                variant="ghost"
                size="sm"
                className="text-xs text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 font-semibold"
              >
                {t('common.viewAll', 'Barchasini ko‘rish →')}
              </Button>
            }
          >
            {recentEnrollments.length === 0 ? (
              <EmptyState
                icon={Users}
                title={t('dashboard.noRecentEnrollments', 'So‘nggi qabullar yo‘q')}
                description={t('dashboard.noEnrollmentsDesc', 'Kurslarga qabul qilingan talabalar bu yerda aks etadi.')}
              />
            ) : (
              <div className="space-y-3">
                {recentEnrollments.map((enr) => {
                  const student = enr.profiles;
                  const group = enr.groups;
                  const fullName = student ? `${student.first_name || ''} ${student.last_name || ''}`.trim() : t('dashboard.student');
                  return (
                    <div
                      key={enr.id}
                      className="flex items-center justify-between p-3 rounded-xl border border-gray-100 dark:border-gray-800 bg-gray-50/50 dark:bg-surface-dark-tertiary/20 hover:border-blue-500/20 dark:hover:border-blue-500/30 transition-colors"
                    >
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-full bg-blue-500/15 dark:bg-blue-500/25 text-blue-700 dark:text-blue-300 flex items-center justify-center font-bold text-xs uppercase">
                          {fullName.charAt(0)}
                        </div>
                        <div>
                          <h4 className="text-xs font-bold text-gray-900 dark:text-white">
                            {fullName}
                          </h4>
                          <p className="text-[11px] text-gray-500 dark:text-gray-400">
                            {t('dashboard.enrolledIn', { group: group?.name || t('dashboard.group') })}
                          </p>
                        </div>
                      </div>

                      <Badge variant="success" size="sm">
                        {t('common.active', 'Faol')}
                      </Badge>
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
