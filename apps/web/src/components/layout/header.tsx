'use client';

import React from 'react';
import { Bell, Search, Moon, Sun, Menu } from 'lucide-react';
import { useTheme } from 'next-themes';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { auditApi } from '@/lib/api';
import { useUIStore } from '@/store/ui.store';
import { useAuthStore } from '@/store/auth.store';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Badge } from '@/components/ui/badge';
import { cn, formatRelativeTime } from '@/lib/utils';

interface HeaderProps {
  title?: string;
  subtitle?: string;
  actions?: React.ReactNode;
}

export function Header({ title, subtitle, actions }: HeaderProps) {
  const { theme, setTheme } = useTheme();
  const { toggleSidebar } = useUIStore();
  const { user, hasPermission } = useAuthStore();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [query, setQuery] = React.useState('');

  const unreadQ = useQuery({
    queryKey: ['notifications', 'unread'],
    queryFn: () => auditApi.getUnreadCount().then((r) => Number(r.data?.count || 0)),
    refetchInterval: 60000,
    enabled: !!user,
  });
  const notificationsQ = useQuery({
    queryKey: ['notifications', 'list'],
    queryFn: () => auditApi.getNotifications({ limit: 15 }).then((r) => r.data?.data || []),
    enabled: !!user,
  });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['notifications'] });
  const markOne = useMutation({ mutationFn: (id: string) => auditApi.markNotificationRead(id), onSuccess: refresh });
  const markAll = useMutation({ mutationFn: () => auditApi.markAllNotificationsRead(), onSuccess: refresh });
  const unread = unreadQ.data || 0;

  return (
    <header
      className={cn(
        'sticky top-0 z-20 flex min-h-[4rem] flex-wrap items-center gap-2 py-2 md:h-16 md:flex-nowrap md:gap-4 md:py-0 border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60 px-4 md:px-6'
      )}
    >
      {/* Mobile menu button */}
      <Button variant="ghost" size="icon" className="md:hidden" onClick={toggleSidebar} aria-label="Open menu">
        <Menu className="h-5 w-5" />
      </Button>

      {/* Title Section */}
      {title && (
        <div className="min-w-0">
          <h1 className="truncate text-lg font-semibold md:text-xl">{title}</h1>
          {subtitle && <p className="hidden truncate text-sm text-muted-foreground md:block">{subtitle}</p>}
        </div>
      )}

      {/* Search. Only for people who may look others up. */}
      {!hasPermission('employees:read') ? <div className="hidden flex-1 sm:block" /> : (
      <form
        className="hidden flex-1 sm:block md:max-w-md"
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          const q = query.trim();
          router.push(q ? `/employees?search=${encodeURIComponent(q)}` : '/employees');
        }}
      >
        <div className="relative">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            placeholder="Find a person by name, email or ID"
            aria-label="Find a person"
            className="w-full pl-9 bg-muted/50"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
      </form>
      )}
      <div className="flex-1 sm:hidden" />

      {/* Page actions: their own scrollable row under the title on phones */}
      {actions && (
        <div className="order-last flex w-full items-center gap-2 overflow-x-auto pb-1 md:order-none md:w-auto md:overflow-visible md:pb-0">
          {actions}
        </div>
      )}

      <div className="flex items-center gap-2">
        {/* Theme Toggle */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon">
              <Sun className="h-5 w-5 rotate-0 scale-100 transition-all dark:-rotate-90 dark:scale-0" />
              <Moon className="absolute h-5 w-5 rotate-90 scale-0 transition-all dark:rotate-0 dark:scale-100" />
              <span className="sr-only">Toggle theme</span>
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onClick={() => setTheme('light')}>Light</DropdownMenuItem>
            <DropdownMenuItem onClick={() => setTheme('dark')}>Dark</DropdownMenuItem>
            <DropdownMenuItem onClick={() => setTheme('system')}>System</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        {/* Notifications */}
        <DropdownMenu onOpenChange={(open) => open && notificationsQ.refetch()}>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" className="relative" aria-label="Notifications">
              <Bell className="h-5 w-5" />
              {unread > 0 && (
                <Badge
                  variant="destructive"
                  className="absolute -right-1 -top-1 h-5 w-5 rounded-full p-0 flex items-center justify-center text-xs"
                >
                  {unread > 9 ? '9+' : unread}
                </Badge>
              )}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-80 max-w-[calc(100vw-2rem)]">
            <DropdownMenuLabel className="flex items-center justify-between">
              Notifications
              {unread > 0 && (
                <Button variant="ghost" size="sm" className="text-xs h-auto p-0" onClick={() => markAll.mutate()}>
                  Mark all read
                </Button>
              )}
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <div className="max-h-[300px] overflow-y-auto">
              {(notificationsQ.data || []).length === 0 ? (
                <p className="px-2 py-6 text-center text-sm text-muted-foreground">You're all caught up.</p>
              ) : (
                (notificationsQ.data || []).map((n: any) => (
                  <DropdownMenuItem
                    key={n.id || n._id}
                    className="flex flex-col items-start gap-1 cursor-pointer"
                    onClick={() => !n.read && markOne.mutate(n.id || n._id)}
                  >
                    <div className="flex w-full items-start justify-between gap-2">
                      <p className={cn('text-sm', !n.read && 'font-medium')}>{n.title}</p>
                      <span className="whitespace-nowrap text-xs text-muted-foreground">{formatRelativeTime(n.createdAt)}</span>
                    </div>
                    <p className="text-xs text-muted-foreground">{n.message}</p>
                  </DropdownMenuItem>
                ))
              )}
            </div>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}
