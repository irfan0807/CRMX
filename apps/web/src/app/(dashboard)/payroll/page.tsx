'use client';

import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  IndianRupee,
  Download,
  Play,
  CheckCircle2,
  Clock,
  Calendar,
  TrendingUp,
  Users,
  Loader2,
} from 'lucide-react';
import { Header } from '@/components/layout/header';
import { Button } from '@/components/ui/button';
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
import { payrollApi } from '@/lib/api';
import { downloadFile, formatCurrency, formatDate } from '@/lib/utils';
import { useAuthStore } from '@/store/auth.store';
import { apiError } from '@/lib/errors';

type Line = { name: string; amount: number };
type DeptRow = { name: string; employees: number; gross: number; deductions: number; net: number };
type MonthSummary = {
  month: string;
  months: string[];
  payDay: number | null;
  activeEmployees: number;
  payslipCount: number;
  statusCounts: Record<string, number>;
  totals: { gross: number; deductions: number; net: number; averageNet: number };
  earnings: Line[];
  deductions: Line[];
  departments: DeptRow[];
};

const monthLabel = (ym: string) => {
  const [y, m] = ym.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleString('en-IN', { month: 'long', year: 'numeric' });
};

/** The next pay date on or after today for a monthly pay day (clamped to short months). */
function nextPayday(payDay: number | null): Date | null {
  if (!payDay) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  for (let add = 0; add < 2; add++) {
    const y = today.getFullYear();
    const m = today.getMonth() + add;
    const last = new Date(y, m + 1, 0).getDate();
    const d = new Date(y, m, Math.min(payDay, last));
    if (d >= today) return d;
  }
  return null;
}

function toCsv(summary: MonthSummary): string {
  const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
  const rows: (string | number)[][] = [
    ['Payroll summary', monthLabel(summary.month)],
    [],
    ['Department', 'Employees', 'Gross (INR)', 'Deductions (INR)', 'Net (INR)'],
    ...summary.departments.map((d) => [d.name, d.employees, d.gross, d.deductions, d.net]),
    ['Total', summary.payslipCount, summary.totals.gross, summary.totals.deductions, summary.totals.net],
    [],
    ['Earnings component', 'Amount (INR)'],
    ...summary.earnings.map((e) => [e.name, e.amount]),
    [],
    ['Deduction', 'Amount (INR)'],
    ...summary.deductions.map((d) => [d.name, d.amount]),
  ];
  return rows.map((r) => r.map(esc).join(',')).join('\n');
}

