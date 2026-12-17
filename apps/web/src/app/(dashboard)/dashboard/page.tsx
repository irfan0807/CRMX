'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import {
  Users,
  Clock,
  Calendar,
  IndianRupee,
  AlertCircle,
  FileText,
  Cake,
  Loader2,
  ArrowUpRight,
  ArrowDownRight,
  Activity,
} from 'lucide-react';
import { Header } from '@/components/layout/header';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { analyticsApi, announcementsApi, leavesApi } from '@/lib/api';
import { formatCurrency, formatDate, formatNumber, formatRelativeTime, getInitials } from '@/lib/utils';
import { useAuthStore } from '@/store/auth.store';

type Dashboard = {
  employees: { total: number; active: number; byDepartment: { department: string; count: number }[]; recentHires: number; recentExits: number };
  attendance: { presentToday: number; attendanceRate: number; onLeave: number };
  leaves: { pending: number };
  payroll: { month: string; net: number; gross: number; payslips: number; previousMonth: string | null; previousNet: number | null } | null;
  birthdays: { id: string; firstName: string; lastName: string; dateOfBirth: string; avatar?: string; department?: { name: string } | null }[];
  recentActivity: { action: string; entityType: string; description?: string; createdAt: string; user: { firstName: string; lastName: string } | null }[];
  announcements: { id: string; title: string; content: string; isPinned: boolean; publishAt: string }[];
};

const monthName = (ym: string) => {
  const [y, m] = ym.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleString('en-IN', { month: 'long', year: 'numeric' });
};
const words = (v: string) => (v ? v.charAt(0) + v.slice(1).toLowerCase().replace(/_/g, ' ') : '');

function StatCard({
  title,
  value,
  note,
  trend,
  icon: Icon,
  href,
}: {
  title: string;
  value: string;
  note?: string;
  trend?: 'up' | 'down';
  icon: React.ElementType;
  href?: string;
}) {
  const body = (
    <Card className={href ? 'transition-colors hover:bg-muted/40' : undefined}>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
        <CardTitle className="text-sm font-medium">{title}</CardTitle>
        <Icon className="h-4 w-4 text-muted-foreground" />
      </CardHeader>
      <CardContent>
        <div className="text-2xl font-bold">{value}</div>
        {note && (
          <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
            {trend === 'up' && <ArrowUpRight className="h-3 w-3 text-green-600" />}
            {trend === 'down' && <ArrowDownRight className="h-3 w-3 text-red-600" />}
            {note}
          </p>
        )}
      </CardContent>
    </Card>
  );
  return href ? <Link href={href}>{body}</Link> : body;
}

function birthdayLabel(dob: string) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const d = new Date(dob);
  const next = new Date(today.getFullYear(), d.getMonth(), d.getDate());
  const days = Math.round((next.getTime() - today.getTime()) / 86400000);
  if (days === 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  return next.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
}

