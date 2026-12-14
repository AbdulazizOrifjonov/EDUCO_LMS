import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Users,
  GraduationCap,
  ShieldCheck,
  Layers,
  CheckCircle2,
  BookOpen,
  Calendar,
  Clock,
  Activity,
  PlusCircle,
  FileText,
  ClipboardCheck,
  AlertCircle,
  RefreshCw,
} from 'lucide-react';
import useAuth from '@/hooks/useAuth';
import dashboardService from '@/services/dashboardService';
import { localStore } from '@/lib/localStore';
import Card from '@/components/ui/Card';
import Button from '@/components/ui/Button';
import Badge from '@/components/ui/Badge';
import EmptyState from '@/components/ui/EmptyState';
import OwnerAnalyticsCharts from '@/components/owner/OwnerAnalyticsCharts';
import PageHeader from '@/components/ui/PageHeader';
import StatCard from '@/components/ui/StatCard';
import { PageSkeleton } from '@/components/ui/Skeleton';
import QuickActions from '@/components/ui/QuickActions';
import { formatToday } from '@/utils/dateLocale';

// Attendance bars are tinted by outcome: green (>= 90%), amber (>= 75%), rose (below).
const attendanceBarColor = (rate) => {
  const r = Number(rate) || 0;
  if (r >= 90) return 'linear-gradient(to top, #059669, #34d399)';
  if (r >= 75) return 'linear-gradient(to top, #d97706, #fbbf24)';
  return 'linear-gradient(to top, #e11d48, #fb7185)';
};

