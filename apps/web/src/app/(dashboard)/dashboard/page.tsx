'use client';

import { useQuery } from '@tanstack/react-query';
import {
  Users,
  Clock,
  Calendar,
  IndianRupee,
  TrendingUp,
  TrendingDown,
  AlertCircle,
  FileText,
  ArrowUpRight,
  ArrowDownRight,
} from 'lucide-react';
import { Header } from '@/components/layout/header';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { analyticsApi } from '@/lib/api';
import { formatCurrency, formatNumber, getInitials } from '@/lib/utils';

interface StatCardProps {
  title: string;
  value: string | number;
  change?: number;
  changeLabel?: string;
  icon: React.ComponentType<{ className?: string }>;
  trend?: 'up' | 'down' | 'neutral';
}

function StatCard({ title, value, change, changeLabel, icon: Icon, trend }: StatCardProps) {
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
        <CardTitle className="text-sm font-medium">{title}</CardTitle>
        <Icon className="h-4 w-4 text-muted-foreground" />
      </CardHeader>
      <CardContent>
        <div className="text-2xl font-bold">{value}</div>
        {change !== undefined && (
          <p className="text-xs text-muted-foreground flex items-center gap-1 mt-1">
            {trend === 'up' && <ArrowUpRight className="h-3 w-3 text-green-500" />}
            {trend === 'down' && <ArrowDownRight className="h-3 w-3 text-red-500" />}
            <span className={trend === 'up' ? 'text-green-500' : trend === 'down' ? 'text-red-500' : ''}>
              {change > 0 ? '+' : ''}{change}%
            </span>
            {changeLabel && <span>{changeLabel}</span>}
          </p>
        )}
      </CardContent>
    </Card>
  );
}

