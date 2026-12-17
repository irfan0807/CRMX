'use client';

import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Clock,
  Play,
  Square,
  Calendar,
  MapPin,
  Search,
  Filter,
  Download,
  Users,
  CheckCircle2,
  XCircle,
  Timer,
  BarChart3,
} from 'lucide-react';
import { toast } from 'sonner';
import { Header } from '@/components/layout/header';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { attendanceApi } from '@/lib/api';
import { formatDate, formatTime } from '@/lib/utils';

export default function AttendancePage() {
  const queryClient = useQueryClient();
  const [selectedDate, setSelectedDate] = useState(new Date().toISOString().split('T')[0]);
  const [isClockedIn, setIsClockedIn] = useState(false);
  const [clockInTime, setClockInTime] = useState<Date | null>(null);

  // Fetch today's attendance
  const { data: todayData, isLoading } = useQuery({
    queryKey: ['attendance', 'today', selectedDate],
    queryFn: () => attendanceApi.getAll({ date: selectedDate }),
  });

  const records = todayData?.data?.data || [];

  // Clock in mutation
  const clockInMutation = useMutation({
    mutationFn: () => attendanceApi.clockIn(),
    onSuccess: () => {
      toast.success('Clocked in successfully');
      setIsClockedIn(true);
      setClockInTime(new Date());
      queryClient.invalidateQueries({ queryKey: ['attendance'] });
    },
    onError: () => {
      toast.error('Failed to clock in');
    },
  });

  // Clock out mutation
  const clockOutMutation = useMutation({
    mutationFn: () => attendanceApi.clockOut(),
    onSuccess: () => {
      toast.success('Clocked out successfully');
      setIsClockedIn(false);
      setClockInTime(null);
      queryClient.invalidateQueries({ queryKey: ['attendance'] });
    },
    onError: () => {
      toast.error('Failed to clock out');
    },
  });

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'PRESENT':
        return <Badge variant="success">Present</Badge>;
      case 'ABSENT':
        return <Badge variant="error">Absent</Badge>;
      case 'LATE':
        return <Badge variant="warning">Late</Badge>;
      case 'HALF_DAY':
        return <Badge variant="info">Half Day</Badge>;
      case 'ON_LEAVE':
        return <Badge variant="secondary">On Leave</Badge>;
      default:
        return <Badge variant="secondary">{status}</Badge>;
    }
  };

  // Calculate stats
  const stats = {
    present: records.filter((r: any) => r.status === 'PRESENT').length,
    absent: records.filter((r: any) => r.status === 'ABSENT').length,
    late: records.filter((r: any) => r.status === 'LATE').length,
    onLeave: records.filter((r: any) => r.status === 'ON_LEAVE').length,
  };

  return (
    <div className="flex flex-col">
      <Header
        title="Attendance"
        subtitle="Track and manage employee attendance"
      />

      <div className="flex-1 space-y-6 p-6">
        <Tabs defaultValue="clock">
          <TabsList>
            <TabsTrigger value="clock">Clock In/Out</TabsTrigger>
            <TabsTrigger value="records">Attendance Records</TabsTrigger>
            <TabsTrigger value="reports">Reports</TabsTrigger>
          </TabsList>

          <TabsContent value="clock" className="mt-6 space-y-6">
            {/* Clock In/Out Widget */}
            <div className="grid gap-6 md:grid-cols-2">
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Clock className="h-5 w-5" />
                    Time Clock
                  </CardTitle>
                  <CardDescription>
                    Record your attendance for today
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-6">
                  <div className="text-center py-6">
                    <p className="text-6xl font-bold tracking-tight">
                      {new Date().toLocaleTimeString('en-IN', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </p>
                    <p className="text-muted-foreground mt-2">
                      {new Date().toLocaleDateString('en-IN', {
                        weekday: 'long',
                        year: 'numeric',
                        month: 'long',
                        day: 'numeric',
                      })}
                    </p>
                  </div>

                  {isClockedIn ? (
                    <div className="space-y-4">
                      <div className="p-4 bg-green-50 dark:bg-green-950 rounded-lg">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2 text-green-600">
                            <CheckCircle2 className="h-5 w-5" />
                            <span className="font-medium">Clocked In</span>
                          </div>
                          <span className="text-sm text-muted-foreground">
                            at {clockInTime?.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}
                          </span>
                        </div>
                      </div>
                      <Button
                        className="w-full"
                        size="lg"
                        variant="destructive"
                        onClick={() => clockOutMutation.mutate()}
                        disabled={clockOutMutation.isPending}
                      >
                        <Square className="h-5 w-5 mr-2" />
                        {clockOutMutation.isPending ? 'Clocking Out...' : 'Clock Out'}
                      </Button>
                    </div>
                  ) : (
                    <Button
                      className="w-full"
                      size="lg"
                      onClick={() => clockInMutation.mutate()}
                      disabled={clockInMutation.isPending}
                    >
                      <Play className="h-5 w-5 mr-2" />
                      {clockInMutation.isPending ? 'Clocking In...' : 'Clock In'}
                    </Button>
                  )}

                  <div className="flex items-center justify-center gap-2 text-sm text-muted-foreground">
                    <MapPin className="h-4 w-4" />
                    <span>Location tracking enabled</span>
                  </div>
                </CardContent>
              </Card>

              {/* Today's Summary */}
              <Card>
                <CardHeader>
                  <CardTitle>Today&apos;s Summary</CardTitle>
                  <CardDescription>
                    Overview of today&apos;s attendance
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid grid-cols-2 gap-4">
                    <div className="p-4 bg-green-50 dark:bg-green-950 rounded-lg">
                      <div className="flex items-center gap-2">
                        <CheckCircle2 className="h-5 w-5 text-green-600" />
                        <span className="text-sm text-muted-foreground">Present</span>
                      </div>
                      <p className="text-2xl font-bold mt-1">{stats.present}</p>
                    </div>
                    <div className="p-4 bg-red-50 dark:bg-red-950 rounded-lg">
                      <div className="flex items-center gap-2">
                        <XCircle className="h-5 w-5 text-red-600" />
                        <span className="text-sm text-muted-foreground">Absent</span>
                      </div>
                      <p className="text-2xl font-bold mt-1">{stats.absent}</p>
                    </div>
                    <div className="p-4 bg-yellow-50 dark:bg-yellow-950 rounded-lg">
                      <div className="flex items-center gap-2">
                        <Timer className="h-5 w-5 text-yellow-600" />
                        <span className="text-sm text-muted-foreground">Late</span>
                      </div>
                      <p className="text-2xl font-bold mt-1">{stats.late}</p>
                    </div>
                    <div className="p-4 bg-blue-50 dark:bg-blue-950 rounded-lg">
                      <div className="flex items-center gap-2">
                        <Calendar className="h-5 w-5 text-blue-600" />
                        <span className="text-sm text-muted-foreground">On Leave</span>
                      </div>
                      <p className="text-2xl font-bold mt-1">{stats.onLeave}</p>
                    </div>
                  </div>

                  <div className="border-t pt-4">
                    <h4 className="font-medium mb-3">Recent Activity</h4>
                    <div className="space-y-2">
                      {records.slice(0, 5).map((record: any, index: number) => (
                        <div
                          key={index}
                          className="flex items-center justify-between p-2 bg-muted/50 rounded"
                        >
                          <div className="flex items-center gap-2">
                            <div className="w-8 h-8 bg-primary/10 rounded-full flex items-center justify-center">
                              {record.employee?.firstName?.[0] || 'E'}
                            </div>
                            <span className="text-sm">
                              {record.employee?.firstName} {record.employee?.lastName}
                            </span>
                          </div>
                          <span className="text-sm text-muted-foreground">
                            {record.clockIn ? formatTime(record.clockIn) : '-'}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          <TabsContent value="records" className="mt-6">
            <Card>
              <CardHeader className="border-b">
                <div className="flex items-center justify-between">
                  <div>
                    <CardTitle>Attendance Records</CardTitle>
                    <CardDescription>
                      View and filter attendance history
                    </CardDescription>
                  </div>
                  <Button variant="outline">
                    <Download className="h-4 w-4 mr-2" />
                    Export
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="p-0">
                {/* Filters */}
                <div className="flex flex-wrap items-center gap-4 p-4 border-b">
                  <div className="flex-1 min-w-[200px]">
                    <Input
                      type="date"
                      value={selectedDate}
                      onChange={(e) => setSelectedDate(e.target.value)}
                    />
                  </div>
                  <Select defaultValue="all">
                    <SelectTrigger className="w-[150px]">
                      <SelectValue placeholder="Status" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Status</SelectItem>
                      <SelectItem value="present">Present</SelectItem>
                      <SelectItem value="absent">Absent</SelectItem>
                      <SelectItem value="late">Late</SelectItem>
                      <SelectItem value="on_leave">On Leave</SelectItem>
                    </SelectContent>
                  </Select>
                  <Select defaultValue="all">
                    <SelectTrigger className="w-[150px]">
                      <SelectValue placeholder="Department" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Departments</SelectItem>
                      <SelectItem value="engineering">Engineering</SelectItem>
                      <SelectItem value="hr">Human Resources</SelectItem>
                      <SelectItem value="sales">Sales</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {/* Table */}
                <table className="data-table">
                  <thead className="table-header">
                    <tr>
                      <th>Employee</th>
                      <th>Department</th>
                      <th>Date</th>
                      <th>Clock In</th>
                      <th>Clock Out</th>
                      <th>Hours</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {isLoading ? (
                      <tr>
                        <td colSpan={7} className="text-center py-8 text-muted-foreground">
                          Loading records...
                        </td>
                      </tr>
                    ) : records.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="text-center py-8 text-muted-foreground">
                          No attendance records found
                        </td>
                      </tr>
                    ) : (
                      records.map((record: any) => (
                        <tr key={record.id}>
                          <td>
                            <div className="flex items-center gap-3">
                              <div className="w-8 h-8 bg-primary/10 rounded-full flex items-center justify-center">
                                {record.employee?.firstName?.[0] || 'E'}
                              </div>
                              <span>
                                {record.employee?.firstName} {record.employee?.lastName}
                              </span>
                            </div>
                          </td>
                          <td className="text-muted-foreground">
                            {record.employee?.department?.name || '-'}
                          </td>
                          <td>{formatDate(record.date)}</td>
                          <td>{record.clockIn ? formatTime(record.clockIn) : '-'}</td>
                          <td>{record.clockOut ? formatTime(record.clockOut) : '-'}</td>
                          <td>
                            {record.clockIn && record.clockOut
                              ? `${(
                                  (new Date(record.clockOut).getTime() -
                                    new Date(record.clockIn).getTime()) /
                                  3600000
                                ).toFixed(1)}h`
                              : '-'}
                          </td>
                          <td>{getStatusBadge(record.status)}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="reports" className="mt-6">
            <div className="grid gap-6 md:grid-cols-2">
              {/* Monthly Overview */}
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <BarChart3 className="h-5 w-5" />
                    Monthly Overview
                  </CardTitle>
                  <CardDescription>
                    Attendance trends for the current month
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="h-64 flex items-center justify-center text-muted-foreground">
                    Chart will be displayed here
                  </div>
                </CardContent>
              </Card>

              {/* Department Wise */}
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Users className="h-5 w-5" />
                    Department Wise Attendance
                  </CardTitle>
                  <CardDescription>
                    Attendance percentage by department
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="space-y-4">
                    {[
                      { name: 'Engineering', percentage: 95 },
                      { name: 'Human Resources', percentage: 88 },
                      { name: 'Sales', percentage: 92 },
                      { name: 'Marketing', percentage: 85 },
                    ].map((dept) => (
                      <div key={dept.name} className="space-y-2">
                        <div className="flex items-center justify-between text-sm">
                          <span>{dept.name}</span>
                          <span className="font-medium">{dept.percentage}%</span>
                        </div>
                        <div className="h-2 bg-muted rounded-full overflow-hidden">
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

              {/* Late Arrivals */}
              <Card>
                <CardHeader>
                  <CardTitle>Late Arrivals This Month</CardTitle>
                  <CardDescription>
                    Employees with frequent late arrivals
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="space-y-3">
                    {[
                      { name: 'John Smith', lateCount: 5 },
                      { name: 'Sarah Johnson', lateCount: 3 },
                      { name: 'Mike Brown', lateCount: 2 },
                    ].map((emp, index) => (
                      <div
                        key={index}
                        className="flex items-center justify-between p-3 bg-muted/50 rounded-lg"
                      >
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 bg-primary/10 rounded-full flex items-center justify-center">
                            {emp.name[0]}
                          </div>
                          <span>{emp.name}</span>
                        </div>
                        <Badge variant="warning">{emp.lateCount} late</Badge>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>

              {/* Perfect Attendance */}
              <Card>
                <CardHeader>
                  <CardTitle>Perfect Attendance</CardTitle>
                  <CardDescription>
                    Employees with no absences this month
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="space-y-3">
                    {[
                      { name: 'Emily Davis' },
                      { name: 'Alex Wilson' },
                      { name: 'Lisa Chen' },
                      { name: 'David Park' },
                    ].map((emp, index) => (
                      <div
                        key={index}
                        className="flex items-center justify-between p-3 bg-green-50 dark:bg-green-950 rounded-lg"
                      >
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 bg-green-100 dark:bg-green-900 rounded-full flex items-center justify-center text-green-600">
                            <CheckCircle2 className="h-4 w-4" />
                          </div>
                          <span>{emp.name}</span>
                        </div>
                        <Badge variant="success">100%</Badge>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            </div>
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}
