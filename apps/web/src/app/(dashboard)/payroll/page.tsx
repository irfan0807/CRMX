'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  IndianRupee,
  Download,
  FileText,
  Play,
  CheckCircle2,
  Clock,
  Calendar,
  TrendingUp,
  Users,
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
import { formatCurrency, formatDate, formatNumber } from '@/lib/utils';
import { useAuthStore } from '@/store/auth.store';

export default function PayrollPage() {
  const { hasPermission } = useAuthStore();
  const [activeTab, setActiveTab] = useState('overview');
  const [selectedMonth, setSelectedMonth] = useState(new Date().toISOString().slice(0, 7));

  const canProcess = hasPermission('payroll:process');
  const canManage = hasPermission('payroll:manage');

  // Monthly payroll totals (one row per paid month)
  const { data: summaryData, isLoading } = useQuery({
    queryKey: ['payroll-summary'],
    queryFn: () => payrollApi.getSummary(),
    enabled: hasPermission('payroll:read'),
  });

  // Fetch my payslips
  const { data: myPayslips } = useQuery({
    queryKey: ['my-payslips'],
    queryFn: () => payrollApi.getMyPayslips(),
  });

  const summaryYear: number = summaryData?.data?.year ?? new Date().getFullYear();
  const runs = (summaryData?.data?.monthlyData || [])
    .map((m: { _id: number; totalNet: number; count: number }) => ({
      period: new Date(summaryYear, m._id - 1, 1).toLocaleString('en-IN', { month: 'long', year: 'numeric' }),
      runDate: new Date(summaryYear, m._id, 0).toISOString(),
      employees: m.count,
      amount: m.totalNet,
      status: 'COMPLETED',
    }))
    .reverse();
  const payslips = (myPayslips?.data?.data || []).map((p: any) => ({
    id: p.id,
    period: new Date(p.payPeriodStart).toLocaleString('en-IN', { month: 'long', year: 'numeric' }),
    gross: p.grossSalary ?? 0,
    deductions: p.totalDeductions ?? 0,
    status: p.status,
  }));

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'COMPLETED':
        return (
          <Badge variant="success" className="gap-1">
            <CheckCircle2 className="h-3 w-3" /> Completed
          </Badge>
        );
      case 'PROCESSING':
        return (
          <Badge variant="info" className="gap-1">
            <Clock className="h-3 w-3" /> Processing
          </Badge>
        );
      case 'PENDING':
        return (
          <Badge variant="warning" className="gap-1">
            <Clock className="h-3 w-3" /> Pending
          </Badge>
        );
      case 'APPROVED':
        return <Badge variant="success">Approved</Badge>;
      default:
        return <Badge variant="secondary">{status}</Badge>;
    }
  };

  return (
    <div className="flex flex-col">
      <Header
        title="Payroll"
        subtitle="Manage salaries, payslips, and payroll runs"
        actions={
          canProcess && (
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm">
                <Download className="h-4 w-4 mr-2" />
                Export Report
              </Button>
              <Button size="sm">
                <Play className="h-4 w-4 mr-2" />
                Run Payroll
              </Button>
            </div>
          )
        }
      />

      <div className="flex-1 space-y-6 p-6">
        {/* Stats */}
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Total Payroll</CardTitle>
              <IndianRupee className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{formatCurrency(485000)}</div>
              <p className="text-xs text-muted-foreground">This month</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Employees Paid</CardTitle>
              <Users className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">148</div>
              <p className="text-xs text-muted-foreground">Out of 156 total</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Avg. Salary</CardTitle>
              <TrendingUp className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{formatCurrency(3277)}</div>
              <p className="text-xs text-muted-foreground">+5.2% from last year</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Next Payday</CardTitle>
              <Calendar className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">Jan 25</div>
              <p className="text-xs text-muted-foreground">In 10 days</p>
            </CardContent>
          </Card>
        </div>

        {/* Tabs */}
        <Tabs value={activeTab} onValueChange={setActiveTab}>
          <div className="flex items-center justify-between">
            <TabsList>
              <TabsTrigger value="overview">Overview</TabsTrigger>
              <TabsTrigger value="runs">Payroll Runs</TabsTrigger>
              <TabsTrigger value="payslips">My Payslips</TabsTrigger>
              {canManage && <TabsTrigger value="config">Configuration</TabsTrigger>}
            </TabsList>
            <Select value={selectedMonth} onValueChange={setSelectedMonth}>
              <SelectTrigger className="w-[180px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="2024-01">January 2024</SelectItem>
                <SelectItem value="2023-12">December 2023</SelectItem>
                <SelectItem value="2023-11">November 2023</SelectItem>
                <SelectItem value="2023-10">October 2023</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <TabsContent value="overview" className="mt-4 space-y-6">
            {/* Salary Breakdown */}
            <Card>
              <CardHeader>
                <CardTitle>Payroll Summary - {selectedMonth}</CardTitle>
                <CardDescription>Breakdown of total payroll for the period</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="grid gap-6 md:grid-cols-2">
                  <div className="space-y-4">
                    <div className="flex items-center justify-between">
                      <span className="text-muted-foreground">Base Salaries</span>
                      <span className="font-medium">{formatCurrency(420000)}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-muted-foreground">Allowances</span>
                      <span className="font-medium">{formatCurrency(35000)}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-muted-foreground">Overtime</span>
                      <span className="font-medium">{formatCurrency(15000)}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-muted-foreground">Bonuses</span>
                      <span className="font-medium">{formatCurrency(25000)}</span>
                    </div>
                    <div className="border-t pt-4 flex items-center justify-between">
                      <span className="font-medium">Gross Total</span>
                      <span className="font-bold text-lg">{formatCurrency(495000)}</span>
                    </div>
                  </div>
                  <div className="space-y-4">
                    <div className="flex items-center justify-between text-red-600">
                      <span>Tax Deductions</span>
                      <span>-{formatCurrency(45000)}</span>
                    </div>
                    <div className="flex items-center justify-between text-red-600">
                      <span>Social Security</span>
                      <span>-{formatCurrency(25000)}</span>
                    </div>
                    <div className="flex items-center justify-between text-red-600">
                      <span>Other Deductions</span>
                      <span>-{formatCurrency(5000)}</span>
                    </div>
                    <div className="border-t pt-4 flex items-center justify-between">
                      <span className="font-medium">Net Payable</span>
                      <span className="font-bold text-lg text-green-600">
                        {formatCurrency(420000)}
                      </span>
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Department Breakdown */}
            <Card>
              <CardHeader>
                <CardTitle>Department-wise Breakdown</CardTitle>
              </CardHeader>
              <CardContent>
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
                    {[
                      { name: 'Engineering', employees: 45, gross: 180000, deductions: 32000 },
                      { name: 'Sales', employees: 35, gross: 140000, deductions: 25000 },
                      { name: 'Marketing', employees: 28, gross: 95000, deductions: 17000 },
                      { name: 'Finance', employees: 18, gross: 72000, deductions: 13000 },
                      { name: 'HR', employees: 12, gross: 48000, deductions: 8500 },
                    ].map((dept) => (
                      <tr key={dept.name}>
                        <td className="font-medium">{dept.name}</td>
                        <td>{dept.employees}</td>
                        <td>{formatCurrency(dept.gross)}</td>
                        <td className="text-red-600">-{formatCurrency(dept.deductions)}</td>
                        <td className="font-medium">
                          {formatCurrency(dept.gross - dept.deductions)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="runs" className="mt-4">
            <Card>
              <CardHeader>
                <CardTitle>Payroll Runs</CardTitle>
                <CardDescription>History of payroll processing</CardDescription>
              </CardHeader>
              <CardContent className="p-0">
                <table className="data-table">
                  <thead className="table-header">
                    <tr>
                      <th>Period</th>
                      <th>Run Date</th>
                      <th>Employees</th>
                      <th>Total Amount</th>
                      <th>Status</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {runs.length === 0 && (
                      <tr>
                        <td colSpan={6} className="text-center py-8 text-muted-foreground">
                          No paid payroll runs this year.
                        </td>
                      </tr>
                    )}
                    {runs.map((run: any, index: number) => (
                      <tr key={index}>
                        <td className="font-medium">{run.period}</td>
                        <td>{formatDate(run.runDate)}</td>
                        <td>{run.employees}</td>
                        <td>{formatCurrency(run.amount)}</td>
                        <td>{getStatusBadge(run.status)}</td>
                        <td>
                          <Button variant="ghost" size="sm">
                            <FileText className="h-4 w-4 mr-2" />
                            View Details
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="payslips" className="mt-4">
            <Card>
              <CardHeader>
                <CardTitle>My Payslips</CardTitle>
                <CardDescription>View and download your payslips</CardDescription>
              </CardHeader>
              <CardContent className="p-0">
                <table className="data-table">
                  <thead className="table-header">
                    <tr>
                      <th>Period</th>
                      <th>Gross</th>
                      <th>Deductions</th>
                      <th>Net Pay</th>
                      <th>Status</th>
                      <th>Actions</th>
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
                    {payslips.map((slip: any, index: number) => (
                      <tr key={index}>
                        <td className="font-medium">{slip.period}</td>
                        <td>{formatCurrency(slip.gross)}</td>
                        <td className="text-red-600">-{formatCurrency(slip.deductions)}</td>
                        <td className="font-medium text-green-600">
                          {formatCurrency(slip.gross - slip.deductions)}
                        </td>
                        <td>
                          <Badge variant="success">{slip.status}</Badge>
                        </td>
                        <td>
                          <Button variant="outline" size="sm">
                            <Download className="h-4 w-4 mr-2" />
                            Download
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          </TabsContent>

          {canManage && (
            <TabsContent value="config" className="mt-4">
              <Card>
                <CardHeader>
                  <CardTitle>Payroll Configuration</CardTitle>
                  <CardDescription>Manage payroll settings and tax rules</CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="grid gap-6 md:grid-cols-2">
                    <div className="space-y-4">
                      <h4 className="font-medium">General Settings</h4>
                      <div className="space-y-2">
                        <div className="flex items-center justify-between py-2 border-b">
                          <span className="text-muted-foreground">Pay Frequency</span>
                          <span className="font-medium">Monthly</span>
                        </div>
                        <div className="flex items-center justify-between py-2 border-b">
                          <span className="text-muted-foreground">Pay Day</span>
                          <span className="font-medium">25th</span>
                        </div>
                        <div className="flex items-center justify-between py-2 border-b">
                          <span className="text-muted-foreground">Currency</span>
                          <span className="font-medium">USD</span>
                        </div>
                        <div className="flex items-center justify-between py-2">
                          <span className="text-muted-foreground">Overtime Multiplier</span>
                          <span className="font-medium">1.5x</span>
                        </div>
                      </div>
                    </div>
                    <div className="space-y-4">
                      <h4 className="font-medium">Tax Brackets</h4>
                      <div className="space-y-2">
                        <div className="flex items-center justify-between py-2 border-b">
                          <span className="text-muted-foreground">$0 - $10,000</span>
                          <span className="font-medium">0%</span>
                        </div>
                        <div className="flex items-center justify-between py-2 border-b">
                          <span className="text-muted-foreground">$10,001 - $40,000</span>
                          <span className="font-medium">10%</span>
                        </div>
                        <div className="flex items-center justify-between py-2 border-b">
                          <span className="text-muted-foreground">$40,001 - $85,000</span>
                          <span className="font-medium">22%</span>
                        </div>
                        <div className="flex items-center justify-between py-2">
                          <span className="text-muted-foreground">$85,001+</span>
                          <span className="font-medium">32%</span>
                        </div>
                      </div>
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