export default function OwnerDashboard() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { user, profile } = useAuth();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);

  const [stats, setStats] = useState({
    totalStudents: 0,
    totalTeachers: 0,
    totalAdmins: 0,
    totalGroups: 0,
    activeGroups: 0,
    totalCourses: 0,
  });

  const [todayLessons, setTodayLessons] = useState([]);
  const [recentActivity, setRecentActivity] = useState([]);
  const [attendanceChart, setAttendanceChart] = useState([]);
  const [analytics, setAnalytics] = useState(null);

  const userName =
    profile?.first_name ||
    profile?.full_name ||
    user?.user_metadata?.first_name ||
    user?.email?.split('@')[0] ||
    'Owner';

  const loadDashboardData = async (isManualRefresh = false, isSilent = false) => {
    try {
      if (isManualRefresh) setRefreshing(true);
      else if (!isSilent) setLoading(true);
      setError(null);

      if (!isSilent) {
        await localStore.syncWithServer(isManualRefresh).catch(() => {});
      }

      const [statsData, lessonsData, activityData, weeklyAtt, analyticsData] = await Promise.all([
        dashboardService.getOwnerStats(),
        dashboardService.getTodayLessons(user?.id, 'owner'),
        dashboardService.getRecentActivity(6),
        dashboardService.getWeeklyAttendanceSummary(),
        dashboardService.getOwnerAnalyticsData ? dashboardService.getOwnerAnalyticsData() : null,
      ]);

      setStats(statsData);
      setTodayLessons(lessonsData);
      setRecentActivity(activityData);
      setAttendanceChart(weeklyAtt);
      setAnalytics(analyticsData);
    } catch (err) {
      console.error('Owner dashboard data error:', err);
      if (!isSilent) {
        setError(err.message || 'Failed to fetch dashboard data');
      }
    } finally {
      if (!isSilent) setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadDashboardData();
  }, [user?.id]);

  useEffect(() => {
    const handleSync = () => {
      loadDashboardData(false, true);
    };
    window.addEventListener('educo-data-sync', handleSync);
    window.addEventListener('educo-branch-change', handleSync);
    return () => {
      window.removeEventListener('educo-data-sync', handleSync);
      window.removeEventListener('educo-branch-change', handleSync);
    };
  }, []);

  if (loading) {
    return <PageSkeleton stats={6} />;
  }

  const avgAttendance =
    attendanceChart.length > 0
      ? attendanceChart.reduce((acc, curr) => acc + Number(curr.rate || 0), 0) / attendanceChart.length
      : null;

  // Definition for the 6 stats cards
  const statsCards = [
    {
      title: t('dashboard.totalStudents', 'Jami talabalar'),
      value: stats.totalStudents,
      icon: GraduationCap,
      tone: 'blue',
      trend: t('dashboard.activeStudentsTrend', 'Faol o‘quvchilar'),
      trendUp: true,
      onClick: () => navigate('/owner/users?role=student'),
    },
    {
      title: t('dashboard.totalTeachers', "Jami o'qituvchilar"),
      value: stats.totalTeachers,
      icon: Users,
      tone: 'amber',
      trend: t('dashboard.activeTeachersTrend', 'Guruhlarga biriktirilgan'),
      trendUp: true,
      onClick: () => navigate('/owner/users?role=teacher'),
    },
    {
      title: t('dashboard.totalAdmins', 'Jami administratorlar'),
      value: stats.totalAdmins,
      icon: ShieldCheck,
      tone: 'violet',
      trend: t('dashboard.adminsTrend', 'Markaz boshqaruvi'),
      trendUp: true,
      onClick: () => navigate('/owner/users?role=admin'),
    },
    {
      title: t('dashboard.totalGroups', 'Jami guruhlar'),
      value: stats.totalGroups,
      icon: Layers,
      tone: 'sky',
      trend: `${stats.activeGroups} ${t('common.active', 'faol').toLowerCase()}`,
      trendUp: true,
      onClick: () => navigate('/owner/groups'),
    },
    {
      title: t('dashboard.activeGroups', 'Faol guruhlar'),
      value: stats.activeGroups,
      icon: CheckCircle2,
      tone: 'emerald',
      trend: t('dashboard.operationalTrend', 'Darslar davom etmoqda'),
      trendUp: true,
      onClick: () => navigate('/owner/groups?status=active'),
    },
    {
      title: t('dashboard.totalCourses', 'Jami kurslar'),
      value: stats.totalCourses,
      icon: BookOpen,
      tone: 'rose',
      trend: t('dashboard.coursesTrend', 'Barcha yo‘nalishlar'),
      trendUp: true,
      onClick: () => navigate('/owner/courses'),
    },
  ];

  return (
    <div className="space-y-6 sm:space-y-8">
      <PageHeader
        eyebrow={formatToday(i18n.language)}
        title={t('dashboard.welcome', { name: userName, defaultValue: `Xush kelibsiz, ${userName}` })}
        description={t('dashboard.ownerBannerSubtitle', "O'quvchilar, kurslar, dars jadvallari va o'quv markazi samaradorligining kunlik hisoboti.")}
        actions={
          <>
            <Button variant="secondary"
              aria-label={t('common.refresh', 'Yangilash')} onClick={() => loadDashboardData(true)} disabled={refreshing} icon={RefreshCw} className={refreshing ? '[&_svg]:animate-spin' : ''}>
              <span className="hidden sm:inline">
                {refreshing ? t('common.refreshing', 'Yangilanmoqda...') : t('common.refresh', 'Yangilash')}
              </span>
            </Button>
            <Button onClick={() => navigate('/owner/attendance')} icon={ClipboardCheck}>
              {t('nav.attendance', 'Davomat')}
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
          <Button onClick={() => loadDashboardData(true)} size="sm" variant="danger">
            {t('common.retry', 'Retry')}
          </Button>
        </div>
      )}

      {/* Quick actions */}
      <QuickActions
        items={[
          { label: t('users.createStudent', "Yangi o'quvchi qo'shish"), icon: PlusCircle, onClick: () => navigate('/owner/users?role=student') },
          { label: t('users.createTeacher', "O'qituvchi qo'shish"), icon: PlusCircle, onClick: () => navigate('/owner/users?role=teacher') },
          { label: t('groups.createGroup', 'Guruh yaratish'), icon: PlusCircle, onClick: () => navigate('/owner/groups') },
          { label: t('nav.courses', 'Kurslar'), icon: BookOpen, onClick: () => navigate('/owner/courses') },
          { label: t('reports.title', 'Hisobotlar'), icon: FileText, onClick: () => navigate('/owner/reports') },
        ]}
      />

      {/* Key metrics */}
      <div className="stagger grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 2xl:grid-cols-6">
        {statsCards.map((item) => (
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

      {/* Interactive Executive Analytics & Visual Charts Suite */}
      <OwnerAnalyticsCharts analytics={analytics} />

      {/* Middle Section: Today's Lessons & Weekly Attendance Bar Chart */}
      <div className="grid grid-cols-1 gap-4 sm:gap-6 lg:grid-cols-3">
        {/* Today's Lessons (2 cols) - Glides in from Left */}
        <div className="lg:col-span-2 space-y-4 animate-slide-up-soft [animation-delay:120ms]">
          <Card
            title={t('dashboard.todayLessons', 'Bugungi darslar')}
            subtitle={t('dashboard.scheduledToday', `Bugungi rejalashtirilgan mashg‘ulotlar (${new Date().toLocaleDateString()})`)}
            headerAction={
              <Button
                onClick={() => navigate('/owner/schedule')}
                variant="ghost"
                size="sm"
                className="text-xs text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 font-semibold"
              >
                {t('dashboard.viewFullSchedule', 'To‘liq jadval →')}
              </Button>
            }
          >
            {todayLessons.length === 0 ? (
              <EmptyState
                icon={Calendar}
                title={t('dashboard.noLessonsToday', 'Bugun darslar rejalashtirilmagan')}
                description={t('dashboard.noLessonsDesc', 'Barcha darslar yakunlangan yoki bugungi kun uchun o‘quv mashg‘uloti belgilanmagan.')}
                actionText={t('nav.schedule', 'Dars jadvali')}
                onAction={() => navigate('/owner/schedule')}
              />
            ) : (
              <div className="divide-y divide-gray-100 dark:divide-gray-800 -mx-5 -my-5">
                {todayLessons.map((lesson) => (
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
                            {lesson.room ? (lesson.room.toLowerCase().includes('xona') ? lesson.room : `${lesson.room}-xona`) : t('dashboard.noRoom', 'Xona belgilanmagan')}
                          </span>
                          <span className="text-gray-300 dark:text-gray-600">&bull;</span>
                          <span className="text-gray-500 dark:text-gray-400">
                            {t('dashboard.regularLesson', 'Dars mashg‘uloti')}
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

        {/* Weekly Attendance Overview Bar Chart Placeholder (1 col) - Glides in from Right */}
        <div className="animate-slide-up-soft [animation-delay:180ms]">
          <Card
            title={t('dashboard.attendanceOverview', 'Davomat ko‘rsatkichlari')}
            subtitle={t('dashboard.attendanceSubtitle', 'Barcha guruhlar bo‘yicha haftalik davomat')}
            headerAction={
              avgAttendance !== null ? (
                <Badge variant={avgAttendance >= 90 ? 'success' : avgAttendance >= 75 ? 'warning' : 'danger'} size="sm" className="tabular-nums">
                  {avgAttendance.toFixed(1)}%
                </Badge>
              ) : null
            }
          >
            {attendanceChart.length === 0 ? (
              <EmptyState
                icon={Activity}
                title={t('dashboard.noAttendanceData', 'Hali davomat ma’lumoti yo‘q')}
                description={t('dashboard.noAttendanceDataDesc', 'Bu filialda davomat qayd etilgandan so‘ng haftalik ko‘rsatkichlar shu yerda ko‘rinadi.')}
              />
            ) : (
            <div className="space-y-4">
              <div className="h-44 flex items-end justify-between gap-2 pt-6 px-2">
                {attendanceChart.map((bar, idx) => (
                  <div key={idx} className="flex-1 flex flex-col items-center gap-2 group cursor-pointer">
                    <span className="text-[10px] font-bold text-blue-600 dark:text-blue-400 opacity-0 group-hover:opacity-100 transition-opacity duration-200">
                      {bar.rate}%
                    </span>
                    <div className="w-full bg-gray-100 dark:bg-surface-dark-tertiary rounded-t-lg h-32 relative overflow-hidden flex items-end">
                      <div
                        className="w-full rounded-t-md transition-[filter] duration-300 group-hover:brightness-110 relative flex flex-col justify-start animate-bar-grow"
                        style={{
                          height: `${bar.rate}%`,
                          background: attendanceBarColor(bar.rate),
                          animationDelay: `${idx * 80}ms`,
                        }}
                      >
                      </div>
                    </div>
                    <span className="text-xs font-medium text-gray-600 dark:text-gray-400 group-hover:text-gray-900 dark:group-hover:text-white transition-colors">
                      {bar.day}
                    </span>
                  </div>
                ))}
              </div>

              <div className="pt-4 border-t border-gray-100 dark:border-gray-800 flex items-center justify-between text-xs text-gray-500 dark:text-gray-400">
                <span className="flex items-center gap-1.5 font-medium text-blue-700 dark:text-blue-300">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                  {t('dashboard.targetRate', 'Maqsad: 90%+')}
                </span>
                <span className="font-semibold text-gray-900 dark:text-white">
                  {t('dashboard.avgRate', 'O‘rtacha ko‘rsatkich:')}{' '}
                  {avgAttendance !== null ? `${avgAttendance.toFixed(1)}%` : '—'}
                </span>
              </div>
            </div>
            )}
          </Card>
        </div>
      </div>

      {/* Bottom Section: Recent Activity Feed - Rises softly from bottom */}
      <div className="animate-slide-up-soft [animation-delay:240ms]">
        <Card
          title={t('dashboard.recentActivity', 'Recent Activity Feed')}
          subtitle={t('dashboard.activitySubtitle', 'System audit events, user activations, and enrollments')}
        >
          {recentActivity.length === 0 ? (
            <EmptyState
              icon={Activity}
              title={t('dashboard.noActivity', 'No recent activity logged')}
              description={t('dashboard.noActivityDesc', 'New system actions and registrations will automatically appear here.')}
            />
          ) : (
            <div className="space-y-3">
              {recentActivity.map((act) => (
                <div
                  key={act.id}
                  className="flex items-center justify-between p-3.5 rounded-xl border border-gray-100 dark:border-gray-800/80 bg-gray-50/50 dark:bg-surface-dark-tertiary/20 hover:border-blue-500/20 dark:hover:border-blue-500/30 transition-colors"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-lg bg-blue-500/15 dark:bg-emerald-500/20 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                      <Activity className="w-4 h-4" />
                    </div>
                    <div>
                      <h4 className="text-xs font-bold text-gray-900 dark:text-white">
                        {act.title}
                      </h4>
                      <p className="text-xs text-gray-500 dark:text-gray-400">
                        {act.description} &bull; <span className="font-medium">{act.user}</span>
                      </p>
                    </div>
                  </div>

                  <span className="text-[11px] text-gray-400 dark:text-gray-500 whitespace-nowrap ml-3">
                    {new Date(act.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </span>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
