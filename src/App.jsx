import React, { useEffect, Suspense } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import useAuth from '@/hooks/useAuth';
import { localStore } from '@/lib/localStore';
import ProtectedRoute from '@/components/ProtectedRoute';
import ToastContainer from '@/components/ui/Toast';
import LoadingSpinner from '@/components/ui/LoadingSpinner';
import ScrollToTop from '@/components/ScrollToTop';
import NewYearSnowfall from '@/components/NewYearSnowfall';
import { ROLES } from '@/lib/constants';
import { TwoStepConfirmProvider } from '@/context/ConfirmContext';

// Layouts
import OwnerLayout from '@/layouts/OwnerLayout';
import AdminLayout from '@/layouts/AdminLayout';
import TeacherLayout from '@/layouts/TeacherLayout';
import StudentLayout from '@/layouts/StudentLayout';

// Auth & Error Pages
import LoginPage from '@/pages/auth/LoginPage';
import InvitePage from '@/pages/auth/InvitePage';
import ResetPasswordPage from '@/pages/auth/ResetPasswordPage';
import UnauthorizedPage from '@/pages/auth/UnauthorizedPage';
import NotFoundPage from '@/pages/auth/NotFoundPage';

// Dashboards & Primary Entry Pages (code-split per route; DashboardLayout shows a skeleton while loading)
const OwnerDashboard = React.lazy(() => import('@/pages/owner/OwnerDashboard'));
const AdminDashboard = React.lazy(() => import('@/pages/admin/AdminDashboard'));
const TeacherDashboard = React.lazy(() => import('@/pages/teacher/TeacherDashboard'));
const StudentDashboard = React.lazy(() => import('@/pages/student/StudentDashboard'));
const UserManagement = React.lazy(() => import('@/pages/shared/UserManagement'));
const BranchManagement = React.lazy(() => import('@/pages/shared/BranchManagement'));
const CourseManagement = React.lazy(() => import('@/pages/shared/CourseManagement'));
const GroupManagement = React.lazy(() => import('@/pages/shared/GroupManagement'));
const AttendancePage = React.lazy(() => import('@/pages/shared/AttendancePage'));
const GradesPage = React.lazy(() => import('@/pages/shared/GradesPage'));
const TuitionPage = React.lazy(() => import('@/pages/shared/TuitionPage'));

// Lazy Loaded Sub-Pages & Heavy Feature Modules
const StudentSchedulePage = React.lazy(() => import('@/pages/student/StudentSchedulePage'));
const StudentGroupPage = React.lazy(() => import('@/pages/student/StudentGroupPage'));
const StudentAttendancePage = React.lazy(() => import('@/pages/student/StudentAttendancePage'));
const UserCreatePage = React.lazy(() => import('@/pages/shared/UserCreatePage'));
const PasswordsPage = React.lazy(() => import('@/pages/shared/PasswordsPage'));
const CourseCreatePage = React.lazy(() => import('@/pages/shared/CourseCreatePage'));
const GroupCreatePage = React.lazy(() => import('@/pages/shared/GroupCreatePage'));
const GroupDetail = React.lazy(() => import('@/pages/shared/GroupDetail'));
const ScheduleManagement = React.lazy(() => import('@/pages/shared/ScheduleManagement'));
const TeacherAttendance = React.lazy(() => import('@/pages/shared/TeacherAttendance'));
const AttendanceReport = React.lazy(() => import('@/pages/shared/AttendanceReport'));
const ReportsPage = React.lazy(() => import('@/pages/shared/ReportsPage'));
const SettingsPage = React.lazy(() => import('@/pages/shared/SettingsPage'));
const ProfilePage = React.lazy(() => import('@/pages/shared/ProfilePage'));
const NotificationsPage = React.lazy(() => import('@/pages/shared/NotificationsPage'));
const ChatPage = React.lazy(() => import('@/pages/shared/ChatPage'));
const RemindersPage = React.lazy(() => import('@/pages/shared/RemindersPage'));
const SmsManagementPage = React.lazy(() => import('@/pages/owner/SmsManagementPage'));
const PublicWebsite = React.lazy(() => import('@/pages/public/PublicWebsite'));
const WebsiteManagementPage = React.lazy(() => import('@/pages/owner/website/WebsiteManagementPage'));
const HomeworkPage = React.lazy(() => import('@/pages/shared/HomeworkPage'));
const HomeworkDetail = React.lazy(() => import('@/pages/shared/HomeworkDetail'));
const MaterialsPage = React.lazy(() => import('@/pages/shared/MaterialsPage'));
const AnnouncementsPage = React.lazy(() => import('@/pages/shared/AnnouncementsPage'));
const AuditLogPage = React.lazy(() => import('@/pages/owner/AuditLogPage'));
const PayrollPage = React.lazy(() => import('@/pages/owner/PayrollPage'));
const TeacherRatingsPage = React.lazy(() => import('@/pages/owner/TeacherRatingsPage'));
const StudentTeacherFeedbackPage = React.lazy(() => import('@/pages/student/StudentTeacherFeedbackPage'));

