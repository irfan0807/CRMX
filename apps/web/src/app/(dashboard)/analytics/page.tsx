'use client';

import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Users, IndianRupee, Clock, Send, Sparkles, Download, RefreshCw, UserMinus } from 'lucide-react';
import { toast } from 'sonner';
import { Header } from '@/components/layout/header';
import { BarList, ColumnChart } from '@/components/charts';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Input } from '@/components/ui/input';
import { analyticsApi, performanceApi } from '@/lib/api';
import { companyToday, formatDay } from '@/lib/company-time';
import { downloadCsv } from '@/lib/csv';
import { apiError } from '@/lib/errors';
import { formatCompactCurrency, formatCurrency } from '@/lib/utils';

interface HrData {
  year: number;
  genderDistribution: Array<{ _id: string | null; count: number }>;
  ageDistribution: Record<string, number>;
  tenureDistribution: Record<string, number>;
  hiringTrend: number[];
  turnover: { terminations: number; rate: number };
  averageTenureYears: number | null;
  headcount: Array<{ month: string; count: number }>;
  departments: Array<{ label: string; value: number }>;
}
interface AttendanceData {
  period: { month: number; year: number };
  dailyAttendance: Record<string, Record<string, number>>;
  departmentAttendance: Array<{ departmentName: string; present: number; absent: number; total: number }>;
  summary: { lateArrivals: number; earlyDepartures: number; avgWorkHours: number; totalOvertime: number };
}
interface PayrollData {
  year: number;
  monthlyPayroll: Array<{ month: number; totalGross: number; totalDeductions: number; totalNet: number; totalEmployees: number }>;
  departmentPayroll: Array<{ departmentName: string | null; totalGross: number; totalNet: number; avgSalary: number; headcount: number }>;
  salaryDistribution: Record<string, number>;
  ytdTotals: { totalGross: number; totalDeductions: number; totalNet: number };
}
interface PerformanceData {
  totalReviews: number;
  averageRating: string;
  ratingDistribution: Record<string, number>;
}
interface Insight { type: string; title: string; description: string }
interface Answer { answer: string; result: Array<{ label: string; value: string | number }> | null }

const SAMPLE_QUESTIONS = [
  'What is the average salary by department?',
  'How many people have left this year?',
  'Which department has the highest attendance?',
  'What did the last payroll come to?',
  'Who are the top performers?',
];
const GENDER: Record<string, string> = { MALE: 'Men', FEMALE: 'Women', OTHER: 'Other', PREFER_NOT_TO_SAY: 'Prefer not to say' };
const RATINGS: Record<string, string> = { excellent: 'Excellent (4.5 and up)', good: 'Good (3.5 to 4.4)', satisfactory: 'Satisfactory (2.5 to 3.4)', needsImprovement: 'Needs improvement (1.5 to 2.4)', unsatisfactory: 'Unsatisfactory (below 1.5)' };
const CAME = ['PRESENT', 'LATE', 'EARLY_LEAVE', 'HALF_DAY', 'WORK_FROM_HOME'];

const monthName = (year: number, month: number) => formatDay(new Date(Date.UTC(year, month - 1, 1)), { month: 'short', year: 'numeric' });
const rows = (data: Record<string, number>) => Object.entries(data).map(([label, value]) => ({ label, value }));