export default function PayrollPage() {
  const { hasPermission } = useAuthStore();
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState('overview');
  const [selectedMonth, setSelectedMonth] = useState<string | undefined>(undefined);
  const [downloading, setDownloading] = useState<string | null>(null);

  const canRead = hasPermission('payroll:read');
  const canManage = hasPermission('payroll:manage');

  const { data: monthData, isLoading } = useQuery({
    queryKey: ['payroll-month', selectedMonth ?? 'latest'],
    queryFn: () => payrollApi.getMonthSummary(selectedMonth),
    enabled: canRead,
  });
  const summary: MonthSummary | undefined = monthData?.data;

  useEffect(() => {
    if (!selectedMonth && summary?.month) setSelectedMonth(summary.month);
  }, [selectedMonth, summary?.month]);

  const { data: yearData } = useQuery({
    queryKey: ['payroll-summary'],
    queryFn: () => payrollApi.getSummary(),
    enabled: canRead,
  });

  const { data: configData } = useQuery({
    queryKey: ['payroll-config'],
    queryFn: () => payrollApi.getConfig(),
    enabled: canRead,
  });
  const config = configData?.data;

  const { data: myPayslips } = useQuery({
    queryKey: ['my-payslips'],
    queryFn: () => payrollApi.getMyPayslips(),
  });

  const thisMonth = new Date().toISOString().slice(0, 7);
  const runMutation = useMutation({
    mutationFn: (month: string) => payrollApi.runPayroll(month),
    onSuccess: (res, month) => {
      const r = res.data;
      const parts = [`${r.created} draft payslip${r.created === 1 ? '' : 's'} made`];
      if (r.alreadyDone) parts.push(`${r.alreadyDone} already had one`);
      if (r.failedCount) parts.push(`${r.failedCount} could not be calculated`);
      toast.success(`${monthLabel(month)}: ${parts.join(', ')}`);
      setSelectedMonth(month);
      queryClient.invalidateQueries({ queryKey: ['payroll-month'] });
      queryClient.invalidateQueries({ queryKey: ['payroll-summary'] });
    },
    onError: (err) => toast.error(apiError(err, 'Payroll could not be run')),
  });

  const months = Array.from(new Set([...(summary?.months || []), ...(selectedMonth ? [selectedMonth] : [])])).sort().reverse();

  const summaryYear: number = yearData?.data?.year ?? new Date().getFullYear();
  const runs = (yearData?.data?.monthlyData || [])
    .map((m: { _id: number; totalNet: number; count: number }) => ({
      period: new Date(summaryYear, m._id - 1, 1).toLocaleString('en-IN', { month: 'long', year: 'numeric' }),
      month: `${summaryYear}-${String(m._id).padStart(2, '0')}`,
      runDate: new Date(summaryYear, m._id, 0).toISOString(),
      employees: m.count,
      amount: m.totalNet,
    }))
    .reverse();

  const payslips = (myPayslips?.data?.data || []).map((p: any) => ({
    id: p.id || p._id,
    period: new Date(p.payPeriodStart).toLocaleString('en-IN', { month: 'long', year: 'numeric' }),
    gross: p.grossSalary ?? 0,
    deductions: p.totalDeductions ?? 0,
    net: p.netSalary ?? (p.grossSalary ?? 0) - (p.totalDeductions ?? 0),
    status: p.status,
  }));

  const download = async (id: string, period: string) => {
    setDownloading(id);
    try {
      const res = await payrollApi.downloadPayslipPdf(id);
      downloadFile(res.data, `payslip-${period.replace(/\s+/g, '-')}.pdf`);
    } catch {
      toast.error('The payslip could not be downloaded');
    } finally {
      setDownloading(null);
    }
  };

  const exportReport = () => {
    if (!summary || summary.payslipCount === 0) {
      toast.error('There is nothing to export for this month yet');
      return;
    }
    downloadFile(new Blob([toCsv(summary)], { type: 'text/csv' }), `payroll-${summary.month}.csv`);
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'PAID':
        return (
          <Badge variant="success" className="gap-1">
            <CheckCircle2 className="h-3 w-3" /> Paid
          </Badge>
        );
      case 'APPROVED':
        return <Badge variant="info">Approved</Badge>;
      case 'DRAFT':
      case 'GENERATED':
        return (
          <Badge variant="warning" className="gap-1">
            <Clock className="h-3 w-3" /> Draft
          </Badge>
        );
      default:
        return <Badge variant="secondary">{status}</Badge>;
    }
  };

  const payday = nextPayday(summary?.payDay ?? config?.payDay ?? null);
  const daysToPayday = payday ? Math.round((payday.getTime() - new Date(new Date().toDateString()).getTime()) / 86400000) : null;
  const paidCount = summary?.statusCounts?.PAID || 0;
  const empty = !isLoading && (!summary || summary.payslipCount === 0);

  return (
    <div className="flex flex-col">
      <Header
        title="Payroll"
        subtitle="Salaries, payslips and payroll runs"
        actions={
          canRead && (
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="outline" size="sm" onClick={exportReport}>
                <Download className="h-4 w-4 mr-2" />
                Export
              </Button>
              {canManage && (
                <Button
                  size="sm"
                  disabled={runMutation.isPending}
                  onClick={() => runMutation.mutate(selectedMonth && selectedMonth > thisMonth ? thisMonth : (selectedMonth || thisMonth))}
                >
                  {runMutation.isPending ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Play className="h-4 w-4 mr-2" />}
                  Run payroll{selectedMonth ? ` for ${monthLabel(selectedMonth)}` : ''}
                </Button>
              )}
            </div>
          )
        }
      />

      <div className="flex-1 space-y-6 p-4 md:p-6">
        {canRead && (
          <div className="grid gap-4 grid-cols-2 lg:grid-cols-4">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Net payroll</CardTitle>
                <IndianRupee className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-xl md:text-2xl font-bold">{formatCurrency(summary?.totals.net ?? 0)}</div>
                <p className="text-xs text-muted-foreground">{summary ? monthLabel(summary.month) : '…'}</p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Payslips</CardTitle>
                <Users className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-xl md:text-2xl font-bold">{summary?.payslipCount ?? 0}</div>
                <p className="text-xs text-muted-foreground">
                  {paidCount} paid · {summary?.activeEmployees ?? 0} on the roll
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Average net pay</CardTitle>
                <TrendingUp className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-xl md:text-2xl font-bold">{formatCurrency(summary?.totals.averageNet ?? 0)}</div>
                <p className="text-xs text-muted-foreground">Per payslip this month</p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Next payday</CardTitle>
                <Calendar className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-xl md:text-2xl font-bold">
                  {payday ? payday.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : 'Not set'}
                </div>
                <p className="text-xs text-muted-foreground">
                  {daysToPayday === null ? 'Set a pay day in Configuration' : daysToPayday === 0 ? 'Today' : `In ${daysToPayday} day${daysToPayday === 1 ? '' : 's'}`}
                </p>
              </CardContent>
            </Card>
          </div>
        )}

        <Tabs value={canRead ? activeTab : 'payslips'} onValueChange={setActiveTab}>
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <TabsList className="w-full md:w-auto overflow-x-auto justify-start">
              {canRead && <TabsTrigger value="overview">Overview</TabsTrigger>}
              {canRead && <TabsTrigger value="runs">Payroll runs</TabsTrigger>}
              <TabsTrigger value="payslips">My payslips</TabsTrigger>
              {canRead && <TabsTrigger value="config">Configuration</TabsTrigger>}
            </TabsList>
            {canRead && months.length > 0 && (
              <Select value={selectedMonth} onValueChange={setSelectedMonth}>
                <SelectTrigger className="w-full md:w-[200px]">
                  <SelectValue placeholder="Choose month" />
                </SelectTrigger>
                <SelectContent>
                  {months.map((m) => (
                    <SelectItem key={m} value={m}>
                      {monthLabel(m)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </div>

          {canRead && (
            <TabsContent value="overview" className="mt-4 space-y-6">
              {isLoading && (
                <div className="flex justify-center py-12">
                  <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                </div>
              )}
              {empty && (
                <Card>
                  <CardContent className="py-12 text-center text-muted-foreground">
                    No payslips for this month yet.{canManage ? ' Use Run payroll to make draft payslips for everyone on the roll.' : ''}
                  </CardContent>
                </Card>
              )}
              {summary && summary.payslipCount > 0 && (
                <>
                  <Card>
                    <CardHeader>
                      <CardTitle>Payroll summary, {monthLabel(summary.month)}</CardTitle>
                      <CardDescription>Totals from {summary.payslipCount} payslips</CardDescription>
                    </CardHeader>
                    <CardContent>
                      <div className="grid gap-6 md:grid-cols-2">
                        <div className="space-y-3">
                          {summary.earnings.map((e) => (
                            <div key={e.name} className="flex items-center justify-between gap-4">
                              <span className="text-muted-foreground">{e.name}</span>
                              <span className="font-medium">{formatCurrency(e.amount)}</span>
                            </div>
                          ))}
                          <div className="border-t pt-3 flex items-center justify-between">
                            <span className="font-medium">Gross total</span>
                            <span className="font-bold text-lg">{formatCurrency(summary.totals.gross)}</span>
                          </div>
                        </div>
                        <div className="space-y-3">
                          {summary.deductions.map((d) => (
                            <div key={d.name} className="flex items-center justify-between gap-4 text-red-600">
                              <span>{d.name}</span>
                              <span>-{formatCurrency(d.amount)}</span>
                            </div>
                          ))}
                          {summary.deductions.length === 0 && (
                            <p className="text-sm text-muted-foreground">No deductions this month.</p>
                          )}
                          <div className="border-t pt-3 flex items-center justify-between">
                            <span className="font-medium">Net payable</span>
                            <span className="font-bold text-lg text-green-600">{formatCurrency(summary.totals.net)}</span>
                          </div>
                        </div>
                      </div>
                    </CardContent>
                  </Card>

                  <Card>
                    <CardHeader>
                      <CardTitle>By department</CardTitle>
                    </CardHeader>
                    <CardContent className="p-0 overflow-x-auto">
                      <table className="data-table">
                        <thead className="table-header">
                          <tr>
                            <th>Department</th>
                            <th>Employees</th>
                            <th>Gross</th>
                            <th>Deductions</th>
                            <th>Net</th>
                          </tr>
                        </thead>
                        <tbody>
                          {summary.departments.map((dept) => (
                            <tr key={dept.name}>
                              <td className="font-medium">{dept.name}</td>
                              <td>{dept.employees}</td>
                              <td>{formatCurrency(dept.gross)}</td>
                              <td className="text-red-600">-{formatCurrency(dept.deductions)}</td>
                              <td className="font-medium">{formatCurrency(dept.net)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </CardContent>
                  </Card>
                </>
              )}
            </TabsContent>
          )}

          {canRead && (
            <TabsContent value="runs" className="mt-4">
              <Card>
                <CardHeader>
                  <CardTitle>Paid months, {summaryYear}</CardTitle>
                  <CardDescription>Months with payslips marked as paid</CardDescription>
                </CardHeader>
                <CardContent className="p-0 overflow-x-auto">
                  <table className="data-table">
                    <thead className="table-header">
                      <tr>
                        <th>Period</th>
                        <th>Month end</th>
                        <th>Payslips</th>
                        <th>Net paid</th>
                        <th></th>
                      </tr>
                    </thead>
                    <tbody>
                      {runs.length === 0 && (
                        <tr>
                          <td colSpan={5} className="text-center py-8 text-muted-foreground">
                            No paid months this year.
                          </td>
                        </tr>
                      )}
                      {runs.map((run: any) => (
                        <tr key={run.month}>
                          <td className="font-medium">{run.period}</td>
                          <td>{formatDate(run.runDate)}</td>
                          <td>{run.employees}</td>
                          <td>{formatCurrency(run.amount)}</td>
                          <td>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                setSelectedMonth(run.month);
                                setActiveTab('overview');
                              }}
                            >
                              View
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </CardContent>
              </Card>
            </TabsContent>
          )}

          <TabsContent value="payslips" className="mt-4">
            <Card>
              <CardHeader>
                <CardTitle>My payslips</CardTitle>
                <CardDescription>Download any payslip as a PDF</CardDescription>
              </CardHeader>
              <CardContent className="p-0 overflow-x-auto">
                <table className="data-table">
                  <thead className="table-header">
                    <tr>
                      <th>Period</th>
                      <th>Gross</th>
                      <th>Deductions</th>
                      <th>Net pay</th>
                      <th>Status</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {payslips.length === 0 && (
                      <tr>
                        <td colSpan={6} className="text-center py-8 text-muted-foreground">
                          No payslips yet.
                        </td>
                      </tr>
                    )}
                    {payslips.map((slip: any) => (
                      <tr key={slip.id}>
                        <td className="font-medium">{slip.period}</td>
                        <td>{formatCurrency(slip.gross)}</td>
                        <td className="text-red-600">-{formatCurrency(slip.deductions)}</td>
                        <td className="font-medium text-green-600">{formatCurrency(slip.net)}</td>
                        <td>{getStatusBadge(slip.status)}</td>
                        <td>
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={downloading === slip.id}
                            onClick={() => download(slip.id, slip.period)}
                          >
                            {downloading === slip.id ? (
                              <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                            ) : (
                              <Download className="h-4 w-4 mr-2" />
                            )}
                            PDF
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          </TabsContent>

          {canRead && (
            <TabsContent value="config" className="mt-4">
              <Card>
                <CardHeader>
                  <CardTitle>Payroll configuration</CardTitle>
                  <CardDescription>How this company's payroll is worked out</CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="grid gap-6 md:grid-cols-2">
                    <div className="space-y-2">
                      <h4 className="font-medium">General</h4>
                      <Row label="Pay frequency" value={(config?.payFrequency || 'MONTHLY').toLowerCase().replace(/_/g, ' ')} />
                      <Row label="Pay day" value={config?.payDay ? `${config.payDay} of each month` : 'Not set'} />
                      <Row label="Currency" value={config?.currency || 'INR'} />
                      <Row label="Working days a week" value={String(config?.workingDaysPerWeek ?? 5)} />
                      <Row label="Overtime" value={config?.overtimeEnabled ? `${config?.overtimeMultiplier ?? 1.5}x pay` : 'Off'} />
                    </div>
                    <div className="space-y-2">
                      <h4 className="font-medium">Statutory deductions (India)</h4>
                      <Row
                        label="Provident fund"
                        value={
                          config?.statutory?.enabled === false
                            ? 'Off'
                            : `${Math.round(Number(config?.statutory?.pfRate ?? 0.12) * 100)}% of basic, up to ${formatCurrency(Number(config?.statutory?.pfWageCeiling ?? 15000))}`
                        }
                      />
                      <Row
                        label="ESI"
                        value={config?.statutory?.enabled === false ? 'Off' : `For gross up to ${formatCurrency(Number(config?.statutory?.esiWageLimit ?? 21000))}`}
                      />
                      <Row label="Professional tax" value={config?.statutory?.enabled === false || config?.statutory?.professionalTax === false ? 'Off' : 'By state slab'} />
                      <Row
                        label="Income tax (TDS)"
                        value={config?.statutory?.enabled === false || config?.statutory?.tds === false ? 'Off' : "Each employee's chosen regime, new or old"}
                      />
                      {String(config?.country || '').toUpperCase() !== 'IN' && (
                        <p className="text-xs text-muted-foreground pt-2">
                          Statutory deductions apply when the payroll country is set to India.
                        </p>
                      )}
                    </div>
                  </div>
                </CardContent>
              </Card>
            </TabsContent>
          )}
        </Tabs>
      </div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-4 py-2 border-b last:border-b-0">
      <span className="text-muted-foreground">{label}</span>
      <span className="font-medium text-right">{value}</span>
    </div>
  );
}
