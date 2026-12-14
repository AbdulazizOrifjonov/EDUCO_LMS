import React from 'react';
import { Outlet } from 'react-router-dom';
import {
  LayoutDashboard,
  Users,
  BookOpen,
  GraduationCap,
  Calendar,
  CheckSquare,
  Award,
  MessageSquare,
  Receipt,
  BarChart3,
  Bell,
  BellRing,
  Settings,
  KeyRound,
  Smartphone,
  Globe,
  Sliders,
  Newspaper,
  Video,
  Image as ImageIcon,
  MessageSquareQuote,
  Sparkles,
  Layers,
  FileCheck,
  Megaphone,
  DollarSign,
  ShieldAlert,
  Star,
  Building2,
} from 'lucide-react';
import DashboardLayout from './DashboardLayout';

const OWNER_NAV_ITEMS = [
  {
    labelKey: 'nav.dashboard',
    label: 'Dashboard',
    path: '/owner',
    icon: LayoutDashboard,
  },
  {
    labelKey: 'nav.attendance',
    label: 'Davomat',
    path: '/owner/attendance',
    icon: CheckSquare,
  },
  {
    labelKey: 'nav.users',
    label: 'Users',
    path: '/owner/users',
    icon: Users,
  },
  {
    labelKey: 'nav.branches',
    label: 'Filiallar',
    path: '/owner/branches',
    icon: Building2,
  },
  {
    labelKey: 'nav.passwords',
    label: 'Parollar',
    path: '/owner/passwords',
    icon: KeyRound,
  },
  {
    labelKey: 'nav.courses',
    label: 'Courses',
    path: '/owner/courses',
    icon: BookOpen,
  },
  {
    labelKey: 'nav.groups',
    label: 'Groups',
    path: '/owner/groups',
    icon: GraduationCap,
  },
  {
    labelKey: 'nav.schedule',
    label: 'Schedule',
    path: '/owner/schedule',
    icon: Calendar,
  },
  {
    label: 'Uyga vazifalar',
    path: '/owner/homework',
    icon: FileCheck,
  },
  {
    label: 'O‘quv materiallari',
    path: '/owner/materials',
    icon: BookOpen,
  },
  {
    labelKey: 'nav.reminders',
    label: 'Eslatmalar',
    path: '/owner/reminders',
    icon: BellRing,
  },
  {
    labelKey: 'nav.grades',
    label: 'Grades',
    path: '/owner/grades',
    icon: Award,
  },
  {
    label: 'Eʼlonlar',
    path: '/owner/announcements',
    icon: Megaphone,
  },
  {
    labelKey: 'nav.chat',
    label: 'Chat',
    path: '/owner/chat',
    icon: MessageSquare,
  },
  {
    labelKey: 'nav.tuition',
    label: 'Tuition',
    path: '/owner/tuition',
    icon: Receipt,
  },
  {
    labelKey: 'nav.sms',
    label: 'SMS Xabarnomalar',
    path: '/owner/sms',
    icon: Smartphone,
  },
  {
    label: 'Oyliklar (Payroll)',
    path: '/owner/payroll',
    icon: DollarSign,
  },
  {
    labelKey: 'nav.reports',
    label: 'Reports',
    path: '/owner/reports',
    icon: BarChart3,
  },
  {
    labelKey: 'nav.teacherRatings',
    label: 'O‘qituvchilar reytingi',
    path: '/owner/teacher-ratings',
    icon: Star,
  },
  {
    label: 'Audit jurnali',
    path: '/owner/audit',
    icon: ShieldAlert,
  },
  {
    labelKey: 'nav.notifications',
    label: 'Notifications',
    path: '/owner/notifications',
    icon: Bell,
  },
  {
    label: 'Website',
    path: '/owner/website',
    icon: Globe,
    children: [
      { label: 'Umumiy hisobot', tab: 'overview', icon: Layers },
      { label: 'Bosh sahifa slayderi', tab: 'slider', icon: Sliders },
      { label: 'Kurslar', tab: 'courses', icon: BookOpen },
      { label: 'Fanlar', tab: 'subjects', icon: GraduationCap },
      { label: 'Ustozlar', tab: 'teachers', icon: Users },
      { label: 'Yangiliklar', tab: 'news', icon: Newspaper },
      { label: 'Video lavhalar', tab: 'videos', icon: Video },
      { label: 'Darslardan lavhalar', tab: 'gallery', icon: ImageIcon },
      { label: 'Fikrlar va sharhlar', tab: 'testimonials', icon: MessageSquareQuote },
      { label: 'Biz haqimizda & Statistika', tab: 'about', icon: Sparkles },
      { label: 'Website sozlamalari', tab: 'settings', icon: Settings },
    ],
  },
  {
    labelKey: 'nav.settings',
    label: 'Settings',
    path: '/owner/settings',
    icon: Settings,
  },
];

export default function OwnerLayout() {
  return (
    <DashboardLayout role="owner" sidebarItems={OWNER_NAV_ITEMS}>
      <Outlet />
    </DashboardLayout>
  );
}
