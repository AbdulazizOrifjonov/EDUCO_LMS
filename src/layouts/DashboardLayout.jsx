import React, { useState, useEffect, useRef, useCallback, Suspense } from 'react';
import { Outlet, useLocation, useNavigate, Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Menu,
  Search,
  Bell,
  BellRing,
  Sun,
  Moon,
  Settings,
  LogOut,
  ChevronDown,
  CheckCircle2,
  Clock,
  Camera,
  ArrowLeft,
  X,
  Download,
  Globe,
  RefreshCw,
  ArrowUpRight,
} from 'lucide-react';
import { localStore } from '@/lib/localStore';
import InstallAppModal from '@/components/InstallAppModal';
import Sidebar from './Sidebar';
import LanguageSelector from '@/components/LanguageSelector';
import NavbarNewYearOrnaments from '@/components/NavbarNewYearOrnaments';
import EducoFestiveLogo from '@/components/EducoFestiveLogo';
import useAuth from '@/hooks/useAuth';
import useTheme from '@/hooks/useTheme';
import useNotifications from '@/hooks/useNotifications';
import { SUPPORTED_LANGUAGES } from '@/lib/constants';
import { uploadAvatar } from '@/services/settingsService';
import StudentRemindersModal from '@/components/reminders/StudentRemindersModal';
import { getDueReminders } from '@/services/reminderService';
import GlobalSearchBar from '@/components/GlobalSearchBar';
import ImageCropperModal from '@/components/ui/ImageCropperModal';
import { toast } from '@/components/ui/Toast';
import { PageSkeleton } from '@/components/ui/Skeleton';
import { setBranchSessionUser } from '@/lib/branches';
import {
  getNotificationPermission,
  requestNotificationPermission,
  showPushNotification,
} from '@/services/pushNotificationService';

const ROLE_AVATAR_TONE = {
  mentor: 'bg-amber-500',
  owner: 'bg-rose-600',
  admin: 'bg-violet-600',
  teacher: 'bg-amber-600',
  student: 'bg-blue-600',
};

function formatNotifTime(value) {
  if (!value) return '';
  try {
    const d = new Date(value);
    const sameDay = d.toDateString() === new Date().toDateString();
    return sameDay
      ? d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      : d.toLocaleDateString([], { day: '2-digit', month: 'short' });
  } catch {
    return '';
  }
}

