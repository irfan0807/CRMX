'use client';

import React, { useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@/lib/utils';
import { useUIStore } from '@/store/ui.store';
import { useAuthStore } from '@/store/auth.store';
import {
  LayoutDashboard,
  Users,
  Building2,
  Clock,
  Calendar,
  IndianRupee,
  TrendingUp,
  FileText,
  Box,
  Settings,
  Link as LinkIcon,
  Upload,
  BarChart3,
  Bell,
  Shield,
  ChevronLeft,
  ChevronRight,
  LogOut,
  User,
  HelpCircle,
  Brain,
} from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { getInitials } from '@/lib/utils';

interface NavItem {
  title: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  permission?: string;
  badge?: number;
}

const mainNavItems: NavItem[] = [
  { title: 'Dashboard', href: '/dashboard', icon: LayoutDashboard },
  { title: 'Employees', href: '/employees', icon: Users, permission: 'employees:read' },
  { title: 'Departments', href: '/departments', icon: Building2, permission: 'departments:read' },
  { title: 'Attendance', href: '/attendance', icon: Clock, permission: 'attendance:read' },
  { title: 'Leaves', href: '/leaves', icon: Calendar, permission: 'leaves:read' },
  { title: 'Payroll', href: '/payroll', icon: IndianRupee, permission: 'payroll:read' },
  { title: 'Performance', href: '/performance', icon: TrendingUp, permission: 'performance:read' },
  { title: 'Documents', href: '/documents', icon: FileText, permission: 'documents:read' },
  { title: 'Assets', href: '/assets', icon: Box, permission: 'assets:read' },
];

const adminNavItems: NavItem[] = [
  { title: 'AI Insights', href: '/ai', icon: Brain, permission: 'analytics:read' },
  { title: 'Companies', href: '/companies', icon: Building2, permission: 'tenants:manage' },
  { title: 'Integrations', href: '/integrations', icon: LinkIcon, permission: 'integrations:read' },
  { title: 'Import Data', href: '/import', icon: Upload, permission: 'import:read' },
  { title: 'Analytics', href: '/analytics', icon: BarChart3, permission: 'analytics:read' },
  { title: 'Announcements', href: '/announcements', icon: Bell, permission: 'announcements:manage' },
  { title: 'Audit Logs', href: '/audit', icon: Shield, permission: 'audit:read' },
  { title: 'Settings', href: '/settings', icon: Settings },
];

export function Sidebar() {
  const pathname = usePathname();
  const { sidebarCollapsed: collapsedSetting, setSidebarCollapsed, sidebarOpen, setSidebarOpen } = useUIStore();
  // Collapsing only applies on wider screens; the phone drawer always shows labels.
  const [isWide, setIsWide] = React.useState(true);
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 768px)');
    const update = () => setIsWide(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);
  const sidebarCollapsed = isWide && collapsedSetting;
  // Close the phone drawer after moving to another page.
  useEffect(() => {
    setSidebarOpen(false);
  }, [pathname, setSidebarOpen]);
  const { user, hasPermission, logout } = useAuthStore();

  const filterNavItems = (items: NavItem[]) => {
    return items.filter((item) => !item.permission || hasPermission(item.permission));
  };

  const visibleMainNav = filterNavItems(mainNavItems);
  const visibleAdminNav = filterNavItems(adminNavItems);

  return (
    <>
    {sidebarOpen && (
      <div
        className="fixed inset-0 z-30 bg-black/40 md:hidden"
        aria-hidden="true"
        onClick={() => setSidebarOpen(false)}
      />
    )}
    <aside
      className={cn(
        'fixed left-0 top-0 z-40 h-screen border-r bg-card transition-all duration-300',
        sidebarCollapsed ? 'w-[70px]' : 'w-64',
        sidebarOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'
      )}
    >
      <div className="flex h-full flex-col">
        {/* Logo */}
        <div className="flex h-16 items-center justify-between border-b px-4">
          {!sidebarCollapsed && (
            <Link href="/dashboard" className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-primary-foreground font-bold">
                CX
              </div>
              <span className="text-lg font-semibold">Super CRM</span>
            </Link>
          )}
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={() => setSidebarCollapsed(!collapsedSetting)}
            className={cn('hidden md:inline-flex', sidebarCollapsed && 'mx-auto')}
            aria-label={sidebarCollapsed ? 'Expand menu' : 'Collapse menu'}
          >
            {sidebarCollapsed ? (
              <ChevronRight className="h-4 w-4" />
            ) : (
              <ChevronLeft className="h-4 w-4" />
            )}
          </Button>
        </div>

        {/* Navigation */}
        <nav className="flex-1 space-y-1 overflow-y-auto p-2">
          {/* Main Nav */}
          <div className="space-y-1">
            {!sidebarCollapsed && (
              <p className="px-3 py-2 text-xs font-semibold text-muted-foreground uppercase">
                Main
              </p>
            )}
            {visibleMainNav.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  'sidebar-link',
                  pathname === item.href && 'active',
                  sidebarCollapsed && 'justify-center px-2'
                )}
                title={sidebarCollapsed ? item.title : undefined}
              >
                <item.icon className="h-5 w-5 shrink-0" />
                {!sidebarCollapsed && <span>{item.title}</span>}
                {!sidebarCollapsed && item.badge && item.badge > 0 && (
                  <span className="ml-auto inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-primary px-1.5 text-xs text-primary-foreground">
                    {item.badge}
                  </span>
                )}
              </Link>
            ))}
          </div>

          {/* Admin Nav */}
          {visibleAdminNav.length > 0 && (
            <div className="space-y-1 pt-4">
              {!sidebarCollapsed && (
                <p className="px-3 py-2 text-xs font-semibold text-muted-foreground uppercase">
                  Administration
                </p>
              )}
              {visibleAdminNav.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    'sidebar-link',
                    pathname === item.href && 'active',
                    sidebarCollapsed && 'justify-center px-2'
                  )}
                  title={sidebarCollapsed ? item.title : undefined}
                >
                  <item.icon className="h-5 w-5 shrink-0" />
                  {!sidebarCollapsed && <span>{item.title}</span>}
                </Link>
              ))}
            </div>
          )}
        </nav>

        {/* User Section */}
        <div className="border-t p-2">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                className={cn(
                  'flex w-full items-center gap-3 rounded-lg p-2 text-left hover:bg-muted transition-colors',
                  sidebarCollapsed && 'justify-center'
                )}
              >
                <Avatar className="h-9 w-9">
                  <AvatarImage src={user?.avatar} alt={user?.firstName} />
                  <AvatarFallback>
                    {user ? getInitials(`${user.firstName} ${user.lastName}`) : 'U'}
                  </AvatarFallback>
                </Avatar>
                {!sidebarCollapsed && (
                  <div className="flex-1 truncate">
                    <p className="text-sm font-medium truncate">
                      {user?.firstName} {user?.lastName}
                    </p>
                    <p className="text-xs text-muted-foreground truncate">{user?.role?.name}</p>
                  </div>
                )}
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuLabel>My Account</DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem asChild>
                <Link href="/profile">
                  <User className="mr-2 h-4 w-4" />
                  Profile
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link href="/settings">
                  <Settings className="mr-2 h-4 w-4" />
                  Settings
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link href="/help">
                  <HelpCircle className="mr-2 h-4 w-4" />
                  Help & Support
                </Link>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => logout()} className="text-destructive">
                <LogOut className="mr-2 h-4 w-4" />
                Log out
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </aside>
    </>
  );
}
