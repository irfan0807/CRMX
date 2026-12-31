'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ShieldCheck, Search, Download, Loader2, ShieldAlert, KeyRound, Globe, Activity } from 'lucide-react';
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
import { auditApi } from '@/lib/api';
import { downloadFile, formatDateTime } from '@/lib/utils';
import { useAuthStore } from '@/store/auth.store';

type Log = {
  id: string;
  action: string;
  entityType: string;
  entityId?: string;
  description?: string;
  ipAddress?: string;
  createdAt: string;
  user?: { firstName: string; lastName: string; email?: string } | null;
};
type Summary = {
  total: number;
  byAction: { action: string; _count: number }[];
  byEntityType: { entityType: string; _count: number }[];
  topUsers: { user?: { firstName: string; lastName: string; email: string }; count: number }[];
};
type Security = {
  recentSecurityLogs: Log[];
  summary: { failedLogins: number; passwordChanges: number; uniqueIPs: number };
};

const ACTIONS = ['CREATE', 'UPDATE', 'DELETE', 'LOGIN', 'LOGIN_FAILED', 'LOGOUT', 'PASSWORD_CHANGE', 'PASSWORD_RESET', 'IMPORT', 'EXPORT', 'APPROVE', 'REJECT'];
const words = (v: string) => (v ? v.charAt(0) + v.slice(1).toLowerCase().replace(/_/g, ' ') : '');

function actionBadge(action: string) {
  const variant =
    action === 'DELETE' || action === 'LOGIN_FAILED' || action === 'REJECT'
      ? 'error'
      : action === 'CREATE' || action === 'APPROVE' || action === 'LOGIN'
        ? 'success'
        : action.startsWith('PASSWORD')
          ? 'warning'
          : 'info';
  return <Badge variant={variant as any}>{words(action)}</Badge>;
}

