import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { useTranslation } from 'react-i18next';
import {
  Lock,
  User,
  Eye,
  EyeOff,
  AlertCircle,
  Sun,
  Moon,
  Check,
  Download,
  CalendarCheck,
  Wallet,
  BarChart3,
  Zap,
} from 'lucide-react';
import InstallAppModal from '@/components/InstallAppModal';
import useAuth from '@/hooks/useAuth';
import useTheme from '@/hooks/useTheme';
import Button from '@/components/ui/Button';
import { SUPPORTED_LANGUAGES } from '@/lib/constants';
import { LanguageFlag } from '@/components/LanguageSelector';
import { formatUzPhone } from '@/utils/phoneFormat';

const ROLE_HOME = {
  owner: '/owner/dashboard',
  admin: '/admin/dashboard',
  teacher: '/teacher/dashboard',
  student: '/student/dashboard',
};

const homeFor = (role) => ROLE_HOME[role] || ROLE_HOME.student;

/**
 * One-click owner sign-in is a development convenience only. It is compiled out of production
 * builds so the owner's credentials never appear on the public login page.
 */
const DEV_QUICK_LOGIN = import.meta.env.DEV ? { username: 'abbosbek', password: 'AbbosBek1415' } : null;

const FEATURES = [
  { icon: CalendarCheck, key: 'featureAttendance' },
  { icon: Wallet, key: 'featureFinance' },
  { icon: BarChart3, key: 'featureReports' },
];

