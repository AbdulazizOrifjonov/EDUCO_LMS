import React, { useState, useEffect, useCallback, useMemo, useRef, Suspense } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams, useNavigate } from 'react-router-dom';
import {
  ClipboardCheck,
  Calendar,
  Users,
  CheckCircle2,
  Clock,
  HelpCircle,
  XCircle,
  Save,
  History,
  FileSpreadsheet,
  ChevronDown,
  ChevronUp,
  BarChart3,
  UserCheck,
  Search,
  ArrowUpRight,
  Sparkles,
  GraduationCap,
  Layers,
  Percent,
  Eye,
  RotateCcw,
  BookOpen,
  Filter,
  X,
  ArrowLeft,
  ChevronRight,
  ShieldCheck,
  Lock,
  MapPin,
} from 'lucide-react';
import useAuth from '@/hooks/useAuth';
import Card from '@/components/ui/Card';
import Button from '@/components/ui/Button';
import Input from '@/components/ui/Input';
import Badge from '@/components/ui/Badge';
import Table from '@/components/ui/Table';
import Modal from '@/components/ui/Modal';
import Avatar from '@/components/ui/Avatar';
import Select from '@/components/ui/Select';
import DatePicker from '@/components/ui/DatePicker';
import LoadingSpinner from '@/components/ui/LoadingSpinner';
import { toast } from '@/components/ui/Toast';
import { getGroups, getGroupById } from '@/services/groupService';
import {
  getOrCreateLesson,
  getAttendanceForLesson,
  getGroupAttendanceStatus,
  saveAttendanceRecords,
  getLessons,
  getTeacherAndGroupAttendanceAnalytics,
  resolveLessonContext,
} from '@/services/attendanceService';
import { ROLES } from '@/lib/constants';
import { useSearch } from '@/context/SearchContext';
import { localStore } from '@/lib/localStore';

const TeacherAttendance = React.lazy(() => import('./TeacherAttendance'));
const AttendanceReport = React.lazy(() => import('./AttendanceReport'));

/** Rate for display: "—" until attendance has been recorded. */
const pct = (value) => (typeof value === 'number' ? `${value}%` : '—');

/** Text and bar colours for an attendance percentage; null means no data yet. */
const rateTone = (value) => {
  if (typeof value !== 'number') return { text: 'text-gray-400 dark:text-gray-500', bar: 'bg-gray-300 dark:bg-gray-600' };
  if (value >= 85) return { text: 'text-emerald-600 dark:text-emerald-400', bar: 'bg-emerald-500' };
  if (value >= 65) return { text: 'text-amber-600 dark:text-amber-400', bar: 'bg-amber-400' };
  return { text: 'text-rose-600 dark:text-rose-400', bar: 'bg-rose-500' };
};

function KpiTile({ icon: Icon, label, value, isRate = false }) {
  const empty = isRate && typeof value !== 'number';
  const tone = isRate ? rateTone(value).text : 'text-gray-900 dark:text-white';
  return (
    <div className="min-w-0 rounded-xl border border-gray-200/80 bg-gray-50/60 px-3.5 py-3 dark:border-white/[0.07] dark:bg-white/[0.02]">
      <p className="flex min-w-0 items-center gap-1.5 text-[11px] font-medium text-gray-500 dark:text-gray-400">
        <Icon className="h-3.5 w-3.5 shrink-0" />
        <span className="truncate">{label}</span>
      </p>
      <p className={`mt-1 text-xl font-bold leading-tight tabular-nums ${tone}`}>
        {isRate ? pct(value) : value}
        {empty && <span className="ml-1.5 text-[11px] font-medium text-gray-400">ma'lumot yo'q</span>}
      </p>
    </div>
  );
}

/** Up to six recent lessons: bar height is the attendance rate, labelled with date and weekday. */
function RecentLessonsChart({ bars }) {
  if (!bars?.length) {
    return (
      <div className="flex h-[104px] items-center justify-center rounded-lg border border-dashed border-gray-200 text-xs text-gray-400 dark:border-white/[0.08]">
        Hali davomat olinmagan
      </div>
    );
  }
  return (
    <div className="flex items-end gap-2">
      {bars.map((bar, idx) => {
        const tone = rateTone(bar.rate);
        return (
          <div
            key={`${bar.date}-${idx}`}
            className="flex min-w-0 flex-1 flex-col items-center gap-1.5"
            title={`${bar.date} (${bar.day}): ${bar.rate}%`}
          >
            <span className={`text-[11px] font-semibold tabular-nums ${tone.text}`}>{bar.rate}%</span>
            <div className="flex h-14 w-full max-w-[40px] items-end overflow-hidden rounded-md bg-gray-200/70 dark:bg-white/[0.06]">
              <div className={`w-full rounded-md ${tone.bar}`} style={{ height: `${Math.max(bar.rate, 4)}%` }} />
            </div>
            <span className="text-[10px] leading-none text-gray-600 tabular-nums dark:text-gray-300">{bar.date}</span>
            <span className="text-[10px] leading-none text-gray-400">{bar.day}</span>
          </div>
        );
      })}
    </div>
  );
}

