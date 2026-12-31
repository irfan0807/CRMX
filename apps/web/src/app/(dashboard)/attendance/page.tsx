'use client';

import { useEffect, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Clock, Play, Square, Calendar, Download, CheckCircle2, XCircle, Timer, ChevronLeft, ChevronRight } from 'lucide-react';
import { toast } from 'sonner';
import { Header } from '@/components/layout/header';
import { BarList, ColumnChart } from '@/components/charts';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { attendanceApi } from '@/lib/api';
import { companyToday, formatDay } from '@/lib/company-time';
import { downloadCsv, fetchAll } from '@/lib/csv';
import { apiError } from '@/lib/errors';
import { formatTime } from '@/lib/utils';
import { useAuthStore } from '@/store/auth.store';

interface AttendanceRecord {
  id: string;
  date: string;
  clockIn?: string;
  clockOut?: string;
  workHours?: number;
  status: string;
  // The API fills in the person under employeeId in lists of several people.
  employeeId?: string | { firstName: string; lastName: string; employeeNumber?: string; departmentId?: { name: string } | null };
}
interface Report {
  month: string;
  days: Array<{ date: string; records: number; rate: number }>;
  departments: Array<{ name: string; rate: number }>;
  late: Array<{ id: string; name: string; late: number }>;
  fullAttendance: Array<{ id: string; name: string; days: number }>;
}

const STATUS: Record<string, { label: string; variant: 'success' | 'error' | 'warning' | 'info' | 'secondary' }> = {
  PRESENT: { label: 'Present', variant: 'success' },
  ABSENT: { label: 'Absent', variant: 'error' },
  LATE: { label: 'Late', variant: 'warning' },
  HALF_DAY: { label: 'Half day', variant: 'info' },
  EARLY_LEAVE: { label: 'Left early', variant: 'warning' },
  WORK_FROM_HOME: { label: 'Working from home', variant: 'info' },
  ON_LEAVE: { label: 'On leave', variant: 'secondary' },
  HOLIDAY: { label: 'Holiday', variant: 'secondary' },
  WEEKEND: { label: 'Weekend', variant: 'secondary' },
};
const PER_PAGE = 20;

const person = (r: AttendanceRecord) => (typeof r.employeeId === 'object' ? r.employeeId : null);
const personName = (r: AttendanceRecord) => {
  const p = person(r);
  return p ? `${p.firstName} ${p.lastName}` : '';
};
function hours(r: AttendanceRecord): number | null {
  if (typeof r.workHours === 'number') return r.workHours;
  if (!r.clockIn || !r.clockOut) return null;
  return (new Date(r.clockOut).getTime() - new Date(r.clockIn).getTime()) / 3600000;
}
const hoursText = (r: AttendanceRecord) => {
  const h = hours(r);
  return h === null ? '-' : `${h.toFixed(1)}h`;
};
const monthEnd = (month: string) => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0)).toISOString().slice(0, 10);

function StatusBadge({ status }: { status: string }) {
  const s = STATUS[status];
  return <Badge variant={s?.variant || 'secondary'}>{s?.label || status}</Badge>;
}

function Row({ record, withPerson }: { record: AttendanceRecord; withPerson: boolean }) {
  const p = person(record);
  return (
    <tr>
      {withPerson && (
        <>
          <td className="font-medium">
            {personName(record) || 'Former employee'}
            {p?.employeeNumber && <span className="block text-xs font-normal text-muted-foreground">{p.employeeNumber}</span>}
          </td>
          <td className="text-muted-foreground">{p?.departmentId?.name || '-'}</td>
        </>
      )}
      <td>{formatDay(record.date)}</td>
      <td>{record.clockIn ? formatTime(record.clockIn) : '-'}</td>
      <td>{record.clockOut ? formatTime(record.clockOut) : '-'}</td>
      <td>{hoursText(record)}</td>
      <td><StatusBadge status={record.status} /></td>
    </tr>
  );
}

function RecordsTable({ records, loading, withPerson, empty }: { records: AttendanceRecord[]; loading: boolean; withPerson: boolean; empty: string }) {
  const columns = [...(withPerson ? ['Employee', 'Department'] : []), 'Date', 'Clock in', 'Clock out', 'Hours', 'Status'];
  return (
    <div className="overflow-x-auto">
      <table className="data-table">
        <thead className="table-header"><tr>{columns.map((c) => <th key={c}>{c}</th>)}</tr></thead>
        <tbody>
          {loading || records.length === 0 ? (
            <tr><td colSpan={columns.length} className="py-8 text-center text-muted-foreground">{loading ? 'Loading records...' : empty}</td></tr>
          ) : (
            records.map((r) => <Row key={r.id} record={r} withPerson={withPerson} />)
          )}
        </tbody>
      </table>
    </div>
  );
}