function LogTable({ logs }: { logs: Log[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[720px] text-sm">
        <thead>
          <tr className="border-b text-left text-muted-foreground">
            <th className="py-2 pr-3 font-medium">When</th>
            <th className="py-2 pr-3 font-medium">Who</th>
            <th className="py-2 pr-3 font-medium">What</th>
            <th className="py-2 pr-3 font-medium">On</th>
            <th className="py-2 pr-3 font-medium">Details</th>
            <th className="py-2 font-medium">From</th>
          </tr>
        </thead>
        <tbody>
          {logs.map((l) => (
            <tr key={l.id} className="border-b align-top last:border-0">
              <td className="whitespace-nowrap py-2 pr-3">{formatDateTime(l.createdAt)}</td>
              <td className="py-2 pr-3">{l.user ? `${l.user.firstName} ${l.user.lastName}` : 'System'}</td>
              <td className="py-2 pr-3">{actionBadge(l.action)}</td>
              <td className="py-2 pr-3">{words(l.entityType)}</td>
              <td className="max-w-xs py-2 pr-3 text-muted-foreground">{l.description || '–'}</td>
              <td className="py-2 text-xs text-muted-foreground">{l.ipAddress || '–'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function AuditPage() {
  const { hasPermission } = useAuthStore();
  const canRead = hasPermission('audit:read');

  const [search, setSearch] = useState('');
  const [action, setAction] = useState('ALL');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const [exporting, setExporting] = useState(false);

  const range = {
    startDate: from ? new Date(`${from}T00:00:00`).toISOString() : undefined,
    endDate: to ? new Date(`${to}T23:59:59`).toISOString() : undefined,
  };

  const logsQ = useQuery({
    queryKey: ['audit', 'logs', search, action, from, to, page],
    queryFn: () =>
      auditApi
        .getLogs({ page, limit: 50, search: search || undefined, action: action === 'ALL' ? undefined : action, ...range })
        .then((r) => r.data),
    enabled: canRead,
  });
  const summaryQ = useQuery({
    queryKey: ['audit', 'summary'],
    queryFn: () => auditApi.getSummary(30).then((r) => r.data as Summary),
    enabled: canRead,
  });
  const securityQ = useQuery({
    queryKey: ['audit', 'security'],
    queryFn: () => auditApi.getSecurityReport({ days: 7 }).then((r) => r.data as Security),
    enabled: canRead,
  });

  const exportCsv = async () => {
    setExporting(true);
    try {
      const res = await auditApi.exportLogs({ format: 'csv', ...range });
      downloadFile(res.data, `audit-log-${new Date().toISOString().slice(0, 10)}.csv`);
    } catch {
      toast.error('The export could not be made');
    } finally {
      setExporting(false);
    }
  };

  if (!canRead) {
    return (
      <div className="flex flex-col">
        <Header title="Audit log" subtitle="Who did what, and when" />
        <div className="p-4 md:p-6">
          <Card>
            <CardContent className="py-12 text-center text-muted-foreground">Only administrators can see the audit log.</CardContent>
          </Card>
        </div>
      </div>
    );
  }

  const logs: Log[] = logsQ.data?.data || [];
  const meta = logsQ.data?.meta;
  const summary = summaryQ.data;
  const security = securityQ.data;

  const tiles = [
    { label: 'Actions in 30 days', value: summary?.total, icon: Activity },
    { label: 'Failed sign-ins, 7 days', value: security?.summary.failedLogins, icon: ShieldAlert },
    { label: 'Password changes, 7 days', value: security?.summary.passwordChanges, icon: KeyRound },
    { label: 'Sign-in addresses, 7 days', value: security?.summary.uniqueIPs, icon: Globe },
  ];

  return (
    <div className="flex flex-col">
      <Header title="Audit log" subtitle="Who did what, and when" />

      <div className="space-y-6 p-4 md:p-6">
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          {tiles.map((t) => (
            <Card key={t.label}>
              <CardHeader className="pb-2">
                <CardDescription className="flex items-center gap-2"><t.icon className="h-4 w-4" /> {t.label}</CardDescription>
                <CardTitle className="text-3xl">{t.value ?? '–'}</CardTitle>
              </CardHeader>
            </Card>
          ))}
        </div>

        <Tabs defaultValue="all">
          <TabsList>
            <TabsTrigger value="all">All activity</TabsTrigger>
            <TabsTrigger value="security">Sign-ins and passwords</TabsTrigger>
            <TabsTrigger value="people">Most active</TabsTrigger>
          </TabsList>

          <TabsContent value="all" className="mt-4">
            <Card>
              <CardHeader className="space-y-3">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
                  <div className="relative lg:col-span-2">
                    <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      className="pl-9"
                      placeholder="Search details or record type"
                      value={search}
                      onChange={(e) => {
                        setSearch(e.target.value);
                        setPage(1);
                      }}
                    />
                  </div>
                  <Select
                    value={action}
                    onValueChange={(v) => {
                      setAction(v);
                      setPage(1);
                    }}
                  >
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ALL">Every action</SelectItem>
                      {ACTIONS.map((a) => <SelectItem key={a} value={a}>{words(a)}</SelectItem>)}
                    </SelectContent>
                  </Select>
                  <div className="flex items-center gap-2">
                    <Label htmlFor="from" className="shrink-0 text-xs text-muted-foreground">From</Label>
                    <Input id="from" type="date" value={from} onChange={(e) => { setFrom(e.target.value); setPage(1); }} />
                  </div>
                  <div className="flex items-center gap-2">
                    <Label htmlFor="to" className="shrink-0 text-xs text-muted-foreground">To</Label>
                    <Input id="to" type="date" value={to} onChange={(e) => { setTo(e.target.value); setPage(1); }} />
                  </div>
                </div>
                <div className="flex justify-end">
                  <Button variant="outline" onClick={exportCsv} disabled={exporting}>
                    {exporting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Download className="mr-2 h-4 w-4" />}
                    Export CSV
                  </Button>
                </div>
              </CardHeader>
              <CardContent>
                {logsQ.isLoading ? (
                  <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
                ) : logs.length === 0 ? (
                  <div className="flex flex-col items-center gap-2 py-10 text-center text-muted-foreground">
                    <ShieldCheck className="h-8 w-8" />
                    <p>Nothing recorded for these filters.</p>
                  </div>
                ) : (
                  <LogTable logs={logs} />
                )}
                {meta && meta.totalPages > 1 && (
                  <div className="mt-4 flex items-center justify-between text-sm text-muted-foreground">
                    <span>Page {meta.page} of {meta.totalPages} · {meta.total} entries</span>
                    <div className="flex gap-2">
                      <Button size="sm" variant="outline" disabled={!meta.hasPrev} onClick={() => setPage((p) => p - 1)}>Previous</Button>
                      <Button size="sm" variant="outline" disabled={!meta.hasNext} onClick={() => setPage((p) => p + 1)}>Next</Button>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="security" className="mt-4">
            <Card>
              <CardHeader>
                <CardTitle>Sign-ins and password changes</CardTitle>
                <CardDescription>The last 7 days, newest first</CardDescription>
              </CardHeader>
              <CardContent>
                {securityQ.isLoading ? (
                  <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
                ) : (security?.recentSecurityLogs || []).length === 0 ? (
                  <p className="py-10 text-center text-muted-foreground">No sign-in activity in the last 7 days.</p>
                ) : (
                  <LogTable logs={security!.recentSecurityLogs} />
                )}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="people" className="mt-4">
            <div className="grid gap-4 md:grid-cols-2">
              <Card>
                <CardHeader>
                  <CardTitle>Most active people</CardTitle>
                  <CardDescription>Last 30 days</CardDescription>
                </CardHeader>
                <CardContent className="divide-y">
                  {(summary?.topUsers || []).length === 0 ? (
                    <p className="py-6 text-center text-muted-foreground">No activity yet.</p>
                  ) : (
                    summary!.topUsers.map((u, i) => (
                      <div key={i} className="flex items-center justify-between py-2 text-sm">
                        <span>{u.user ? `${u.user.firstName} ${u.user.lastName}` : 'Removed user'}</span>
                        <span className="text-muted-foreground">{u.count}</span>
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>
              <Card>
                <CardHeader>
                  <CardTitle>What changed most</CardTitle>
                  <CardDescription>Last 30 days</CardDescription>
                </CardHeader>
                <CardContent className="divide-y">
                  {(summary?.byEntityType || []).length === 0 ? (
                    <p className="py-6 text-center text-muted-foreground">No activity yet.</p>
                  ) : (
                    summary!.byEntityType.map((e) => (
                      <div key={e.entityType} className="flex items-center justify-between py-2 text-sm">
                        <span>{words(e.entityType)}</span>
                        <span className="text-muted-foreground">{e._count}</span>
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>
            </div>
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}
