import React, { useState, useEffect, useRef, useMemo } from 'react';
import { NavLink, useNavigate, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  LogOut,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Sun,
  Moon,
  Globe,
  X,
  Sparkles,
  Camera,
  RefreshCw,
  ArrowUpRight,
} from 'lucide-react';
import useAuth from '@/hooks/useAuth';
import useTheme from '@/hooks/useTheme';
import { SUPPORTED_LANGUAGES } from '@/lib/constants';
import { LanguageFlag } from '@/components/LanguageSelector';
import { uploadAvatar } from '@/services/settingsService';
import ImageCropperModal from '@/components/ui/ImageCropperModal';
import { localStore } from '@/lib/localStore';
import { isMentorUser, getRoleLabel } from '@/components/ui/RoleBadge';
import BranchSwitcher from '@/components/BranchSwitcher';
import EducoFestiveLogo from '@/components/EducoFestiveLogo';

/* Navigation is grouped into sections by the route segment that follows the role prefix. */
const SECTION_BY_SEGMENT = {
  '': 'main',
  dashboard: 'main',
  notifications: 'main',
  attendance: 'academic',
  groups: 'academic',
  group: 'academic',
  courses: 'academic',
  schedule: 'academic',
  homework: 'academic',
  materials: 'academic',
  grades: 'academic',
  users: 'people',
  branches: 'people',
  students: 'people',
  teachers: 'people',
  passwords: 'people',
  reminders: 'people',
  'teacher-ratings': 'people',
  ratings: 'people',
  tuition: 'finance',
  payroll: 'finance',
  reports: 'finance',
  announcements: 'communication',
  chat: 'communication',
  sms: 'communication',
  'teacher-feedback': 'communication',
  audit: 'system',
  website: 'system',
  settings: 'system',
};

const SECTION_ORDER = ['main', 'academic', 'people', 'finance', 'communication', 'system'];

const SECTION_FALLBACK = {
  main: 'Asosiy',
  academic: 'Taʻlim jarayoni',
  people: 'Foydalanuvchilar',
  finance: 'Moliya',
  communication: 'Aloqa',
  system: 'Tizim',
};

function getSegment(path = '') {
  const parts = String(path).split('?')[0].split('/').filter(Boolean);
  return parts[1] || '';
}

function toCamel(segment) {
  return segment.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
}