function TimeClock() {
  const queryClient = useQueryClient();
  const [now, setNow] = useState<Date | null>(null);
  // Set after the first render, so the page made on the server and the one in the browser agree.
  useEffect(() => {
    setNow(new Date());
    const timer = setInterval(() => setNow(new Date()), 15000);
    return () => clearInterval(timer);
  }, []);

  const todayQ = useQuery({ queryKey: ['attendance', 'my-today'], queryFn: () => attendanceApi.getToday().then((r) => r.data) });
  const record: AttendanceRecord | null = todayQ.data?.record || null;
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['attendance'] });
  const clockIn = useMutation({
    mutationFn: () => attendanceApi.clockIn(),
    onSuccess: () => { toast.success('Clocked in successfully'); refresh(); },
    onError: (e) => toast.error(apiError(e, 'Failed to clock in')),
  });
  const clockOut = useMutation({
    mutationFn: () => attendanceApi.clockOut(),
    onSuccess: () => { toast.success('Clocked out successfully'); refresh(); },
    onError: (e) => toast.error(apiError(e, 'Failed to clock out')),
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><Clock className="h-5 w-5" />Time Clock</CardTitle>
        <CardDescription>Record your attendance for today</CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="py-6 text-center">
          <p className="text-5xl font-bold tracking-tight md:text-6xl">
            {now ? now.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) : '--:--'}
          </p>
          <p className="mt-2 text-muted-foreground">
            {now?.toLocaleDateString('en-IN', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}
          </p>
        </div>

        {todayQ.isLoading ? (
          <p className="text-center text-sm text-muted-foreground">Loading...</p>
        ) : todayQ.isError ? (
          <p className="text-center text-sm text-destructive">Today&apos;s record could not be loaded. Reload the page to try again.</p>
        ) : !todayQ.data?.hasEmployeeProfile ? (
          <p className="text-center text-sm text-muted-foreground">
            This login is not linked to an employee record, so there is nothing to clock in for.
          </p>
        ) : record?.clockIn ? (
          <div className="space-y-4">
            <div className="flex items-center justify-between rounded-lg bg-green-50 p-4 dark:bg-green-950">
              <span className="flex items-center gap-2 font-medium text-green-600"><CheckCircle2 className="h-5 w-5" />Clocked In</span>
              <span className="text-sm text-muted-foreground">at {formatTime(record.clockIn)}</span>
            </div>
            {record.clockOut ? (
              <p className="text-center text-sm text-muted-foreground">
                Clocked out at {formatTime(record.clockOut)}. {hoursText(record)} worked today.
              </p>
            ) : (
              <Button className="w-full" size="lg" variant="destructive" onClick={() => clockOut.mutate()} disabled={clockOut.isPending}>
                <Square className="mr-2 h-5 w-5" />{clockOut.isPending ? 'Clocking Out...' : 'Clock Out'}
              </Button>
            )}
          </div>
        ) : (
          <Button className="w-full" size="lg" onClick={() => clockIn.mutate()} disabled={clockIn.isPending}>
            <Play className="mr-2 h-5 w-5" />{clockIn.isPending ? 'Clocking In...' : 'Clock In'}
          </Button>
        )}
      </CardContent>
    </Card>
  );
}