export default function LoginPage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const { user, profile, signIn, loading: authLoading } = useAuth();
  const { theme, toggleTheme } = useTheme();

  const [showPassword, setShowPassword] = useState(false);
  const [langDropdownOpen, setLangDropdownOpen] = useState(false);
  const [serverError, setServerError] = useState('');
  const [installModalOpen, setInstallModalOpen] = useState(false);
  const langRef = useRef(null);

  // Automatic redirect if user already has an active remembered session
  useEffect(() => {
    if (!authLoading && user && profile) {
      const userRole = String(profile?.role || user?.user_metadata?.role || 'student').toLowerCase().trim();
      const from = location.state?.from?.pathname;
      if (from && from !== '/login' && from !== '/unauthorized' && from.startsWith(`/${userRole}`)) {
        navigate(from, { replace: true });
        return;
      }
      navigate(homeFor(userRole), { replace: true });
    }
  }, [user, profile, authLoading, navigate, location.state]);

  // Close language menu on outside click / Escape
  useEffect(() => {
    if (!langDropdownOpen) return undefined;
    const onDown = (e) => {
      if (langRef.current && !langRef.current.contains(e.target)) setLangDropdownOpen(false);
    };
    const onKey = (e) => e.key === 'Escape' && setLangDropdownOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [langDropdownOpen]);

  // Role passed from navbar dropdown (e.g. ?role=owner)
  const roleParam = new URLSearchParams(location.search).get('role')?.toLowerCase();
  const roleLabel = roleParam && ROLE_HOME[roleParam] ? t(`roles.${roleParam}`) : null;

  const currentLang = SUPPORTED_LANGUAGES.find((l) => l.code === i18n.language) || SUPPORTED_LANGUAGES[0];
  const isRTL = currentLang.dir === 'rtl';

  const loginSchema = useMemo(
    () =>
      z.object({
        username: z.string().min(1, t('auth.identifierRequired')),
        password: z.string().min(1, t('auth.passwordRequired')),
        rememberMe: z.boolean().optional(),
      }),
    [t]
  );

  const remembered =
    typeof window !== 'undefined' && typeof window.localStorage?.getItem === 'function'
      ? window.localStorage.getItem('educo_remember_username') || ''
      : '';
  const initialUsername = remembered
    ? remembered.startsWith('+') || /^\d+$/.test(remembered)
      ? formatUzPhone(remembered)
      : remembered
    : '+998 ';

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      username: initialUsername,
      password: '',
      rememberMe: true, // keep the session remembered by default
    },
  });

  const usernameValue = watch('username');

  const redirectAfterLogin = (data, { allowFrom = true } = {}) => {
    const userRole = String(data?.user?.user_metadata?.role || 'student').toLowerCase().trim();
    const from = location.state?.from?.pathname;
    // Only redirect to 'from' if it safely belongs to the user's role prefix
    if (allowFrom && from && from !== '/login' && from !== '/unauthorized' && from.startsWith(`/${userRole}`)) {
      navigate(from, { replace: true });
      return;
    }
    navigate(homeFor(userRole), { replace: true });
  };

  const onSubmit = async (values) => {
    setServerError('');
    try {
      const identifier = (values.username || '').trim();
      const digits = identifier.replace(/\D/g, '');
      const hasAlpha = /[a-zA-Z]/.test(identifier);

      if (!hasAlpha && (!digits || digits === '998')) {
        setServerError(t('auth.enterIdentifier'));
        return;
      }

      const { data, error } = await signIn(identifier, values.password);
      if (error) {
        setServerError(error.message || t('auth.invalidCredentials'));
        return;
      }

      try {
        if (values.rememberMe) window.localStorage?.setItem?.('educo_remember_username', values.username);
        else window.localStorage?.removeItem?.('educo_remember_username');
      } catch (_) {
        /* storage unavailable */
      }

      redirectAfterLogin(data);
    } catch (err) {
      setServerError(err.message || t('auth.loginFailed'));
    }
  };

  const handleQuickDemoLogin = async () => {
    if (!DEV_QUICK_LOGIN) return;
    const { username, password } = DEV_QUICK_LOGIN;
    setValue('username', username, { shouldValidate: true });
    setValue('password', password, { shouldValidate: true });
    setServerError('');
    try {
      const { data, error } = await signIn(username, password);
      if (error) {
        setServerError(error.message || t('auth.loginFailed'));
        return;
      }
      redirectAfterLogin(data, { allowFrom: false });
    } catch (err) {
      setServerError(err.message || t('auth.loginFailed'));
    }
  };

  const changeLanguage = (langCode) => {
    i18n.changeLanguage(langCode);
    try {
      window.localStorage?.setItem?.('educo-lang', langCode);
    } catch (e) {
      /* storage unavailable */
    }
    setLangDropdownOpen(false);
    const selected = SUPPORTED_LANGUAGES.find((l) => l.code === langCode);
    document.documentElement.dir = selected?.dir || 'ltr';
    document.documentElement.lang = langCode;
  };

  const inputBase =
    'w-full rounded-xl border bg-white py-2.5 text-sm text-gray-900 shadow-xs outline-none transition-[border-color,box-shadow] duration-150 placeholder:text-gray-400 focus:ring-4 dark:bg-surface-dark-tertiary dark:text-white dark:placeholder:text-gray-500';
  const inputState = (hasError) =>
    hasError
      ? 'border-red-400 focus:border-red-500 focus:ring-red-500/15'
      : 'border-gray-300 focus:border-blue-500 focus:ring-blue-500/15 dark:border-white/10 dark:focus:border-blue-400';

  const busy = isSubmitting || authLoading;

  return (
    <div dir={isRTL ? 'rtl' : 'ltr'} className="flex min-h-[100dvh] w-full bg-surface-light dark:bg-surface-dark">
      {/* Brand panel — large screens only */}
      <aside className="relative hidden w-[44%] max-w-[640px] overflow-hidden bg-[#0F2242] text-white lg:flex lg:flex-col">
        <div className="login-grid pointer-events-none absolute inset-0 opacity-60" aria-hidden="true" />
        <div className="login-glow pointer-events-none absolute -left-24 top-1/3 h-[420px] w-[420px] rounded-full" aria-hidden="true" />

        <div className="relative z-10 flex items-center gap-2.5 px-10 pt-10 xl:px-14">
          <img src="/educo-logo-white.png" alt="EDUCO" className="h-8 w-auto object-contain" />
          <span className="rounded-md bg-white/10 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-blue-100">
            LMS
          </span>
        </div>

        <div className="relative z-10 my-auto px-10 xl:px-14">
          <h2 className="animate-slide-up text-balance text-3xl font-semibold leading-tight tracking-tight xl:text-[34px]">
            {t('auth.brandTitle')}
          </h2>
          <p className="mt-4 max-w-md animate-slide-up text-[15px] leading-relaxed text-blue-100/80 [animation-delay:80ms]">
            {t('auth.brandText')}
          </p>

          <ul className="stagger mt-10 space-y-3">
            {FEATURES.map(({ icon: Icon, key }) => (
              <li key={key} className="flex items-center gap-3 text-sm text-blue-50/90">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white/[0.08] ring-1 ring-inset ring-white/10">
                  <Icon className="h-4 w-4 text-blue-200" />
                </span>
                {t(`auth.${key}`)}
              </li>
            ))}
          </ul>
        </div>

        <p className="relative z-10 px-10 pb-10 text-xs text-blue-100/50 xl:px-14">
          &copy; {new Date().getFullYear()} EDUCO LMS
        </p>
      </aside>

      {/* Form column */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between gap-3 px-4 py-4 sm:px-8 sm:py-6">
          <div className="flex items-center gap-2 lg:invisible">
            <img src="/educo-logo.png" alt="EDUCO" className="h-7 w-auto object-contain dark:hidden" />
            <img src="/educo-logo-white.png" alt="EDUCO" className="hidden h-7 w-auto object-contain dark:block" />
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle theme"
              className="icon-btn h-9 w-9 rounded-lg border border-gray-200 bg-white text-gray-600 shadow-xs hover:bg-gray-50 hover:text-gray-900 dark:border-white/10 dark:bg-surface-dark-secondary dark:text-gray-300 dark:hover:bg-surface-dark-tertiary"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            <div className="relative" ref={langRef}>
              <button
                type="button"
                onClick={() => setLangDropdownOpen((o) => !o)}
                aria-haspopup="listbox"
                aria-expanded={langDropdownOpen}
                className="flex h-9 items-center gap-2 rounded-lg border border-gray-200 bg-white px-3 text-sm font-medium text-gray-700 shadow-xs transition-colors hover:bg-gray-50 dark:border-white/10 dark:bg-surface-dark-secondary dark:text-gray-200 dark:hover:bg-surface-dark-tertiary"
              >
                <LanguageFlag code={currentLang.code} className="h-3.5 w-5" />
                <span className="hidden sm:inline">{currentLang.nativeName}</span>
              </button>

              {langDropdownOpen && (
                <div
                  role="listbox"
                  className={`animate-menu absolute ${
                    isRTL ? 'left-0' : 'right-0'
                  } z-50 mt-2 w-44 rounded-xl border border-gray-200 bg-white py-1.5 shadow-dropdown dark:border-white/10 dark:bg-surface-dark-secondary`}
                >
                  {SUPPORTED_LANGUAGES.map((lang) => {
                    const active = i18n.language === lang.code;
                    return (
                      <button
                        key={lang.code}
                        type="button"
                        role="option"
                        aria-selected={active}
                        onClick={() => changeLanguage(lang.code)}
                        className={`flex w-full items-center justify-between px-3.5 py-2 text-start text-sm transition-colors hover:bg-gray-50 dark:hover:bg-white/5 ${
                          active ? 'font-semibold text-blue-700 dark:text-blue-300' : 'text-gray-700 dark:text-gray-300'
                        }`}
                      >
                        <span className="flex items-center gap-2.5">
                          <LanguageFlag code={lang.code} className="h-3.5 w-5" />
                          <span>{lang.nativeName}</span>
                        </span>
                        {active && <Check className="h-4 w-4" />}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="flex flex-1 items-center justify-center px-4 pb-8 pt-2 sm:px-8">
          <div className="animate-lms-page w-full max-w-[400px]">
            <div className="mb-7">
              {roleLabel && (
                <span className="mb-3 inline-flex items-center rounded-md bg-blue-50 px-2 py-1 text-xs font-medium text-blue-700 ring-1 ring-inset ring-blue-200 dark:bg-blue-500/10 dark:text-blue-300 dark:ring-blue-400/20">
                  {t('auth.roleCabinet', { role: roleLabel })}
                </span>
              )}
              <h1 className="text-2xl font-semibold tracking-tight text-gray-900 dark:text-white sm:text-[26px]">
                {t('auth.loginTitle')}
              </h1>
              <p className="mt-1.5 text-sm text-gray-500 dark:text-gray-400">{t('auth.loginSubtitle')}</p>
            </div>

            {serverError && (
              <div
                role="alert"
                className="animate-fade-in mb-5 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-700 dark:border-red-500/20 dark:bg-red-500/10 dark:text-red-300"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span className="font-medium">{serverError}</span>
              </div>
            )}

            <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
              <div className="space-y-1.5">
                <label htmlFor="username" className="block text-[13px] font-medium text-gray-700 dark:text-gray-300">
                  {t('auth.loginIdentifier')}
                </label>
                <div className="relative">
                  <User className="pointer-events-none absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                  <input
                    id="username"
                    type="text"
                    inputMode="text"
                    autoComplete="username"
                    placeholder={t('auth.identifierPlaceholder')}
                    value={usernameValue ?? ''}
                    aria-invalid={!!errors.username}
                    onChange={(e) => {
                      const raw = e.target.value;
                      if (raw === '' || raw === '+' || /[a-zA-Z]/.test(raw)) {
                        setValue('username', raw, { shouldValidate: true });
                        return;
                      }
                      setValue('username', formatUzPhone(raw), { shouldValidate: true });
                    }}
                    onFocus={(e) => {
                      if (!e.target.value || !e.target.value.trim()) {
                        setValue('username', '+998 ', { shouldValidate: false });
                      }
                    }}
                    className={`${inputBase} ${inputState(errors.username)} pe-3.5 ps-10`}
                  />
                </div>
                {errors.username && (
                  <p className="text-xs font-medium text-red-600 dark:text-red-400">{errors.username.message}</p>
                )}
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label htmlFor="password" className="block text-[13px] font-medium text-gray-700 dark:text-gray-300">
                    {t('auth.password')}
                  </label>
                  <button
                    type="button"
                    onClick={() => navigate('/reset-password')}
                    className="text-xs font-medium text-blue-700 transition-colors hover:text-blue-900 dark:text-blue-300 dark:hover:text-blue-200"
                  >
                    {t('auth.forgotPassword')}
                  </button>
                </div>
                <div className="relative">
                  <Lock className="pointer-events-none absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                  <input
                    id="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    placeholder="••••••••"
                    aria-invalid={!!errors.password}
                    {...register('password')}
                    className={`${inputBase} ${inputState(errors.password)} pe-10 ps-10`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((s) => !s)}
                    className="absolute end-1.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-700 dark:hover:bg-white/5 dark:hover:text-gray-200"
                    aria-label={showPassword ? t('auth.hidePassword') : t('auth.showPassword')}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                {errors.password && (
                  <p className="text-xs font-medium text-red-600 dark:text-red-400">{errors.password.message}</p>
                )}
              </div>

              <label className="flex w-fit cursor-pointer select-none items-center gap-2 pt-0.5">
                <input
                  type="checkbox"
                  {...register('rememberMe')}
                  className="h-4 w-4 cursor-pointer rounded border-gray-300 accent-blue-600 dark:border-white/20"
                />
                <span className="text-sm text-gray-600 dark:text-gray-400">{t('auth.rememberMe')}</span>
              </label>

              <Button type="submit" variant="primary" size="lg" fullWidth isLoading={busy} className="!mt-6">
                {t('auth.signIn')}
              </Button>
            </form>

            {DEV_QUICK_LOGIN && (
              <button
                type="button"
                onClick={handleQuickDemoLogin}
                disabled={busy}
                className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-amber-300 bg-amber-50/60 px-3 py-2.5 text-xs font-medium text-amber-800 transition-colors hover:bg-amber-50 disabled:opacity-60 dark:border-amber-500/30 dark:bg-amber-500/5 dark:text-amber-300 dark:hover:bg-amber-500/10"
              >
                <Zap className="h-3.5 w-3.5" />
                {t('auth.devQuickLogin')} · {t('roles.owner')}
              </button>
            )}

            <div className="mt-8 flex flex-col items-center gap-3 border-t border-gray-200 pt-6 text-center dark:border-white/10">
              <p className="text-sm text-gray-500 dark:text-gray-400">
                {t('auth.inviteNote')}{' '}
                <button
                  type="button"
                  onClick={() => navigate('/invite')}
                  className="font-medium text-blue-700 hover:underline dark:text-blue-300"
                >
                  {t('auth.acceptInvitation')}
                </button>
              </p>
              <button
                type="button"
                onClick={() => setInstallModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-800 dark:text-gray-400 dark:hover:bg-white/5 dark:hover:text-gray-200"
              >
                <Download className="h-3.5 w-3.5" />
                {t('auth.installApp')}
              </button>
            </div>
          </div>
        </main>

        <footer className="px-4 py-5 text-center text-xs text-gray-400 dark:text-gray-500 lg:hidden">
          &copy; {new Date().getFullYear()} EDUCO LMS. {t('auth.rightsReserved')}
        </footer>
      </div>

      <InstallAppModal isOpen={installModalOpen} onClose={() => setInstallModalOpen(false)} />
    </div>
  );
}