function RoleRedirectRoute({ segment, fallback = 'dashboard' }) {
  const { user, profile, loading } = useAuth();
  if (loading) {
    return <LoadingSpinner fullPage text="EDUCO LMS..." />;
  }
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  const role = String(profile?.role || user?.user_metadata?.role || 'student').toLowerCase();
  if (segment === 'groups' && role === 'student') return <Navigate to="/student/group" replace />;
  if (segment === 'schedule' && role === 'student') return <Navigate to="/student/schedule" replace />;
  if (segment === 'attendance' && role === 'student') return <Navigate to="/student/attendance" replace />;
  if (segment.startsWith('attendance/') && role === 'student') return <Navigate to="/student/attendance" replace />;
  if ((segment === 'teachers' || segment === 'users') && role === 'student') return <Navigate to="/student/group" replace />;
  if (segment === 'students' && role === 'student') return <Navigate to="/student/group" replace />;
  if (segment === 'sms' && role !== 'owner' && role !== 'admin') return <Navigate to={`/${role}/dashboard`} replace />;
  if (segment === 'payroll' && role !== 'owner') return <Navigate to={`/${role}/dashboard`} replace />;
  if (segment === 'audit' && role !== 'owner' && role !== 'admin') return <Navigate to={`/${role}/dashboard`} replace />;
  if (segment === 'tuition' && role !== 'owner' && role !== 'admin') return <Navigate to={`/${role}/dashboard`} replace />;
  if (segment === 'reports' && role !== 'owner' && role !== 'admin') return <Navigate to={`/${role}/dashboard`} replace />;
  if (segment === 'website' && role !== 'owner' && role !== 'admin') return <Navigate to={`/${role}/dashboard`} replace />;
  if ((segment === 'teacher-ratings' || segment === 'teacher_ratings' || segment === 'ratings') && role === 'student') return <Navigate to="/student/teacher-feedback" replace />;
  if ((segment === 'teacher-ratings' || segment === 'teacher_ratings' || segment === 'ratings') && role === 'teacher') return <Navigate to="/teacher/ratings" replace />;
  if ((segment === 'teacher-feedback' || segment === 'teacher_feedback' || segment === 'feedback') && (role === 'owner' || role === 'admin')) return <Navigate to={`/${role}/teacher-ratings`} replace />;
  if ((segment === 'teacher-feedback' || segment === 'teacher_feedback' || segment === 'feedback') && role === 'teacher') return <Navigate to="/teacher/ratings" replace />;

  return <Navigate to={`/${role}/${segment || fallback}`} replace />;
}

function RootIndexRoute() {
  const { user, profile, loading } = useAuth();
  if (loading) {
    return <LoadingSpinner fullPage text="EDUCO LMS yuklanmoqda..." />;
  }
  if (user && profile) {
    const role = String(profile.role || user.user_metadata?.role || 'student').toLowerCase();
    switch (role) {
      case 'owner':
        return <Navigate to="/owner/dashboard" replace />;
      case 'admin':
        return <Navigate to="/admin/dashboard" replace />;
      case 'teacher':
        return <Navigate to="/teacher/dashboard" replace />;
      case 'student':
      default:
        return <Navigate to="/student/dashboard" replace />;
    }
  }
  return <PublicWebsite />;
}