export default function Sidebar({
  items = [],
  role = 'student',
  collapsed = false,
  onToggleCollapse = () => {},
  mobileOpen = false,
  onCloseMobile = () => {},
}) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const { user, profile, signOut } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const [langMenuOpen, setLangMenuOpen] = useState(false);
  const [cropAvatarFile, setCropAvatarFile] = useState(null);
  const [expandedSubmenus, setExpandedSubmenus] = useState(() => ({
    '/owner/website': location.pathname.includes('/website'),
    '/admin/website': location.pathname.includes('/website'),
  }));
  const [isRefreshingSync, setIsRefreshingSync] = useState(false);

  const navRef = useRef(null);
  const langRef = useRef(null);
  const scrollKey = `educo_sidebar_scroll_${role || 'user'}`;
  const isRestoringScrollRef = useRef(false);
  const isCompact = collapsed && !mobileOpen;

  // Restore sidebar scroll position across route navigations, reloads and mobile drawer toggles
  useEffect(() => {
    const restoreScroll = () => {
      try {
        const saved = sessionStorage.getItem(scrollKey);
        if (saved !== null && navRef.current) {
          const top = parseInt(saved, 10);
          if (!isNaN(top) && top >= 0) {
            isRestoringScrollRef.current = true;
            navRef.current.scrollTop = top;
          }
        }
      } catch {
        /* sessionStorage unavailable */
      }
    };

    restoreScroll();
    let t1;
    let t2;
    const rafId = requestAnimationFrame(() => {
      restoreScroll();
      t1 = setTimeout(restoreScroll, 60);
      t2 = setTimeout(() => {
        restoreScroll();
        isRestoringScrollRef.current = false;
      }, 180);
    });

    return () => {
      cancelAnimationFrame(rafId);
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [location.pathname, location.search, scrollKey, mobileOpen]);

  const handleNavScroll = (e) => {
    if (isRestoringScrollRef.current) return;
    try {
      sessionStorage.setItem(scrollKey, String(e.currentTarget.scrollTop));
    } catch {
      /* sessionStorage unavailable */
    }
  };

  // Close the language popover on outside click
  useEffect(() => {
    if (!langMenuOpen) return undefined;
    const onDown = (e) => {
      if (langRef.current && !langRef.current.contains(e.target)) setLangMenuOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [langMenuOpen]);

  // Dismiss mobile virtual keyboard whenever sidebar opens; close on Escape
  useEffect(() => {
    if (!mobileOpen) return undefined;
    if (typeof document !== 'undefined' && typeof document.activeElement?.blur === 'function') {
      document.activeElement.blur();
    }
    const onKey = (e) => {
      if (e.key === 'Escape') onCloseMobile();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mobileOpen, onCloseMobile]);

  const toggleSubmenu = (menuPath) => {
    setExpandedSubmenus((prev) => ({ ...prev, [menuPath]: !prev[menuPath] }));
  };

  const displayName =
    profile?.full_name ||
    profile?.name ||
    user?.user_metadata?.full_name ||
    user?.email?.split('@')[0] ||
    'User';

  const userRole = (profile?.role || user?.user_metadata?.role || role || 'student').toLowerCase();

  const initials =
    displayName
      .split(' ')
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join('') || 'U';

  // Due reminders count for Owner & Admin
  const dueRemindersCount = useMemo(() => {
    if (!['owner', 'admin'].includes(userRole)) return 0;
    try {
      const all = localStore.getStudentReminders ? localStore.getStudentReminders() : [];
      const today = new Date().toISOString().split('T')[0];
      return all.filter((r) => r.status === 'pending' && r.due_date <= today).length;
    } catch {
      return 0;
    }
  }, [userRole]);

  const handleFullSystemRefresh = async () => {
    setIsRefreshingSync(true);
    try {
      await localStore.forceRefreshFromServer();
      setTimeout(() => window.location.reload(), 400);
    } catch {
      setIsRefreshingSync(false);
    }
  };

  const handleLogout = async () => {
    try {
      await signOut();
      navigate('/login');
    } catch (err) {
      console.error('Logout error:', err);
    }
  };

  const handleLanguageChange = (langCode) => {
    i18n.changeLanguage(langCode);
    try {
      localStorage.setItem('educo-lang', langCode);
    } catch {
      /* storage unavailable */
    }
    const targetLang = SUPPORTED_LANGUAGES.find((l) => l.code === langCode);
    document.documentElement.dir = targetLang?.dir || 'ltr';
    document.documentElement.lang = langCode;
    setLangMenuOpen(false);
  };

  const currentLang = SUPPORTED_LANGUAGES.find((l) => l.code === i18n.language) || SUPPORTED_LANGUAGES[0];
  const isRtl = i18n.dir ? i18n.dir() === 'rtl' : currentLang.dir === 'rtl';

  const getNavLabel = (item) => {
    if (item.labelKey) return t(item.labelKey, item.label);
    const segment = getSegment(item.path);
    if (segment) {
      const key = `nav.${toCamel(segment)}`;
      const translated = t(key);
      if (translated && translated !== key) return translated;
    }
    if (typeof item.label === 'string') {
      const key = `nav.${item.label.toLowerCase().replace(/\s+/g, '')}`;
      const translated = t(key);
      return translated !== key ? translated : item.label;
    }
    return item.label;
  };

  // Group items into ordered sections while keeping each item's relative order
  const sections = useMemo(() => {
    const buckets = new Map();
    items.forEach((item) => {
      const key = item.section || SECTION_BY_SEGMENT[getSegment(item.path)] || 'system';
      if (!buckets.has(key)) buckets.set(key, []);
      buckets.get(key).push(item);
    });
    const ordered = SECTION_ORDER.filter((k) => buckets.has(k));
    const extra = [...buckets.keys()].filter((k) => !SECTION_ORDER.includes(k));
    return [...ordered, ...extra].map((k) => ({ key: k, items: buckets.get(k) }));
  }, [items]);

  const isUserMentor = isMentorUser(profile || user, userRole);
  const roleBadgeText = isUserMentor
    ? i18n?.language?.startsWith('ru')
      ? 'МЕНТОР'
      : 'MENTOR'
    : getRoleLabel(userRole, false, i18n?.language);

  const itemBase =
    'group relative flex items-center rounded-lg text-[13.5px] transition-colors duration-150 outline-none focus-visible:ring-2 focus-visible:ring-white/40 ' +
    'before:absolute before:top-1/2 before:h-5 before:w-[3px] before:-translate-y-1/2 before:rounded-full before:bg-blue-300 before:transition-transform before:duration-200 before:ease-out-expo ' +
    (isRtl ? 'before:-right-3 ' : 'before:-left-3 ');

  const itemState = (active) =>
    active
      ? 'bg-white/[0.10] text-white font-semibold before:scale-y-100'
      : 'text-white/70 font-medium hover:bg-white/[0.06] hover:text-white before:scale-y-0';

  const renderItem = (item, index) => {
    const Icon = item.icon || Sparkles;
    const label = getNavLabel(item);
    const isDashboardItem =
      item.path === `/${role}` || item.path === `/${role}/dashboard` || item.labelKey === 'nav.dashboard';
    const isActiveRoute = isDashboardItem
      ? location.pathname === `/${role}` || location.pathname === `/${role}/dashboard`
      : location.pathname === item.path || location.pathname.startsWith(`${item.path}/`);

    let badgeCount = item.badge;
    if (item.path && item.path.includes('/reminders') && dueRemindersCount > 0) {
      badgeCount = dueRemindersCount;
    }

    const hasChildren = Array.isArray(item.children) && item.children.length > 0;

    if (hasChildren) {
      const isSubmenuExpanded = Boolean(expandedSubmenus[item.path]);
      const currentTab = new URLSearchParams(location.search).get('tab');
      const isInSection = location.pathname.startsWith(item.path);

      return (
        <div key={item.path || index}>
          <button
            type="button"
            onClick={() => {
              if (isCompact) onToggleCollapse();
              toggleSubmenu(item.path);
            }}
            title={isCompact ? label : undefined}
            aria-expanded={isSubmenuExpanded}
            className={`${itemBase} ${itemState(isInSection)} w-full ${isCompact ? 'h-10 justify-center px-0' : 'h-10 gap-3 px-3'}`}
          >
            <Icon className="h-[18px] w-[18px] shrink-0" strokeWidth={isInSection ? 2.2 : 1.9} />
            {!isCompact && (
              <>
                <span className="flex-1 truncate text-start">{label}</span>
                <ChevronDown
                  className={`h-4 w-4 shrink-0 text-white/50 transition-transform duration-200 ${isSubmenuExpanded ? 'rotate-180' : ''}`}
                />
              </>
            )}
          </button>

          {!isCompact && (
            <div
              className={`grid transition-[grid-template-rows,opacity] duration-300 ease-out-expo ${
                isSubmenuExpanded ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
              }`}
            >
              <div className="overflow-hidden">
                <div
                  className={`mb-1.5 mt-1 space-y-0.5 border-white/10 ${
                    isRtl ? 'mr-[22px] border-r pr-2' : 'ml-[22px] border-l pl-2'
                  }`}
                >
                  {item.children.map((child) => {
                    const ChildIcon = child.icon || Sparkles;
                    const isThisTabActive =
                      isInSection && (currentTab === child.tab || (!currentTab && child.tab === 'overview'));
                    return (
                      <NavLink
                        key={child.tab}
                        to={`${item.path}?tab=${child.tab}`}
                        onClick={onCloseMobile}
                        tabIndex={isSubmenuExpanded ? 0 : -1}
                        className={`flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-[12.5px] transition-colors duration-150 ${
                          isThisTabActive
                            ? 'bg-white/[0.08] font-semibold text-white'
                            : 'text-white/60 hover:bg-white/[0.05] hover:text-white'
                        }`}
                      >
                        <ChildIcon className={`h-3.5 w-3.5 shrink-0 ${isThisTabActive ? 'text-blue-300' : 'opacity-70'}`} />
                        <span className="truncate">{t(`nav.websiteTabs.${child.tab}`, child.label)}</span>
                      </NavLink>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>
      );
    }

    return (
      <NavLink
        key={item.path || index}
        to={item.path}
        onClick={onCloseMobile}
        title={isCompact ? label : undefined}
        aria-current={isActiveRoute ? 'page' : undefined}
        className={`${itemBase} ${itemState(isActiveRoute)} ${isCompact ? 'h-9 justify-center px-0' : 'min-h-[31px] py-1 gap-2 px-2.5 text-[12.5px] leading-snug'}`}
      >
        <Icon className="h-[17px] w-[17px] shrink-0" strokeWidth={isActiveRoute ? 2.2 : 1.9} />
        {!isCompact && <span className="flex-1 min-w-0 break-words">{label}</span>}
        {badgeCount !== undefined && badgeCount !== null && badgeCount > 0 && (
          <span
            className={`flex items-center justify-center rounded-full font-semibold tabular-nums ${
              item.path?.includes('/reminders') ? 'bg-amber-400 text-amber-950' : 'bg-white/15 text-white'
            } ${isCompact ? 'absolute right-1 top-1 h-4 min-w-[16px] px-1 text-[10px]' : 'h-5 min-w-[20px] px-1.5 text-[11px]'}`}
          >
            {badgeCount}
          </span>
        )}
      </NavLink>
    );
  };

  return (
    <>
      {/* Mobile backdrop */}
      {mobileOpen && (
        <div
          className="animate-backdrop fixed inset-0 z-40 bg-slate-950/50 backdrop-blur-[2px] lg:hidden"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}

      <aside
        style={{
          paddingTop: 'env(safe-area-inset-top, 0px)',
          paddingBottom: 'env(safe-area-inset-bottom, 0px)',
        }}
        aria-label="Sidebar"
        className={`fixed bottom-0 top-0 z-50 flex w-72 max-w-[85vw] flex-col bg-[#0F2242] text-white transition-[transform,width] duration-300 ease-out-expo dark:border-white/[0.06] dark:bg-[#0A1120] ${
          isRtl ? 'right-0 dark:border-l' : 'left-0 dark:border-r'
        } ${collapsed ? 'lg:w-20' : 'lg:w-[288px]'} ${mobileOpen ? 'shadow-2xl' : ''} ${
          mobileOpen ? 'translate-x-0' : isRtl ? 'translate-x-full lg:translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        {/* Brand */}
        <div
          className={`flex h-16 shrink-0 items-center border-b border-white/[0.07] ${
            isCompact ? 'justify-center px-2' : 'justify-between gap-2 px-4'
          }`}
        >
          {isCompact ? (
            <button
              type="button"
              onClick={onToggleCollapse}
              className="hidden h-10 w-10 items-center justify-center rounded-lg text-white/80 transition-colors hover:bg-white/10 hover:text-white lg:flex"
              title={t('common.expandSidebar', 'Panelni kengaytirish')}
              aria-label={t('common.expandSidebar', 'Expand sidebar')}
            >
              {isRtl ? <ChevronLeft className="h-5 w-5" /> : <ChevronRight className="h-5 w-5" />}
            </button>
          ) : (
            <>
              <NavLink
                to={`/${userRole}/dashboard`}
                className="flex min-w-0 items-center gap-2 rounded-md transition-opacity hover:opacity-90"
                onClick={onCloseMobile}
                title="EDUCO LMS"
              >
                <EducoFestiveLogo variant="white" imgClassName="h-8 w-auto object-contain" />
                <span className="mt-2 rounded border border-white/15 px-1 py-px text-[9.5px] font-semibold uppercase tracking-[0.12em] text-white/70">
                  LMS
                </span>
              </NavLink>

              <button
                type="button"
                onClick={onCloseMobile}
                className="rounded-lg p-2 text-white/60 transition-colors hover:bg-white/10 hover:text-white lg:hidden"
                aria-label={t('common.close', 'Close menu')}
              >
                <X className="h-5 w-5" />
              </button>

              <button
                type="button"
                onClick={onToggleCollapse}
                className="hidden rounded-lg p-1.5 text-white/50 transition-colors hover:bg-white/10 hover:text-white lg:flex"
                title={t('common.collapseSidebar', 'Panelni yigʻish')}
                aria-label={t('common.collapseSidebar', 'Collapse sidebar')}
              >
                {isRtl ? <ChevronRight className="h-5 w-5" /> : <ChevronLeft className="h-5 w-5" />}
              </button>
            </>
          )}
        </div>

        {/* Branch (filial) the user is working in */}
        <div className={`shrink-0 pt-1.5 ${isCompact ? 'px-2' : 'px-2.5'}`}>
          <BranchSwitcher compact={isCompact} role={userRole} onNavigate={onCloseMobile} />
        </div>

        {/* Navigation */}
        <nav
          ref={navRef}
          onScroll={handleNavScroll}
          data-preserve-scroll="true"
          className="sidebar-scroll flex-1 overflow-y-auto overflow-x-hidden px-2.5 pb-1.5 pt-1"
        >
          {sections.map((section, sIdx) => (
            <div key={section.key} className={sIdx === 0 ? '' : 'mt-2'}>
              {isCompact ? (
                sIdx > 0 && <div className="mx-auto mb-2 h-px w-8 bg-white/10" aria-hidden="true" />
              ) : (
                <p className="mb-0.5 px-2.5 pt-0.5 text-[10px] font-semibold uppercase tracking-[0.09em] text-white/35">
                  {t(`nav.sections.${section.key}`, SECTION_FALLBACK[section.key] || section.key)}
                </p>
              )}
              <div className="space-y-0.5">{section.items.map(renderItem)}</div>
            </div>
          ))}
        </nav>

        {/* Footer */}
        <div className="shrink-0 space-y-1 border-t border-white/[0.07] p-2">
          {/* Language & theme — the header hides these below the `sm` breakpoint */}
          <div className={`flex items-center gap-1 sm:hidden ${isCompact ? 'flex-col' : 'justify-between'}`}>
            <div className="relative" ref={langRef}>
              <button
                type="button"
                onClick={() => setLangMenuOpen((v) => !v)}
                className="flex h-9 items-center gap-2 rounded-lg px-2.5 text-white/75 transition-colors hover:bg-white/10 hover:text-white"
                title={t('common.language', 'Language')}
                aria-label="Select language"
                aria-expanded={langMenuOpen}
              >
                <LanguageFlag code={currentLang.code} className="h-3.5 w-5" />
                <span className="text-xs font-semibold uppercase tracking-wider">{currentLang.code}</span>
              </button>

              {langMenuOpen && (
                <div
                  className={`animate-menu absolute bottom-full z-50 mb-2 w-44 rounded-xl border border-white/10 bg-[#152B52] p-1.5 shadow-2xl dark:bg-[#121B2E] ${
                    isRtl ? 'right-0' : 'left-0'
                  }`}
                >
                  {SUPPORTED_LANGUAGES.map((lang) => (
                    <button
                      key={lang.code}
                      type="button"
                      onClick={() => handleLanguageChange(lang.code)}
                      className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-xs font-medium transition-colors ${
                        i18n.language === lang.code ? 'bg-white/15 text-white' : 'text-white/75 hover:bg-white/10 hover:text-white'
                      }`}
                    >
                      <span className="flex items-center gap-2">
                        <LanguageFlag code={lang.code} className="h-3 w-4" />
                        <span>{lang.nativeName}</span>
                      </span>
                      <span className="text-[10px] uppercase opacity-60">{lang.code}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={toggleTheme}
              className="flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-white/75 transition-colors hover:bg-white/10 hover:text-white"
              title={theme === 'dark' ? t('common.lightMode', 'Light') : t('common.darkMode', 'Dark')}
              aria-label="Toggle theme"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              <span className="text-xs font-medium">
                {theme === 'dark' ? t('common.lightMode', 'Light') : t('common.darkMode', 'Dark')}
              </span>
            </button>
          </div>

          {/* Public website link */}
          <a
            href="/website"
            target="_blank"
            rel="noopener noreferrer"
            onClick={onCloseMobile}
            title={t('nav.website', 'Veb-sayt')}
            className={`group flex h-7 items-center rounded-lg text-[13px] font-medium text-white/65 transition-colors hover:bg-white/[0.06] hover:text-white ${
              isCompact ? 'justify-center' : 'gap-2.5 px-2.5'
            }`}
          >
            <Globe className="h-4 w-4 shrink-0" />
            {!isCompact && (
              <>
                <span className="flex-1 truncate">{t('nav.website', 'Veb-sayt')}</span>
                <ArrowUpRight className="h-3.5 w-3.5 shrink-0 opacity-50 transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:opacity-100" />
              </>
            )}
          </a>

          {/* User card */}
          <div
            className={`flex items-center rounded-xl bg-white/[0.05] ring-1 ring-inset ring-white/[0.06] ${
              isCompact ? 'flex-col gap-1 p-1.5' : 'gap-2 p-1.5'
            }`}
          >
            <label
              title={t('users.uploadAvatar', 'Profil rasmini yuklash')}
              className="group relative flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-full bg-blue-500/30 text-xs font-semibold text-white ring-1 ring-white/15"
            >
              {profile?.avatar_url ? (
                <img src={profile.avatar_url} alt={displayName} className="h-full w-full object-cover" />
              ) : (
                <span>{initials}</span>
              )}
              <span className="absolute inset-0 flex items-center justify-center bg-black/55 opacity-0 transition-opacity group-hover:opacity-100">
                <Camera className="h-3.5 w-3.5 text-white" />
              </span>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) setCropAvatarFile(file);
                  e.target.value = '';
                }}
              />
            </label>

            {!isCompact && (
              <button
                type="button"
                onClick={() => {
                  navigate(`/${userRole}/settings`);
                  onCloseMobile();
                }}
                className="min-w-0 flex-1 text-start"
                title={t('common.profile', 'Profil')}
              >
                <p className="text-[12.5px] font-semibold leading-tight text-white line-clamp-2 break-words">{displayName}</p>
                <p className="mt-0.5 flex items-center gap-1.5 text-[11px] text-white/55">
                  <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${isUserMentor ? 'bg-amber-400' : 'bg-emerald-400'}`} />
                  <span className="truncate uppercase tracking-wide">{roleBadgeText}</span>
                </p>
              </button>
            )}

            <div className={`flex shrink-0 items-center ${isCompact ? 'flex-col' : ''}`}>
              <button
                type="button"
                onClick={handleFullSystemRefresh}
                disabled={isRefreshingSync}
                className="rounded-md p-1.5 text-white/55 transition-colors hover:bg-white/10 hover:text-white disabled:opacity-50"
                title={t('common.syncData', 'Maʼlumotlarni yangilash')}
                aria-label={t('common.syncData', 'Sync data')}
              >
                <RefreshCw className={`h-4 w-4 ${isRefreshingSync ? 'animate-spin' : ''}`} />
              </button>
              <button
                type="button"
                onClick={handleLogout}
                className="rounded-md p-1.5 text-white/55 transition-colors hover:bg-red-500/15 hover:text-red-300"
                title={t('common.logout', 'Sign Out')}
                aria-label={t('common.logout', 'Logout')}
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      </aside>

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
              console.error('Avatar upload error:', err);
            }
          }
        }}
        title={t('users.editAvatar', 'Profil rasmini moslashtirish')}
      />
    </>
  );
}
