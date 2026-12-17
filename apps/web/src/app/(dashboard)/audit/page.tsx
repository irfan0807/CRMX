'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Shield,
  Search,
  Filter,
  Download,
  Eye,
  User,
  Calendar,
  Clock,
  AlertTriangle,
  CheckCircle2,
  Info,
  Database,
  Settings,
  FileText,
  Users,
  IndianRupee,
  Key,
} from 'lucide-react';
import { Header } from '@/components/layout/header';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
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
import { auditApi } from '@/lib/api';
import { formatDate, formatRelativeTime } from '@/lib/utils';

const sampleAuditLogs = [
  {
    id: '1',
    action: 'USER_LOGIN',
    category: 'AUTH',
    description: 'User logged in successfully',
    user: 'John Smith',
    ipAddress: '192.168.1.100',
    userAgent: 'Chrome/120.0.0.0',
    timestamp: '2024-01-10T10:30:00',
    status: 'SUCCESS',
    details: { method: 'password' },
  },
  {
    id: '2',
    action: 'EMPLOYEE_CREATED',
    category: 'EMPLOYEE',
    description: 'New employee record created',
    user: 'HR Admin',
    ipAddress: '192.168.1.50',
    userAgent: 'Firefox/121.0',
    timestamp: '2024-01-10T09:45:00',
    status: 'SUCCESS',
    details: { employeeId: 'EMP-2024-001', name: 'Jane Doe' },
  },
  {
    id: '3',
    action: 'PAYROLL_APPROVED',
    category: 'PAYROLL',
    description: 'Payroll batch approved for processing',
    user: 'Finance Manager',
    ipAddress: '192.168.1.75',
    userAgent: 'Chrome/120.0.0.0',
    timestamp: '2024-01-10T09:00:00',
    status: 'SUCCESS',
    details: { batchId: 'PAY-2024-JAN', amount: 125000 },
  },
  {
    id: '4',
    action: 'LOGIN_FAILED',
    category: 'AUTH',
    description: 'Failed login attempt',
    user: 'unknown',
    ipAddress: '203.45.67.89',
    userAgent: 'curl/7.68.0',
    timestamp: '2024-01-10T08:30:00',
    status: 'FAILED',
    details: { reason: 'Invalid credentials', attempts: 3 },
  },
  {
    id: '5',
    action: 'SETTINGS_UPDATED',
    category: 'SYSTEM',
    description: 'System settings modified',
    user: 'Super Admin',
    ipAddress: '192.168.1.1',
    userAgent: 'Chrome/120.0.0.0',
    timestamp: '2024-01-09T16:00:00',
    status: 'SUCCESS',
    details: { settings: ['email_notifications', 'timezone'] },
  },
  {
    id: '6',
    action: 'DATA_EXPORT',
    category: 'DATA',
    description: 'Employee data exported',
    user: 'HR Manager',
    ipAddress: '192.168.1.50',
    userAgent: 'Chrome/120.0.0.0',
    timestamp: '2024-01-09T14:30:00',
    status: 'SUCCESS',
    details: { format: 'CSV', records: 156 },
  },
  {
    id: '7',
    action: 'ROLE_ASSIGNED',
    category: 'USER',
    description: 'Role assigned to user',
    user: 'Super Admin',
    ipAddress: '192.168.1.1',
    userAgent: 'Chrome/120.0.0.0',
    timestamp: '2024-01-09T11:00:00',
    status: 'SUCCESS',
    details: { userId: 'usr-123', role: 'HR Manager' },
  },
  {
    id: '8',
    action: 'DOCUMENT_DELETED',
    category: 'DOCUMENT',
    description: 'Document permanently deleted',
    user: 'HR Admin',
    ipAddress: '192.168.1.50',
    userAgent: 'Chrome/120.0.0.0',
    timestamp: '2024-01-08T15:45:00',
    status: 'WARNING',
    details: { documentId: 'DOC-2023-456', name: 'Old Policy.pdf' },
  },
];