export default function DashboardPage() {
  const { data: dashboardData, isLoading } = useQuery({
    queryKey: ['dashboard'],
    queryFn: () => analyticsApi.getDashboard(),
    refetchInterval: 60000, // Refresh every minute
  });

  // Sample data for UI demonstration
  const stats = dashboardData?.data || {
    totalEmployees: 156,
    activeEmployees: 148,
    onLeaveToday: 5,
    pendingLeaveRequests: 12,
    presentToday: 142,
    attendanceRate: 95.9,
    totalPayroll: 485000,
    pendingApprovals: 8,
  };

  const recentActivities = [
    { user: 'John Doe', action: 'Submitted leave request', time: '5 min ago', type: 'leave' },
    { user: 'Jane Smith', action: 'Completed performance review', time: '1 hour ago', type: 'performance' },
    { user: 'Mike Johnson', action: 'Clocked in', time: '2 hours ago', type: 'attendance' },
    { user: 'Sarah Wilson', action: 'Updated profile', time: '3 hours ago', type: 'profile' },
  ];

  const upcomingBirthdays = [
    { name: 'Alice Brown', date: 'Today', department: 'Marketing' },
    { name: 'Bob Smith', date: 'Tomorrow', department: 'Engineering' },
    { name: 'Carol White', date: 'In 3 days', department: 'HR' },
  ];

  const pendingTasks = [
    { title: 'Approve leave request', count: 5, type: 'warning' },
    { title: 'Review timesheets', count: 3, type: 'info' },
    { title: 'Complete onboarding', count: 2, type: 'default' },
  ];

  return (
    <div className="flex flex-col">
      <Header title="Dashboard" subtitle="Welcome back! Here's what's happening today." />

      <div className="flex-1 space-y-6 p-6">
        {/* Stats Grid */}
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          <StatCard
            title="Total Employees"
            value={formatNumber(stats.totalEmployees)}
            change={2.5}
            changeLabel="from last month"
            icon={Users}
            trend="up"
          />
          <StatCard
            title="Present Today"
            value={formatNumber(stats.presentToday)}
            change={stats.attendanceRate}
            changeLabel="attendance rate"
            icon={Clock}
            trend="up"
          />
          <StatCard
            title="On Leave"
            value={formatNumber(stats.onLeaveToday)}
            change={-1}
            changeLabel="from yesterday"
            icon={Calendar}
            trend="down"
          />
          <StatCard
            title="Monthly Payroll"
            value={formatCurrency(stats.totalPayroll)}
            change={3.2}
            changeLabel="from last month"
            icon={IndianRupee}
            trend="up"
          />
        </div>

        {/* Main Content Grid */}
        <div className="grid gap-6 lg:grid-cols-3">
          {/* Recent Activity */}
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle>Recent Activity</CardTitle>
              <CardDescription>Latest actions across your organization</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                {recentActivities.map((activity, index) => (
                  <div key={index} className="flex items-center gap-4">
                    <Avatar className="h-9 w-9">
                      <AvatarFallback>{getInitials(activity.user)}</AvatarFallback>
                    </Avatar>
                    <div className="flex-1 space-y-1">
                      <p className="text-sm font-medium leading-none">{activity.user}</p>
                      <p className="text-sm text-muted-foreground">{activity.action}</p>
                    </div>
                    <span className="text-xs text-muted-foreground">{activity.time}</span>
                  </div>
                ))}
              </div>
              <Button variant="outline" className="w-full mt-4">
                View All Activity
              </Button>
            </CardContent>
          </Card>

          {/* Pending Tasks */}
          <Card>
            <CardHeader>
              <CardTitle>Pending Tasks</CardTitle>
              <CardDescription>Items requiring your attention</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="space-y-3">
                {pendingTasks.map((task, index) => (
                  <div
                    key={index}
                    className="flex items-center justify-between p-3 rounded-lg border hover:bg-muted/50 cursor-pointer transition-colors"
                  >
                    <div className="flex items-center gap-3">
                      <AlertCircle className="h-4 w-4 text-muted-foreground" />
                      <span className="text-sm">{task.title}</span>
                    </div>
                    <Badge
                      variant={
                        task.type === 'warning' ? 'warning' : task.type === 'info' ? 'info' : 'secondary'
                      }
                    >
                      {task.count}
                    </Badge>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Bottom Grid */}
        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {/* Upcoming Birthdays */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                🎂 Upcoming Birthdays
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-3">
                {upcomingBirthdays.map((person, index) => (
                  <div key={index} className="flex items-center gap-3">
                    <Avatar className="h-8 w-8">
                      <AvatarFallback>{getInitials(person.name)}</AvatarFallback>
                    </Avatar>
                    <div className="flex-1">
                      <p className="text-sm font-medium">{person.name}</p>
                      <p className="text-xs text-muted-foreground">{person.department}</p>
                    </div>
                    <Badge variant={person.date === 'Today' ? 'success' : 'secondary'}>
                      {person.date}
                    </Badge>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          {/* Quick Stats */}
          <Card>
            <CardHeader>
              <CardTitle>Department Overview</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-3">
                {[
                  { name: 'Engineering', count: 45, percentage: 29 },
                  { name: 'Marketing', count: 28, percentage: 18 },
                  { name: 'Sales', count: 35, percentage: 22 },
                  { name: 'HR', count: 12, percentage: 8 },
                  { name: 'Finance', count: 18, percentage: 12 },
                ].map((dept, index) => (
                  <div key={index} className="space-y-1">
                    <div className="flex items-center justify-between text-sm">
                      <span>{dept.name}</span>
                      <span className="text-muted-foreground">{dept.count} employees</span>
                    </div>
                    <div className="h-2 rounded-full bg-muted overflow-hidden">
                      <div
                        className="h-full bg-primary rounded-full"
                        style={{ width: `${dept.percentage}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          {/* Leave Overview */}
          <Card>
            <CardHeader>
              <CardTitle>Leave Summary</CardTitle>
              <CardDescription>This month's overview</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="h-3 w-3 rounded-full bg-green-500" />
                    <span className="text-sm">Approved</span>
                  </div>
                  <span className="font-medium">24</span>
                </div>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="h-3 w-3 rounded-full bg-yellow-500" />
                    <span className="text-sm">Pending</span>
                  </div>
                  <span className="font-medium">{stats.pendingLeaveRequests}</span>
                </div>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="h-3 w-3 rounded-full bg-red-500" />
                    <span className="text-sm">Rejected</span>
                  </div>
                  <span className="font-medium">3</span>
                </div>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="h-3 w-3 rounded-full bg-gray-500" />
                    <span className="text-sm">Cancelled</span>
                  </div>
                  <span className="font-medium">5</span>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Announcements */}
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <div>
                <CardTitle>Latest Announcements</CardTitle>
                <CardDescription>Important updates from your organization</CardDescription>
              </div>
              <Button variant="outline" size="sm">
                View All
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              {[
                {
                  title: 'Welcome to Super CRM! 🎉',
                  content: 'Welcome to your new company management platform. Explore all features!',
                  date: 'Today',
                  pinned: true,
                },
                {
                  title: 'Holiday Schedule 2024',
                  content: 'The official holiday calendar for 2024 has been published.',
                  date: '2 days ago',
                  pinned: false,
                },
                {
                  title: 'New Policy Update',
                  content: 'Remote work policy has been updated. Please review the changes.',
                  date: '1 week ago',
                  pinned: false,
                },
              ].map((announcement, index) => (
                <div
                  key={index}
                  className="flex items-start gap-4 p-4 rounded-lg border hover:bg-muted/50 transition-colors cursor-pointer"
                >
                  <FileText className="h-5 w-5 text-muted-foreground mt-0.5" />
                  <div className="flex-1 space-y-1">
                    <div className="flex items-center gap-2">
                      <p className="font-medium">{announcement.title}</p>
                      {announcement.pinned && <Badge variant="secondary">Pinned</Badge>}
                    </div>
                    <p className="text-sm text-muted-foreground">{announcement.content}</p>
                  </div>
                  <span className="text-xs text-muted-foreground whitespace-nowrap">
                    {announcement.date}
                  </span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