function Panel({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        {description && <CardDescription>{description}</CardDescription>}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

function Stat({ title, value, note, icon: Icon }: { title: string; value: string; note?: string; icon?: React.ComponentType<{ className?: string }> }) {
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
        <CardTitle className="text-sm font-medium">{title}</CardTitle>
        {Icon && <Icon className="h-4 w-4 text-muted-foreground" />}
      </CardHeader>
      <CardContent>
        <div className="text-2xl font-bold">{value}</div>
        {note && <p className="text-xs text-muted-foreground">{note}</p>}
      </CardContent>
    </Card>
  );
}

function AskCard() {
  const [question, setQuestion] = useState('');
  const ask = useMutation({
    mutationFn: (q: string) => analyticsApi.askAi(q).then((r) => r.data as Answer),
    onError: (e) => toast.error(apiError(e, 'The question could not be answered')),
  });
  const submit = (q: string) => { if (q.trim()) ask.mutate(q.trim()); };
  return (
    <Card className="border-primary/20 bg-gradient-to-r from-primary/5 to-purple-500/5">
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><Sparkles className="h-5 w-5 text-primary" />Ask about your company</CardTitle>
        <CardDescription>Answers come straight from your own records</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); submit(question); }}>
          <Input aria-label="Your question" maxLength={500} placeholder="Ask anything about your company data..." value={question} onChange={(e) => setQuestion(e.target.value)} className="flex-1" />
          <Button type="submit" aria-label="Ask" disabled={ask.isPending || !question.trim()}>
            {ask.isPending ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
          </Button>
        </form>
        <div className="flex flex-wrap gap-2">
          {SAMPLE_QUESTIONS.map((q) => (
            <Button key={q} type="button" variant="outline" size="sm" className="text-xs" onClick={() => { setQuestion(q); submit(q); }}>{q}</Button>
          ))}
        </div>
        {ask.data && (
          <div className="rounded-lg border bg-muted/50 p-4 text-sm" role="status">
            <p className="font-medium">{ask.data.answer}</p>
            {ask.data.result && ask.data.result.length > 0 && (
              <dl className="mt-3 grid gap-x-6 gap-y-1 sm:grid-cols-2">
                {ask.data.result.map((r) => (
                  <div key={r.label} className="flex justify-between gap-2 border-b py-1"><dt className="text-muted-foreground">{r.label}</dt><dd>{r.value}</dd></div>
                ))}
              </dl>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export default function AnalyticsPage() {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState('dashboard');
  const dashboard = useQuery({ queryKey: ['analytics', 'dashboard'], queryFn: () => analyticsApi.getDashboard().then((r) => r.data) });
  const hr = useQuery({ queryKey: ['analytics', 'hr'], queryFn: () => analyticsApi.getHrAnalytics().then((r) => r.data as HrData) });
  const insights = useQuery({ queryKey: ['analytics', 'insights'], queryFn: () => analyticsApi.getInsights().then((r) => r.data as Insight[]) });
  const attendance = useQuery({ queryKey: ['analytics', 'attendance'], queryFn: () => analyticsApi.getAttendanceAnalytics().then((r) => r.data as AttendanceData), enabled: tab === 'attendance' });
  const payroll = useQuery({ queryKey: ['analytics', 'payroll'], queryFn: () => analyticsApi.getPayrollAnalytics().then((r) => r.data as PayrollData), enabled: tab === 'payroll' || tab === 'dashboard' });
  const performance = useQuery({ queryKey: ['analytics', 'performance'], queryFn: () => performanceApi.getStats().then((r) => r.data as PerformanceData), enabled: tab === 'performance' });
  const current = { dashboard, hr, attendance, payroll, performance }[tab]!;

  const days = Object.entries(attendance.data?.dailyAttendance || {}).sort(([a], [b]) => a.localeCompare(b)).map(([date, counts]) => {
    const came = CAME.reduce((n, s) => n + (counts[s] || 0), 0);
    const expected = came + (counts.ABSENT || 0);
    return { date, came, expected };
  }).filter((d) => d.expected > 0);

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ['analytics'] });
    toast.success('Figures refreshed');
  };

  const exportReport = () => {
    const out: unknown[][] = [];
    const add = (section: string, items: Array<{ label: string; value: unknown }>) => items.forEach((i) => out.push([section, i.label, i.value]));
    if ((tab === 'dashboard' || tab === 'hr') && hr.data) {
      add('Employees by department', hr.data.departments);
      add('Employees at month end', hr.data.headcount.map((m) => ({ label: m.month, value: m.count })));
      add(`People hired in ${hr.data.year}`, hr.data.hiringTrend.map((value, i) => ({ label: monthName(hr.data!.year, i + 1), value })));
      add(`People who left in ${hr.data.year}`, [{ label: 'Total', value: hr.data.turnover.terminations }, { label: 'Share of staff %', value: hr.data.turnover.rate }]);
      add('Age', rows(hr.data.ageDistribution));
      add('Years with the company', rows(hr.data.tenureDistribution));
      add('Gender', hr.data.genderDistribution.map((g) => ({ label: GENDER[g._id || ''] || 'Not recorded', value: g.count })));
    }
    if (tab === 'attendance' && attendance.data) {
      add('Came in, by day', days.map((d) => ({ label: d.date, value: d.came })));
      add('Expected in, by day', days.map((d) => ({ label: d.date, value: d.expected })));
      add('Month', [{ label: 'Late arrivals', value: attendance.data.summary.lateArrivals }, { label: 'Left early', value: attendance.data.summary.earlyDepartures }, { label: 'Average hours a day', value: attendance.data.summary.avgWorkHours }, { label: 'Overtime hours', value: attendance.data.summary.totalOvertime }]);
    }
    if (tab === 'payroll' && payroll.data) {
      add('Net pay by month', payroll.data.monthlyPayroll.map((m) => ({ label: monthName(payroll.data!.year, m.month), value: m.totalNet })));
      add('Gross pay by department', payroll.data.departmentPayroll.map((d) => ({ label: d.departmentName || 'No department', value: d.totalGross })));
      add('Employees by basic salary', rows(payroll.data.salaryDistribution));
    }
    if (tab === 'performance' && performance.data) add('Completed reviews', rows(performance.data.ratingDistribution).map((r) => ({ ...r, label: RATINGS[r.label] || r.label })));
    if (out.length === 0) return void toast.info('There are no figures to export on this tab yet');
    downloadCsv(`${tab}-report-${companyToday()}.csv`, ['Section', 'Item', 'Value'], out);
    toast.success('Report exported');
  };

  const h = hr.data;
  const p = payroll.data;
  const lastPay = p?.monthlyPayroll[p.monthlyPayroll.length - 1];
  const loading = <p className="py-12 text-center text-sm text-muted-foreground">Loading...</p>;

  return (
    <div className="flex flex-col">
      <Header
        title="Analytics & Insights"
        subtitle="Figures from your company's own records"
        actions={
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={exportReport} disabled={current.isLoading}><Download className="h-4 w-4 mr-2" />Export Report</Button>
            <Button variant="outline" size="sm" onClick={refresh}><RefreshCw className="h-4 w-4 mr-2" />Refresh</Button>
          </div>
        }
      />

      <div className="flex-1 space-y-6 p-4 md:p-6">
        <AskCard />

        <Tabs value={tab} onValueChange={setTab}>
          <TabsList className="max-w-full justify-start overflow-x-auto">
            <TabsTrigger value="dashboard">Dashboard</TabsTrigger>
            <TabsTrigger value="hr">HR Analytics</TabsTrigger>
            <TabsTrigger value="attendance">Attendance</TabsTrigger>
            <TabsTrigger value="payroll">Payroll</TabsTrigger>
            <TabsTrigger value="performance">Performance</TabsTrigger>
          </TabsList>
          {current.isError && <p className="mt-6 text-sm text-destructive">These figures could not be loaded. Press Refresh to try again.</p>}

          <TabsContent value="dashboard" className="mt-6 space-y-6">
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
              <Stat title="Total Employees" icon={Users} value={String(dashboard.data?.employees?.total ?? '-')} note={dashboard.data ? `${dashboard.data.employees.recentHires} joined in the last 30 days` : undefined} />
              <Stat title="Avg. Tenure" icon={Clock} value={h?.averageTenureYears != null ? `${h.averageTenureYears} yrs` : '-'} note="Active employees" />
              <Stat title="Latest payroll" icon={IndianRupee} value={lastPay ? formatCompactCurrency(lastPay.totalNet) : '-'} note={lastPay ? `Net, ${monthName(p!.year, lastPay.month)}, ${lastPay.totalEmployees} people paid` : 'No paid payslips this year'} />
              <Stat title="Turnover" icon={UserMinus} value={h ? `${h.turnover.rate}%` : '-'} note={h ? `${h.turnover.terminations} left in ${h.year}` : undefined} />
            </div>
            {!h ? loading : (
              <>
                <div className="grid gap-6 lg:grid-cols-2">
                  <Panel title="Employee Growth" description="People employed at the end of each month">
                    <ColumnChart label="Employees by month" points={h.headcount.map((m) => ({ label: formatDay(`${m.month}-01`, { month: 'short', year: 'numeric' }), value: m.count }))} />
                  </Panel>
                  <Panel title="Department Distribution" description="Employees by department"><BarList rows={h.departments} /></Panel>
                </div>
                <Panel title="Key Insights">
                  {(insights.data || []).length === 0 ? <p className="text-sm text-muted-foreground">{insights.isLoading ? 'Loading...' : 'Nothing stands out.'}</p> : (
                    <ul className="space-y-3">
                      {insights.data!.map((i) => <li key={i.title} className="rounded-lg bg-muted/50 p-3 text-sm"><p className="font-medium">{i.title}</p><p className="text-muted-foreground">{i.description}</p></li>)}
                    </ul>
                  )}
                </Panel>
              </>
            )}
          </TabsContent>

          <TabsContent value="hr" className="mt-6">
            {!h ? loading : (
              <div className="grid gap-6 lg:grid-cols-2">
                <Panel title="Hiring" description={`People who joined in ${h.year}, by month`}>
                  <ColumnChart label={`People hired in ${h.year}`} empty="Nobody has joined this year." points={h.hiringTrend.map((value, i) => ({ label: monthName(h.year, i + 1), value }))} />
                </Panel>
                <Panel title="Years with the company"><BarList rows={rows(h.tenureDistribution)} /></Panel>
                <Panel title="Age" description="People whose date of birth is on record"><BarList rows={rows(h.ageDistribution)} /></Panel>
                <Panel title="Gender"><BarList rows={h.genderDistribution.map((g) => ({ label: GENDER[g._id || ''] || 'Not recorded', value: g.count }))} /></Panel>
              </div>
            )}
          </TabsContent>

          <TabsContent value="attendance" className="mt-6 space-y-6">
            {!attendance.data ? loading : (
              <>
                <div className="grid gap-4 md:grid-cols-4">
                  <Stat title="Late arrivals" value={String(attendance.data.summary.lateArrivals)} note="This month" />
                  <Stat title="Left early" value={String(attendance.data.summary.earlyDepartures)} note="This month" />
                  <Stat title="Average day" value={attendance.data.summary.avgWorkHours ? `${attendance.data.summary.avgWorkHours}h` : '-'} note="Days with a clock-out" />
                  <Stat title="Overtime" value={`${Math.round(attendance.data.summary.totalOvertime * 10) / 10}h`} note="This month" />
                </div>
                <div className="grid gap-6 lg:grid-cols-2">
                  <Panel title="Attendance by day" description={monthName(attendance.data.period.year, attendance.data.period.month)}>
                    <ColumnChart label="Attendance by day" max={100} empty="No attendance recorded this month." points={days.map((d) => ({ label: formatDay(d.date, { day: 'numeric', month: 'short' }), value: Math.round((d.came / d.expected) * 100), text: `${d.came} of ${d.expected} came in` }))} />
                  </Panel>
                  <Panel title="Attendance by department">
                    <BarList empty="No attendance recorded this month." rows={attendance.data.departmentAttendance.filter((d) => d.present + d.absent > 0).map((d) => { const rate = Math.round((d.present / (d.present + d.absent)) * 1000) / 10; return { label: d.departmentName, value: rate, text: `${rate}%` }; })} />
                  </Panel>
                </div>
              </>
            )}
          </TabsContent>

          <TabsContent value="payroll" className="mt-6 space-y-6">
            {!p ? loading : (
              <>
                <div className="grid gap-4 md:grid-cols-3">
                  <Stat title={`Gross pay, ${p.year}`} value={formatCompactCurrency(p.ytdTotals.totalGross)} note="Paid payslips" />
                  <Stat title="Deductions" value={formatCompactCurrency(p.ytdTotals.totalDeductions)} />
                  <Stat title="Net pay" value={formatCompactCurrency(p.ytdTotals.totalNet)} />
                </div>
                <div className="grid gap-6 lg:grid-cols-2">
                  <Panel title="Net pay by month"><ColumnChart label="Net pay by month" empty="No payslips have been paid this year." points={p.monthlyPayroll.map((m) => ({ label: monthName(p.year, m.month), value: m.totalNet, text: formatCurrency(m.totalNet) }))} /></Panel>
                  <Panel title="Gross pay by department"><BarList empty="No payslips have been paid this year." rows={p.departmentPayroll.map((d) => ({ label: d.departmentName || 'No department', value: d.totalGross, text: formatCurrency(d.totalGross) }))} /></Panel>
                  <Panel title="Employees by basic salary" description="Monthly basic salary on record"><BarList rows={rows(p.salaryDistribution)} /></Panel>
                </div>
              </>
            )}
          </TabsContent>

          <TabsContent value="performance" className="mt-6 space-y-6">
            {!performance.data ? loading : (
              <>
                <div className="grid gap-4 md:grid-cols-2">
                  <Stat title="Completed reviews" value={String(performance.data.totalReviews)} />
                  <Stat title="Average rating" value={performance.data.totalReviews ? `${performance.data.averageRating} / 5` : '-'} />
                </div>
                <Panel title="Ratings" description="Completed reviews by rating">
                  <BarList rows={performance.data.totalReviews ? rows(performance.data.ratingDistribution).map((r) => ({ ...r, label: RATINGS[r.label] || r.label })) : []} empty="No reviews have been completed yet." />
                </Panel>
              </>
            )}
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}
