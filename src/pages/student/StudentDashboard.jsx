import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Calendar, Clock, Award, BookOpen, MessageSquare, Bell, AlertCircle, RefreshCw, CheckSquare, ClipboardList, Star } from 'lucide-react';
import useAuth from '@/hooks/useAuth';
import dashboardService from '@/services/dashboardService';
import Card from '@/components/ui/Card';
import Button from '@/components/ui/Button';
import Badge from '@/components/ui/Badge';
import EmptyState from '@/components/ui/EmptyState';
import PageHeader from '@/components/ui/PageHeader';
import QuickActions from '@/components/ui/QuickActions';
import { PageSkeleton } from '@/components/ui/Skeleton';
import { formatToday, formatDate } from '@/utils/dateLocale';

export default function StudentDashboard() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { user, profile } = useAuth();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);

  const [studentData, setStudentData] = useState({
    currentGroup: null,
    grades: [],
    attendanceSummary: {
      total: 0,
      present: 0,
      late: 0,
      absent: 0,
      excused: 0,
      presentPercent: 100,
      latePercent: 0,
      absentPercent: 0,
      rate: 100,
    },
    homeworkDeadlines: [],
    announcements: [],
  });

  const [todaySchedule, setTodaySchedule] = useState([]);

  const studentName =
    profile?.first_name ||
    profile?.full_name ||
    user?.user_metadata?.first_name ||
    user?.email?.split('@')[0] ||
    'Student';

  const loadData = async (isManual = false, isSilent = false) => {
    try {
      if (isManual) setRefreshing(true);
      else if (!isSilent) setLoading(true);
      setError(null);

      const studentId = user?.id;

      const [statsRes, lessonsRes] = await Promise.all([
        dashboardService.getStudentStats(studentId),
        dashboardService.getTodayLessons(studentId, 'student'),
      ]);

      setStudentData(statsRes);
      setTodaySchedule(lessonsRes);
    } catch (err) {
      console.error('Student dashboard error:', err);
      if (!isSilent) {
        setError(err.message || 'Failed to load your student dashboard');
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

  const { currentGroup, enrolledGroups, grades, attendanceSummary, homeworkDeadlines, announcements } = studentData;
  const roomLabel = (room) => (room ? (String(room).toLowerCase().includes('xona') ? room : `${room}-xona`) : t('dashboard.noRoom'));

  return (
    <div className="space-y-6 sm:space-y-8">
      <PageHeader
        eyebrow={formatToday(i18n.language)}
        title={t('dashboard.welcome', { name: studentName, defaultValue: `Xush kelibsiz, ${studentName}` })}
        description={
          currentGroup
            ? t('dashboard.studentInGroup', { group: currentGroup.name, course: currentGroup.courseName })
            : t('dashboard.studentSubtitle')
        }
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
            <Button onClick={() => navigate('/student/grades')} icon={Award}>
              {t('dashboard.myGrades', 'Baholarim')}
            </Button>
          </>
        }
      />

      <QuickActions
        items={[
          { label: t('dashboard.mySchedule', 'Mening dars jadvalim'), icon: Calendar, onClick: () => navigate('/student/schedule') },
          { label: t('dashboard.myAttendance', 'Mening davomatim'), icon: CheckSquare, onClick: () => navigate('/student/attendance') },
          { label: t('nav.homework', 'Uyga vazifalari'), icon: ClipboardList, onClick: () => navigate('/student/homework') },
          { label: t('nav.materials', 'Materiallar'), icon: BookOpen, onClick: () => navigate('/student/materials') },
          { label: t('nav.teacherFeedback', 'Ustozga baho'), icon: Star, onClick: () => navigate('/student/teacher-feedback') },
        ]}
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

      <div className="grid grid-cols-1 gap-4 sm:gap-6 lg:grid-cols-3">
        {/* Current group */}
        <Card noPadding className="flex min-w-0 animate-slide-up-soft flex-col justify-between p-5 sm:p-6 [animation-delay:60ms]">
          <div>
            <div className="mb-3 flex items-center justify-between gap-2">
              <span className="text-[13px] font-medium text-gray-500 dark:text-gray-400">
                {t('dashboard.currentGroup', 'Current Group')}
              </span>
              {currentGroup && (
                <Badge variant="primary" size="sm">
                  {t('dashboard.activeCohort', 'Active Cohort')}
                </Badge>
              )}
            </div>
            {currentGroup ? (
              <>
                <h3 className="truncate text-xl font-semibold text-gray-900 dark:text-white" title={currentGroup.name}>
                  {currentGroup.name}
                </h3>
                <p className="mt-1 text-sm font-medium text-blue-700 dark:text-blue-300">{currentGroup.courseName}</p>
                <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">
                  {t('dashboard.classroomLabel', 'Dars xonasi:')}{' '}
                  <span className="font-semibold text-gray-700 dark:text-gray-300">{roomLabel(currentGroup.room)}</span>
                </p>

                {enrolledGroups && enrolledGroups.length > 1 && (
                  <div className="mt-4 border-t border-gray-100 pt-3 dark:border-white/5">
                    <span className="mb-1.5 block text-xs font-medium text-gray-500 dark:text-gray-400">
                      {t('dashboard.allYourGroups', { count: enrolledGroups.length })}
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {enrolledGroups.map((eg) => (
                        <button
                          type="button"
                          key={eg.id}
                          onClick={() => navigate('/student/group')}
                          className={`inline-flex items-center rounded-lg border px-2 py-0.5 text-[11px] font-semibold transition-colors ${
                            eg.id === currentGroup.id
                              ? 'border-blue-600 bg-blue-600 text-white'
                              : 'border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100 dark:border-blue-400/20 dark:bg-blue-500/10 dark:text-blue-300'
                          }`}
                        >
                          {eg.name}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </>
            ) : (
              <div className="py-2">
                <h3 className="text-base font-semibold text-gray-900 dark:text-white">
                  {t('dashboard.notEnrolledInGroup', 'Faol guruhga biriktirilmagan')}
                </h3>
                <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                  {t('dashboard.notEnrolledInGroupDesc', 'Guruhga qabul qilinish uchun markaz ma‘muriyatiga murojaat qiling.')}
                </p>
              </div>
            )}
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-2 border-t border-gray-100 pt-4 dark:border-white/5">
            <Button onClick={() => navigate('/student/materials')} variant="outline" size="sm" icon={BookOpen}>
              {t('dashboard.studyMaterials', 'Study Materials')}
            </Button>
            <Button onClick={() => navigate('/student/chat')} variant="ghost" size="sm" icon={MessageSquare}>
              {t('nav.chat', 'Chat')}
            </Button>
          </div>
        </Card>

        {/* Attendance summary */}
        <Card noPadding className="min-w-0 animate-slide-up-soft p-5 sm:p-6 lg:col-span-2 [animation-delay:120ms]">
          <div className="mb-5 flex items-start justify-between gap-4">
            <div className="min-w-0">
              <h3 className="text-base font-semibold text-gray-900 dark:text-white">
                {t('dashboard.myAttendance', 'Attendance Summary')}
              </h3>
              <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
                {t('dashboard.sessionsRecorded', { count: attendanceSummary.total })}
              </p>
            </div>
            <div className="shrink-0 text-end">
              <span className="stat-value text-3xl font-semibold text-gray-900 dark:text-white">{attendanceSummary.rate}%</span>
              <span className="block text-xs text-gray-500 dark:text-gray-400">{t('dashboard.overallRate', 'Overall Rate')}</span>
            </div>
          </div>

          <div className="mb-5 flex h-2.5 w-full overflow-hidden rounded-full bg-gray-100 dark:bg-white/5">
            <div
              className="animate-bar-grow h-full bg-blue-600 dark:bg-blue-500"
              style={{ width: `${attendanceSummary.presentPercent}%` }}
              title={`${t('attendance.present', 'Present')}: ${attendanceSummary.presentPercent}%`}
            />
            <div
              className="animate-bar-grow h-full bg-amber-400"
              style={{ width: `${attendanceSummary.latePercent}%` }}
              title={`${t('attendance.late', 'Late')}: ${attendanceSummary.latePercent}%`}
            />
            <div
              className="animate-bar-grow h-full bg-rose-500"
              style={{ width: `${attendanceSummary.absentPercent}%` }}
              title={`${t('attendance.absent', 'Absent')}: ${attendanceSummary.absentPercent}%`}
            />
          </div>

          <div className="grid grid-cols-3 gap-2 sm:gap-3">
            {[
              { label: t('attendance.present', 'Present'), value: attendanceSummary.present, pct: attendanceSummary.presentPercent, dot: 'bg-blue-600 dark:bg-blue-500' },
              { label: t('attendance.late', 'Late'), value: attendanceSummary.late, pct: attendanceSummary.latePercent, dot: 'bg-amber-400' },
              { label: t('attendance.absent', 'Absent'), value: attendanceSummary.absent, pct: attendanceSummary.absentPercent, dot: 'bg-rose-500' },
            ].map((row) => (
              <div key={row.label} className="min-w-0 rounded-xl border border-gray-100 bg-gray-50/70 p-3 dark:border-white/5 dark:bg-white/[0.02]">
                <span className="flex items-start gap-1.5 text-xs font-medium leading-tight text-gray-500 [overflow-wrap:anywhere] dark:text-gray-400">
                  <span className={`mt-1 h-2 w-2 shrink-0 rounded-full ${row.dot}`} />
                  {row.label}
                </span>
                <span className="mt-1 block text-lg font-semibold text-gray-900 dark:text-white">
                  {row.value} <span className="text-xs font-normal text-gray-400">({row.pct}%)</span>
                </span>
              </div>
            ))}
          </div>
        </Card>
      </div>

      {/* Main Grid: Today's Schedule & Recent Grades */}
      <div className="grid grid-cols-1 gap-4 sm:gap-6 lg:grid-cols-3">
        {/* Today's Schedule (2 cols) */}
        <div className="min-w-0 space-y-4 sm:space-y-6 lg:col-span-2">
          <Card
            title={t('dashboard.todayLessons', 'Bugungi darslar')}
            subtitle={t('dashboard.todayTimelineSubtitle', 'Bugungi kunga rejalashtirilgan o‘quv mashg‘ulotlaringiz')}
            headerAction={
              <Button
                onClick={() => navigate('/student/schedule')}
                variant="ghost"
                size="sm"
                className="text-xs text-blue-600 dark:text-blue-400 font-semibold"
              >
                {t('dashboard.mySchedule', 'Haftalik jadval')}
              </Button>
            }
          >
            {todaySchedule.length === 0 ? (
              <EmptyState
                icon={Calendar}
                title={t('dashboard.noLessonsToday', 'Bugun darslar rejalashtirilmagan')}
                description={t('dashboard.noLessonsDesc', 'Bugungi kunda siz uchun darslar mavjud emas. Vazifalaringizni bajarib borishingiz mumkin.')}
              />
            ) : (
              <div className="divide-y divide-gray-100 dark:divide-gray-800 -mx-5 -my-5">
                {todaySchedule.map((lesson) => (
                  <div
                    key={lesson.id}
                    className="p-3.5 sm:p-4.5 flex items-start sm:items-center justify-between gap-3 hover:bg-gray-50/70 dark:hover:bg-surface-dark-tertiary/40 transition-colors"
                  >
                    <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
                      <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-400 flex items-center justify-center font-bold text-xs shrink-0 mt-0.5 sm:mt-0 shadow-2xs">
                        <Clock className="w-4 h-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
                          <h4 className="text-sm font-bold text-gray-900 dark:text-white truncate" title={lesson.groupName || lesson.title}>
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
                            {roomLabel(lesson.room)}
                          </span>
                          <span className="text-gray-300 dark:text-gray-600">&bull;</span>
                          <span className="text-gray-500 dark:text-gray-400">
                            {t('dashboard.regularLesson')}
                          </span>
                        </p>
                      </div>
                    </div>

                    <div className="text-right shrink-0 flex flex-col items-end gap-1.5">
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-lg bg-blue-50 dark:bg-blue-500/10 border border-blue-100/80 dark:border-blue-400/20 text-xs font-semibold text-[#123D78] dark:text-blue-300 tabular-nums whitespace-nowrap shadow-2xs">
                        {lesson.startTime} - {lesson.endTime}
                      </span>
                      <Badge variant="primary" size="sm" className="font-bold text-[10px]">
                        {lesson.status === 'completed' ? t('common.completed', 'Tugallangan') : t('common.active', 'Faol')}
                      </Badge>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>

          {/* Recent Grades (1-5 with visual bars) */}
          <Card
            title={t('dashboard.myGrades', 'Mening baholarim')}
            subtitle={t('dashboard.recentGradesSubtitle', '1 - 5 shkala bo‘yicha qo‘yilgan ballar')}
            headerAction={
              <Button
                onClick={() => navigate('/student/grades')}
                variant="ghost"
                size="sm"
                className="text-xs text-brand-navy dark:text-blue-400 font-semibold"
              >
                {t('dashboard.gradebookLink', 'Baholar')}
              </Button>
            }
          >
            {grades.length === 0 ? (
              <EmptyState
                icon={Award}
                title={t('grades.noStudentGrades', 'Hali baholar mavjud emas')}
                description={t('dashboard.noGradesRecordedDesc', 'O‘qituvchi tomonidan qo‘yilgan baholar bu yerda ko‘rinadi.')}
              />
            ) : (
              <div className="space-y-4">
                {grades.map((g) => {
                  const score = Number(g.score);
                  // 1-5 scale percentage: score / 5 * 100
                  const percentage = Math.min(100, Math.max(20, (score / 5) * 100));

                  return (
                    <div
                      key={g.id}
                      className="p-3.5 rounded-xl border border-gray-100 dark:border-gray-800 bg-gray-50/50 dark:bg-surface-dark-tertiary/20"
                    >
                      <div className="flex items-center justify-between mb-1.5">
                        <div>
                          <h4 className="text-xs font-bold text-gray-900 dark:text-white">
                            {g.lessonTitle}
                          </h4>
                          <span className="text-[11px] text-gray-400 dark:text-gray-500">
                            {g.date ? formatDate(i18n.language, g.date) : ''}
                          </span>
                        </div>
                        <span className="text-sm font-black text-gray-900 dark:text-white tabular-nums shrink-0">
                          {score} / 5.0
                        </span>
                      </div>

                      {/* Visual Bar (1-5) */}
                      <div className="w-full bg-gray-200/80 dark:bg-surface-dark-tertiary h-1.5 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            score >= 4.5
                              ? 'bg-emerald-500'
                              : score >= 3.5
                              ? 'bg-blue-600 dark:bg-blue-500'
                              : score >= 2.5
                              ? 'bg-amber-500'
                              : 'bg-brand-red'
                          }`}
                          style={{ width: `${percentage}%` }}
                        />
                      </div>

                      {g.feedback && (
                        <p className="text-[11px] text-gray-600 dark:text-gray-400 mt-2 italic bg-white dark:bg-surface-dark-secondary p-2 rounded-lg">
                          &ldquo;{g.feedback}&rdquo;
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </Card>
        </div>

        {/* Right Column: Upcoming Homework Deadlines & Announcements */}
        <div className="min-w-0 space-y-4 sm:space-y-6">
          {/* Group Chat Access */}
          <Card
            title={t('nav.chat', 'Guruh muloqoti')}
            subtitle={t('dashboard.chatSubtitle')}
          >
            <div className="p-4 rounded-xl border border-gray-100 dark:border-gray-800 bg-gray-50/50 dark:bg-surface-dark-tertiary/20 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-blue-500/15 text-blue-600 dark:bg-blue-500/15 dark:text-blue-400 flex items-center justify-center shrink-0">
                  <MessageSquare className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h4 className="text-xs font-bold text-gray-900 dark:text-white truncate">
                    {currentGroup ? currentGroup.name : t('dashboard.groupChat')}
                  </h4>
                  <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-0.5 line-clamp-2">
                    {t('dashboard.chatRoomDesc')}
                  </p>
                </div>
              </div>
              <Button
                onClick={() => navigate('/student/chat')}
                variant="primary"
                size="sm"
                className="shrink-0"
              >
                {t('common.open')}
              </Button>
            </div>
          </Card>

          {/* Upcoming Homework Deadlines */}
          <Card
            title={t('nav.homework', 'Uy vazifalari')}
            subtitle={t('dashboard.homeworkSubtitle', 'Topshirilishi kerak bo‘lgan topshiriqlar')}
            headerAction={
              <Button
                onClick={() => navigate('/student/homework')}
                variant="ghost"
                size="sm"
                className="text-xs text-brand-navy dark:text-blue-400"
              >
                {t('common.viewAll', 'Barchasi')}
              </Button>
            }
          >
            {homeworkDeadlines.length === 0 ? (
              <EmptyState
                icon={ClipboardList}
                title={t('homework.noHomework', 'Faol uy vazifalari yo‘q')}
                description={t('dashboard.noHomeworkDesc', 'Yangi topshiriqlar berilganda shu yerda ko‘rinadi.')}
              />
            ) : (
              <div className="space-y-2.5">
                {homeworkDeadlines.slice(0, 4).map((hw) => (
                  <button
                    key={hw.id}
                    type="button"
                    onClick={() => navigate('/student/homework')}
                    className="w-full text-left p-3 rounded-xl border border-gray-100 dark:border-gray-800 bg-gray-50/50 hover:bg-blue-50/50 dark:bg-surface-dark-tertiary/20 dark:hover:bg-blue-950/20 transition-colors flex items-center justify-between gap-3 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-gray-900 dark:text-white truncate">
                        {hw.title}
                      </p>
                      {hw.due_date && (
                        <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-0.5 tabular-nums">
                          Muddat: {formatDate(i18n.language, hw.due_date)}
                        </p>
                      )}
                    </div>
                    {hw.max_score && (
                      <Badge variant="primary" size="sm" className="shrink-0 tabular-nums">
                        {hw.max_score} ball
                      </Badge>
                    )}
                  </button>
                ))}
              </div>
            )}
          </Card>

          {/* Recent Announcements */}
          <Card
            title={t('nav.announcements', 'Center Announcements')}
            subtitle={t('dashboard.announcementsSubtitle')}
            headerAction={
              <Button
                onClick={() => navigate('/student/chat?channel=announcements')}
                variant="ghost"
                size="sm"
                className="text-xs text-brand-navy dark:text-blue-400"
              >
                {t('dashboard.announcementsChannel')}
              </Button>
            }
          >
            {announcements.length === 0 ? (
              <EmptyState
                icon={Bell}
                title={t('common.noData', 'No announcements')}
                description={t('dashboard.noAnnouncementsDesc')}
              />
            ) : (
              <div className="space-y-3">
                {announcements.map((ann) => (
                  <div
                    key={ann.id}
                    className="p-3 rounded-xl border border-gray-100 dark:border-gray-800 bg-gray-50/50 dark:bg-surface-dark-tertiary/20"
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-xs font-bold text-gray-900 dark:text-white">
                        {ann.title}
                      </span>
                      {ann.isPinned && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300 font-semibold">
                          {t('dashboard.pinned')}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-gray-600 dark:text-gray-300 line-clamp-3">
                      {ann.content}
                    </p>
                    <span className="text-[10px] text-gray-400 dark:text-gray-500 mt-2 block">
                      {t('dashboard.byAuthor', { author: ann.author })} &bull; {formatDate(i18n.language, ann.date)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