const categoryIcons: Record<string, any> = {
  AUTH: Key,
  EMPLOYEE: Users,
  PAYROLL: IndianRupee,
  SYSTEM: Settings,
  DATA: Database,
  USER: User,
  DOCUMENT: FileText,
};

export default function AuditPage() {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [dateRange, setDateRange] = useState('7days');

  // Fetch audit logs
  const { data, isLoading } = useQuery({
    queryKey: ['audit-logs', categoryFilter, statusFilter, dateRange],
    queryFn: () => auditApi.getLogs({ limit: 100 }),
  });

  type AuditRow = (typeof sampleAuditLogs)[number];
  const serverLogs: any[] | undefined = data?.data?.data;
  const logs: AuditRow[] = serverLogs
    ? serverLogs.map((log) => ({
        id: log.id || log._id,
        action: log.action,
        category: String(log.entityType || 'SYSTEM').toUpperCase(),
        description: log.description || `${log.action} ${log.entityType || ''}`.trim(),
        user: log.user ? `${log.user.firstName ?? ''} ${log.user.lastName ?? ''}`.trim() || log.user.email : 'System',
        ipAddress: log.ipAddress || '',
        userAgent: log.userAgent || '',
        timestamp: log.createdAt,
        status: log.metadata?.status || 'SUCCESS',
        details: log.metadata || {},
      }))
    : [];

  const filteredLogs = logs.filter((log) => {
    const matchesCategory = categoryFilter === 'all' || log.category === categoryFilter;
    const matchesStatus = statusFilter === 'all' || log.status === statusFilter;
    const matchesSearch =
      log.action.toLowerCase().includes(search.toLowerCase()) ||
      log.description.toLowerCase().includes(search.toLowerCase()) ||
      log.user.toLowerCase().includes(search.toLowerCase());
    return matchesCategory && matchesStatus && matchesSearch;
  });

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'SUCCESS':
        return (
          <Badge variant="success" className="gap-1">
            <CheckCircle2 className="h-3 w-3" />
            Success
          </Badge>
        );
      case 'FAILED':
        return (
          <Badge variant="error" className="gap-1">
            <AlertTriangle className="h-3 w-3" />
            Failed
          </Badge>
        );
      case 'WARNING':
        return (
          <Badge variant="warning" className="gap-1">
            <Info className="h-3 w-3" />
            Warning
          </Badge>
        );
      default:
        return <Badge variant="secondary">{status}</Badge>;
    }
  };

  const getCategoryIcon = (category: string) => {
    const Icon = categoryIcons[category] || Shield;
    return <Icon className="h-4 w-4" />;
  };

  // Calculate stats
  const stats = {
    total: logs.length,
    success: logs.filter((l) => l.status === 'SUCCESS').length,
    failed: logs.filter((l) => l.status === 'FAILED').length,
    warning: logs.filter((l) => l.status === 'WARNING').length,
  };

  return (
    <div className="flex flex-col">
      <Header
        title="Audit Logs"
        subtitle="Monitor system activity and security events"
      />

      <div className="flex-1 space-y-6 p-6">
        {/* Stats Cards */}
        <div className="grid gap-4 md:grid-cols-4">
          <Card>
            <CardHeader className="pb-2">
              <CardDescription>Total Events</CardDescription>
              <CardTitle className="text-3xl">{stats.total}</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-xs text-muted-foreground">Last 7 days</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardDescription>Successful</CardDescription>
              <CardTitle className="text-3xl text-green-600">{stats.success}</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-xs text-green-600">
                {((stats.success / stats.total) * 100).toFixed(1)}% success rate
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardDescription>Failed</CardDescription>
              <CardTitle className="text-3xl text-red-600">{stats.failed}</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-xs text-red-600">Requires attention</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardDescription>Warnings</CardDescription>
              <CardTitle className="text-3xl text-yellow-600">{stats.warning}</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-xs text-yellow-600">Review recommended</p>
            </CardContent>
          </Card>
        </div>

        <Tabs defaultValue="all">
          <TabsList>
            <TabsTrigger value="all">All Events</TabsTrigger>
            <TabsTrigger value="security">Security</TabsTrigger>
            <TabsTrigger value="data">Data Changes</TabsTrigger>
            <TabsTrigger value="system">System</TabsTrigger>
          </TabsList>

          <TabsContent value="all" className="mt-6">
            <Card>
              <CardHeader className="border-b">
                <div className="flex items-center justify-between">
                  <div>
                    <CardTitle>Activity Log</CardTitle>
                    <CardDescription>
                      Complete audit trail of system activities
                    </CardDescription>
                  </div>
                  <Button variant="outline">
                    <Download className="h-4 w-4 mr-2" />
                    Export Logs
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="p-0">
                {/* Filters */}
                <div className="flex flex-wrap items-center gap-4 p-4 border-b">
                  <div className="relative flex-1 max-w-sm">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input
                      placeholder="Search logs..."
                      className="pl-9"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                    />
                  </div>
                  <Select value={categoryFilter} onValueChange={setCategoryFilter}>
                    <SelectTrigger className="w-[150px]">
                      <SelectValue placeholder="Category" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Categories</SelectItem>
                      <SelectItem value="AUTH">Authentication</SelectItem>
                      <SelectItem value="EMPLOYEE">Employee</SelectItem>
                      <SelectItem value="PAYROLL">Payroll</SelectItem>
                      <SelectItem value="SYSTEM">System</SelectItem>
                      <SelectItem value="DATA">Data</SelectItem>
                      <SelectItem value="USER">User</SelectItem>
                      <SelectItem value="DOCUMENT">Document</SelectItem>
                    </SelectContent>
                  </Select>
                  <Select value={statusFilter} onValueChange={setStatusFilter}>
                    <SelectTrigger className="w-[150px]">
                      <SelectValue placeholder="Status" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Status</SelectItem>
                      <SelectItem value="SUCCESS">Success</SelectItem>
                      <SelectItem value="FAILED">Failed</SelectItem>
                      <SelectItem value="WARNING">Warning</SelectItem>
                    </SelectContent>
                  </Select>
                  <Select value={dateRange} onValueChange={setDateRange}>
                    <SelectTrigger className="w-[150px]">
                      <SelectValue placeholder="Date Range" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="today">Today</SelectItem>
                      <SelectItem value="7days">Last 7 Days</SelectItem>
                      <SelectItem value="30days">Last 30 Days</SelectItem>
                      <SelectItem value="90days">Last 90 Days</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {/* Logs Table */}
                <table className="data-table">
                  <thead className="table-header">
                    <tr>
                      <th>Event</th>
                      <th>Category</th>
                      <th>User</th>
                      <th>IP Address</th>
                      <th>Status</th>
                      <th>Time</th>
                      <th className="w-[50px]">Details</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredLogs.map((log) => (
                      <tr key={log.id}>
                        <td>
                          <div>
                            <p className="font-medium">{log.action.replace(/_/g, ' ')}</p>
                            <p className="text-xs text-muted-foreground">{log.description}</p>
                          </div>
                        </td>
                        <td>
                          <div className="flex items-center gap-2">
                            {getCategoryIcon(log.category)}
                            <span>{log.category}</span>
                          </div>
                        </td>
                        <td>
                          <div className="flex items-center gap-2">
                            <div className="w-6 h-6 bg-primary/10 rounded-full flex items-center justify-center text-xs">
                              {log.user[0].toUpperCase()}
                            </div>
                            <span>{log.user}</span>
                          </div>
                        </td>
                        <td>
                          <code className="text-xs bg-muted px-2 py-1 rounded">
                            {log.ipAddress}
                          </code>
                        </td>
                        <td>{getStatusBadge(log.status)}</td>
                        <td>
                          <div className="flex items-center gap-1 text-muted-foreground">
                            <Clock className="h-3 w-3" />
                            <span className="text-sm">{formatRelativeTime(log.timestamp)}</span>
                          </div>
                        </td>
                        <td>
                          <Button variant="ghost" size="sm">
                            <Eye className="h-4 w-4" />
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="security" className="mt-6">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Shield className="h-5 w-5" />
                  Security Events
                </CardTitle>
                <CardDescription>
                  Authentication and authorization activities
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="space-y-4">
                  {logs
                    .filter((log) => log.category === 'AUTH')
                    .map((log) => (
                      <div
                        key={log.id}
                        className={`flex items-center justify-between p-4 rounded-lg ${
                          log.status === 'FAILED' ? 'bg-red-50 dark:bg-red-950' : 'bg-muted/50'
                        }`}
                      >
                        <div className="flex items-center gap-4">
                          <div className={`w-10 h-10 rounded-full flex items-center justify-center ${
                            log.status === 'FAILED' ? 'bg-red-100 dark:bg-red-900' : 'bg-green-100 dark:bg-green-900'
                          }`}>
                            <Key className={`h-5 w-5 ${
                              log.status === 'FAILED' ? 'text-red-600' : 'text-green-600'
                            }`} />
                          </div>
                          <div>
                            <p className="font-medium">{log.action.replace(/_/g, ' ')}</p>
                            <p className="text-sm text-muted-foreground">
                              {log.user} • {log.ipAddress}
                            </p>
                          </div>
                        </div>
                        <div className="text-right">
                          {getStatusBadge(log.status)}
                          <p className="text-xs text-muted-foreground mt-1">
                            {formatRelativeTime(log.timestamp)}
                          </p>
                        </div>
                      </div>
                    ))}
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="data" className="mt-6">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Database className="h-5 w-5" />
                  Data Changes
                </CardTitle>
                <CardDescription>
                  Record modifications and exports
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="space-y-4">
                  {logs
                    .filter((log) => ['EMPLOYEE', 'PAYROLL', 'DATA', 'DOCUMENT'].includes(log.category))
                    .map((log) => (
                      <div
                        key={log.id}
                        className="flex items-center justify-between p-4 bg-muted/50 rounded-lg"
                      >
                        <div className="flex items-center gap-4">
                          <div className="w-10 h-10 bg-primary/10 rounded-full flex items-center justify-center">
                            {getCategoryIcon(log.category)}
                          </div>
                          <div>
                            <p className="font-medium">{log.action.replace(/_/g, ' ')}</p>
                            <p className="text-sm text-muted-foreground">
                              By {log.user}
                            </p>
                          </div>
                        </div>
                        <div className="text-right">
                          {getStatusBadge(log.status)}
                          <p className="text-xs text-muted-foreground mt-1">
                            {formatRelativeTime(log.timestamp)}
                          </p>
                        </div>
                      </div>
                    ))}
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="system" className="mt-6">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Settings className="h-5 w-5" />
                  System Events
                </CardTitle>
                <CardDescription>
                  System configuration and settings changes
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="space-y-4">
                  {logs
                    .filter((log) => ['SYSTEM', 'USER'].includes(log.category))
                    .map((log) => (
                      <div
                        key={log.id}
                        className="flex items-center justify-between p-4 bg-muted/50 rounded-lg"
                      >
                        <div className="flex items-center gap-4">
                          <div className="w-10 h-10 bg-primary/10 rounded-full flex items-center justify-center">
                            {getCategoryIcon(log.category)}
                          </div>
                          <div>
                            <p className="font-medium">{log.action.replace(/_/g, ' ')}</p>
                            <p className="text-sm text-muted-foreground">
                              By {log.user}
                            </p>
                          </div>
                        </div>
                        <div className="text-right">
                          {getStatusBadge(log.status)}
                          <p className="text-xs text-muted-foreground mt-1">
                            {formatRelativeTime(log.timestamp)}
                          </p>
                        </div>
                      </div>
                    ))}
                </div>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}