function Announcements({ items }: { items: { id: string; title: string; content: string; isPinned: boolean; publishAt: string }[] }) {
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <div>
          <CardTitle>Latest announcements</CardTitle>
          <CardDescription>News from the company</CardDescription>
        </div>
        <Button variant="outline" size="sm" asChild>
          <Link href="/announcements">See all</Link>
        </Button>
      </CardHeader>
      <CardContent>
        {items.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">Nothing posted yet.</p>
        ) : (
          <div className="space-y-3">
            {items.map((a) => (
              <Link key={a.id} href="/announcements" className="flex items-start gap-3 rounded-lg border p-3 transition-colors hover:bg-muted/50">
                <FileText className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <p className="truncate font-medium">{a.title}</p>
                    {a.isPinned && <Badge variant="secondary">Pinned</Badge>}
                  </div>
                  <p className="line-clamp-2 text-sm text-muted-foreground">{a.content}</p>
                </div>
                <span className="whitespace-nowrap text-xs text-muted-foreground">{formatRelativeTime(a.publishAt)}</span>
              </Link>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

/** What someone without company-wide reports sees: their own leave and the company news. */
function EmployeeHome() {
  const { user } = useAuthStore();
  const balancesQ = useQuery({
    queryKey: ['leave-balances-mine'],
    queryFn: () => leavesApi.getBalances().then((r) => (Array.isArray(r.data) ? r.data : [])),
    enabled: !!user?.employee,
  });
  const newsQ = useQuery({
    queryKey: ['announcements', 'home'],
    queryFn: () => announcementsApi.getAnnouncements({ limit: 3 }).then((r) => r.data?.data || []),
  });
  const holidaysQ = useQuery({
    queryKey: ['holidays', new Date().getFullYear()],
    queryFn: () => announcementsApi.getHolidays({ year: new Date().getFullYear() }).then((r) => r.data as any[]),
  });
  const today = new Date(new Date().toDateString());
  const nextHolidays = (holidaysQ.data || [])
    .filter((h) => new Date(h.date) >= today)
    .sort((a, b) => String(a.date).localeCompare(String(b.date)))
    .slice(0, 4);

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <Card>
        <CardHeader>
          <CardTitle>My leave left</CardTitle>
          <CardDescription>This year</CardDescription>
        </CardHeader>
        <CardContent className="divide-y">
          {balancesQ.isLoading ? (
            <Loader2 className="mx-auto h-5 w-5 animate-spin text-muted-foreground" />
          ) : (balancesQ.data || []).length === 0 ? (
            <p className="py-4 text-sm text-muted-foreground">No leave set up for you yet. Ask HR.</p>
          ) : (
            (balancesQ.data as any[]).map((b) => {
              const left = Number(b.allocated || 0) + Number(b.carryForward || 0) - Number(b.used || 0) - Number(b.pending || 0);
              return (
                <div key={b.id || b._id} className="flex items-center justify-between py-2 text-sm">
                  <span>{b.leaveTypeId?.name || 'Leave'}</span>
                  <span className="font-medium">{left} days</span>
                </div>
              );
            })
          )}
          <div className="pt-3">
            <Button asChild size="sm" className="w-full"><Link href="/leaves">Apply for leave</Link></Button>
          </div>
        </CardContent>
      </Card>
      <div className="lg:col-span-2">
        <Announcements items={(newsQ.data || []).map((a: any) => ({ ...a, publishAt: a.publishAt || a.createdAt }))} />
      </div>
      <Card className="lg:col-span-3">
        <CardHeader>
          <CardTitle>Coming holidays</CardTitle>
        </CardHeader>
        <CardContent>
          {nextHolidays.length === 0 ? (
            <p className="text-sm text-muted-foreground">No more holidays this year.</p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {nextHolidays.map((h) => (
                <div key={h.id} className="rounded-lg border p-3">
                  <p className="font-medium">{h.name}</p>
                  <p className="text-sm text-muted-foreground">{formatDate(h.date, { weekday: 'short', day: 'numeric', month: 'short' })}</p>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export default function DashboardPage() {
  const { user, hasPermission } = useAuthStore();
  const canSeeCompany = hasPermission('analytics:read');

  const { data, isLoading, isError } = useQuery({
    queryKey: ['dashboard'],
    queryFn: () => analyticsApi.getDashboard().then((r) => r.data as Dashboard),
    refetchInterval: 60000,
    enabled: canSeeCompany,
  });

  const greeting = user?.firstName ? `Hello, ${user.firstName}` : 'Hello';
  const today = new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });

  if (!canSeeCompany) {
    return (
      <div className="flex flex-col">
        <Header title="Home" subtitle={`${greeting}. Today is ${today}.`} />
        <div className="flex-1 space-y-6 p-4 md:p-6">
          <EmployeeHome />
        </div>
      </div>
    );
  }

  if (isLoading || !data) {
    return (
      <div className="flex flex-col">
        <Header title="Dashboard" subtitle={`${greeting}. Today is ${today}.`} />
        <div className="flex justify-center p-12">
          {isError ? (
            <p className="text-muted-foreground">The dashboard could not load. Try again in a moment.</p>
          ) : (
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          )}
        </div>
      </div>
    );
  }

  const { employees, attendance, leaves, payroll } = data;
  const netChange =
    payroll && payroll.previousNet ? Math.round(((payroll.net - payroll.previousNet) / payroll.previousNet) * 1000) / 10 : null;
  const headcountNote =
    employees.recentHires || employees.recentExits
      ? `${employees.recentHires} joined, ${employees.recentExits} left in 30 days`
      : 'No joiners or leavers in 30 days';
  const maxDept = Math.max(1, ...employees.byDepartment.map((d) => d.count));

  return (
    <div className="flex flex-col">
      <Header title="Dashboard" subtitle={`${greeting}. Today is ${today}.`} />

      <div className="flex-1 space-y-6 p-4 md:p-6">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard
            title="People on the roll"
            value={formatNumber(employees.active)}
            note={headcountNote}
            trend={employees.recentHires > employees.recentExits ? 'up' : employees.recentExits > employees.recentHires ? 'down' : undefined}
            icon={Users}
            href="/employees"
          />
          <StatCard
            title="In today"
            value={formatNumber(attendance.presentToday)}
            note={`${attendance.attendanceRate}% of active staff have clocked in`}
            icon={Clock}
            href="/attendance"
          />
          <StatCard
            title="On leave today"
            value={formatNumber(attendance.onLeave)}
            note={leaves.pending ? `${leaves.pending} leave requests wait for approval` : 'No leave requests waiting'}
            icon={Calendar}
            href="/leaves"
          />
          <StatCard
            title={payroll ? `Net pay, ${monthName(payroll.month)}` : 'Payroll'}
            value={payroll ? formatCurrency(payroll.net) : 'Not run yet'}
            note={
              payroll
                ? netChange !== null && payroll.previousMonth
                  ? `${netChange > 0 ? '+' : ''}${netChange}% on ${monthName(payroll.previousMonth)}`
                  : `${payroll.payslips} payslips`
                : 'Run the first payroll from the Payroll page'
            }
            trend={netChange !== null ? (netChange > 0 ? 'up' : netChange < 0 ? 'down' : undefined) : undefined}
            icon={IndianRupee}
            href="/payroll"
          />
        </div>

        {leaves.pending > 0 && (
          <Card className="border-yellow-300 dark:border-yellow-800">
            <CardContent className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
              <p className="flex items-center gap-2 text-sm">
                <AlertCircle className="h-4 w-4 text-yellow-600" />
                {leaves.pending} leave {leaves.pending === 1 ? 'request is' : 'requests are'} waiting for a decision.
              </p>
              <Button size="sm" asChild><Link href="/leaves">Review</Link></Button>
            </CardContent>
          </Card>
        )}

        <div className="grid gap-6 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle>Recent activity</CardTitle>
              <CardDescription>The latest changes in the company</CardDescription>
            </CardHeader>
            <CardContent>
              {data.recentActivity.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted-foreground">Nothing yet.</p>
              ) : (
                <div className="space-y-4">
                  {data.recentActivity.map((a, i) => {
                    const who = a.user ? `${a.user.firstName} ${a.user.lastName}` : 'System';
                    return (
                      <div key={i} className="flex items-start gap-3">
                        <Avatar className="h-8 w-8">
                          <AvatarFallback>{a.user ? getInitials(who) : <Activity className="h-4 w-4" />}</AvatarFallback>
                        </Avatar>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm">
                            <span className="font-medium">{who}</span>{' '}
                            <span className="text-muted-foreground">
                              {a.description || `${words(a.action).toLowerCase()} ${words(a.entityType).toLowerCase()}`}
                            </span>
                          </p>
                          <p className="text-xs text-muted-foreground">{formatRelativeTime(a.createdAt)}</p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2"><Cake className="h-4 w-4" /> Birthdays this week</CardTitle>
            </CardHeader>
            <CardContent>
              {data.birthdays.length === 0 ? (
                <p className="text-sm text-muted-foreground">No birthdays in the next 7 days.</p>
              ) : (
                <div className="space-y-3">
                  {data.birthdays.map((b) => (
                    <div key={b.id} className="flex items-center gap-3">
                      <Avatar className="h-8 w-8">
                        <AvatarImage src={b.avatar} />
                        <AvatarFallback>{getInitials(`${b.firstName} ${b.lastName}`)}</AvatarFallback>
                      </Avatar>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{b.firstName} {b.lastName}</p>
                        {b.department?.name && <p className="text-xs text-muted-foreground">{b.department.name}</p>}
                      </div>
                      <Badge variant="outline">{birthdayLabel(b.dateOfBirth)}</Badge>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>People by department</CardTitle>
              <CardDescription>Active employees</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {employees.byDepartment.length === 0 ? (
                <p className="text-sm text-muted-foreground">No departments yet.</p>
              ) : (
                [...employees.byDepartment]
                  .sort((a, b) => b.count - a.count)
                  .slice(0, 8)
                  .map((d) => (
                    <div key={d.department} className="space-y-1">
                      <div className="flex justify-between text-sm">
                        <span>{d.department}</span>
                        <span className="text-muted-foreground">{d.count}</span>
                      </div>
                      <div className="h-2 rounded-full bg-muted">
                        <div className="h-2 rounded-full bg-primary" style={{ width: `${(d.count / maxDept) * 100}%` }} />
                      </div>
                    </div>
                  ))
              )}
            </CardContent>
          </Card>
          <Announcements items={data.announcements} />
        </div>
      </div>
    </div>
  );
}