export default function AttendancePage() {
  const { t } = useTranslation();
  const { profile } = useAuth();
  const isTeacher = profile?.role === ROLES.TEACHER;
  const isOwnerOrAdmin = profile?.role === ROLES.OWNER || profile?.role === ROLES.ADMIN;

  // Active top-level tab
  const [activeTab, setActiveTab] = useState(isOwnerOrAdmin ? 'analytics' : 'roster');

  // --- ANALYTICS STATE & 3-LEVEL PROGRESSIVE DRILL-DOWN ---
  const [analyticsData, setAnalyticsData] = useState(null);
  const [loadingAnalytics, setLoadingAnalytics] = useState(false);

  // --- URL SEARCH PARAMS FOR BROWSER HISTORY (Google Chrome Back / Forward) ---
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const teacherIdFromUrl = searchParams.get('teacher');
  const groupIdFromUrl = searchParams.get('group');
  const [saveSuccessData, setSaveSuccessData] = useState(null);
  const redirectTimerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (redirectTimerRef.current) {
        clearTimeout(redirectTimerRef.current);
      }
    };
  }, []);

  const handleGoToGradesNow = useCallback(() => {
    if (redirectTimerRef.current) {
      clearTimeout(redirectTimerRef.current);
      redirectTimerRef.current = null;
    }
    if (saveSuccessData?.targetUrl) {
      navigate(saveSuccessData.targetUrl);
    }
  }, [saveSuccessData, navigate]);

  // Progressive Drill-down levels:
  // Level 1: drillTeacher === null
  // Level 2: drillTeacher !== null && drillGroup === null
  // Level 3: drillGroup !== null
  const { searchQuery, setSearchQuery } = useSearch();
  const [drillTeacher, setDrillTeacher] = useState(null);
  const [drillGroup, setDrillGroup] = useState(null);
  const [teacherSearch, setTeacherSearch] = useState(searchQuery || '');
  const [groupStudentSearch, setGroupStudentSearch] = useState(searchQuery || '');
  const [staffRoleFilter, setStaffRoleFilter] = useState('all'); // 'all' | 'teacher' | 'admin'

  // Dropdown filter states
  const [selectedTeacherId, setSelectedTeacherId] = useState(teacherIdFromUrl || 'all');
  const [selectedGroupIdFilter, setSelectedGroupIdFilter] = useState(groupIdFromUrl || 'all');
  const [studentSearch, setStudentSearch] = useState(searchQuery || '');

  // Synchronize with Navbar global search bar
  useEffect(() => {
    if (searchQuery !== undefined) {
      setTeacherSearch(searchQuery);
      setGroupStudentSearch(searchQuery);
      setStudentSearch(searchQuery);
    }
  }, [searchQuery]);

  // Modal for individual student's daily attendance breakdown
  const [selectedStudentForModal, setSelectedStudentForModal] = useState(null);

  // --- ROSTER STATE (Kunlik guruh davomatini belgilash) ---
  const todayStr = new Date().toISOString().split('T')[0];
  const [selectedDate, setSelectedDate] = useState(todayStr);
  const [groups, setGroups] = useState([]);
  const [selectedRosterGroupId, setSelectedRosterGroupId] = useState('');
  const [currentLesson, setCurrentLesson] = useState(null);
  const [rosterStudents, setRosterStudents] = useState([]);
  const [attendanceMap, setAttendanceMap] = useState({}); // { [studentId]: { status, remark } }
  const [loadingRoster, setLoadingRoster] = useState(false);
  const [savingRoster, setSavingRoster] = useState(false);
  const [historyRecords, setHistoryRecords] = useState([]);
  const [viewHistory, setViewHistory] = useState(false);

  // 30-minute Attendance Locking & Status State
  const [attendanceStatus, setAttendanceStatus] = useState({
    hasAttendance: false,
    isWithin30Min: false,
    isLocked: false,
    minutesLeft: 0,
    submittedAt: null,
  });
  const [groupStatuses, setGroupStatuses] = useState({});

  // Countdown timer for 30-minute edit window
  useEffect(() => {
    if (!attendanceStatus.hasAttendance || attendanceStatus.isLocked || !attendanceStatus.submittedAt) return;
    const interval = setInterval(() => {
      const subMs = new Date(attendanceStatus.submittedAt).getTime();
      const diffMinutes = Math.floor((Date.now() - subMs) / (60 * 1000));
      const isWithin = diffMinutes < 30;
      const left = Math.max(0, 30 - diffMinutes);
      setAttendanceStatus((prev) => ({
        ...prev,
        isWithin30Min: isWithin,
        isLocked: !isWithin,
        minutesLeft: left,
      }));
    }, 15000);
    return () => clearInterval(interval);
  }, [attendanceStatus.hasAttendance, attendanceStatus.isLocked, attendanceStatus.submittedAt]);

  // Load Analytics Data
  const loadAnalytics = useCallback(async () => {
    setLoadingAnalytics(true);
    try {
      const data = await getTeacherAndGroupAttendanceAnalytics();
      setAnalyticsData(data);
    } catch (err) {
      console.error('Analytics load error:', err);
      toast.error('Davomat tahlilini yuklashda xatolik yuz berdi');
    } finally {
      setLoadingAnalytics(false);
    }
  }, []);

  useEffect(() => {
    if (activeTab === 'analytics') {
      loadAnalytics();
    }
  }, [activeTab, loadAnalytics]);

  useEffect(() => {
    const handleSync = () => {
      if (activeTab === 'analytics') {
        loadAnalytics();
      }
    };
    window.addEventListener('educo-branch-change', handleSync);
    window.addEventListener('educo-data-sync', handleSync);
    return () => {
      window.removeEventListener('educo-branch-change', handleSync);
      window.removeEventListener('educo-data-sync', handleSync);
    };
  }, [activeTab, loadAnalytics]);

  // If logged in as teacher, auto-set drillTeacher to own profile
  useEffect(() => {
    if (isTeacher && analyticsData?.teachers?.length > 0 && !drillTeacher) {
      const myNormId = localStore.normalizeUserId ? localStore.normalizeUserId(profile?.id) : profile?.id;
      const myPhone = (profile?.phone || '').replace(/\D/g, '');
      const myUsername = (profile?.username || '').trim().toLowerCase();
      const myFullName = (profile?.full_name || profile?.name || `${profile?.first_name || ''} ${profile?.last_name || ''}`).trim().toLowerCase();

      const myProfile = analyticsData.teachers.find((t) => {
        if (t.id === profile?.id) return true;
        if (localStore.normalizeUserId && localStore.normalizeUserId(t.id) === myNormId) return true;
        if (myPhone && (t.phone || '').replace(/\D/g, '') === myPhone) return true;
        if (myUsername && (t.username || '').trim().toLowerCase() === myUsername) return true;
        if (myFullName && (t.fullName || '').trim().toLowerCase() === myFullName) return true;
        return false;
      });
      if (myProfile) {
        setDrillTeacher(myProfile);
      }
    }
  }, [isTeacher, analyticsData, profile, drillTeacher]);

  // Synchronize URL search params with progressive drill-down levels (Support Google Chrome back/forward button!)
  useEffect(() => {
    if (!analyticsData) return;
    const allStaff = analyticsData.staff || analyticsData.teachers || [];
    const allTeachers = analyticsData.teachers || [];

    if (groupIdFromUrl && teacherIdFromUrl) {
      const parentTeacher = allTeachers.find((t) => t.id === teacherIdFromUrl) || allStaff.find((s) => s.id === teacherIdFromUrl);
      if (parentTeacher) {
        setDrillTeacher(parentTeacher);
        setSelectedTeacherId(parentTeacher.id);
        const g = (parentTeacher.groups || []).find((grp) => grp.id === groupIdFromUrl);
        if (g) {
          setDrillGroup(g);
          setSelectedGroupIdFilter(g.id);
        }
      }
    } else if (teacherIdFromUrl) {
      const parentTeacher = allTeachers.find((t) => t.id === teacherIdFromUrl) || allStaff.find((s) => s.id === teacherIdFromUrl);
      if (parentTeacher) {
        setDrillTeacher(parentTeacher);
        setSelectedTeacherId(parentTeacher.id);
        setDrillGroup(null);
        setSelectedGroupIdFilter('all');
      }
    } else {
      // Level 1: neither teacher nor group in URL
      if (!isTeacher) {
        setDrillTeacher(null);
        setSelectedTeacherId('all');
        setDrillGroup(null);
        setSelectedGroupIdFilter('all');
      }
    }
  }, [teacherIdFromUrl, groupIdFromUrl, analyticsData, isTeacher]);

  // Load Groups for Roster
  useEffect(() => {
    const loadGroupsList = async () => {
      try {
        const teacherFullName = `${profile?.first_name || ''} ${profile?.last_name || ''}`.trim() || profile?.name || profile?.full_name || '';
        const res = await getGroups({
          status: 'active',
          teacherId: isTeacher ? profile?.id : 'all',
          teacherName: isTeacher ? teacherFullName : '',
          limit: 100,
        });
        let groupList = res.groups || [];
        if (isTeacher) {
          const myName = teacherFullName.trim().toLowerCase();
          const myId = profile?.id;
          groupList = groupList.filter((g) => {
            const matchId = (myId && (g.teacher_id === myId || g.teacherId === myId));
            const gName = (g.teacher_name || g.teacherName || g.primaryTeacher?.fullName || '').trim().toLowerCase();
            const matchName = myName && gName && (gName.includes(myName) || myName.includes(gName));
            return matchId || matchName;
          });
        }
        setGroups(groupList);
        if (groupList.length > 0 && !selectedRosterGroupId) {
          setSelectedRosterGroupId(groupList[0].id);
        }
      } catch (err) {
        console.error(err);
      }
    };
    loadGroupsList();
  }, [isTeacher, profile, selectedRosterGroupId]);

  // Refresh status of all groups for the selected date
  const refreshGroupStatuses = useCallback(async () => {
    if (!groups || groups.length === 0) return;
    try {
      const entries = await Promise.all(
        groups.map(async (g) => {
          const stat = await getGroupAttendanceStatus(g.id, selectedDate);
          return [g.id, stat];
        })
      );
      setGroupStatuses(Object.fromEntries(entries));
    } catch (e) {
      console.warn('refreshGroupStatuses error:', e);
    }
  }, [groups, selectedDate]);

  useEffect(() => {
    refreshGroupStatuses();
  }, [refreshGroupStatuses]);

  // Load lesson and students for Roster
  const loadGroupAttendance = useCallback(async (isSilent = false) => {
    if (!selectedRosterGroupId || !selectedDate) return;
    if (!isSilent) setLoadingRoster(true);
    try {
      const groupData = await getGroupById(selectedRosterGroupId);
      const enrolledStudents = groupData.students || [];
      setRosterStudents(enrolledStudents);

      const lesson = await getOrCreateLesson({
        groupId: selectedRosterGroupId,
        date: selectedDate,
        title: `${groupData.name} - ${selectedDate}`,
        createdBy: profile?.id,
      });
      setCurrentLesson(lesson);

      const existingAttendance = await getAttendanceForLesson(lesson.id);
      const hasRecords = Boolean(existingAttendance && existingAttendance.length > 0);

      let recordTime = null;
      let isWithin = false;
      let left = 0;
      let locked = false;

      if (hasRecords) {
        const timestamps = existingAttendance
          .map((r) => new Date(r.created_at || r.updated_at || Date.now()).getTime())
          .filter((t) => !isNaN(t));
        const subTime = timestamps.length > 0 ? Math.min(...timestamps) : Date.now();
        recordTime = new Date(subTime).toISOString();
        const isToday = selectedDate === todayStr;
        const diffMinutes = Math.floor((Date.now() - subTime) / (60 * 1000));
        // Bugungi dars davomatini dars tugagunicha bemalol yangilash mumkin:
        isWithin = isToday || diffMinutes < 180 || isOwnerOrAdmin;
        left = isToday ? 180 : Math.max(0, 30 - diffMinutes);
        locked = !isWithin;
      }

      setAttendanceStatus({
        hasAttendance: hasRecords,
        isWithin30Min: isWithin,
        isLocked: locked,
        isToday: selectedDate === todayStr,
        minutesLeft: left,
        submittedAt: recordTime,
      });

      const map = {};
      enrolledStudents.forEach((st) => {
        const found = (existingAttendance || []).find((a) => a.student_id === st.id);
        map[st.id] = {
          status: found ? found.status : 'present',
          remark: found ? found.remark || '' : '',
        };
      });
      setAttendanceMap(map);
    } catch (err) {
      console.error(err);
      if (!isSilent) {
        toast.error(t('attendance.loadError', 'Davomat roʻyxatini yuklashda xatolik'));
      }
    } finally {
      if (!isSilent) setLoadingRoster(false);
    }
  }, [selectedRosterGroupId, selectedDate, profile, t]);

  useEffect(() => {
    const handleSync = () => {
      refreshGroupStatuses();
      if (activeTab === 'analytics') {
        loadAnalytics();
      }
      if (activeTab === 'roster' && selectedRosterGroupId && !savingRoster) {
        loadGroupAttendance(true);
      }
    };
    window.addEventListener('educo-data-sync', handleSync);
    return () => window.removeEventListener('educo-data-sync', handleSync);
  }, [refreshGroupStatuses, activeTab, loadAnalytics, selectedRosterGroupId, savingRoster, loadGroupAttendance]);

  useEffect(() => {
    if (activeTab === 'roster') {
      loadGroupAttendance();
    }
  }, [loadGroupAttendance, activeTab]);

  const loadHistory = async () => {
    if (!selectedRosterGroupId) return;
    try {
      const lessons = await getLessons({ groupId: selectedRosterGroupId });
      setHistoryRecords(lessons || []);
      setViewHistory(!viewHistory);
    } catch (err) {
      toast.error(t('attendance.historyError', 'Tarixni yuklashda xatolik'));
    }
  };

  const currentRosterGroup = useMemo(
    () => groups.find((g) => g.id === selectedRosterGroupId),
    [groups, selectedRosterGroupId]
  );

  const lessonTimeInfo = useMemo(() => {
    if (!currentRosterGroup || selectedDate !== todayStr) return { isBeforeStart: false };
    // Use the timetable slot for this weekday; on days without a scheduled lesson there is no wait.
    const ctx = resolveLessonContext(currentRosterGroup.id, selectedDate);
    const startTimeStr = ctx.isScheduledDay ? ctx.startTime : null;
    if (!startTimeStr) return { isBeforeStart: false };
    const [h, m] = startTimeStr.split(':').map(Number);
    const now = new Date();
    const currentMins = now.getHours() * 60 + now.getMinutes();
    const startMins = h * 60 + m;
    if (currentMins < startMins && !attendanceStatus.hasAttendance) {
      const diff = startMins - currentMins;
      return {
        isBeforeStart: true,
        startTime: startTimeStr.slice(0, 5),
        diffHours: Math.floor(diff / 60),
        diffMins: diff % 60,
      };
    }
    return { isBeforeStart: false };
  }, [currentRosterGroup, selectedDate, todayStr, attendanceStatus.hasAttendance]);

  const canEdit = ((!attendanceStatus.isLocked || selectedDate === todayStr || isOwnerOrAdmin) && (!lessonTimeInfo.isBeforeStart || isOwnerOrAdmin));

  const setStatus = (studentId, status) => {
    if (!canEdit) {
      if (lessonTimeInfo.isBeforeStart) {
        toast.warning(`⏳ Dars hali boshlanmadi (${lessonTimeInfo.startTime} da boshlanadi).`);
      } else {
        toast.warning('Eski sanadagi davomat yopilgan.');
      }
      return;
    }
    setAttendanceMap((prev) => ({
      ...prev,
      [studentId]: {
        ...prev[studentId],
        status,
      },
    }));
  };

  const setRemark = (studentId, remark) => {
    if (!canEdit) return;
    setAttendanceMap((prev) => ({
      ...prev,
      [studentId]: {
        ...prev[studentId],
        remark,
      },
    }));
  };

  const handleMarkAll = (status) => {
    if (!canEdit) {
      toast.warning('Eski sanadagi davomat yopilgan.');
      return;
    }
    setAttendanceMap((prev) => {
      const next = { ...prev };
      Object.keys(next).forEach((id) => {
        next[id] = { ...next[id], status };
      });
      return next;
    });
  };

  const handleSaveRoster = async () => {
    if (savingRoster) return;
    if (!currentLesson?.id) return;
    if (!canEdit) {
      toast.error('Eski sanadagi davomat yopilgan.');
      return;
    }
    setSavingRoster(true);
    try {
      const records = Object.entries(attendanceMap).map(([studentId, data]) => ({
        student_id: studentId,
        status: data.status,
        remark: data.remark,
      }));


      const beforeQueueIds = new Set(
        (localStore.getSmsQueue ? localStore.getSmsQueue() : []).map((q) => q.id)
      );

      await saveAttendanceRecords(currentLesson.id, records, profile?.id, {
        groupId: currentRosterGroup?.id,
        groupName: currentRosterGroup?.name,
        date: selectedDate,
      });
      const now = new Date().toISOString();
      setAttendanceStatus({
        hasAttendance: true,
        isWithin30Min: true,
        isLocked: false,
        minutesLeft: 30,
        submittedAt: now,
      });
      await refreshGroupStatuses();

      const afterQueue = localStore.getSmsQueue ? localStore.getSmsQueue() : [];
      const newlyQueuedSms = afterQueue.filter(
        (q) =>
          !beforeQueueIds.has(q.id) &&
          q.category === 'attendance' &&
          String(q.status || '').toUpperCase() !== 'CANCELLED'
      );
      const savedStudentIds = new Set(records.map((r) => r.student_id));
      const existingTodaySms = afterQueue.filter(
        (q) =>
          q.category === 'attendance' &&
          savedStudentIds.has(q.student_id) &&
          (q.idempotency_key?.includes(`-${selectedDate}-`) || q.scheduled_at?.startsWith(selectedDate)) &&
          String(q.status || '').toUpperCase() !== 'CANCELLED'
      );
      const smsSettings = localStore.getSmsSettings ? localStore.getSmsSettings() : { is_enabled: true };

      let smsStatusCode = 'sent';
      let smsStatusText = '';
      if (newlyQueuedSms.length > 0) {
        smsStatusCode = 'sent';
        smsStatusText = `📱 ${newlyQueuedSms.length} ta ota-onaga SMS xabari yuborildi (navbatga qo‘yildi)`;
      } else if (existingTodaySms.length > 0) {
        smsStatusCode = 'already';
        smsStatusText = `📱 Ota-onalarga bugungi SMS xabarlari allaqachon yuborilgan (${existingTodaySms.length} ta)`;
      } else if (smsSettings && smsSettings.is_enabled === false) {
        smsStatusCode = 'disabled';
        smsStatusText = '⚠️ SMS xizmati sozlamalarda o‘chirilgan, faqat davomat saqlandi';
      } else {
        smsStatusCode = 'no_phone';
        smsStatusText = 'ℹ️ Ota-ona telefon raqamlari kiritilmaganligi sababli faqat davomat saqlandi';
      }

      const lateCount = records.filter((r) => r.status === 'late').length;
      const absentCount = records.filter((r) => r.status === 'absent').length;
      const presentCount = records.filter((r) => r.status === 'present').length;
      const totalCount = records.length;

      const groupName = currentRosterGroup?.name || 'Guruh';
      const targetRole = profile?.role || 'teacher';
      const targetGroupId = currentRosterGroup?.id || selectedRosterGroupId || '';
      const targetUrl = `/${targetRole}/grades?groupId=${targetGroupId}&from=attendance&sms=${smsStatusCode}&smsCount=${newlyQueuedSms.length || existingTodaySms.length}`;

      toast.success(
        `Davomat saqlandi! ${smsStatusText}. Baholash bo‘limiga yo‘naltirilmoqda...`
      );

      setSaveSuccessData({
        open: true,
        presentCount,
        absentCount,
        lateCount,
        totalCount,
        groupName,
        smsStatusText,
        targetUrl,
      });

      if (redirectTimerRef.current) {
        clearTimeout(redirectTimerRef.current);
      }
      redirectTimerRef.current = setTimeout(() => {
        redirectTimerRef.current = null;
        navigate(targetUrl);
      }, 1500);
    } catch (err) {
      console.error(err);
      toast.error(err.message || t('common.error', 'Davomatni saqlashda xatolik'));
    } finally {
      setSavingRoster(false);
    }
  };

  /**
   * Renders the shared "Save attendance, send SMS, and proceed to grading" CTA button.
   */
  const renderSaveAndRedirectButton = (extraClassName = '', showBadgeOnMobile = false) => (
    <Button
      variant="primary"
      size="md"
      icon={Save}
      isLoading={savingRoster}
      disabled={loadingRoster || rosterStudents.length === 0}
      onClick={handleSaveRoster}
      className={`!bg-blue-600 hover:!bg-blue-700 dark:!bg-emerald-600 dark:hover:!bg-emerald-500 text-white shadow-md shadow-blue-600/25 dark:shadow-blue-600/25 cursor-pointer flex items-center gap-1.5 ${extraClassName}`}
    >
      <span>
        {attendanceStatus.hasAttendance
          ? 'O‘zgarishlarni saqlash va Baholashga o‘tish'
          : 'Davomatni saqlash va Baholashga o‘tish'}
      </span>
      <span
        className={`${showBadgeOnMobile ? 'inline-flex' : 'hidden sm:inline-flex'} items-center text-[10px] font-bold bg-white/25 dark:bg-white/20 px-2 py-0.5 rounded-full ml-1 text-white`}
      >
        📱 SMS yuborish
      </span>
    </Button>
  );

  // Live 3-State Statistics (🟢 Bor, 🟡 Kech qoldi, 🔴 Kelmadi)
  const liveStats = useMemo(() => {
    let present = 0;
    let late = 0;
    let absent = 0;
    let excused = 0;
    rosterStudents.forEach((st) => {
      const stAtt = attendanceMap[st.id]?.status || 'present';
      if (stAtt === 'present') present++;
      else if (stAtt === 'late') late++;
      else if (stAtt === 'absent') absent++;
      else if (stAtt === 'excused') excused++;
    });
    return { present, late, absent, excused, total: rosterStudents.length };
  }, [rosterStudents, attendanceMap]);

  // URL-driven Navigation helpers (Google Chrome back/forward button support!)
  const selectTeacherDrill = (teacher) => {
    setSearchParams({ teacher: teacher.id });
  };

  const selectGroupDrill = (grp) => {
    const parentId = drillTeacher?.id || selectedTeacherId;
    setSearchParams({ teacher: parentId, group: grp.id });
  };

  const backToTeacherDrill = () => {
    if (drillTeacher) {
      setSearchParams({ teacher: drillTeacher.id });
    } else {
      setSearchParams({});
    }
  };

  const backToLevel1 = () => {
    setSearchParams({});
    setTeacherSearch('');
    setGroupStudentSearch('');
    setStudentSearch('');
    setStaffRoleFilter('all');
  };

  // Reset drill-down filters and jump back to Level 1
  const resetFilters = () => {
    setSelectedTeacherId('all');
    setSelectedGroupIdFilter('all');
    setStudentSearch('');
    setTeacherSearch('');
    setGroupStudentSearch('');
    setStaffRoleFilter('all');
    setSearchParams({});
  };

  const handleTeacherDropdownChange = (tId) => {
    setSelectedTeacherId(tId);
    setSelectedGroupIdFilter('all');
    if (tId === 'all') {
      setSearchParams({});
    } else {
      setSearchParams({ teacher: tId });
    }
  };

  const handleGroupDropdownChange = (gId) => {
    setSelectedGroupIdFilter(gId);
    if (gId === 'all') {
      if (drillTeacher) {
        setSearchParams({ teacher: drillTeacher.id });
      } else {
        setSearchParams({});
      }
    } else {
      let parentTeacherId = drillTeacher?.id || selectedTeacherId;
      if (parentTeacherId === 'all') {
        (analyticsData?.teachers || []).forEach((t) => {
          if ((t.groups || []).some((grp) => grp.id === gId)) {
            parentTeacherId = t.id;
          }
        });
      }
      setSearchParams({ teacher: parentTeacherId, group: gId });
    }
  };

  // Role Badge Helper matching Image 3 (Passwords page badge colors)
  const getRoleBadge = (role) => {
    switch (role) {
      case ROLES.ADMIN:
      case 'admin':
        return (
          <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider bg-purple-500/15 text-purple-700 dark:text-purple-400 border border-purple-500/30">
            ADMINISTRATOR
          </span>
        );
      case ROLES.OWNER:
      case 'owner':
        return (
          <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider bg-rose-500/15 text-rose-700 dark:text-rose-400 border border-rose-500/30">
            BOSHLIQ
          </span>
        );
      case ROLES.STUDENT:
      case 'student':
        return (
          <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30">
            O'QUVCHI
          </span>
        );
      case ROLES.TEACHER:
      case 'teacher':
      default:
        return (
          <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider bg-amber-500/15 text-amber-700 dark:text-amber-400 border border-amber-500/30">
            O'QITUVCHI
          </span>
        );
    }
  };

  // Available groups for the selected teacher (or all groups)
  const availableGroupsForFilter = useMemo(() => {
    const allT = analyticsData?.teachers || [];
    if (selectedTeacherId === 'all') {
      return allT.flatMap((t) => t.groups || []);
    }
    const foundT = allT.find((t) => t.id === selectedTeacherId);
    return foundT?.groups || [];
  }, [analyticsData, selectedTeacherId]);

  // Level 1: Filtered staff (both Admins & Teachers) for Owner/Admin
  const filteredStaffForLevel1 = useMemo(() => {
    let staffList = analyticsData?.staff || analyticsData?.teachers || [];
    if (isTeacher) {
      const myNormId = localStore.normalizeUserId ? localStore.normalizeUserId(profile?.id) : profile?.id;
      const myPhone = (profile?.phone || '').replace(/\D/g, '');
      const myUsername = (profile?.username || '').trim().toLowerCase();
      const myFullName = (profile?.full_name || profile?.name || `${profile?.first_name || ''} ${profile?.last_name || ''}`).trim().toLowerCase();

      staffList = staffList.filter((s) => {
        if (s.id === profile?.id) return true;
        if (localStore.normalizeUserId && localStore.normalizeUserId(s.id) === myNormId) return true;
        if (myPhone && (s.phone || '').replace(/\D/g, '') === myPhone) return true;
        if (myUsername && (s.username || '').trim().toLowerCase() === myUsername) return true;
        if (myFullName && (s.fullName || '').trim().toLowerCase() === myFullName) return true;
        return false;
      });
    } else if (staffRoleFilter !== 'all') {
      staffList = staffList.filter((s) => s.role === staffRoleFilter);
    }

    const q = (teacherSearch || searchQuery || '').trim().toLowerCase();
    if (q) {
      const rawDigits = q.replace(/\D/g, '');
      staffList = staffList.filter(
        (s) =>
          s.fullName?.toLowerCase().includes(q) ||
          s.first_name?.toLowerCase().includes(q) ||
          s.last_name?.toLowerCase().includes(q) ||
          s.username?.toLowerCase().includes(q) ||
          s.phone?.toLowerCase().includes(q) ||
          (rawDigits && (s.phone || '').replace(/\D/g, '').includes(rawDigits)) ||
          s.role?.toLowerCase().includes(q) ||
          (s.groups || []).some((grp) => (grp.name || '').toLowerCase().includes(q))
      );
    }
    return staffList;
  }, [analyticsData, isTeacher, profile, staffRoleFilter, teacherSearch, searchQuery]);

  // Level 3: Filtered students list in current drillGroup
  const filteredStudentsInDrillGroup = useMemo(() => {
    if (!drillGroup) return [];
    let students = drillGroup.students || [];
    const q = (groupStudentSearch || searchQuery || '').trim().toLowerCase();
    if (q) {
      const rawDigits = q.replace(/\D/g, '');
      students = students.filter(
        (s) =>
          s.fullName?.toLowerCase().includes(q) ||
          s.first_name?.toLowerCase().includes(q) ||
          s.last_name?.toLowerCase().includes(q) ||
          s.username?.toLowerCase().includes(q) ||
          s.phone?.toLowerCase().includes(q) ||
          (rawDigits && (s.phone || '').replace(/\D/g, '').includes(rawDigits))
      );
    }
    return students;
  }, [drillGroup, groupStudentSearch, searchQuery]);

  // Level 2 Roster: Filtered students list in Kunlik guruh davomati
  const filteredRosterStudents = useMemo(() => {
    const q = (studentSearch || searchQuery || '').trim().toLowerCase();
    if (!q) return rosterStudents;
    const rawDigits = q.replace(/\D/g, '');
    return rosterStudents.filter((st) => {
      const full = (st.fullName || `${st.first_name || ''} ${st.last_name || ''}`).toLowerCase();
      const first = (st.first_name || '').toLowerCase();
      const last = (st.last_name || '').toLowerCase();
      const user = (st.username || '').toLowerCase();
      const phone = (st.phone || '').toLowerCase();
      return (
        full.includes(q) ||
        first.includes(q) ||
        last.includes(q) ||
        user.includes(q) ||
        phone.includes(q) ||
        (rawDigits && phone.replace(/\D/g, '').includes(rawDigits))
      );
    });
  }, [rosterStudents, studentSearch, searchQuery]);

  const statusButtons = [
    {
      status: 'present',
      label: t('attendance.present', 'Kelgan'),
      icon: CheckCircle2,
      activeClass: 'bg-emerald-600 text-white ring-2 ring-emerald-600',
      idleClass: 'hover:bg-emerald-50 text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-800',
    },
    {
      status: 'late',
      label: t('attendance.late', 'Kechikkan'),
      icon: Clock,
      activeClass: 'bg-amber-500 text-white ring-2 ring-amber-500',
      idleClass: 'hover:bg-amber-50 text-amber-700 dark:text-amber-400 border-amber-200 dark:border-amber-800',
    },
    {
      status: 'excused',
      label: t('attendance.excused', 'Sababli'),
      icon: HelpCircle,
      activeClass: 'bg-blue-600 text-white ring-2 ring-blue-600',
      idleClass: 'hover:bg-blue-50 text-blue-700 dark:text-blue-400 border-blue-200 dark:border-blue-800',
    },
    {
      status: 'absent',
      label: t('attendance.absent', 'Kelmagan'),
      icon: XCircle,
      activeClass: 'bg-brand-red text-white ring-2 ring-brand-red',
      idleClass: 'hover:bg-red-50 text-brand-red border-red-200 dark:border-red-900',
    },
  ];

  return (
    <div className="space-y-6 animate-fade-in pb-24 sm:pb-12">
      {/* ========================================================================= */}
      {/* PROMINENT TOP BREADCRUMB PATH (Davomat > Ustoz > Guruh)                   */}
      {/* Marked in Image 4 with Google Chrome Browser History Support             */}
      {/* ========================================================================= */}
      <div className="flex items-center justify-between p-3 sm:p-4 rounded-2xl bg-white dark:bg-surface-dark-secondary border border-gray-200/80 dark:border-gray-800 shadow-xs">
        <div className="flex items-center gap-2 text-xs sm:text-sm font-semibold flex-wrap">
          <button
            type="button"
            onClick={backToLevel1}
            className={`inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
              !drillTeacher && !drillGroup
                ? 'text-emerald-600 dark:text-emerald-400 font-bold bg-emerald-500/10 dark:bg-emerald-500/15 px-3 py-1.5 rounded-xl border border-emerald-500/30'
                : 'text-gray-500 hover:text-emerald-600 dark:text-gray-400 dark:hover:text-emerald-400 px-2 py-1 rounded-lg'
            }`}
          >
            <ClipboardCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <span>Davomat</span>
          </button>

          {drillTeacher && (
            <>
              <ChevronRight className="w-4 h-4 text-gray-400 shrink-0" />
              <button
                type="button"
                onClick={backToTeacherDrill}
                className={`inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                  !drillGroup
                    ? 'text-emerald-600 dark:text-emerald-400 font-bold bg-emerald-500/10 dark:bg-emerald-500/15 px-3 py-1.5 rounded-xl border border-emerald-500/30'
                    : 'text-gray-600 hover:text-emerald-600 dark:text-gray-300 dark:hover:text-emerald-400 px-2 py-1 rounded-lg'
                }`}
              >
                <span>{drillTeacher.fullName}</span>
              </button>
            </>
          )}

          {drillGroup && (
            <>
              <ChevronRight className="w-4 h-4 text-gray-400 shrink-0" />
              <span className="text-emerald-600 dark:text-emerald-400 font-bold bg-emerald-500/10 dark:bg-emerald-500/15 px-3 py-1.5 rounded-xl border border-emerald-500/30 flex items-center gap-1.5">
                <Layers className="w-4 h-4 text-emerald-500" />
                <span>{drillGroup.name}</span>
              </span>
            </>
          )}
        </div>

        {/* Quick Back Button if drilled in */}
        {(drillTeacher || drillGroup) && (
          <button
            type="button"
            onClick={drillGroup ? backToTeacherDrill : backToLevel1}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold bg-gray-100 hover:bg-gray-200 dark:bg-surface-dark-tertiary dark:hover:bg-gray-700 text-gray-700 dark:text-gray-200 transition-colors cursor-pointer border border-gray-200/70 dark:border-gray-700/70 shadow-xs"
          >
            <ArrowLeft className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            <span>{drillGroup ? "Ustozga qaytish" : "Ustozlarga qaytish"}</span>
          </button>
        )}
      </div>

      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100 flex items-center gap-2.5">
            <ClipboardCheck className="w-7 h-7 text-emerald-600 dark:text-emerald-400" />
            {isOwnerOrAdmin ? "Davomat boshqaruvi va tahlili" : t('nav.attendance', 'Davomat')}
          </h1>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
            {isOwnerOrAdmin
              ? "Administratorlar, ustozlar, ularning har bir guruhi va talabaning davomat foizigacha to'liq monitoring"
              : t('attendance.pageSubtitle', 'Guruh mashgʻulotlari va kunlik davomatni qayd etish')}
          </p>
        </div>

        {/* Global Action if on roster */}
        {activeTab === 'roster' && (
          <div className="flex items-center gap-2.5 flex-wrap">
            <Button variant="outline" size="md" icon={History} onClick={loadHistory}>
              {viewHistory ? t('attendance.hideHistory', 'Tarixni yashirish') : t('attendance.viewHistory', 'Darslar tarixi')}
            </Button>
            {!canEdit ? (
              <Button
                variant="outline"
                size="md"
                icon={Lock}
                disabled
                className="opacity-75 cursor-not-allowed bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400 border-gray-300 dark:border-gray-700"
              >
                Davomat yopilgan
              </Button>
            ) : (
              renderSaveAndRedirectButton('', false)
            )}
          </div>
        )}
      </div>

      {/* Navigation Tabs Bar */}
      <div className="w-full border-b border-gray-200 dark:border-gray-800 pb-2">
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 py-1">
          <button
            type="button"
            onClick={() => setActiveTab('analytics')}
            className={`flex items-center justify-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 sm:py-2.5 rounded-xl text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
              activeTab === 'analytics'
                ? 'bg-blue-600 dark:bg-emerald-600 text-white shadow-md shadow-blue-600/30 dark:shadow-blue-600/30 font-bold'
                : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-surface-dark-secondary bg-gray-50/80 dark:bg-surface-dark-secondary/50 border border-gray-200/60 dark:border-gray-800'
            }`}
          >
            <BarChart3 className="w-4 h-4 shrink-0" />
            <span>
              {isTeacher ? "Guruhlarim tahlili" : "Xodimlar & Guruhlar tahlili"}
            </span>
            {analyticsData && (
              <span
                className={`text-[10px] sm:text-xs px-2 py-0.5 rounded-full shrink-0 font-bold ${
                  activeTab === 'analytics'
                    ? 'bg-white/20 text-white'
                    : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30'
                }`}
              >
                {filteredStaffForLevel1.length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('roster')}
            className={`flex items-center justify-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 sm:py-2.5 rounded-xl text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
              activeTab === 'roster'
                ? 'bg-blue-600 dark:bg-emerald-600 text-white shadow-md shadow-blue-600/30 dark:shadow-blue-600/30 font-bold'
                : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-surface-dark-secondary bg-gray-50/80 dark:bg-surface-dark-secondary/50 border border-gray-200/60 dark:border-gray-800'
            }`}
          >
            <ClipboardCheck className="w-4 h-4 shrink-0" />
            <span>Kunlik guruh davomati</span>
          </button>

          {isOwnerOrAdmin && (
            <>
              <button
                type="button"
                onClick={() => setActiveTab('staff')}
                className={`flex items-center justify-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 sm:py-2.5 rounded-xl text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
                  activeTab === 'staff'
                    ? 'bg-blue-600 dark:bg-emerald-600 text-white shadow-md shadow-blue-600/30 dark:shadow-blue-600/30 font-bold'
                    : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-surface-dark-secondary bg-gray-50/80 dark:bg-surface-dark-secondary/50 border border-gray-200/60 dark:border-gray-800'
                }`}
              >
                <UserCheck className="w-4 h-4 shrink-0" />
                <span>Xodimlar / Ustozlar davomati</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('reports')}
                className={`flex items-center justify-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 sm:py-2.5 rounded-xl text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
                  activeTab === 'reports'
                    ? 'bg-blue-600 dark:bg-emerald-600 text-white shadow-md shadow-blue-600/30 dark:shadow-blue-600/30 font-bold'
                    : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-surface-dark-secondary bg-gray-50/80 dark:bg-surface-dark-secondary/50 border border-gray-200/60 dark:border-gray-800'
                }`}
              >
                <FileSpreadsheet className="w-4 h-4 shrink-0" />
                <span>Davomat hisoboti & CSV</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* ========================================================================= */}
      {/* TAB 1: TEACHER & GROUP ATTENDANCE ANALYTICS (HIERARCHICAL DRILL-DOWN)    */}
      {/* ========================================================================= */}
      {activeTab === 'analytics' && (
        <div className="space-y-6">
          {/* Summary Metric Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <Card noPadding>
              <div className="p-5 flex items-center justify-between">
                <div>
                  <span className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider block">
                    Markaz umumiy davomati
                  </span>
                  <div className="flex items-baseline gap-2 mt-1">
                    <span className={`text-3xl font-extrabold ${rateTone(analyticsData?.overallRate).text}`}>
                      {pct(analyticsData?.overallRate)}
                    </span>
                    {typeof analyticsData?.overallRate === 'number' && (
                      <span
                        className={`text-xs font-semibold px-2 py-0.5 rounded-full border ${
                          analyticsData.overallRate >= 85
                            ? 'text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800'
                            : analyticsData.overallRate >= 65
                            ? 'text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/60 border-amber-200 dark:border-amber-800'
                            : 'text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/60 border-rose-200 dark:border-rose-800'
                        }`}
                      >
                        {analyticsData.overallRate >= 85 ? "A'lo" : analyticsData.overallRate >= 65 ? 'Qoniqarli' : 'Past'}
                      </span>
                    )}
                  </div>
                </div>
                <div className="w-12 h-12 rounded-2xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                  <Percent className="w-6 h-6" />
                </div>
              </div>
            </Card>

            <Card noPadding>
              <div className="p-5 flex items-center justify-between">
                <div>
                  <span className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider block">
                    Faol ustozlar
                  </span>
                  <div className="text-3xl font-extrabold text-gray-900 dark:text-white mt-1">
                    {analyticsData?.totalTeachers || 0}
                    <span className="text-xs font-normal text-gray-500 ml-1">nafar</span>
                  </div>
                </div>
                <div className="w-12 h-12 rounded-2xl bg-blue-100 dark:bg-blue-950/60 text-brand-navy dark:text-blue-400 flex items-center justify-center">
                  <GraduationCap className="w-6 h-6" />
                </div>
              </div>
            </Card>

            <Card noPadding>
              <div className="p-5 flex items-center justify-between">
                <div>
                  <span className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider block">
                    Faol guruhlar
                  </span>
                  <div className="text-3xl font-extrabold text-gray-900 dark:text-white mt-1">
                    {analyticsData?.totalGroups || 0}
                    <span className="text-xs font-normal text-gray-500 ml-1">ta</span>
                  </div>
                </div>
                <div className="w-12 h-12 rounded-2xl bg-purple-100 dark:bg-purple-950/60 text-purple-600 dark:text-purple-400 flex items-center justify-center">
                  <Layers className="w-6 h-6" />
                </div>
              </div>
            </Card>

            <Card noPadding>
              <div className="p-5 flex items-center justify-between">
                <div>
                  <span className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider block">
                    Jami o'quvchilar
                  </span>
                  <div className="text-3xl font-extrabold text-gray-900 dark:text-white mt-1">
                    {analyticsData?.totalStudents || 0}
                    <span className="text-xs font-normal text-gray-500 ml-1">talaba</span>
                  </div>
                </div>
                <div className="w-12 h-12 rounded-2xl bg-amber-100 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center">
                  <Users className="w-6 h-6" />
                </div>
              </div>
            </Card>
          </div>

          {/* ========================================================================= */}
          {/* STEP-BY-STEP FILTER PANEL: USTOZ -> GURUH -> O'QUVCHI                     */}
          {/* ========================================================================= */}
          <Card noPadding>
            <div className="p-4 bg-white dark:bg-surface-dark-secondary rounded-2xl border border-gray-200/80 dark:border-gray-800 space-y-3">
              <div className="flex items-center justify-between border-b border-gray-100 dark:border-gray-800 pb-2.5">
                <span className="text-xs font-bold text-gray-700 dark:text-gray-200 uppercase tracking-wider flex items-center gap-2">
                  <Filter className="w-4 h-4 text-brand-navy dark:text-blue-400" />
                  Bosqichma-bosqich saralash va qidirish
                </span>
                {(selectedTeacherId !== 'all' || selectedGroupIdFilter !== 'all' || studentSearch) && (
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="text-xs text-brand-red dark:text-red-400 font-semibold hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Filtrni tozalash
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-center">
                {/* 1-Qadam: Ustozni tanlash */}
                <Select
                  label="1. Ustozni tanlang"
                  value={selectedTeacherId}
                  onChange={(e) => handleTeacherDropdownChange(e.target.value)}
                  placeholder="Barcha ustozlar"
                  headerTitle="Ustozlar ro‘yxati"
                  icon={GraduationCap}
                  size="sm"
                  options={[
                    { value: 'all', label: `Barcha ustozlar (${analyticsData?.teachers?.length || 0})` },
                    ...(analyticsData?.teachers || []).map((t) => ({
                      value: t.id,
                      label: t.fullName,
                      subtitle: `${pct(t.teacherRate)} davomat • ${t.groupsCount} ta guruh`,
                      color: '#123D78',
                    })),
                  ]}
                />

                {/* 2-Qadam: Guruhni tanlash */}
                <Select
                  label="2. Guruhni tanlang"
                  value={selectedGroupIdFilter}
                  onChange={(e) => handleGroupDropdownChange(e.target.value)}
                  placeholder="Guruhni tanlang"
                  headerTitle="O‘quv guruhlari"
                  icon={Users}
                  size="sm"
                  options={[
                    {
                      value: 'all',
                      label: selectedTeacherId === 'all'
                        ? 'Barcha guruhlar'
                        : `Tanlangan ustozning barcha guruhlari (${availableGroupsForFilter.length})`,
                    },
                    ...availableGroupsForFilter.map((g) => ({
                      value: g.id,
                      label: g.name,
                      subtitle: `${pct(g.groupRate)} davomat • ${g.enrolledCount} ta talaba`,
                      color: g.courseColor || '#10b981',
                    })),
                  ]}
                />

                {/* 3-Qadam: Qidiruv */}
                <div>
                  <label className="text-[11px] font-bold text-gray-600 dark:text-gray-400 uppercase tracking-wider block mb-1">
                    {drillGroup ? "3. Talabani qidirish" : "3. Ustoz yoki talabani qidirish"}
                  </label>
                  <div className="relative">
                    <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      placeholder={drillGroup ? "Guruhdan talaba qidirish..." : "Ustoz yoki talaba ismi..."}
                      value={drillGroup ? groupStudentSearch : (teacherSearch || studentSearch)}
                      onChange={(e) => {
                        const val = e.target.value;
                        setStudentSearch(val);
                        setTeacherSearch(val);
                        setGroupStudentSearch(val);
                        setSearchQuery(val);
                      }}
                      className="w-full text-xs pl-9 pr-8 py-2.5 bg-gray-50 dark:bg-surface-dark-tertiary rounded-xl border border-gray-300 dark:border-gray-700 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-brand-navy"
                    />
                    {(studentSearch || teacherSearch || groupStudentSearch) && (
                      <button
                        type="button"
                        onClick={() => {
                          setStudentSearch('');
                          setTeacherSearch('');
                          setGroupStudentSearch('');
                          setSearchQuery('');
                        }}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </Card>

          {/* Progressive 3-Level Drill-Down Views */}
          {loadingAnalytics ? (
            <div className="py-20 text-center">
              <LoadingSpinner size="lg" />
              <p className="text-sm text-gray-500 mt-3 font-medium">Ustozlar va guruhlar davomati hisoblanmoqda...</p>
            </div>
          ) : drillGroup ? (
            /* ========================================================================= */
            /* LEVEL 3: TANLANGAN GURUH TALABALARI DAVOMATI PANELI                       */
            /* ========================================================================= */
            <div className="space-y-5 animate-fade-in">
              {/* Navigation Bar / Breadcrumb */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-surface-dark-secondary p-4 rounded-2xl border border-gray-200 dark:border-gray-800 shadow-xs">
                <div className="flex items-center gap-2 flex-wrap text-sm">
                  <button
                    type="button"
                    onClick={backToTeacherDrill}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-semibold text-xs bg-gray-100 hover:bg-gray-200 dark:bg-surface-dark-tertiary dark:hover:bg-gray-700 text-gray-700 dark:text-gray-200 transition-colors cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    Ustoz guruhlariga qaytish
                  </button>
                  <div className="flex items-center gap-1.5 text-xs text-gray-400">
                    <span
                      onClick={backToLevel1}
                      className="hover:text-emerald-600 dark:hover:text-emerald-400 cursor-pointer font-medium"
                    >
                      Barcha xodimlar
                    </span>
                    <ChevronRight className="w-3.5 h-3.5" />
                    <span
                      onClick={backToTeacherDrill}
                      className="hover:text-emerald-600 dark:hover:text-emerald-400 cursor-pointer font-medium"
                    >
                      {drillTeacher?.fullName || "Ustoz"}
                    </span>
                    <ChevronRight className="w-3.5 h-3.5" />
                    <span className="font-bold text-emerald-600 dark:text-emerald-400">
                      {drillGroup.name}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedRosterGroupId(drillGroup.id);
                      setActiveTab('roster');
                    }}
                    className="px-3.5 py-1.5 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-700 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white transition-all shadow-md shadow-blue-600/20 dark:shadow-emerald-600/20 cursor-pointer flex items-center gap-1.5"
                  >
                    <ClipboardCheck className="w-3.5 h-3.5" />
                    Guruhga davomat olish
                  </button>
                </div>
              </div>

              {/* Group Passport & Quick Stats Card */}
              <Card noPadding>
                <div className="p-5 bg-gradient-to-br from-white to-emerald-50/20 dark:from-surface-dark-secondary dark:to-[#0f2420]/30 rounded-2xl border border-emerald-500/20 dark:border-emerald-500/25">
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
                    <div>
                      <div className="flex items-center gap-2.5 flex-wrap">
                        <h2 className="text-xl font-bold text-gray-900 dark:text-gray-100">
                          {drillGroup.name}
                        </h2>
                        <span className="px-2.5 py-0.5 rounded-lg text-xs font-bold bg-emerald-500/15 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-500/30">
                          {drillGroup.courseName}
                        </span>
                      </div>
                      <div className="flex items-center gap-3 text-xs text-gray-500 dark:text-gray-400 mt-2 flex-wrap">
                        <span>📅 {drillGroup.schedule}</span>
                        <span>•</span>
                        <span>📍 {drillGroup.room}</span>
                        <span>•</span>
                        <span>👤 Mas'ul ustoz: <strong className="text-gray-700 dark:text-gray-300">{drillTeacher?.fullName}</strong></span>
                        <span>•</span>
                        <span>👥 Jami talabalar: <strong className="text-gray-700 dark:text-gray-300">{drillGroup.students?.length || 0} nafar</strong></span>
                      </div>
                    </div>

                    {/* Group Metrics and Daily Chart */}
                    <div className="flex items-center gap-5 bg-white dark:bg-surface-dark-tertiary p-3.5 rounded-2xl border border-gray-200/80 dark:border-gray-700 flex-wrap">
                      <div className="text-center px-2">
                        <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider block">
                          Guruh davomati
                        </span>
                        <span
                          className={`text-2xl font-black ${
                            drillGroup.groupRate >= 90
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : drillGroup.groupRate >= 80
                              ? 'text-teal-600 dark:text-teal-400'
                              : drillGroup.groupRate >= 70
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          {pct(drillGroup.groupRate)}
                        </span>
                      </div>

                      {/* Mini Daily Attendance Chart */}
                      <div className="flex items-end gap-1.5 h-11 px-3 border-l border-gray-200 dark:border-gray-700">
                        {(drillGroup.dailyChart || []).map((chartBar, bIdx) => (
                          <div key={bIdx} className="flex flex-col items-center gap-0.5 group relative">
                            <div className="w-3.5 bg-gray-200 dark:bg-gray-700 rounded-t-sm h-8 relative flex items-end overflow-hidden">
                              <div
                                className="w-full bg-gradient-to-t from-red-500 via-amber-400 to-emerald-500 rounded-t-sm"
                                style={{ height: `${chartBar.rate}%` }}
                              />
                            </div>
                            <span className="text-[9px] text-gray-400 font-mono">{chartBar.day}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              </Card>

              {/* Student Search & List Header */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <h3 className="font-bold text-gray-900 dark:text-gray-100 text-base flex items-center gap-2">
                  <Users className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  Guruh talabalari davomati ({filteredStudentsInDrillGroup.length} ta)
                </h3>
                <div className="relative w-full sm:w-72">
                  <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder="Guruhdan talaba qidirish..."
                    value={groupStudentSearch}
                    onChange={(e) => setGroupStudentSearch(e.target.value)}
                    className="w-full text-xs pl-9 pr-8 py-2 bg-white dark:bg-surface-dark-secondary rounded-xl border border-gray-300 dark:border-gray-700 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-emerald-500 shadow-xs"
                  />
                  {groupStudentSearch && (
                    <button
                      type="button"
                      onClick={() => setGroupStudentSearch('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* Students Table */}
              <div className="overflow-x-auto rounded-2xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-surface-dark-secondary shadow-xs">
                <table className="w-full text-left text-xs">
                  <thead className="bg-gray-50/80 dark:bg-surface-dark-tertiary">
                    <tr className="text-gray-500 dark:text-gray-400 uppercase tracking-wider text-[10px] border-b border-gray-200/80 dark:border-gray-800">
                      <th className="py-3 px-3 font-bold text-center w-12">#</th>
                      <th className="py-3 px-4 font-bold">Talaba</th>
                      <th className="py-3 px-3 font-bold text-center">Jami darslar</th>
                      <th className="py-3 px-3 font-bold text-center text-emerald-600 dark:text-emerald-400">Qatnashgan</th>
                      <th className="py-3 px-4 font-bold text-center min-w-[150px]">Davomat foizi</th>
                      <th className="py-3 px-3 font-bold text-center text-amber-500 dark:text-amber-400">Kechikkan</th>
                      <th className="py-3 px-3 font-bold text-center text-blue-500 dark:text-blue-400">Sababli</th>
                      <th className="py-3 px-3 font-bold text-center text-rose-500 dark:text-rose-400">Kelmagan</th>
                      <th className="py-3 px-3 font-bold text-center">Holati</th>
                      <th className="py-3 px-4 font-bold text-center">Tahlil</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100 dark:divide-gray-800/60 bg-white dark:bg-surface-dark-secondary">
                    {filteredStudentsInDrillGroup.length === 0 ? (
                      <tr>
                        <td colSpan={10} className="py-12 text-center text-gray-400 italic">
                          Talaba topilmadi. Qidiruvni tozalab ko'ring.
                        </td>
                      </tr>
                    ) : (
                      filteredStudentsInDrillGroup.map((student, sIdx) => (
                        <tr
                          key={student.id}
                          className="hover:bg-gray-50/80 dark:hover:bg-surface-dark-tertiary/40 transition-colors"
                        >
                          <td className="py-3 px-3 text-center font-mono text-gray-400">
                            {sIdx + 1}
                          </td>
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-2.5">
                              <Avatar name={student.fullName} size="sm" src={student.avatar_url} />
                              <div>
                                <span className="font-bold text-gray-900 dark:text-gray-100 block">
                                  {student.fullName}
                                </span>
                                <span className="text-[11px] text-gray-400">
                                  {student.phone || `@${student.username}`}
                                </span>
                              </div>
                            </div>
                          </td>

                          <td className="py-3 px-3 text-center font-bold text-gray-700 dark:text-gray-300">
                            {student.totalLessons || 24} ta
                          </td>

                          <td className="py-3 px-3 text-center font-extrabold text-emerald-600 dark:text-emerald-400">
                            {student.presentCount} ta
                          </td>

                          <td className="py-3 px-4 text-center">
                            <div className="flex items-center justify-center gap-2">
                              <div className="w-20 bg-gray-200 dark:bg-gray-700 h-2.5 rounded-full overflow-hidden">
                                <div
                                  className={`h-full rounded-full transition-all duration-500 ${
                                    student.attendanceRate >= 90
                                      ? 'bg-emerald-500'
                                      : student.attendanceRate >= 80
                                      ? 'bg-teal-500'
                                      : student.attendanceRate >= 70
                                      ? 'bg-amber-500'
                                      : 'bg-rose-500'
                                  }`}
                                  style={{ width: `${student.attendanceRate ?? 0}%` }}
                                />
                              </div>
                              <span
                                className={`font-extrabold text-xs w-9 text-right ${
                                  student.attendanceRate >= 90
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : student.attendanceRate >= 80
                                    ? 'text-teal-600 dark:text-teal-400'
                                    : student.attendanceRate >= 70
                                    ? 'text-amber-600 dark:text-amber-400'
                                    : 'text-rose-600 dark:text-rose-400'
                                }`}
                              >
                                {pct(student.attendanceRate)}
                              </span>
                            </div>
                          </td>

                          <td className="py-3 px-3 text-center font-bold text-amber-500 dark:text-amber-400">
                            {student.lateCount} ta
                          </td>

                          <td className="py-3 px-3 text-center font-bold text-blue-500 dark:text-blue-400">
                            {student.excusedCount} ta
                          </td>

                          <td className="py-3 px-3 text-center font-bold text-rose-500 dark:text-rose-400">
                            {student.absentCount} ta
                          </td>

                          <td className="py-3 px-3 text-center">
                            {student.attendanceRate == null ? (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-gray-100 text-gray-500 dark:bg-white/5 dark:text-gray-400 border border-gray-200 dark:border-white/10">
                                Ma'lumot yo'q
                              </span>
                            ) : student.attendanceRate >= 90 ? (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                                A'lo (90%+)
                              </span>
                            ) : student.attendanceRate >= 80 ? (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-teal-50 text-teal-700 dark:bg-teal-950/60 dark:text-teal-300 border border-teal-200 dark:border-teal-800">
                                Yaxshi (80%+)
                              </span>
                            ) : student.attendanceRate >= 70 ? (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                                O'rtacha
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
                                Xavfli
                              </span>
                            )}
                          </td>

                          <td className="py-3 px-4 text-center">
                            <button
                              type="button"
                              onClick={() =>
                                setSelectedStudentForModal({
                                  ...student,
                                  groupName: drillGroup.name,
                                  courseName: drillGroup.courseName,
                                  teacherName: drillTeacher?.fullName,
                                })
                              }
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 transition-colors cursor-pointer border border-emerald-200 dark:border-emerald-800"
                            >
                              <Eye className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                              <span>Kunlik tahlil</span>
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          ) : drillTeacher ? (
            /* ========================================================================= */
            /* LEVEL 2: TANLANGAN USTOZNING GURUHLARI VA STATISTIKASI PANELI             */
            /* ========================================================================= */
            <div className="space-y-5 animate-fade-in">
              {/* Breadcrumb */}
              <nav className="flex min-w-0 items-center gap-1.5 text-sm" aria-label="Breadcrumb">
                <button
                  type="button"
                  onClick={backToLevel1}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1.5 font-medium text-gray-600 transition-colors hover:bg-gray-100 hover:text-gray-900 dark:text-gray-300 dark:hover:bg-white/[0.06] dark:hover:text-white"
                >
                  <ArrowLeft className="h-4 w-4" />
                  Barcha xodimlar
                </button>
                <ChevronRight className="h-4 w-4 shrink-0 text-gray-300 dark:text-gray-600" />
                <span className="truncate font-semibold text-gray-900 dark:text-white">{drillTeacher.fullName}</span>
              </nav>

              {/* Teacher header */}
              <section className="rounded-2xl border border-gray-200/80 bg-white p-5 dark:border-white/[0.07] dark:bg-surface-dark-secondary">
                <div className="flex flex-col gap-5 2xl:flex-row 2xl:items-center 2xl:justify-between">
                  <div className="flex min-w-0 items-center gap-4">
                    <Avatar name={drillTeacher.fullName} size="xl" src={drillTeacher.avatar_url} />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="truncate text-xl font-bold text-gray-900 dark:text-white">{drillTeacher.fullName}</h2>
                        {getRoleBadge(drillTeacher.role || 'teacher')}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm text-gray-500 dark:text-gray-400">
                        <span>@{drillTeacher.username}</span>
                        <span aria-hidden="true" className="text-gray-300 dark:text-gray-600">•</span>
                        <span className="tabular-nums">{drillTeacher.phone || drillTeacher.email || 'Telefon kiritilmagan'}</span>
                      </div>
                    </div>
                  </div>

                  <div className="grid shrink-0 grid-cols-2 gap-2.5 sm:grid-cols-4 2xl:w-[640px]">
                    <KpiTile icon={UserCheck} label="Ustoz davomati" value={drillTeacher.teacherSelfRate} isRate />
                    <KpiTile icon={BookOpen} label="O'tilgan darslar" value={`${drillTeacher.lessonsTaughtCount ?? 0} ta`} />
                    <KpiTile icon={Layers} label="Guruhlar" value={`${drillTeacher.groupsCount ?? drillTeacher.groups?.length ?? 0} ta`} />
                    <KpiTile icon={Percent} label="Guruhlar davomati" value={drillTeacher.teacherRate} isRate />
                  </div>
                </div>
              </section>

              {/* Teacher's groups */}
              <section className="space-y-3">
                <h3 className="flex items-center gap-2 text-base font-semibold text-gray-900 dark:text-white">
                  <Layers className="h-4 w-4 text-gray-400" />
                  Guruhlari
                  <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs font-semibold text-gray-600 tabular-nums dark:bg-white/[0.06] dark:text-gray-300">
                    {drillTeacher.groups?.length || 0}
                  </span>
                </h3>

                {(drillTeacher.groups || []).length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-gray-200 bg-white py-12 text-center text-sm text-gray-400 dark:border-white/[0.08] dark:bg-surface-dark-secondary">
                    Ushbu ustozga biriktirilgan guruhlar topilmadi.
                  </div>
                ) : (
                  <div
                    className={`grid gap-4 ${
                      drillTeacher.groups.length === 1 ? 'grid-cols-1' : 'grid-cols-1 lg:grid-cols-2 2xl:grid-cols-3'
                    }`}
                  >
                    {drillTeacher.groups.map((grp) => {
                      const wide = drillTeacher.groups.length === 1;
                      return (
                        <article
                          key={grp.id}
                          className="flex flex-col rounded-2xl border border-gray-200/80 bg-white p-5 transition-colors hover:border-gray-300 dark:border-white/[0.07] dark:bg-surface-dark-secondary dark:hover:border-white/[0.14]"
                        >
                          <div className={`flex flex-1 flex-col gap-5 ${wide ? 'lg:flex-row lg:items-stretch' : ''}`}>
                            {/* Group info */}
                            <div className="flex min-w-0 flex-1 flex-col gap-4">
                              <div className="flex items-start justify-between gap-4">
                                <div className="min-w-0">
                                  <button
                                    type="button"
                                    onClick={() => selectGroupDrill(grp)}
                                    className="block max-w-full truncate text-left text-base font-semibold text-gray-900 transition-colors hover:text-blue-600 dark:text-white dark:hover:text-blue-400"
                                  >
                                    {grp.name}
                                  </button>
                                  {grp.courseName && (
                                    <span className="mt-1.5 inline-flex rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-600/20 dark:bg-emerald-500/10 dark:text-emerald-300 dark:ring-emerald-400/20">
                                      {grp.courseName}
                                    </span>
                                  )}
                                </div>
                                <div className="shrink-0 text-right">
                                  <p className="text-[11px] font-medium text-gray-500 dark:text-gray-400">Guruh davomati</p>
                                  <p className={`text-2xl font-bold leading-tight tabular-nums ${rateTone(grp.groupRate).text}`}>
                                    {pct(grp.groupRate)}
                                  </p>
                                </div>
                              </div>

                              <dl className="grid gap-2 text-sm">
                                <div className="flex min-w-0 items-center gap-2.5">
                                  <dt className="flex shrink-0 items-center gap-2 text-gray-500 dark:text-gray-400">
                                    <Calendar className="h-4 w-4 text-gray-400" />
                                    Jadval
                                  </dt>
                                  <dd className="truncate font-medium text-gray-900 dark:text-gray-100">{grp.schedule || '—'}</dd>
                                </div>
                                <div className="flex min-w-0 items-center gap-2.5">
                                  <dt className="flex shrink-0 items-center gap-2 text-gray-500 dark:text-gray-400">
                                    <MapPin className="h-4 w-4 text-gray-400" />
                                    Xona
                                  </dt>
                                  <dd className="truncate font-medium text-gray-900 dark:text-gray-100">{grp.room || '—'}</dd>
                                </div>
                                <div className="flex min-w-0 items-center gap-2.5">
                                  <dt className="flex shrink-0 items-center gap-2 text-gray-500 dark:text-gray-400">
                                    <Users className="h-4 w-4 text-gray-400" />
                                    Talabalar
                                  </dt>
                                  <dd className="font-medium tabular-nums text-gray-900 dark:text-gray-100">{grp.enrolledCount ?? 0} nafar</dd>
                                </div>
                              </dl>
                            </div>

                            {/* Recent lessons */}
                            <div
                              className={`rounded-xl border border-gray-100 bg-gray-50/70 p-3.5 dark:border-white/[0.05] dark:bg-white/[0.02] ${
                                wide ? 'lg:w-[440px] lg:shrink-0' : ''
                              }`}
                            >
                              <p className="mb-3 text-xs font-medium text-gray-500 dark:text-gray-400">So'nggi darslar davomati</p>
                              <RecentLessonsChart bars={grp.dailyChart} />
                            </div>
                          </div>

                          <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-gray-100 pt-4 dark:border-white/[0.06]">
                            <Button
                              size="sm"
                              icon={ChevronRight}
                              iconPosition="right"
                              className="flex-1 sm:flex-none"
                              onClick={() => selectGroupDrill(grp)}
                            >
                              Talabalar davomati
                            </Button>
                            <Button
                              size="sm"
                              variant="secondary"
                              icon={ClipboardCheck}
                              className="flex-1 sm:flex-none"
                              onClick={() => {
                                setSelectedRosterGroupId(grp.id);
                                setActiveTab('roster');
                              }}
                            >
                              Davomat olish
                            </Button>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>
          ) : (
            /* ========================================================================= */
            /* LEVEL 1: XODIMLAR / USTOZLAR VA ADMINLAR RO'YXATI VA MONITORING           */
            /* ========================================================================= */
            <div className="space-y-4">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 sm:gap-4 pb-1">
                <div className="space-y-1 min-w-0">
                  <h3 className="font-bold text-gray-900 dark:text-gray-100 text-base sm:text-lg flex items-center gap-2 flex-wrap">
                    <UserCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span>Ustozlar va xodimlar davomati</span>
                    <span className="text-xs px-2.5 py-0.5 rounded-full font-bold bg-gray-100 dark:bg-surface-dark-tertiary text-gray-700 dark:text-gray-300 border border-gray-200/60 dark:border-gray-700/60 shrink-0">
                      {filteredStaffForLevel1.length} nafar
                    </span>
                  </h3>
                  <p className="text-xs text-gray-400">
                    O'qituvchilar va administratorlar davomati monitoringi
                  </p>
                </div>

                {/* Role Category Filter Pills (Fixed: no horizontal scroll, fits mobile & desktop) */}
                <div className="grid grid-cols-3 gap-1 sm:flex sm:flex-wrap sm:items-center sm:gap-2 w-full sm:w-auto">
                  <button
                    type="button"
                    onClick={() => setStaffRoleFilter('all')}
                    className={`flex items-center justify-center text-center px-1 sm:px-3.5 py-1.5 rounded-xl text-[11px] sm:text-xs font-bold transition-all cursor-pointer truncate ${
                      staffRoleFilter === 'all'
                        ? 'bg-blue-600 dark:bg-emerald-600 text-white shadow-sm shadow-blue-600/30 dark:shadow-blue-600/30 ring-2 ring-blue-500/40 dark:ring-blue-500/40'
                        : 'bg-gray-100 hover:bg-gray-200 dark:bg-surface-dark-tertiary dark:hover:bg-gray-700 text-gray-700 dark:text-gray-300'
                    }`}
                  >
                    Barchasi ({analyticsData?.staff?.length || 0})
                  </button>
                  <button
                    type="button"
                    onClick={() => setStaffRoleFilter('teacher')}
                    className={`flex items-center justify-center text-center px-1 sm:px-3.5 py-1.5 rounded-xl text-[11px] sm:text-xs font-bold transition-all cursor-pointer truncate ${
                      staffRoleFilter === 'teacher'
                        ? 'bg-amber-500 text-white shadow-sm shadow-amber-500/30 ring-2 ring-amber-500/40'
                        : 'bg-amber-500/10 hover:bg-amber-500/20 text-amber-700 dark:text-amber-400 border border-amber-500/30'
                    }`}
                  >
                    <span className="hidden sm:inline">O'qituvchilar</span>
                    <span className="sm:hidden">Ustozlar</span> ({analyticsData?.teachers?.length || 0})
                  </button>
                  <button
                    type="button"
                    onClick={() => setStaffRoleFilter('admin')}
                    className={`flex items-center justify-center text-center px-1 sm:px-3.5 py-1.5 rounded-xl text-[11px] sm:text-xs font-bold transition-all cursor-pointer truncate ${
                      staffRoleFilter === 'admin'
                        ? 'bg-purple-600 text-white shadow-sm shadow-purple-600/30 ring-2 ring-purple-500/40'
                        : 'bg-purple-500/10 hover:bg-purple-500/20 text-purple-700 dark:text-purple-400 border border-purple-500/30'
                    }`}
                  >
                    <span className="hidden sm:inline">Administratorlar</span>
                    <span className="sm:hidden">Adminlar</span> ({analyticsData?.admins?.length || 0})
                  </button>
                </div>
              </div>

              {filteredStaffForLevel1.length === 0 ? (
                <div className="py-16 text-center text-gray-500 bg-white dark:bg-surface-dark-secondary rounded-2xl border border-gray-200 dark:border-gray-800">
                  <Users className="w-12 h-12 mx-auto mb-2 text-gray-400" />
                  <p className="font-semibold text-base">Xodim topilmadi</p>
                  <p className="text-xs text-gray-400 mt-1">Filterni o'zgartirib yoki tozalab ko'ring</p>
                  <div className="mt-3">
                    <Button size="sm" variant="outline" onClick={resetFilters}>
                      Filtrni tozalash
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {filteredStaffForLevel1.map((person) => {
                    const isPersonTeacher = person.role === 'teacher';

                    return (
                      <Card key={person.id} noPadding>
                        <div className="p-5 bg-white dark:bg-surface-dark-secondary rounded-2xl border border-gray-200/80 dark:border-gray-800 hover:border-emerald-500/40 dark:hover:border-emerald-500/40 transition-all shadow-xs flex flex-col justify-between h-full">
                          <div>
                            {/* Staff Head with Role Badge matching Image 3 */}
                            <div className="flex items-center gap-3.5 mb-4">
                              <Avatar name={person.fullName} size="lg" src={person.avatar_url} />
                              <div>
                                <div className="flex items-center gap-2 flex-wrap">
                                  <h4 className="text-base font-bold text-gray-900 dark:text-gray-100">
                                    {person.fullName}
                                  </h4>
                                  {getRoleBadge(person.role)}
                                </div>
                                <p className="text-xs text-gray-400 mt-0.5">
                                  @{person.username} • {person.phone || person.email || "Aloqa kiritilmagan"}
                                </p>
                              </div>
                            </div>

                            {/* 4 KPIs Grid */}
                            {isPersonTeacher ? (
                              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 bg-gray-50 dark:bg-surface-dark-tertiary p-3 rounded-xl border border-gray-200/60 dark:border-gray-700/60 text-center mb-4">
                                <div>
                                  <span className="text-[9px] uppercase font-bold text-gray-400 block">Ustoz davomati</span>
                                  <span className="text-base font-black text-emerald-600 dark:text-emerald-400">
                                    {pct(person.teacherSelfRate)}
                                  </span>
                                </div>
                                <div className="border-l border-gray-200 dark:border-gray-700">
                                  <span className="text-[9px] uppercase font-bold text-gray-400 block">O'tgan darslari</span>
                                  <span className="text-base font-black text-gray-900 dark:text-white">
                                    {person.lessonsTaughtCount ?? 0} ta
                                  </span>
                                </div>
                                <div className="border-l border-gray-200 dark:border-gray-700">
                                  <span className="text-[9px] uppercase font-bold text-gray-400 block">Guruhlari</span>
                                  <span className="text-base font-black text-amber-500 dark:text-amber-400">
                                    {person.groupsCount} ta
                                  </span>
                                </div>
                                <div className="border-l border-gray-200 dark:border-gray-700">
                                  <span className="text-[9px] uppercase font-bold text-gray-400 block">Guruh davomati</span>
                                  <span className="text-base font-black text-emerald-600 dark:text-emerald-400">
                                    {pct(person.teacherRate)}
                                  </span>
                                </div>
                              </div>
                            ) : (
                              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 bg-purple-50/50 dark:bg-purple-950/20 p-3 rounded-xl border border-purple-200/50 dark:border-purple-800/40 text-center mb-4">
                                <div>
                                  <span className="text-[9px] uppercase font-bold text-gray-400 block">Xodim davomati</span>
                                  <span className="text-base font-black text-emerald-600 dark:text-emerald-400">
                                    {pct(person.teacherSelfRate)}
                                  </span>
                                </div>
                                <div className="border-l border-gray-200 dark:border-gray-700">
                                  <span className="text-[9px] uppercase font-bold text-gray-400 block">Ish kuni</span>
                                  <span className="text-base font-black text-gray-900 dark:text-white">
                                    26 kun
                                  </span>
                                </div>
                                <div className="border-l border-gray-200 dark:border-gray-700">
                                  <span className="text-[9px] uppercase font-bold text-gray-400 block">Lavozim</span>
                                  <span className="text-xs font-bold text-purple-600 dark:text-purple-400 truncate block mt-0.5">
                                    Admin
                                  </span>
                                </div>
                                <div className="border-l border-gray-200 dark:border-gray-700">
                                  <span className="text-[9px] uppercase font-bold text-gray-400 block">Faollik</span>
                                  <span className="text-base font-black text-emerald-600 dark:text-emerald-400">
                                    100%
                                  </span>
                                </div>
                              </div>
                            )}
                          </div>

                          {/* Action Button: Emerald Green for teachers, Purple for admins */}
                          {isPersonTeacher ? (
                            <button
                              type="button"
                              onClick={() => selectTeacherDrill(person)}
                              className="w-full py-2.5 px-4 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-700 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white transition-all shadow-md shadow-blue-600/20 dark:shadow-emerald-600/20 flex items-center justify-center gap-2 cursor-pointer mt-2"
                            >
                              <span>Guruhlarini ko'rish ({person.groupsCount} ta guruh)</span>
                              <ChevronRight className="w-4 h-4" />
                            </button>
                          ) : (
                            <div className="w-full py-2.5 px-4 rounded-xl text-xs font-bold bg-purple-500/15 text-purple-700 dark:text-purple-400 border border-purple-500/30 flex items-center justify-center gap-2 mt-2">
                              <ShieldCheck className="w-4 h-4 text-purple-600 dark:text-purple-400" />
                              <span>Markaz va tizim boshqaruvi (Faol)</span>
                            </div>
                          )}
                        </div>
                      </Card>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 2: ROSTER VIEW (KUNLIK GURUH DAVOMATINI BELGILASH)                     */}
      {/* ========================================================================= */}
      {activeTab === 'roster' && (
        <div className="space-y-6">
          {/* Date & Group Control Bar */}
          <Card noPadding>
            <div className="p-4 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4 items-center">
              {/* Custom Date Picker */}
              <div>
                <DatePicker
                  label={t('common.date', 'Dars sanasi')}
                  value={selectedDate}
                  onChange={(val) => setSelectedDate(val)}
                  placeholder="Sanani tanlang..."
                  className="w-full"
                />
              </div>

              {/* Group Selector */}
              <div>
                <Select
                  label={t('groups.group', 'Guruhni tanlang')}
                  value={selectedRosterGroupId}
                  onChange={(e) => setSelectedRosterGroupId(e.target.value)}
                  placeholder={t('groups.group', 'Guruhni tanlang')}
                  headerTitle="O‘quv guruhlari"
                  icon={Users}
                  size="sm"
                  options={groups.map((g) => {
                    const gStat = groupStatuses[g.id];
                    let badgeLabel = `${g.studentCount || g.enrolled_count || 0} o‘quvchi`;
                    if (gStat?.hasAttendance) {
                      if (gStat.isLocked) {
                        badgeLabel = '🔒 Yopilgan';
                      } else {
                        badgeLabel = `✅ Qabul qilingan (${gStat.minutesLeft}m)`;
                      }
                    } else {
                      badgeLabel = '⏳ Kutilmoqda';
                    }
                    return {
                      value: g.id,
                      label: g.name,
                      subtitle: g.courseName || 'O‘quv fani',
                      color: g.courseColor || '#064e3b',
                      badge: badgeLabel,
                    };
                  })}
                />
              </div>

              {/* Quick Mark All Buttons */}
              <div>
                <label className="text-[13px] font-medium text-gray-700 dark:text-gray-300 block mb-1">
                  {t('attendance.quickActions', 'Barcha talabalarga belgilash')}
                </label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={!canEdit}
                    onClick={() => handleMarkAll('present')}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 transition-colors ${
                      !canEdit ? 'opacity-50 cursor-not-allowed' : 'hover:bg-emerald-200 cursor-pointer'
                    }`}
                  >
                    {t('attendance.allPresent', 'Hammasi keldi')}
                  </button>
                  <button
                    type="button"
                    disabled={!canEdit}
                    onClick={() => handleMarkAll('absent')}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-red-100 dark:bg-red-950/60 text-brand-red dark:text-red-300 transition-colors ${
                      !canEdit ? 'opacity-50 cursor-not-allowed' : 'hover:bg-red-200 cursor-pointer'
                    }`}
                  >
                    {t('attendance.allAbsent', 'Hammasi kelmadi')}
                  </button>
                </div>
              </div>
            </div>
          </Card>

          {/* Historical List Accordion (if toggled) */}
          {viewHistory && (
            <Card title={t('attendance.historyTitle', 'Oldingi oʻtkazilgan darslar')}>
              {(historyRecords || []).length === 0 ? (
                <p className="text-xs text-gray-500 py-2">
                  {t('attendance.noHistory', 'Ushbu guruh uchun oldingi darslar topilmadi.')}
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                  {historyRecords.map((l) => (
                    <div
                      key={l.id}
                      onClick={() => {
                        setSelectedDate(l.lesson_date);
                        setViewHistory(false);
                      }}
                      className="p-3 rounded-xl border border-gray-100 dark:border-gray-800 bg-gray-50 dark:bg-surface-dark-tertiary cursor-pointer hover:border-brand-navy transition-all"
                    >
                      <p className="font-semibold text-sm text-gray-900 dark:text-gray-100">{l.lesson_date}</p>
                      <p className="text-xs text-gray-500 mt-0.5">{l.title}</p>
                      <span className="text-[11px] font-medium text-brand-navy dark:text-blue-300">
                        {t('attendance.clickToLoad', 'Ushbu sanadagi davomatni yuklash')}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          )}

          {/* Live 3-State Statistics Banner (Bor, Kech qoldi, Kelmadi) */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-4">
            <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 flex items-center justify-between shadow-xs">
              <div>
                <span className="text-[11px] uppercase font-bold text-emerald-700 dark:text-emerald-300 block">🟢 Darsda Bor (Qatnashgan)</span>
                <span className="text-2xl font-black text-emerald-800 dark:text-emerald-100">{liveStats.present} nafar</span>
              </div>
              <CheckCircle2 className="w-8 h-8 text-emerald-600 dark:text-emerald-400 opacity-80" />
            </div>

            <div className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 flex items-center justify-between shadow-xs">
              <div>
                <span className="text-[11px] uppercase font-bold text-amber-700 dark:text-amber-300 block">🟡 Darsga Kechikkan</span>
                <span className="text-2xl font-black text-amber-800 dark:text-amber-100">{liveStats.late} nafar</span>
              </div>
              <Clock className="w-8 h-8 text-amber-600 dark:text-amber-400 opacity-80" />
            </div>

            <div className="p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 flex items-center justify-between shadow-xs">
              <div>
                <span className="text-[11px] uppercase font-bold text-rose-700 dark:text-rose-300 block">🔴 Darsga Kelmagan</span>
                <span className="text-2xl font-black text-rose-800 dark:text-rose-100">{liveStats.absent} nafar</span>
              </div>
              <XCircle className="w-8 h-8 text-rose-600 dark:text-rose-400 opacity-80" />
            </div>
          </div>

          {/* Active Lesson / Edit Window Banner */}
          {selectedDate === todayStr ? (
            lessonTimeInfo.isBeforeStart ? (
              <div className="p-3.5 rounded-2xl bg-amber-50/90 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs mb-4">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-amber-100 dark:bg-amber-900/60 flex items-center justify-center text-amber-700 dark:text-amber-300 shrink-0">
                    <Clock className="w-5 h-5 text-amber-600 dark:text-amber-400" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-sm text-amber-950 dark:text-amber-100">
                        ⏳ Dars hali boshlanmadi ({lessonTimeInfo.startTime} da boshlanadi)
                      </span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-amber-500 text-white shadow-xs">
                        Kutilmoqda
                      </span>
                    </div>
                    <p className="text-xs text-amber-800 dark:text-amber-300 mt-0.5">
                      Dars boshlanishiga {lessonTimeInfo.diffHours > 0 ? `${lessonTimeInfo.diffHours} soat ` : ''}{lessonTimeInfo.diffMins} daqiqa qoldi. Davomat dars boshlanganidan so‘ng to‘liq ochiladi.
                    </p>
                  </div>
                </div>
              </div>
            ) : attendanceStatus.hasAttendance && attendanceStatus.isWithin30Min ? (
              <div className="p-3.5 rounded-2xl bg-amber-500/10 dark:bg-amber-500/20 border-2 border-amber-400/60 dark:border-amber-600/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs mb-4 animate-fade-in">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-amber-500 text-white flex items-center justify-center font-bold text-sm shrink-0 shadow-xs">
                    <Clock className="w-5 h-5 animate-pulse" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-sm text-amber-950 dark:text-amber-100">
                        ⏱️ 30 daqiqalik kechikkanlarni qayd etish oynasi faol
                      </span>
                      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase bg-amber-500 text-white shadow-xs">
                        {attendanceStatus.minutesLeft} daqiqa qoldi
                      </span>
                    </div>
                    <p className="text-xs text-amber-900/90 dark:text-amber-200/90 mt-0.5">
                      Darsga kechikib kelgan o‘quvchilarni <strong>Kechikkan</strong> holatiga o‘tkazib <strong>O‘zgarishlarni saqlash</strong> tugmasini bosing — ota-onalariga darhol farzandi darsga kechikib yetib kelgani haqida SMS yuboriladi.
                    </p>
                  </div>
                </div>
              </div>
            ) : (
              <div className="p-3.5 rounded-2xl bg-emerald-50/90 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs mb-4">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-emerald-100 dark:bg-emerald-900/60 flex items-center justify-center text-emerald-700 dark:text-emerald-300 shrink-0">
                    <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-sm text-emerald-950 dark:text-emerald-100">
                        Dars jarayoni faol (Davomat ochiq)
                      </span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-emerald-600 text-white shadow-xs">
                        Jonli Tahrirlash
                      </span>
                    </div>
                    <p className="text-xs text-emerald-800 dark:text-emerald-300 mt-0.5">
                      Talabalar kelishi bilan ularning holatini belgilang. Dars tugagunicha istalgan vaqtda erkin yangilashingiz mumkin.
                    </p>
                  </div>
                </div>
              </div>
            )
          ) : attendanceStatus.isLocked ? (
            <div className="p-4 rounded-2xl bg-slate-100 dark:bg-slate-900/60 border border-slate-300 dark:border-slate-700 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-slate-200 dark:bg-slate-800 flex items-center justify-center text-slate-700 dark:text-slate-300 shrink-0">
                  <Lock className="w-5 h-5 text-slate-600 dark:text-slate-400" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-sm text-slate-900 dark:text-slate-100">
                      Eski sanadagi davomat yopilgan
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-300 dark:border-slate-700">
                      Qulflangan
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                    Ushbu dars sanasi o‘tib ketgan. Faqat administratorlar o‘zgartirish kiritishi mumkin.
                  </p>
                </div>
              </div>
            </div>
          ) : null}

          {/* Student Attendance List */}
          <Card noPadding>
            {loadingRoster ? (
              <div className="py-16 text-center">
                <LoadingSpinner size="md" />
                <p className="text-xs text-gray-500 mt-2">{t('common.loading', 'Talabalar roʻyxati yuklanmoqda...')}</p>
              </div>
            ) : (rosterStudents || []).length === 0 ? (
              <div className="py-16 text-center text-gray-500">
                <Users className="w-10 h-10 mx-auto mb-2 text-gray-400" />
                <p className="text-sm font-semibold">
                  {t('groups.noStudents', 'Ushbu guruhda hali talabalar mavjud emas.')}
                </p>
                <p className="text-xs text-gray-400 mt-1">
                  {t('attendance.enrollDesc', 'Guruhlar boshqaruvi boʻlimida talabalarni guruhga qoʻshishingiz mumkin.')}
                </p>
              </div>
            ) : (
              <div className="divide-y divide-gray-100 dark:divide-gray-800">
                {filteredRosterStudents.map((student, idx) => {
                  const currentStatus = attendanceMap[student.id]?.status || 'present';
                  const currentRemark = attendanceMap[student.id]?.remark || '';

                  return (
                    <div
                      key={student.id}
                      className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-gray-50/50 dark:hover:bg-surface-dark-tertiary/20 transition-colors"
                    >
                      {/* Student Info */}
                      <div className="flex items-center gap-3 min-w-[200px]">
                        <span className="text-xs font-mono text-gray-400 w-5">{idx + 1}.</span>
                        <Avatar name={student.fullName} size="sm" src={student.avatar_url} />
                        <div>
                          <p className="font-semibold text-sm text-gray-900 dark:text-gray-100">
                            {student.fullName}
                          </p>
                          <p className="text-xs text-gray-500">@{student.username}</p>
                        </div>
                      </div>

                      {/* Attendance Status Buttons */}
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 shrink-0">
                        {statusButtons.map((btn) => {
                          const Icon = btn.icon;
                          const isSelected = currentStatus === btn.status;
                          return (
                            <button
                              key={btn.status}
                              type="button"
                              disabled={!canEdit}
                              onClick={() => setStatus(student.id, btn.status)}
                              className={`
                                flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all
                                ${isSelected ? btn.activeClass : btn.idleClass}
                                ${!canEdit ? (isSelected ? 'cursor-default ring-1 ring-slate-400' : 'opacity-40 cursor-not-allowed') : 'cursor-pointer'}
                              `}
                            >
                              <Icon className="w-3.5 h-3.5 shrink-0" />
                              <span>{btn.label}</span>
                              {!canEdit && isSelected && (
                                <Lock className="w-3 h-3 ml-1 opacity-75" />
                              )}
                            </button>
                          );
                        })}
                      </div>

                      {/* Remarks Input */}
                      <div className="w-full md:w-64">
                        <input
                          type="text"
                          disabled={!canEdit}
                          placeholder={
                            currentStatus === 'absent' || currentStatus === 'excused'
                              ? t('attendance.reasonPlaceholder', 'Kelmaganlik sababi...')
                              : t('attendance.optionalNote', 'Izoh (ixtiyoriy)')
                          }
                          value={currentRemark}
                          onChange={(e) => setRemark(student.id, e.target.value)}
                          className={`
                            w-full text-xs rounded-lg border py-1.5 px-2.5 bg-white dark:bg-surface-dark-secondary text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-1 focus:ring-brand-navy
                            ${!canEdit ? 'bg-gray-100 dark:bg-gray-800 text-gray-400 cursor-not-allowed border-gray-200 dark:border-gray-700' : ''}
                            ${
                              currentStatus === 'absent' && !currentRemark && canEdit
                                ? 'border-amber-300 dark:border-amber-700'
                                : 'border-gray-200 dark:border-gray-700'
                            }
                          `}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Bottom Actions Bar */}
            {canEdit && (rosterStudents || []).length > 0 && (
              <div className="p-4 bg-gray-50/80 dark:bg-surface-dark-tertiary/40 border-t border-gray-100 dark:border-gray-800 flex flex-col sm:flex-row items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs text-gray-500 dark:text-gray-400">
                  <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>Davomat saqlanishi bilan ota-onalarga SMS xabarlar yuboriladi va Baholash bo‘limiga o‘tiladi.</span>
                </div>
                {renderSaveAndRedirectButton('w-full sm:w-auto justify-center', true)}
              </div>
            )}
          </Card>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 3: TEACHER & STAFF ATTENDANCE CHECK-IN (XODIMLAR DAVOMATI)             */}
      {/* ========================================================================= */}
      {activeTab === 'staff' && isOwnerOrAdmin && (
        <div className="animate-fade-in">
          <Suspense fallback={<div className="py-12 flex justify-center"><LoadingSpinner size="lg" /></div>}>
            <TeacherAttendance />
          </Suspense>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 4: REPORTS & CSV EXPORT (DAVOMAT HISOBOTI & CSV)                      */}
      {/* ========================================================================= */}
      {activeTab === 'reports' && isOwnerOrAdmin && (
        <div className="animate-fade-in">
          <Suspense fallback={<div className="py-12 flex justify-center"><LoadingSpinner size="lg" /></div>}>
            <AttendanceReport />
          </Suspense>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: INDIVIDUAL STUDENT DAILY ATTENDANCE BREAKDOWN & TIMELINE           */}
      {/* ========================================================================= */}
      {selectedStudentForModal && (
        <Modal
          isOpen={!!selectedStudentForModal}
          onClose={() => setSelectedStudentForModal(null)}
          title="Talabaning shaxsiy davomat tahlili"
          size="lg"
        >
          <div className="space-y-5">
            {/* Student Info Header */}
            <div className="p-4 bg-gray-50 dark:bg-surface-dark-tertiary rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <Avatar name={selectedStudentForModal.fullName} size="lg" src={selectedStudentForModal.avatar_url} />
                <div>
                  <h3 className="text-base font-bold text-gray-900 dark:text-white">
                    {selectedStudentForModal.fullName}
                  </h3>
                  <div className="flex items-center gap-2 text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                    <span>{selectedStudentForModal.groupName}</span>
                    <span>•</span>
                    <span>{selectedStudentForModal.courseName}</span>
                    <span>•</span>
                    <span>Ustoz: {selectedStudentForModal.teacherName}</span>
                  </div>
                </div>
              </div>

              <div className="text-left sm:text-right">
                <span className="text-[10px] uppercase font-bold text-gray-400 block">Davomat foizi</span>
                <span
                  className={`text-2xl font-extrabold ${
                    selectedStudentForModal.attendanceRate >= 90
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : selectedStudentForModal.attendanceRate >= 80
                      ? 'text-teal-600 dark:text-teal-400'
                      : 'text-amber-600 dark:text-amber-400'
                  }`}
                >
                  {pct(selectedStudentForModal.attendanceRate)}
                </span>
              </div>
            </div>

            {/* Attendance Summary Counters */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-2.5">
              <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200/80 dark:border-emerald-800 text-center">
                <span className="text-[10px] uppercase font-bold text-emerald-700 dark:text-emerald-300 block">Kelgan</span>
                <span className="text-lg font-extrabold text-emerald-700 dark:text-emerald-300">
                  {selectedStudentForModal.presentCount} ta
                </span>
              </div>
              <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-800 text-center">
                <span className="text-[10px] uppercase font-bold text-amber-700 dark:text-amber-300 block">Kechikkan</span>
                <span className="text-lg font-extrabold text-amber-700 dark:text-amber-300">
                  {selectedStudentForModal.lateCount} ta
                </span>
              </div>
              <div className="p-3 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200/80 dark:border-blue-800 text-center">
                <span className="text-[10px] uppercase font-bold text-blue-700 dark:text-blue-300 block">Sababli</span>
                <span className="text-lg font-extrabold text-blue-700 dark:text-blue-300">
                  {selectedStudentForModal.excusedCount} ta
                </span>
              </div>
              <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200/80 dark:border-rose-800 text-center">
                <span className="text-[10px] uppercase font-bold text-rose-700 dark:text-rose-300 block">Kelmagan</span>
                <span className="text-lg font-extrabold text-rose-700 dark:text-rose-300">
                  {selectedStudentForModal.absentCount} ta
                </span>
              </div>
            </div>

            {/* Kunlik darslar ro'yxati va davomat tarixi */}
            <div className="space-y-2">
              <h4 className="text-xs font-bold text-gray-700 dark:text-gray-300 uppercase tracking-wider">
                Kunlik darslar davomat tarixi
              </h4>
              <div className="max-h-60 overflow-y-auto rounded-xl border border-gray-200 dark:border-gray-800 divide-y divide-gray-100 dark:divide-gray-800">
                {(selectedStudentForModal.dailyHistory || []).map((session, sIdx) => (
                  <div
                    key={sIdx}
                    className="p-3 flex items-center justify-between gap-3 bg-white dark:bg-surface-dark-secondary hover:bg-gray-50/50 dark:hover:bg-gray-800/40 text-xs"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-gray-900 dark:text-white">{session.date}</span>
                        <span className="text-[11px] text-gray-400">({session.day})</span>
                      </div>
                      <p className="text-gray-500 dark:text-gray-400 mt-0.5">{session.topic}</p>
                      {session.remark && (
                        <p className="text-[11px] text-gray-400 italic mt-0.5">Izoh: {session.remark}</p>
                      )}
                    </div>

                    <span
                      className={`px-2.5 py-1 rounded-full text-[11px] font-bold capitalize ${
                        session.status === 'present'
                          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                          : session.status === 'late'
                          ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                          : session.status === 'excused'
                          ? 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300'
                          : 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300'
                      }`}
                    >
                      {session.status === 'present'
                        ? 'Kelgan'
                        : session.status === 'late'
                        ? 'Kechikkan'
                        : session.status === 'excused'
                        ? 'Sababli'
                        : 'Kelmagan'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </Modal>
      )}

      {/* Davomat saqlandi & SMS yuborildi tasdiq modali */}
      {saveSuccessData?.open && (
        <Modal
          isOpen={saveSuccessData.open}
          onClose={handleGoToGradesNow}
          title="Davomat muvaffaqiyatli saqlandi!"
          size="sm"
        >
          <div className="text-center py-2 space-y-4">
            <div className="w-16 h-16 mx-auto rounded-full bg-emerald-100 dark:bg-emerald-950/60 flex items-center justify-center text-emerald-600 dark:text-emerald-400 shadow-inner">
              <CheckCircle2 className="w-10 h-10 animate-bounce" />
            </div>

            <div>
              <h3 className="text-lg font-bold text-gray-900 dark:text-white">
                Davomat qabul qilindi!
              </h3>
              <p className="text-xs text-emerald-700 dark:text-emerald-400 font-semibold mt-1 flex items-center justify-center gap-1">
                <span>{saveSuccessData.smsStatusText || '📱 Ota-onalarga SMS xabarlari navbatga qo‘yildi va yuborilmoqda'}</span>
              </p>
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                <strong>{saveSuccessData.groupName}</strong> guruhi bo‘yicha natijalar:
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2 bg-gray-50 dark:bg-surface-dark-tertiary p-3 rounded-xl border border-gray-100 dark:border-gray-800 text-xs">
              <div className="text-center">
                <span className="block font-bold text-emerald-600 text-base">{saveSuccessData.presentCount}</span>
                <span className="text-gray-500 text-[11px]">🟢 Qatnashdi</span>
              </div>
              <div className="text-center border-x border-gray-200 dark:border-gray-700">
                <span className="block font-bold text-amber-500 text-base">{saveSuccessData.lateCount}</span>
                <span className="text-gray-500 text-[11px]">🟡 Kechikdi</span>
              </div>
              <div className="text-center">
                <span className="block font-bold text-red-500 text-base">{saveSuccessData.absentCount}</span>
                <span className="text-gray-500 text-[11px]">🔴 Kelmadi</span>
              </div>
            </div>

            <div className="pt-2 flex flex-col items-center gap-2">
              <div className="flex items-center gap-2 text-xs text-blue-600 dark:text-blue-400 font-medium animate-pulse">
                <LoadingSpinner size="sm" />
                <span>Baholash bo‘limiga o‘tilmoqda...</span>
              </div>
              <Button
                variant="primary"
                size="sm"
                onClick={handleGoToGradesNow}
                className="w-full !bg-blue-600 hover:!bg-blue-700 text-white font-bold cursor-pointer"
              >
                Hozir Baholashga o‘tish →
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