function TodaySummary() {
  const today = companyToday();
  const summaryQ = useQuery({
    queryKey: ['attendance', 'summary', today],
    queryFn: () => attendanceApi.getSummary({ startDate: today, endDate: today }).then((r) => r.data),
  });
  const recentQ = useQuery({
    queryKey: ['attendance', 'recent', today],
    queryFn: () => attendanceApi.getAll({ startDate: today, endDate: today, limit: 5 }).then((r) => (r.data?.data || []) as AttendanceRecord[]),
  });
  const counts: Record<string, number> = summaryQ.data?.statusCounts || {};
  const tiles = [
    { label: 'Present', value: (counts.PRESENT || 0) + (counts.WORK_FROM_HOME || 0) + (counts.HALF_DAY || 0) + (counts.EARLY_LEAVE || 0), icon: CheckCircle2, tone: 'bg-green-50 dark:bg-green-950', color: 'text-green-600' },
    { label: 'Absent', value: counts.ABSENT || 0, icon: XCircle, tone: 'bg-red-50 dark:bg-red-950', color: 'text-red-600' },
    { label: 'Late', value: counts.LATE || 0, icon: Timer, tone: 'bg-yellow-50 dark:bg-yellow-950', color: 'text-yellow-600' },
    { label: 'On Leave', value: counts.ON_LEAVE || 0, icon: Calendar, tone: 'bg-blue-50 dark:bg-blue-950', color: 'text-blue-600' },
  ];
  return (
    <Card>
      <CardHeader>
        <CardTitle>Today&apos;s Summary</CardTitle>
        <CardDescription>Everyone whose attendance you can see, {formatDay(today)}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-2 gap-4">
          {tiles.map((t) => (
            <div key={t.label} className={`rounded-lg p-4 ${t.tone}`}>
              <div className="flex items-center gap-2">
                <t.icon className={`h-5 w-5 ${t.color}`} />
                <span className="text-sm text-muted-foreground">{t.label}</span>
              </div>
              <p className="mt-1 text-2xl font-bold">{t.value}</p>
            </div>
          ))}
        </div>
        <div className="border-t pt-4">
          <h4 className="mb-3 font-medium">Recorded today</h4>
          {(recentQ.data || []).length === 0 ? (
            <p className="text-sm text-muted-foreground">{recentQ.isLoading ? 'Loading...' : 'Nobody has been recorded yet today.'}</p>
          ) : (
            <ul className="space-y-2">
              {(recentQ.data || []).map((r) => (
                <li key={r.id} className="flex items-center justify-between rounded bg-muted/50 p-2 text-sm">
                  <span>{personName(r) || 'Former employee'}</span>
                  <span className="text-muted-foreground">{r.clockIn ? formatTime(r.clockIn) : STATUS[r.status]?.label || r.status}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

function Records() {
  const [date, setDate] = useState(companyToday());
  const [status, setStatus] = useState('all');
  const [page, setPage] = useState(1);
  const [exporting, setExporting] = useState(false);
  const filters = { startDate: date || undefined, endDate: date || undefined, status: status === 'all' ? undefined : status };
  const { data, isLoading, isError } = useQuery({
    queryKey: ['attendance', 'records', filters, page],
    queryFn: () => attendanceApi.getAll({ ...filters, page, limit: PER_PAGE }).then((r) => r.data),
  });
  const records: AttendanceRecord[] = data?.data || [];
  const totalPages = data?.meta?.totalPages || 1;

  const exportCsv = async () => {
    setExporting(true);
    try {
      const rows = await fetchAll<AttendanceRecord>((p) => attendanceApi.getAll({ ...filters, page: p, limit: 100 }));
      if (rows.length === 0) return void toast.info('There are no records to export for these filters');
      downloadCsv(`attendance-${date || 'all'}.csv`, ['Employee number', 'Employee', 'Department', 'Date', 'Clock in', 'Clock out', 'Hours', 'Status'],
        rows.map((r) => [
          person(r)?.employeeNumber, personName(r), person(r)?.departmentId?.name, r.date.slice(0, 10),
          r.clockIn ? formatTime(r.clockIn) : '', r.clockOut ? formatTime(r.clockOut) : '', hours(r)?.toFixed(2) ?? '', STATUS[r.status]?.label || r.status,
        ]));
      toast.success(`Exported ${rows.length} records`);
    } catch (e) {
      toast.error(apiError(e, 'The records could not be exported'));
    } finally {
      setExporting(false);
    }
  };

  return (
    <Card>
      <CardHeader className="border-b">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle>Attendance Records</CardTitle>
            <CardDescription>One day at a time. Clear the date to see every day.</CardDescription>
          </div>
          <Button variant="outline" onClick={exportCsv} disabled={exporting}>
            <Download className="mr-2 h-4 w-4" />{exporting ? 'Exporting...' : 'Export'}
          </Button>
        </div>
      </CardHeader>
      <CardContent className="p-0">
        <div className="flex flex-wrap items-end gap-4 border-b p-4">
          <div className="space-y-1">
            <Label htmlFor="attendance-date">Date</Label>
            <Input id="attendance-date" type="date" value={date} onChange={(e) => { setDate(e.target.value); setPage(1); }} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="attendance-status">Status</Label>
            <Select value={status} onValueChange={(v) => { setStatus(v); setPage(1); }}>
              <SelectTrigger id="attendance-status" className="w-[180px]"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All statuses</SelectItem>
                {Object.entries(STATUS).map(([value, s]) => <SelectItem key={value} value={value}>{s.label}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        </div>
        <RecordsTable records={records} loading={isLoading} withPerson empty={isError ? 'The records could not be loaded.' : 'No attendance records found'} />
        {totalPages > 1 && (
          <div className="flex items-center justify-between border-t px-4 py-3 text-sm text-muted-foreground">
            <span>Page {page} of {totalPages}</span>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}><ChevronLeft className="h-4 w-4" />Previous</Button>
              <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => setPage(page + 1)}>Next<ChevronRight className="h-4 w-4" /></Button>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function MyRecords() {
  const [month, setMonth] = useState(companyToday().slice(0, 7));
  const { data, isLoading } = useQuery({
    queryKey: ['attendance', 'mine', month],
    queryFn: () => attendanceApi.getMyAttendance({ startDate: `${month}-01`, endDate: monthEnd(month), limit: 31 }).then((r) => (r.data?.data || []) as AttendanceRecord[]),
    enabled: /^\d{4}-\d{2}$/.test(month),
  });
  return (
    <Card>
      <CardHeader className="border-b">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <CardTitle>My attendance</CardTitle>
          <Input type="month" aria-label="Month" className="w-auto" value={month} onChange={(e) => setMonth(e.target.value)} />
        </div>
      </CardHeader>
      <CardContent className="p-0">
        <RecordsTable records={data || []} loading={isLoading} withPerson={false} empty="No attendance recorded for this month" />
      </CardContent>
    </Card>
  );
}

function Reports() {
  const [month, setMonth] = useState(companyToday().slice(0, 7));
  const { data, isLoading, isError } = useQuery({
    queryKey: ['attendance', 'report', month],
    queryFn: () => attendanceApi.getReport(month).then((r) => r.data as Report),
    enabled: /^\d{4}-\d{2}$/.test(month),
  });
  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <Label htmlFor="report-month">Month</Label>
        <Input id="report-month" type="month" className="w-auto" value={month} onChange={(e) => setMonth(e.target.value)} />
      </div>
      {isError ? (
        <p className="text-sm text-destructive">The report could not be loaded. Try again in a moment.</p>
      ) : isLoading || !data ? (
        <p className="text-sm text-muted-foreground">Loading...</p>
      ) : (
        <div className="grid gap-6 md:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Monthly Overview</CardTitle>
              <CardDescription>Share of people expected in who came, by day</CardDescription>
            </CardHeader>
            <CardContent>
              <ColumnChart
                label="Attendance by day"
                max={100}
                empty="No attendance recorded this month."
                points={data.days.map((d) => ({ label: formatDay(d.date, { day: 'numeric', month: 'short' }), value: d.rate, text: `${d.rate}% of ${d.records}` }))}
              />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Attendance by department</CardTitle>
              <CardDescription>Holidays, weekends and approved leave are left out</CardDescription>
            </CardHeader>
            <CardContent>
              <BarList empty="No attendance recorded this month." rows={data.departments.map((d) => ({ label: d.name, value: d.rate, text: `${d.rate}%` }))} />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Late arrivals</CardTitle>
              <CardDescription>Up to 10 people, most often first</CardDescription>
            </CardHeader>
            <CardContent>
              {data.late.length === 0 ? <p className="text-sm text-muted-foreground">Nobody was marked late.</p> : (
                <ul className="space-y-2">
                  {data.late.map((p) => (
                    <li key={p.id} className="flex items-center justify-between rounded-lg bg-muted/50 p-3 text-sm">
                      <span>{p.name}</span><Badge variant="warning">{p.late} late</Badge>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>No absences</CardTitle>
              <CardDescription>{data.fullAttendance.length} {data.fullAttendance.length === 1 ? 'person' : 'people'} this month</CardDescription>
            </CardHeader>
            <CardContent>
              {data.fullAttendance.length === 0 ? <p className="text-sm text-muted-foreground">Nobody yet.</p> : (
                <ul className="max-h-80 space-y-2 overflow-y-auto">
                  {data.fullAttendance.map((p) => (
                    <li key={p.id} className="flex items-center justify-between rounded-lg bg-muted/50 p-3 text-sm">
                      <span>{p.name}</span><span className="text-muted-foreground">{p.days} {p.days === 1 ? 'day' : 'days'}</span>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}

export default function AttendancePage() {
  const { user, hasPermission } = useAuthStore();
  const canRead = hasPermission('attendance:read');
  return (
    <div className="flex flex-col">
      <Header title="Attendance" subtitle={canRead ? 'Track and manage employee attendance' : 'Your working days'} />
      <div className="flex-1 space-y-6 p-4 md:p-6">
        <Tabs defaultValue="clock">
          <TabsList className="max-w-full justify-start overflow-x-auto">
            <TabsTrigger value="clock">Clock In/Out</TabsTrigger>
            {user?.employee && <TabsTrigger value="mine">My attendance</TabsTrigger>}
            {canRead && <TabsTrigger value="records">Attendance Records</TabsTrigger>}
            {canRead && <TabsTrigger value="reports">Reports</TabsTrigger>}
          </TabsList>
          <TabsContent value="clock" className="mt-6">
            <div className="grid gap-6 md:grid-cols-2">
              <TimeClock />
              {canRead && <TodaySummary />}
            </div>
          </TabsContent>
          {user?.employee && <TabsContent value="mine" className="mt-6"><MyRecords /></TabsContent>}
          {canRead && <TabsContent value="records" className="mt-6"><Records /></TabsContent>}
          {canRead && <TabsContent value="reports" className="mt-6"><Reports /></TabsContent>}
        </Tabs>
      </div>
    </div>
  );
}