export default function App() {
  const { initializeAuth } = useAuth();

  useEffect(() => {
    const unsubscribe = initializeAuth();
    // Launch global high-frequency cross-device sync engine (1s heartbeat)
    try {
      if (typeof localStore?.startRealtimeEngine === 'function') {
        localStore.startRealtimeEngine();
      }
    } catch (e) {
      console.warn('Realtime engine start error:', e);
    }
    return () => {
      if (typeof unsubscribe === 'function') unsubscribe();
    };
  }, [initializeAuth]);

  return (
    <TwoStepConfirmProvider>
      <ScrollToTop />
      <Suspense fallback={<LoadingSpinner fullPage text="Loading EDUCO LMS..." />}>
        <Routes>
          {/* Public Routes */}
          <Route path="/" element={<RootIndexRoute />} />
          <Route path="/home" element={<PublicWebsite />} />
          <Route path="/website" element={<PublicWebsite />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/invite" element={<InvitePage />} />
          <Route path="/invite/:token" element={<InvitePage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          <Route path="/unauthorized" element={<UnauthorizedPage />} />

          {/* Owner Role Routes */}
          <Route
            path="/owner"
            element={
              <ProtectedRoute allowedRoles={[ROLES.OWNER]}>
                <OwnerLayout />
              </ProtectedRoute>
            }
          >
            <Route index element={<Navigate to="dashboard" replace />} />
            <Route path="dashboard" element={<OwnerDashboard />} />
            <Route path="users" element={<UserManagement />} />
            <Route path="branches" element={<BranchManagement />} />
            <Route path="teachers" element={<UserManagement />} />
            <Route path="students" element={<UserManagement />} />
            <Route path="users/create" element={<UserCreatePage />} />
            <Route path="students/create" element={<UserCreatePage />} />
            <Route path="users/edit/:id" element={<UserCreatePage />} />
            <Route path="users/:id/edit" element={<UserCreatePage />} />
            <Route path="users/profile/:id" element={<ProfilePage />} />
            <Route path="users/:id" element={<ProfilePage />} />
            <Route path="passwords" element={<PasswordsPage />} />
            <Route path="courses" element={<CourseManagement />} />
            <Route path="courses/create" element={<CourseCreatePage />} />
            <Route path="courses/edit/:id" element={<CourseCreatePage />} />
            <Route path="courses/:id/edit" element={<CourseCreatePage />} />
            <Route path="groups" element={<GroupManagement />} />
            <Route path="groups/create" element={<GroupCreatePage />} />
            <Route path="groups/edit/:id" element={<GroupCreatePage />} />
            <Route path="groups/:id/edit" element={<GroupCreatePage />} />
            <Route path="groups/:id" element={<GroupDetail />} />
            <Route path="groups/:id/add-student" element={<UserCreatePage />} />
            <Route path="schedule" element={<ScheduleManagement />} />
            <Route path="attendance" element={<AttendancePage />} />
            <Route path="attendance/teachers" element={<TeacherAttendance />} />
            <Route path="attendance/reports" element={<AttendanceReport />} />
            <Route path="grades" element={<GradesPage />} />
            <Route path="homework" element={<HomeworkPage />} />
            <Route path="homework/:id" element={<HomeworkDetail />} />
            <Route path="materials" element={<MaterialsPage />} />
            <Route path="announcements" element={<AnnouncementsPage />} />
            <Route path="payroll" element={<PayrollPage />} />
            <Route path="tuition" element={<TuitionPage />} />
            <Route path="sms" element={<SmsManagementPage />} />
            <Route path="reports" element={<ReportsPage />} />
            <Route path="teacher-ratings" element={<TeacherRatingsPage />} />
            <Route path="teacher_ratings" element={<TeacherRatingsPage />} />
            <Route path="ratings" element={<TeacherRatingsPage />} />
            <Route path="audit" element={<AuditLogPage />} />
            <Route path="settings" element={<SettingsPage />} />
            <Route path="website" element={<WebsiteManagementPage />} />
            <Route path="notifications" element={<NotificationsPage />} />
            <Route path="reminders" element={<RemindersPage />} />
            <Route path="chat" element={<ChatPage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Route>

          {/* Admin Role Routes */}
          <Route
            path="/admin"
            element={
              <ProtectedRoute allowedRoles={[ROLES.ADMIN, ROLES.OWNER]}>
                <AdminLayout />
              </ProtectedRoute>
            }
          >
            <Route index element={<Navigate to="dashboard" replace />} />
            <Route path="dashboard" element={<AdminDashboard />} />
            <Route path="users" element={<UserManagement />} />
            <Route path="branches" element={<BranchManagement />} />
            <Route path="teachers" element={<UserManagement />} />
            <Route path="students" element={<UserManagement />} />
            <Route path="users/create" element={<UserCreatePage />} />
            <Route path="students/create" element={<UserCreatePage />} />
            <Route path="users/edit/:id" element={<UserCreatePage />} />
            <Route path="users/:id/edit" element={<UserCreatePage />} />
            <Route path="users/profile/:id" element={<ProfilePage />} />
            <Route path="users/:id" element={<ProfilePage />} />
            <Route path="passwords" element={<PasswordsPage />} />
            <Route path="courses" element={<CourseManagement />} />
            <Route path="courses/create" element={<CourseCreatePage />} />
            <Route path="courses/edit/:id" element={<CourseCreatePage />} />
            <Route path="courses/:id/edit" element={<CourseCreatePage />} />
            <Route path="groups" element={<GroupManagement />} />
            <Route path="groups/create" element={<GroupCreatePage />} />
            <Route path="groups/edit/:id" element={<GroupCreatePage />} />
            <Route path="groups/:id/edit" element={<GroupCreatePage />} />
            <Route path="groups/:id" element={<GroupDetail />} />
            <Route path="groups/:id/add-student" element={<UserCreatePage />} />
            <Route path="schedule" element={<ScheduleManagement />} />
            <Route path="attendance" element={<AttendancePage />} />
            <Route path="attendance/teachers" element={<TeacherAttendance />} />
            <Route path="attendance/reports" element={<AttendanceReport />} />
            <Route path="grades" element={<GradesPage />} />
            <Route path="homework" element={<HomeworkPage />} />
            <Route path="homework/:id" element={<HomeworkDetail />} />
            <Route path="materials" element={<MaterialsPage />} />
            <Route path="announcements" element={<AnnouncementsPage />} />
            <Route path="audit" element={<AuditLogPage />} />
            <Route path="tuition" element={<TuitionPage />} />
            <Route path="sms" element={<SmsManagementPage />} />
            <Route path="reports" element={<ReportsPage />} />
            <Route path="teacher-ratings" element={<TeacherRatingsPage />} />
            <Route path="teacher_ratings" element={<TeacherRatingsPage />} />
            <Route path="ratings" element={<TeacherRatingsPage />} />
            <Route path="settings" element={<SettingsPage />} />
            <Route path="website" element={<WebsiteManagementPage />} />
            <Route path="notifications" element={<NotificationsPage />} />
            <Route path="reminders" element={<RemindersPage />} />
            <Route path="chat" element={<ChatPage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Route>

          {/* Teacher Role Routes */}
          <Route
            path="/teacher"
            element={
              <ProtectedRoute allowedRoles={[ROLES.TEACHER]}>
                <TeacherLayout />
              </ProtectedRoute>
            }
          >
            <Route index element={<Navigate to="dashboard" replace />} />
            <Route path="dashboard" element={<TeacherDashboard />} />
            <Route path="courses" element={<CourseManagement />} />
            <Route path="courses/create" element={<Navigate to="/teacher/courses" replace />} />
            <Route path="courses/edit/:id" element={<Navigate to="/teacher/courses" replace />} />
            <Route path="users" element={<UserManagement />} />
            <Route path="students" element={<UserManagement />} />
            <Route path="teachers" element={<UserManagement />} />
            <Route path="users/create" element={<UserCreatePage />} />
            <Route path="students/create" element={<UserCreatePage />} />
            <Route path="users/edit/:id" element={<UserCreatePage />} />
            <Route path="users/:id/edit" element={<UserCreatePage />} />
            <Route path="users/profile/:id" element={<ProfilePage />} />
            <Route path="users/:id" element={<ProfilePage />} />
            <Route path="passwords" element={<PasswordsPage />} />
            <Route path="groups" element={<GroupManagement />} />
            <Route path="groups/create" element={<GroupCreatePage />} />
            <Route path="groups/edit/:id" element={<GroupCreatePage />} />
            <Route path="groups/:id/edit" element={<GroupCreatePage />} />
            <Route path="groups/:id" element={<GroupDetail />} />
            <Route path="groups/:id/add-student" element={<UserCreatePage />} />
            <Route path="schedule" element={<ScheduleManagement />} />
            <Route path="attendance" element={<AttendancePage />} />
            <Route path="attendance/teachers" element={<TeacherAttendance />} />
            <Route path="attendance/reports" element={<AttendanceReport />} />
            <Route path="grades" element={<GradesPage />} />
            <Route path="homework" element={<HomeworkPage />} />
            <Route path="homework/:id" element={<HomeworkDetail />} />
            <Route path="materials" element={<MaterialsPage />} />
            <Route path="announcements" element={<AnnouncementsPage />} />
            <Route path="ratings" element={<TeacherRatingsPage />} />
            <Route path="teacher-ratings" element={<TeacherRatingsPage />} />
            <Route path="reminders" element={<RemindersPage />} />
            <Route path="chat" element={<ChatPage />} />
            <Route path="notifications" element={<NotificationsPage />} />
            <Route path="settings" element={<SettingsPage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Route>

          {/* Student Role Routes */}
          <Route
            path="/student"
            element={
              <ProtectedRoute allowedRoles={[ROLES.STUDENT]}>
                <StudentLayout />
              </ProtectedRoute>
            }
          >
            <Route index element={<Navigate to="dashboard" replace />} />
            <Route path="dashboard" element={<StudentDashboard />} />
            <Route path="group" element={<StudentGroupPage />} />
            <Route path="grades" element={<GradesPage />} />
            <Route path="attendance" element={<StudentAttendancePage />} />
            <Route path="teacher-feedback" element={<StudentTeacherFeedbackPage />} />
            <Route path="teacher_feedback" element={<StudentTeacherFeedbackPage />} />
            <Route path="feedback" element={<StudentTeacherFeedbackPage />} />
            <Route path="homework" element={<HomeworkPage />} />
            <Route path="homework/:id" element={<HomeworkDetail />} />
            <Route path="materials" element={<MaterialsPage />} />
            <Route path="announcements" element={<AnnouncementsPage />} />
            <Route path="schedule" element={<StudentSchedulePage />} />
            <Route path="chat" element={<ChatPage />} />
            <Route path="notifications" element={<NotificationsPage />} />
            <Route path="settings" element={<SettingsPage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Route>

          {/* Universal direct vanity shortcuts (redirects authenticated users automatically to their role) */}
          <Route path="/schedule" element={<RoleRedirectRoute segment="schedule" />} />
          <Route path="/attendance" element={<RoleRedirectRoute segment="attendance" />} />
          <Route path="/grades" element={<RoleRedirectRoute segment="grades" />} />
          <Route path="/courses" element={<RoleRedirectRoute segment="courses" />} />
          <Route path="/groups" element={<RoleRedirectRoute segment="groups" />} />
          <Route path="/users" element={<RoleRedirectRoute segment="users" />} />
          <Route path="/teachers" element={<RoleRedirectRoute segment="teachers" />} />
          <Route path="/students" element={<RoleRedirectRoute segment="students" />} />
          <Route path="/attendance/teachers" element={<RoleRedirectRoute segment="attendance/teachers" />} />
          <Route path="/attendance/reports" element={<RoleRedirectRoute segment="attendance/reports" />} />
          <Route path="/homework" element={<RoleRedirectRoute segment="homework" />} />
          <Route path="/homework/:id" element={<RoleRedirectRoute segment="homework" />} />
          <Route path="/materials" element={<RoleRedirectRoute segment="materials" />} />
          <Route path="/announcements" element={<RoleRedirectRoute segment="announcements" />} />
          <Route path="/payroll" element={<RoleRedirectRoute segment="payroll" />} />
          <Route path="/audit" element={<RoleRedirectRoute segment="audit" />} />
          <Route path="/tuition" element={<RoleRedirectRoute segment="tuition" />} />
          <Route path="/reports" element={<RoleRedirectRoute segment="reports" />} />
          <Route path="/teacher-ratings" element={<RoleRedirectRoute segment="teacher-ratings" />} />
          <Route path="/teacher_ratings" element={<RoleRedirectRoute segment="teacher_ratings" />} />
          <Route path="/ratings" element={<RoleRedirectRoute segment="teacher-ratings" />} />
          <Route path="/teacher-feedback" element={<RoleRedirectRoute segment="teacher-feedback" />} />
          <Route path="/teacher_feedback" element={<RoleRedirectRoute segment="teacher_feedback" />} />
          <Route path="/feedback" element={<RoleRedirectRoute segment="teacher-feedback" />} />
          <Route path="/reminders" element={<RoleRedirectRoute segment="reminders" />} />
          <Route path="/sms" element={<RoleRedirectRoute segment="sms" />} />
          <Route path="/settings" element={<RoleRedirectRoute segment="settings" />} />
          <Route path="/website" element={<RoleRedirectRoute segment="website" />} />
          <Route path="/notifications" element={<RoleRedirectRoute segment="notifications" />} />
          <Route path="/passwords" element={<RoleRedirectRoute segment="passwords" />} />
          <Route path="/chat" element={<RoleRedirectRoute segment="chat" />} />

          {/* Global Fallback 404 */}
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </Suspense>

      {/* Global Toast Notifications Container */}
      <ToastContainer />

      {/* Festive New Year Snowfall Overlay */}
      <NewYearSnowfall />
    </TwoStepConfirmProvider>
  );
}