export default function DashboardLayout({ sidebarItems = [], role = 'student', children }) {
  const { t, i18n } = useTranslation();
  const location = useLocation();
  const navigate = useNavigate();
  const isChatPage = location.pathname.includes('/chat');

  const { user, profile, signOut } = useAuth();
  // Services filter lists by the signed-in user's branch; set it before pages load their data.
  if (profile?.id) setBranchSessionUser(profile);
  const { theme, toggleTheme } = useTheme();
  const { notifications = [], unreadCount = 0, markAsRead, markAllAsRead } = useNotifications();

  // Layout state
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return window.localStorage.getItem('educo_sidebar_collapsed') === '1';
    } catch {
      return false;
    }
  });
  const [mobileOpen, setMobileOpen] = useState(false);
  const [userDropdownOpen, setUserDropdownOpen] = useState(false);
  const [notifDropdownOpen, setNotifDropdownOpen] = useState(false);
  const [remindersModalOpen, setRemindersModalOpen] = useState(false);
  const [dueRemindersCount, setDueRemindersCount] = useState(0);
  const [cropAvatarFile, setCropAvatarFile] = useState(null);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [pushPermission, setPushPermission] = useState(() => getNotificationPermission());
  const [isMobileChatOpen, setIsMobileChatOpen] = useState(false);
  const [installModalOpen, setInstallModalOpen] = useState(false);
  const [isRefreshingSync, setIsRefreshingSync] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  const userDropdownRef = useRef(null);
  const notifDropdownRef = useRef(null);
  const mainRef = useRef(null);

  const toggleCollapsed = useCallback(() => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('educo_sidebar_collapsed', next ? '1' : '0');
      } catch {
        /* storage unavailable */
      }
      return next;
    });
  }, []);

  const closeMobile = useCallback(() => setMobileOpen(false), []);

  useEffect(() => {
    setMobileSearchOpen(false);
    setMobileOpen(false);
    setUserDropdownOpen(false);
    setNotifDropdownOpen(false);
  }, [location.pathname]);

  // Ctrl/Cmd+K opens the full-width search on small screens (the desktop search bar handles its own shortcut)
  useEffect(() => {
    const handleKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && window.innerWidth < 640) {
        setMobileSearchOpen(true);
      }
      if (e.key === 'Escape') {
        setUserDropdownOpen(false);
        setNotifDropdownOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Header gets a hairline shadow once the page scrolls
  useEffect(() => {
    if (isChatPage) return undefined;
    const onScroll = () => setScrolled(window.scrollY > 4);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [isChatPage]);

  const handleEnablePush = async () => {
    try {
      const perm = await requestNotificationPermission();
      setPushPermission(perm);
      if (perm === 'granted') {
        toast.success('Bildirishnomalar muvaffaqiyatli yoqildi!');
      } else {
        toast.warning('Bildirishnomalarga ruxsat berilmadi');
      }
    } catch (err) {
      toast.error(err.message || 'Xatolik yuz berdi');
    }
  };

  const handleTestPushNotification = async () => {
    const ok = await showPushNotification({
      title: 'EDUCO LMS — sinov bildirishnomasi',
      body: "Bu sizning qurilmangizga yuborilgan bildirishnoma. Yangi xabarlar va e'lonlar shu tarzda keladi.",
      url: '/chat?channel=announcements',
      tag: 'test-notification-' + Date.now(),
    });
    if (ok) {
      toast.success('Bildirishnoma qurilmangizga yuborildi!');
    } else {
      handleEnablePush();
    }
  };

  // Scroll to top on every route change
  useEffect(() => {
    if (mainRef.current) mainRef.current.scrollTop = 0;
    try {
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    } catch {
      window.scrollTo(0, 0);
    }
  }, [location.pathname, location.search]);

  // Track whether the mobile chat window is open (ChatPage toggles a body class)
  useEffect(() => {
    const updateChatState = () => setIsMobileChatOpen(document.body.classList.contains('mobile-chat-open'));
    updateChatState();
    const observer = new MutationObserver(updateChatState);
    observer.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, []);

  // Poll for due reminders (admin & owner), skipping hidden tabs
  useEffect(() => {
    if (role !== 'admin' && role !== 'owner') return undefined;
    let cancelled = false;
    const checkReminders = async () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      try {
        const due = await getDueReminders();
        if (!cancelled) setDueRemindersCount(due.length);
      } catch {
        /* ignore */
      }
    };
    checkReminders();
    const interval = setInterval(checkReminders, 15000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [role]);

  // Close dropdowns on outside click
  useEffect(() => {
    if (!userDropdownOpen && !notifDropdownOpen) return undefined;
    function handleClickOutside(event) {
      if (userDropdownRef.current && !userDropdownRef.current.contains(event.target)) setUserDropdownOpen(false);
      if (notifDropdownRef.current && !notifDropdownRef.current.contains(event.target)) setNotifDropdownOpen(false);
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [userDropdownOpen, notifDropdownOpen]);

  // Sync RTL direction
  const currentLang = SUPPORTED_LANGUAGES.find((l) => l.code === i18n.language) || SUPPORTED_LANGUAGES[0];
  const isRtl = i18n.dir ? i18n.dir() === 'rtl' : currentLang.dir === 'rtl';

  useEffect(() => {
    document.documentElement.dir = isRtl ? 'rtl' : 'ltr';
  }, [isRtl]);

  // Dismiss the virtual keyboard on navigation or when the mobile menu toggles
  useEffect(() => {
    if (typeof document !== 'undefined' && typeof document.activeElement?.blur === 'function') {
      document.activeElement.blur();
    }
  }, [location.pathname, mobileOpen]);

  // Lock body scroll on the chat page so the mobile viewport never shifts
  useEffect(() => {
    if (isChatPage) {
      document.body.style.overflow = 'hidden';
      document.documentElement.style.overflow = 'hidden';
      document.body.style.touchAction = 'pan-y';
    }
    return () => {
      document.body.style.overflow = '';
      document.documentElement.style.overflow = '';
      document.body.style.touchAction = '';
    };
  }, [isChatPage]);

  // Lock body scroll while the mobile drawer is open
  useEffect(() => {
    if (!mobileOpen || isChatPage) return undefined;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [mobileOpen, isChatPage]);

  // Dismiss the keyboard when the user taps outside an input on touch devices
  useEffect(() => {
    const handleTouchStart = (e) => {
      const active = document.activeElement;
      if (active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.isContentEditable)) {
        if (
          e.target !== active &&
          !active.contains(e.target) &&
          !e.target.closest('input, textarea, [contenteditable="true"]')
        ) {
          active.blur();
        }
      }
    };
    document.addEventListener('touchstart', handleTouchStart, { passive: true });
    return () => document.removeEventListener('touchstart', handleTouchStart);
  }, []);

  // Derived user details
  const displayName =
    profile?.full_name || profile?.name || user?.user_metadata?.full_name || user?.email?.split('@')[0] || 'User';
  const userEmail = profile?.email || user?.email || '';
  const userRole = (profile?.role || user?.user_metadata?.role || role || 'student').toLowerCase();
  const isMentor = Boolean(
    profile?.is_mentor || userRole === 'mentor' || profile?.username === 'abdulazizbek_orifjonov'
  );
  const avatarTone = ROLE_AVATAR_TONE[isMentor ? 'mentor' : userRole] || ROLE_AVATAR_TONE.student;

  const initials =
    displayName
      .split(' ')
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join('') || 'U';

  // Page title for the browser tab
  const translateItem = (item) => {
    if (item.labelKey) return t(item.labelKey, item.label);
    if (typeof item.label === 'string') {
      const key = `nav.${item.label.toLowerCase().replace(/\s+/g, '')}`;
      const translated = t(key);
      return translated !== key ? translated : item.label;
    }
    return '';
  };

  let pageTitle = '';
  const exactItem = sidebarItems.find((item) => item.path === location.pathname);
  if (exactItem) {
    pageTitle = translateItem(exactItem);
  } else {
    const parent = sidebarItems
      .filter((item) => item.path && item.path !== `/${userRole}` && item.path !== `/${userRole}/dashboard`)
      .sort((a, b) => (b.path?.length || 0) - (a.path?.length || 0))
      .find((item) => location.pathname.startsWith(item.path));
    if (parent) pageTitle = translateItem(parent);
    else if (location.pathname.includes('/dashboard')) pageTitle = t('nav.dashboard', 'Boshqaruv paneli');
  }

  useEffect(() => {
    document.title = pageTitle ? `${pageTitle} · EDUCO LMS` : 'EDUCO LMS';
  }, [pageTitle]);

  const handleFullSystemRefresh = async () => {
    setIsRefreshingSync(true);
    toast.info('Tizim barcha qurilmalar bilan yangilanmoqda...');
    try {
      await localStore.forceRefreshFromServer();
      toast.success("Tizim ma'lumotlari muvaffaqiyatli yangilandi!");
      setTimeout(() => window.location.reload(), 500);
    } catch {
      toast.error('Yangilashda xatolik yuz berdi');
      setIsRefreshingSync(false);
    }
  };

  const handleLogout = async () => {
    setUserDropdownOpen(false);
    try {
      await signOut();
      navigate('/login');
    } catch (err) {
      console.error('Logout error:', err);
    }
  };

  const onAvatarPicked = (e) => {
    const file = e.target.files?.[0];
    if (file) {
      setCropAvatarFile(file);
      setUserDropdownOpen(false);
    }
    e.target.value = '';
  };

  const sidebarOffset = collapsed ? (isRtl ? 'lg:mr-20' : 'lg:ml-20') : isRtl ? 'lg:mr-[288px]' : 'lg:ml-[288px]';
  const headerOffset = collapsed
    ? isRtl
      ? 'left-0 right-0 lg:right-20'
      : 'left-0 right-0 lg:left-20'
    : isRtl
    ? 'left-0 right-0 lg:right-[288px]'
    : 'left-0 right-0 lg:left-[288px]';

  const menuItemCls =
    'flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-start text-[13px] font-medium text-gray-700 transition-colors hover:bg-gray-100 hover:text-gray-900 dark:text-gray-300 dark:hover:bg-white/5 dark:hover:text-white';

  const renderAvatar = (size = 'h-8 w-8') => (
    <span
      className={`flex ${size} shrink-0 items-center justify-center overflow-hidden rounded-full ${avatarTone} text-xs font-semibold text-white ring-2 ring-white dark:ring-surface-dark`}
    >
      {profile?.avatar_url ? (
        <img src={profile.avatar_url} alt={displayName} className="h-full w-full object-cover" />
      ) : (
        initials
      )}
    </span>
  );

  return (
    <div
      dir={isRtl ? 'rtl' : 'ltr'}
      className={`${
        isChatPage ? 'fixed inset-0 h-[100dvh] max-h-[100dvh] overflow-hidden' : 'min-h-screen overflow-x-clip'
      } flex w-full max-w-full bg-surface-light text-gray-900 transition-colors duration-200 dark:bg-surface-dark dark:text-gray-100`}
    >
      <Sidebar
        items={sidebarItems}
        role={userRole}
        collapsed={collapsed}
        onToggleCollapse={toggleCollapsed}
        mobileOpen={mobileOpen}
        onCloseMobile={closeMobile}
      />

      <div
        className={`flex w-full min-w-0 flex-1 flex-col transition-[margin] duration-300 ease-out-expo ${
          isChatPage
            ? 'h-[100dvh] max-h-[100dvh] overflow-hidden pt-0'
            : 'min-h-screen pt-[calc(4rem+env(safe-area-inset-top,0px))]'
        } ${sidebarOffset}`}
      >
        {/* Top bar */}
        <header
          style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}
          className={`z-40 h-[calc(4rem+env(safe-area-inset-top,0px))] items-center justify-between gap-2 border-b bg-white/85 px-3 backdrop-blur-xl backdrop-saturate-150 transition-[left,right,box-shadow,border-color] duration-300 ease-out-expo dark:bg-surface-dark/85 sm:px-4 lg:px-6 ${
            scrolled
              ? 'border-gray-200/90 shadow-[0_1px_12px_-6px_rgba(15,23,42,0.15)] dark:border-white/[0.07]'
              : 'border-gray-200/60 dark:border-white/[0.05]'
          } ${isChatPage ? `relative shrink-0 ${isMobileChatOpen ? 'hidden md:flex' : 'flex'}` : `fixed top-0 flex ${headerOffset}`}`}
        >
          {mobileSearchOpen ? (
            <div className="animate-fade-in mx-auto flex w-full max-w-2xl items-center gap-2">
              <button
                type="button"
                onClick={() => setMobileSearchOpen(false)}
                className="icon-btn"
                aria-label={t('common.back', 'Orqaga')}
              >
                <ArrowLeft className="h-5 w-5" />
              </button>
              <div className="min-w-0 flex-1">
                <GlobalSearchBar role={userRole} isRtl={isRtl} autoFocus onClose={() => setMobileSearchOpen(false)} />
              </div>
              <button
                type="button"
                onClick={() => setMobileSearchOpen(false)}
                className="icon-btn"
                aria-label={t('common.close', 'Yopish')}
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          ) : (
            <>
              {/* Left: menu, back, logo */}
              <div className="flex min-w-0 shrink-0 items-center gap-1 sm:gap-1.5">
                <button
                  type="button"
                  onClick={() => setMobileOpen(true)}
                  className="icon-btn -ms-1 lg:hidden"
                  aria-label={t('common.openMenu', 'Open menu')}
                  aria-expanded={mobileOpen}
                >
                  <Menu className="h-5 w-5" />
                </button>

                {location.pathname !== `/${userRole}/dashboard` && (
                  <button
                    type="button"
                    onClick={() => (window.history.length > 1 ? navigate(-1) : navigate(`/${userRole}/dashboard`))}
                    className="icon-btn lg:hidden"
                    aria-label={t('common.back', 'Ortga')}
                    title={t('common.back', 'Ortga')}
                  >
                    <ArrowLeft className={`h-5 w-5 ${isRtl ? 'rotate-180' : ''}`} />
                  </button>
                )}

                <Link
                  to={`/${userRole}/dashboard`}
                  className={`shrink-0 items-center rounded-md px-1 transition-opacity hover:opacity-80 ${
                    collapsed ? 'flex' : 'flex lg:hidden'
                  }`}
                  title="EDUCO LMS"
                >
                  <EducoFestiveLogo variant="auto" imgClassName="h-6 w-auto object-contain sm:h-7" />
                </Link>
              </div>

              {/* Center: search */}
              <div className="mx-2 hidden min-w-0 max-w-md flex-1 sm:flex lg:mx-4 lg:max-w-xl xl:max-w-2xl">
                <GlobalSearchBar role={userRole} isRtl={false} />
              </div>

              {/* Right: actions */}
              <div className="flex shrink-0 items-center gap-0.5 sm:gap-1">
                <button
                  type="button"
                  onClick={() => setMobileSearchOpen(true)}
                  className="icon-btn sm:hidden"
                  title={t('common.search', 'Qidiruv')}
                  aria-label={t('common.search', 'Qidiruv')}
                >
                  <Search className="h-5 w-5" />
                </button>

                {(role === 'admin' || role === 'owner') && dueRemindersCount > 0 && (
                  <button
                    type="button"
                    onClick={() => setRemindersModalOpen(true)}
                    className="relative inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl border border-amber-300/70 bg-amber-50 px-2.5 text-xs font-semibold text-amber-800 transition-colors hover:bg-amber-100 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300 dark:hover:bg-amber-500/15"
                    title={`${dueRemindersCount} ta o‘quvchi bilan bog‘lanish eslatmasi`}
                  >
                    <span className="relative flex h-2 w-2">
                      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-amber-400 opacity-60" />
                      <span className="relative inline-flex h-2 w-2 rounded-full bg-amber-500" />
                    </span>
                    <span className="tabular-nums">{dueRemindersCount}</span>
                    <span className="hidden xl:inline">ta eslatma</span>
                  </button>
                )}

                <div className="hidden shrink-0 sm:block">
                  <LanguageSelector />
                </div>

                <button
                  type="button"
                  onClick={toggleTheme}
                  className="icon-btn hidden sm:inline-flex"
                  title={theme === 'dark' ? t('common.lightMode', 'Light Mode') : t('common.darkMode', 'Dark Mode')}
                  aria-label="Toggle theme"
                >
                  <span key={theme} className="inline-flex animate-pop-in">
                    {theme === 'dark' ? <Sun className="h-[18px] w-[18px]" /> : <Moon className="h-[18px] w-[18px]" />}
                  </span>
                </button>

                {/* Notifications */}
                <div className="relative shrink-0" ref={notifDropdownRef}>
                  <button
                    type="button"
                    onClick={() => {
                      setNotifDropdownOpen((v) => !v);
                      setUserDropdownOpen(false);
                    }}
                    className={`icon-btn relative ${
                      notifDropdownOpen ? 'bg-gray-100 text-gray-900 dark:bg-white/5 dark:text-white' : ''
                    }`}
                    aria-label={t('nav.notifications', 'Notifications')}
                    aria-expanded={notifDropdownOpen}
                    title={t('nav.notifications', 'Notifications')}
                  >
                    <Bell className="h-[18px] w-[18px]" />
                    {unreadCount > 0 && (
                      <span className="absolute right-1 top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-brand-red px-1 text-[10px] font-semibold leading-none text-white tabular-nums ring-2 ring-white dark:ring-surface-dark">
                        {unreadCount > 99 ? '99+' : unreadCount}
                      </span>
                    )}
                  </button>

                  {notifDropdownOpen && (
                    <div
                      className={`animate-menu fixed inset-x-2 top-[calc(4rem+env(safe-area-inset-top,0px))] z-50 mt-1 overflow-hidden rounded-2xl border border-gray-200/80 bg-white shadow-dropdown dark:border-white/[0.08] dark:bg-surface-dark-secondary sm:absolute sm:inset-x-auto sm:top-full sm:mt-2 sm:w-[380px] ${
                        isRtl ? 'sm:left-0' : 'sm:right-0'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 border-b border-gray-100 px-4 py-3 dark:border-white/[0.06]">
                        <div className="flex min-w-0 items-center gap-2">
                          <h3 className="truncate text-sm font-semibold text-gray-900 dark:text-white">
                            {t('nav.notifications', 'Bildirishnomalar')}
                          </h3>
                          {unreadCount > 0 && (
                            <span className="shrink-0 rounded-full bg-brand-red/10 px-2 py-0.5 text-[11px] font-semibold text-brand-red dark:bg-red-500/15 dark:text-red-300">
                              {unreadCount} {t('common.new', 'yangi')}
                            </span>
                          )}
                        </div>
                        {unreadCount > 0 && (
                          <button
                            type="button"
                            onClick={markAllAsRead}
                            className="shrink-0 text-xs font-medium text-blue-600 transition-colors hover:text-blue-700 dark:text-blue-300 dark:hover:text-blue-200"
                          >
                            {t('common.markAllAsRead', 'O‘qilgan qilish')}
                          </button>
                        )}
                      </div>

                      {pushPermission !== 'granted' ? (
                        <div className="flex items-center justify-between gap-3 border-b border-gray-100 bg-gray-50/70 px-4 py-2.5 dark:border-white/[0.06] dark:bg-white/[0.02]">
                          <div className="flex min-w-0 items-center gap-2.5">
                            <BellRing className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-300" />
                            <p className="truncate text-xs text-gray-600 dark:text-gray-300">
                              Qurilmaga bildirishnomalarni yoqing
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={handleEnablePush}
                            className="shrink-0 rounded-lg bg-blue-600 px-2.5 py-1 text-xs font-semibold text-white transition-colors hover:bg-blue-700"
                          >
                            Yoqish
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center justify-between gap-2 border-b border-gray-100 px-4 py-2 text-xs dark:border-white/[0.06]">
                          <span className="flex min-w-0 items-center gap-1.5 text-gray-600 dark:text-gray-300">
                            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
                            <span className="truncate">Bildirishnomalar faol</span>
                          </span>
                          <button
                            type="button"
                            onClick={handleTestPushNotification}
                            className="shrink-0 font-medium text-blue-600 hover:underline dark:text-blue-300"
                          >
                            Sinab ko‘rish
                          </button>
                        </div>
                      )}

                      <div className="max-h-[min(22rem,60vh)] divide-y divide-gray-100 overflow-y-auto overscroll-contain dark:divide-white/[0.05]">
                        {notifications.length === 0 ? (
                          <div className="px-6 py-10 text-center">
                            <span className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-gray-100 text-gray-400 dark:bg-white/5 dark:text-gray-500">
                              <Bell className="h-5 w-5" />
                            </span>
                            <p className="text-sm font-medium text-gray-700 dark:text-gray-200">
                              {t('common.noNotifications', 'All caught up!')}
                            </p>
                          </div>
                        ) : (
                          notifications.slice(0, 6).map((notif) => (
                            <button
                              type="button"
                              key={notif.id}
                              onClick={() => {
                                if (!notif.is_read) markAsRead(notif.id);
                              }}
                              className={`flex w-full items-start gap-3 px-4 py-3 text-start transition-colors hover:bg-gray-50 dark:hover:bg-white/[0.03] ${
                                !notif.is_read ? 'bg-blue-50/50 dark:bg-blue-500/[0.06]' : ''
                              }`}
                            >
                              <span
                                className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                                  notif.is_read ? 'bg-gray-300 dark:bg-gray-600' : 'bg-blue-600 dark:bg-blue-400'
                                }`}
                              />
                              <span className="min-w-0 flex-1">
                                <span className="flex items-baseline justify-between gap-2">
                                  <span className="truncate text-[13px] font-semibold text-gray-900 dark:text-white">
                                    {notif.title || t('nav.notifications', 'Notification')}
                                  </span>
                                  <span className="flex shrink-0 items-center gap-1 text-[11px] text-gray-400 tabular-nums">
                                    <Clock className="h-3 w-3" />
                                    {formatNotifTime(notif.created_at)}
                                  </span>
                                </span>
                                <span className="mt-0.5 line-clamp-2 block text-xs text-gray-600 dark:text-gray-400">
                                  {notif.message || notif.content}
                                </span>
                              </span>
                            </button>
                          ))
                        )}
                      </div>

                      <Link
                        to={`/${userRole}/notifications`}
                        onClick={() => setNotifDropdownOpen(false)}
                        className="block border-t border-gray-100 px-4 py-2.5 text-center text-xs font-semibold text-blue-600 transition-colors hover:bg-gray-50 dark:border-white/[0.06] dark:text-blue-300 dark:hover:bg-white/[0.03]"
                      >
                        {t('common.viewAll', 'Barchasini ko‘rish')}
                      </Link>
                    </div>
                  )}
                </div>

                {/* User menu */}
                <div className="relative shrink-0" ref={userDropdownRef}>
                  <button
                    type="button"
                    onClick={() => {
                      setUserDropdownOpen((v) => !v);
                      setNotifDropdownOpen(false);
                    }}
                    className={`flex h-10 items-center gap-2 rounded-xl p-1 transition-colors hover:bg-gray-100 dark:hover:bg-white/5 xl:pe-2 ${
                      userDropdownOpen ? 'bg-gray-100 dark:bg-white/5' : ''
                    }`}
                    aria-label="User menu"
                    aria-expanded={userDropdownOpen}
                  >
                    {renderAvatar()}
                    <span className="hidden min-w-0 text-start xl:block">
                      <span className="block max-w-[140px] truncate text-[13px] font-semibold leading-tight text-gray-900 dark:text-white">
                        {displayName}
                      </span>
                      <span className="block text-[11px] font-medium leading-tight text-gray-500 dark:text-gray-400">
                        {isMentor ? 'Mentor' : t(`roles.${userRole}`, userRole)}
                      </span>
                    </span>
                    <ChevronDown
                      className={`hidden h-4 w-4 text-gray-400 transition-transform duration-200 xl:block ${
                        userDropdownOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>

                  {userDropdownOpen && (
                    <div
                      className={`animate-menu absolute top-full z-50 mt-2 w-64 rounded-2xl border border-gray-200/80 bg-white p-1.5 shadow-dropdown dark:border-white/[0.08] dark:bg-surface-dark-secondary ${
                        isRtl ? 'left-0' : 'right-0'
                      }`}
                    >
                      <div className="mb-1 flex items-center gap-3 rounded-xl px-2.5 py-2.5">
                        <label title={t('users.uploadAvatar', 'Rasm yuklash')} className="group relative cursor-pointer rounded-full">
                          {renderAvatar('h-10 w-10')}
                          <span className="absolute inset-0 flex items-center justify-center rounded-full bg-black/50 opacity-0 transition-opacity group-hover:opacity-100">
                            <Camera className="h-4 w-4 text-white" />
                          </span>
                          <input type="file" accept="image/*" className="hidden" onChange={onAvatarPicked} />
                        </label>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold text-gray-900 dark:text-white">{displayName}</p>
                          <p className="truncate text-xs text-gray-500 dark:text-gray-400">
                            {userEmail || (isMentor ? 'Mentor' : t(`roles.${userRole}`, userRole))}
                          </p>
                        </div>
                      </div>

                      <div className="border-t border-gray-100 pt-1 dark:border-white/[0.06]">
                        <Link to={`/${userRole}/settings`} onClick={() => setUserDropdownOpen(false)} className={menuItemCls}>
                          <Settings className="h-4 w-4 text-gray-400" />
                          {t('common.settings', 'Settings')}
                        </Link>
                        <label className={`${menuItemCls} cursor-pointer`}>
                          <Camera className="h-4 w-4 text-gray-400" />
                          <span>{t('users.uploadAvatar', 'Profil rasmini yuklash')}</span>
                          <input type="file" accept="image/*" className="hidden" onChange={onAvatarPicked} />
                        </label>
                        <a
                          href="/website"
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() => setUserDropdownOpen(false)}
                          className={menuItemCls}
                        >
                          <Globe className="h-4 w-4 text-gray-400" />
                          <span className="flex-1">{t('nav.website', 'Veb-sayt')}</span>
                          <ArrowUpRight className="h-3.5 w-3.5 text-gray-400" />
                        </a>
                        <button
                          type="button"
                          onClick={() => {
                            setUserDropdownOpen(false);
                            setInstallModalOpen(true);
                          }}
                          className={menuItemCls}
                        >
                          <Download className="h-4 w-4 text-gray-400" />
                          {t('common.installApp', 'Ilovani oʻrnatish')}
                        </button>
                        <button
                          type="button"
                          disabled={isRefreshingSync}
                          onClick={handleFullSystemRefresh}
                          className={`${menuItemCls} disabled:opacity-50`}
                        >
                          <RefreshCw className={`h-4 w-4 text-gray-400 ${isRefreshingSync ? 'animate-spin' : ''}`} />
                          {isRefreshingSync
                            ? t('common.refreshing', 'Yangilanmoqda...')
                            : t('common.syncData', 'Maʼlumotlarni yangilash')}
                        </button>
                      </div>

                      <div className="mt-1 border-t border-gray-100 pt-1 dark:border-white/[0.06]">
                        <button
                          type="button"
                          onClick={handleLogout}
                          className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium text-red-600 transition-colors hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/10"
                        >
                          <LogOut className="h-4 w-4" />
                          {t('common.logout', 'Sign Out')}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
          <NavbarNewYearOrnaments />
        </header>

        {/* Main content */}
        <main
          ref={mainRef}
          className={`w-full min-w-0 flex-1 overflow-x-clip ${
            isChatPage
              ? 'flex h-full max-h-full min-h-0 flex-1 flex-col overflow-hidden p-0 md:p-3'
              : 'px-3 pb-20 pt-9 sm:px-5 sm:pb-10 sm:pt-10 lg:px-6 lg:pt-11 2xl:px-8'
          }`}
        >
          <div
            key={location.pathname}
            className={
              isChatPage
                ? 'flex h-full min-h-0 w-full flex-1 flex-col overflow-hidden'
                : 'animate-lms-page mx-auto w-full max-w-[1680px]'
            }
          >
            <Suspense fallback={isChatPage ? null : <PageSkeleton />}>{children || <Outlet />}</Suspense>
          </div>
        </main>
      </div>

      {(role === 'admin' || role === 'owner') && remindersModalOpen && (
        <StudentRemindersModal isOpen={remindersModalOpen} onClose={() => setRemindersModalOpen(false)} />
      )}

      <ImageCropperModal
        isOpen={Boolean(cropAvatarFile)}
        imageFile={cropAvatarFile}
        onClose={() => setCropAvatarFile(null)}
        onCrop={async (croppedDataUrl, croppedFile) => {
          setCropAvatarFile(null);
          const uid = profile?.id || user?.id;
          if (uid) {
            try {
              await uploadAvatar(uid, croppedFile || croppedDataUrl);
            } catch (err) {
              console.error('Avatar upload failed:', err);
            }
          }
        }}
        title={t('users.editAvatar', 'Profil rasmini moslashtirish')}
      />

      <InstallAppModal isOpen={installModalOpen} onClose={() => setInstallModalOpen(false)} />
    </div>
  );
}
