import type React from 'react';
import { BarChart3, Bell, Box, Brain, Building2, Calendar, Clock, FileText, IndianRupee, LayoutDashboard, Link as LinkIcon, Settings, Shield, TrendingUp, Upload, Users } from 'lucide-react';
import { grantsPermission } from '@/lib/permissions';
import type { User } from '@/store/auth.store';

export interface NavItem {
  title: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  /** Shown to people holding any one of these. */
  permission?: string | string[];
  /** Everyone with an employee record has their own page here: their leave, payslips, attendance. */
  self?: boolean;
  badge?: number;
}

export const mainNavItems: NavItem[] = [
  { title: 'Dashboard', href: '/dashboard', icon: LayoutDashboard },
  { title: 'Employees', href: '/employees', icon: Users, permission: 'employees:read' },
  { title: 'Departments', href: '/departments', icon: Building2, permission: 'departments:read' },
  { title: 'Attendance', href: '/attendance', icon: Clock, permission: 'attendance:read', self: true },
  { title: 'Leaves', href: '/leaves', icon: Calendar, permission: 'leaves:read', self: true },
  { title: 'Payroll', href: '/payroll', icon: IndianRupee, permission: 'payroll:read', self: true },
  { title: 'Performance', href: '/performance', icon: TrendingUp, permission: 'performance:read', self: true },
  { title: 'Documents', href: '/documents', icon: FileText, permission: 'documents:read', self: true },
  { title: 'Assets', href: '/assets', icon: Box, permission: 'assets:read', self: true },
  { title: 'Announcements', href: '/announcements', icon: Bell },
];

export const adminNavItems: NavItem[] = [
  { title: 'AI Insights', href: '/ai', icon: Brain, permission: 'analytics:read' },
  { title: 'Companies', href: '/companies', icon: Building2, permission: 'tenants:manage' },
  { title: 'Integrations', href: '/integrations', icon: LinkIcon, permission: 'integrations:read' },
  { title: 'Import Data', href: '/import', icon: Upload, permission: 'import:read' },
  { title: 'Analytics', href: '/analytics', icon: BarChart3, permission: 'analytics:read' },
  { title: 'Audit Logs', href: '/audit', icon: Shield, permission: 'audit:read' },
  { title: 'Settings', href: '/settings', icon: Settings, permission: ['settings:update', 'payroll:read'] },
];

/** Whether this person has any use for a page: their role covers it, or it has a part about themselves. */
export function mayOpen(item: NavItem, user: User | null): boolean {
  if (!item.permission) return true;
  if ([item.permission].flat().some((p) => grantsPermission(user?.role?.permissions, p))) return true;
  return Boolean(item.self && user?.employee);
}

/** The menu entry for an address. Pages under one (a single employee, say) decide for themselves. */
export const navItemFor = (pathname: string) => [...mainNavItems, ...adminNavItems].find((item) => item.href === pathname);
