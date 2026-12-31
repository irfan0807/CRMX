'use client';

import { useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Calendar, CheckCircle2, XCircle, AlertCircle, Download, ChevronLeft, ChevronRight } from 'lucide-react';
import { toast } from 'sonner';
import { Header } from '@/components/layout/header';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { leavesApi } from '@/lib/api';
import { companyToday, formatDay } from '@/lib/company-time';
import { downloadCsv, fetchAll } from '@/lib/csv';
import { apiError } from '@/lib/errors';
import { getInitials } from '@/lib/utils';
import { useAuthStore } from '@/store/auth.store';

interface LeaveRequest {
  id: string;
  employee?: { id: string; firstName: string; lastName: string; avatar?: string; employeeNumber?: string };
  leaveType?: { id: string; name: string; code: string };
  // /leaves/my and the calendar fill these in under the id fields.
  employeeId?: string | { _id?: string; id?: string; firstName: string; lastName: string };
  leaveTypeId?: string | { name: string };
  startDate: string;
  endDate: string;
  totalDays: number;
  reason?: string;
  status: string;
}
interface LeaveBalance {
  name: string;
  total: number;
  used: number;
  pending: number;
  available: number;
}

const PER_PAGE = 20;
// Some endpoints return a plain array, others a paginated { data } object.
const asList = (body: any) => (Array.isArray(body) ? body : body?.data || []);
const typeName = (r: LeaveRequest) => r.leaveType?.name || (typeof r.leaveTypeId === 'object' && r.leaveTypeId?.name) || 'Leave';
const who = (r: LeaveRequest) => r.employee || (typeof r.employeeId === 'object' ? r.employeeId : undefined);
const whoName = (r: LeaveRequest) => { const p = who(r); return p ? `${p.firstName} ${p.lastName}` : 'Former employee'; };

function StatusBadge({ status }: { status: string }) {
  switch (status) {
    case 'APPROVED':
      return <Badge variant="success" className="gap-1"><CheckCircle2 className="h-3 w-3" /> Approved</Badge>;
    case 'PENDING':
      return <Badge variant="warning" className="gap-1"><AlertCircle className="h-3 w-3" /> Pending</Badge>;
    case 'REJECTED':
      return <Badge variant="error" className="gap-1"><XCircle className="h-3 w-3" /> Rejected</Badge>;
    case 'CANCELLED':
      return <Badge variant="secondary">Cancelled</Badge>;
    default:
      return <Badge variant="secondary">{status}</Badge>;
  }
}

const dates = (r: LeaveRequest) =>
  r.startDate.slice(0, 10) === r.endDate.slice(0, 10) ? formatDay(r.startDate) : `${formatDay(r.startDate)} - ${formatDay(r.endDate)}`;

function Balances() {
  const year = Number(companyToday().slice(0, 4));
  const { data, isLoading, isError } = useQuery({
    queryKey: ['leave-balances'],
    queryFn: () => leavesApi.getBalances().then((r) => asList(r.data)),
  });
  if (isLoading) return <p className="text-sm text-muted-foreground">Loading your leave balance...</p>;
  if (isError) return <p className="text-sm text-destructive">Your leave balance could not be loaded.</p>;
  const balances: LeaveBalance[] = (data || []).map((b: any) => {
    const total = (b.allocated ?? 0) + (b.carryForward ?? 0);
    const used = b.used ?? 0;
    const pending = b.pending ?? 0;
    return { name: b.leaveTypeId?.name ?? 'Leave', total, used, pending, available: total - used - pending };
  });
  if (balances.length === 0) {
    return <p className="text-sm text-muted-foreground">No leave types are set up for you yet. HR adds them for the company.</p>;
  }
  return (
    <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
      {balances.map((b) => (
        <Card key={b.name}>
          <CardHeader className="pb-2"><CardTitle className="text-sm font-medium">{b.name}</CardTitle></CardHeader>
          <CardContent>
            <div className="flex items-end justify-between">
              <div>
                <p className="text-2xl font-bold">{b.available}</p>
                <p className="text-xs text-muted-foreground">days available in {year}</p>
              </div>
              <div className="text-right text-xs text-muted-foreground">
                <p>Used: {b.used}</p>
                {b.pending > 0 && <p>Waiting: {b.pending}</p>}
                <p>Total: {b.total}</p>
              </div>
            </div>
            <div className="mt-3 h-2 overflow-hidden rounded-full bg-muted">
              <div className="h-full rounded-full bg-primary" style={{ width: `${b.total > 0 ? Math.min(100, (b.used / b.total) * 100) : 0}%` }} />
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

function LeaveCalendar() {
  const [month, setMonth] = useState(companyToday().slice(0, 7));
  const [y, m] = month.split('-').map(Number);
  const dayCount = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const lead = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7; // blank cells before the 1st, weeks start on Monday
  const day = (d: number) => `${month}-${String(d).padStart(2, '0')}`;
  const { data, isLoading, isError } = useQuery({
    queryKey: ['leave-calendar', month],
    queryFn: () => leavesApi.getCalendar({ startDate: day(1), endDate: day(dayCount) }).then((r) => asList(r.data) as LeaveRequest[]),
  });
  const move = (by: number) => setMonth(new Date(Date.UTC(y, m - 1 + by, 1)).toISOString().slice(0, 7));
  const on = (d: number) => (data || []).filter((r) => r.startDate.slice(0, 10) <= day(d) && r.endDate.slice(0, 10) >= day(d));
  const today = companyToday();

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle>Leave Calendar</CardTitle>
            <CardDescription>Who is away. A dashed name is still waiting for approval.</CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="icon-sm" aria-label="Previous month" onClick={() => move(-1)}><ChevronLeft className="h-4 w-4" /></Button>
            <span className="min-w-[9rem] text-center font-medium" aria-live="polite">{formatDay(day(1), { month: 'long', year: 'numeric' })}</span>
            <Button variant="outline" size="icon-sm" aria-label="Next month" onClick={() => move(1)}><ChevronRight className="h-4 w-4" /></Button>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        {isError && <p className="mb-3 text-sm text-destructive">The calendar could not be loaded.</p>}
        {!isLoading && !isError && (data || []).length === 0 && <p className="mb-3 text-sm text-muted-foreground">Nobody is away this month.</p>}
        <div className="overflow-x-auto">
          <div className="grid min-w-[640px] grid-cols-7 gap-px overflow-hidden rounded-lg border bg-border">
            {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => <div key={d} className="bg-muted p-2 text-center text-xs font-medium">{d}</div>)}
            {Array.from({ length: lead }, (_, i) => <div key={`b${i}`} className="min-h-[84px] bg-background" />)}
            {Array.from({ length: dayCount }, (_, i) => i + 1).map((d) => {
              const away = on(d);
              return (
                <div key={d} className="min-h-[84px] space-y-1 bg-background p-1.5">
                  <span className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs ${day(d) === today ? 'bg-primary text-primary-foreground' : 'text-muted-foreground'}`}>{d}</span>
                  {away.slice(0, 3).map((r, i) => (
                    <p
                      key={i}
                      title={`${whoName(r)}, ${dates(r)}${typeof r.leaveTypeId === 'object' && r.leaveTypeId ? `, ${r.leaveTypeId.name}` : ''}${r.status === 'PENDING' ? ' (waiting for approval)' : ''}`}
                      className={`truncate rounded px-1.5 py-0.5 text-xs ${r.status === 'PENDING' ? 'border border-dashed' : 'bg-primary/10'}`}
                    >
                      {whoName(r)}
                    </p>
                  ))}
                  {away.length > 3 && <p className="text-xs text-muted-foreground" title={away.slice(3).map(whoName).join(', ')}>{away.length - 3} more</p>}
                </div>
              );
            })}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

function MyHistory() {
  const queryClient = useQueryClient();
  const [cancelling, setCancelling] = useState<LeaveRequest | null>(null);
  const { data, isLoading, isError } = useQuery({
    queryKey: ['my-leaves'],
    queryFn: () => leavesApi.getMyRequests({ limit: 100 }).then((r) => asList(r.data) as LeaveRequest[]),
  });
  const cancel = useMutation({
    mutationFn: (id: string) => leavesApi.cancelRequest(id),
    onSuccess: () => {
      toast.success('Leave cancelled');
      setCancelling(null);
      for (const key of ['my-leaves', 'leave-requests', 'leave-balances', 'leave-calendar']) queryClient.invalidateQueries({ queryKey: [key] });
    },
    onError: (e) => toast.error(apiError(e, 'The leave could not be cancelled')),
  });
  const today = companyToday();
  const rows = data || [];
  return (
    <Card>
      <CardHeader>
        <CardTitle>My Leave History</CardTitle>
        <CardDescription>Everything you have asked for, newest first</CardDescription>
      </CardHeader>
      <CardContent className="p-0">
        {isLoading || rows.length === 0 ? (
          <p className="py-8 text-center text-muted-foreground">{isLoading ? 'Loading...' : isError ? 'Your leave could not be loaded.' : 'You have not asked for any leave yet.'}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead className="table-header"><tr><th>Leave Type</th><th>Dates</th><th>Days</th><th>Reason</th><th>Status</th><th /></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td><Badge variant="outline">{typeName(r)}</Badge></td>
                    <td className="whitespace-nowrap">{dates(r)}</td>
                    <td>{r.totalDays}</td>
                    <td className="max-w-[240px] truncate">{r.reason || '-'}</td>
                    <td><StatusBadge status={r.status} /></td>
                    <td className="text-right">
                      {(r.status === 'PENDING' || (r.status === 'APPROVED' && r.startDate.slice(0, 10) > today)) && (
                        <Button variant="ghost" size="sm" onClick={() => setCancelling(r)}>Cancel leave</Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
      <ConfirmDialog
        open={!!cancelling}
        title="Cancel this leave?"
        description={cancelling ? `${typeName(cancelling)}, ${dates(cancelling)}. The days go back to your balance.` : ''}
        confirmLabel="Cancel leave"
        pending={cancel.isPending}
        onConfirm={() => cancelling && cancel.mutate(cancelling.id)}
        onClose={() => setCancelling(null)}
      />
    </Card>
  );
}

function RejectDialog({ request, pending, onReject, onClose }: { request: LeaveRequest | null; pending: boolean; onReject: (comment: string) => void; onClose: () => void }) {
  const [comment, setComment] = useState('');
  const close = () => { setComment(''); onClose(); };
  return (
    <Dialog open={!!request} onOpenChange={(open) => !open && close()}>
      <DialogContent>
        <form onSubmit={(e) => { e.preventDefault(); if (comment.trim()) onReject(comment.trim()); }}>
          <DialogHeader>
            <DialogTitle>Reject this leave request?</DialogTitle>
            <DialogDescription>{request && `${whoName(request)}, ${dates(request)}. They will see your reason.`}</DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-4">
            <Label htmlFor="reject-comment">Reason</Label>
            <Textarea id="reject-comment" required maxLength={500} value={comment} onChange={(e) => setComment(e.target.value)} />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={close}>Back</Button>
            <Button type="submit" variant="destructive" disabled={pending || !comment.trim()}>{pending ? 'Rejecting...' : 'Reject request'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export default function LeavesPage() {
  const queryClient = useQueryClient();
  const { user, hasPermission } = useAuthStore();
  const canApprove = hasPermission('leaves:approve');
  const myId = user?.employee?.id;
  const [activeTab, setActiveTab] = useState(canApprove || !myId ? 'requests' : 'history');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [page, setPage] = useState(1);
  const [isApplyModalOpen, setIsApplyModalOpen] = useState(false);
  const [rejecting, setRejecting] = useState<LeaveRequest | null>(null);
  const [exporting, setExporting] = useState(false);
  const emptyLeaveForm = { leaveTypeId: '', startDate: '', endDate: '', reason: '' };
  const [leaveForm, setLeaveForm] = useState(emptyLeaveForm);
  const status = statusFilter !== 'all' ? statusFilter : undefined;

  const { data: requestsData, isLoading, isError } = useQuery({
    queryKey: ['leave-requests', statusFilter, page],
    queryFn: () => leavesApi.getRequests({ status, page, limit: PER_PAGE }).then((r) => r.data),
  });
  const { data: leaveTypesData } = useQuery({ queryKey: ['leave-types'], queryFn: () => leavesApi.getTypes(), enabled: !!myId });
  const requests: LeaveRequest[] = asList(requestsData);
  const totalPages = requestsData?.meta?.totalPages || 1;
  const leaveTypes = asList(leaveTypesData?.data);
  const refresh = () => {
    for (const key of ['leave-requests', 'leave-balances', 'my-leaves', 'leave-calendar']) queryClient.invalidateQueries({ queryKey: [key] });
  };

  const applyMutation = useMutation({
    mutationFn: (data: typeof emptyLeaveForm) => leavesApi.createRequest(data),
    onSuccess: () => {
      toast.success('Leave request submitted');
      refresh();
      setIsApplyModalOpen(false);
      setLeaveForm(emptyLeaveForm);
    },
    onError: (error) => toast.error(apiError(error, 'Failed to submit leave request')),
  });
  const handleApply = (e: React.FormEvent) => {
    e.preventDefault();
    if (!leaveForm.leaveTypeId) {
      toast.error('Please select a leave type');
      return;
    }
    applyMutation.mutate(leaveForm);
  };
  const approveMutation = useMutation({
    mutationFn: (id: string) => leavesApi.approveRequest(id),
    onSuccess: () => { toast.success('Leave request approved'); refresh(); },
    onError: (error) => toast.error(apiError(error, 'Failed to approve leave request')),
  });
  const rejectMutation = useMutation({
    mutationFn: ({ id, comment }: { id: string; comment: string }) => leavesApi.rejectRequest(id, { comment }),
    onSuccess: () => { toast.success('Leave request rejected'); setRejecting(null); refresh(); },
    onError: (error) => toast.error(apiError(error, 'Failed to reject leave request')),
  });

  const exportCsv = async () => {
    setExporting(true);
    try {
      const mine = !canApprove && !!myId;
      const rows = await fetchAll<LeaveRequest>((p) => (mine ? leavesApi.getMyRequests : leavesApi.getRequests)({ status, page: p, limit: 100 }));
      if (rows.length === 0) return void toast.info('There is no leave to export');
      downloadCsv(`leave-${companyToday()}.csv`, ['Employee', 'Leave type', 'From', 'To', 'Days', 'Reason', 'Status'],
        rows.map((r) => [mine ? `${user?.firstName} ${user?.lastName}` : whoName(r), typeName(r), r.startDate.slice(0, 10), r.endDate.slice(0, 10), r.totalDays, r.reason, r.status]));
      toast.success(`Exported ${rows.length} ${rows.length === 1 ? 'request' : 'requests'}`);
    } catch (e) {
      toast.error(apiError(e, 'The leave could not be exported'));
    } finally {
      setExporting(false);
    }
  };

  const columns = useMemo(() => ['Employee', 'Leave Type', 'Duration', 'Days', 'Reason', 'Status', ...(canApprove ? ['Actions'] : [])], [canApprove]);

  return (
    <div className="flex flex-col">
      <Header
        title="Leave Management"
        subtitle={canApprove ? 'Manage leave requests and balances' : 'Your leave requests and balance'}
        actions={
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={exportCsv} disabled={exporting}>
              <Download className="h-4 w-4 mr-2" />
              {exporting ? 'Exporting...' : 'Export'}
            </Button>
            {myId && (
              <Dialog open={isApplyModalOpen} onOpenChange={setIsApplyModalOpen}>
                <DialogTrigger asChild>
                  <Button size="sm">
                    <Plus className="h-4 w-4 mr-2" />
                    Apply Leave
                  </Button>
                </DialogTrigger>
                <DialogContent>
                  <form onSubmit={handleApply}>
                    <DialogHeader>
                      <DialogTitle>Apply for Leave</DialogTitle>
                      <DialogDescription>Submit a new leave request for approval.</DialogDescription>
                    </DialogHeader>
                    <div className="grid gap-4 py-4">
                      <div className="space-y-2">
                        <Label htmlFor="leaveType">Leave Type</Label>
                        <Select value={leaveForm.leaveTypeId} onValueChange={(value) => setLeaveForm({ ...leaveForm, leaveTypeId: value })}>
                          <SelectTrigger id="leaveType"><SelectValue placeholder="Select leave type" /></SelectTrigger>
                          <SelectContent>
                            {leaveTypes.map((type: { id: string; name: string }) => <SelectItem key={type.id} value={type.id}>{type.name}</SelectItem>)}
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="grid grid-cols-2 gap-4">
                        <div className="space-y-2">
                          <Label htmlFor="startDate">Start Date</Label>
                          <Input id="startDate" type="date" required value={leaveForm.startDate} onChange={(e) => setLeaveForm({ ...leaveForm, startDate: e.target.value })} />
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="endDate">End Date</Label>
                          <Input id="endDate" type="date" required min={leaveForm.startDate} value={leaveForm.endDate} onChange={(e) => setLeaveForm({ ...leaveForm, endDate: e.target.value })} />
                        </div>
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="reason">Reason</Label>
                        <Textarea id="reason" placeholder="Enter reason for leave..." value={leaveForm.reason} onChange={(e) => setLeaveForm({ ...leaveForm, reason: e.target.value })} />
                      </div>
                    </div>
                    <DialogFooter>
                      <Button type="button" variant="outline" onClick={() => setIsApplyModalOpen(false)}>Cancel</Button>
                      <Button type="submit" disabled={applyMutation.isPending}>{applyMutation.isPending ? 'Submitting...' : 'Submit Request'}</Button>
                    </DialogFooter>
                  </form>
                </DialogContent>
              </Dialog>
            )}
          </div>
        }
      />

      <div className="flex-1 space-y-6 p-4 md:p-6">
        {myId && <Balances />}

        <Tabs value={activeTab} onValueChange={setActiveTab}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <TabsList>
              {(canApprove || !myId) && <TabsTrigger value="requests">Leave Requests</TabsTrigger>}
              <TabsTrigger value="calendar">Calendar</TabsTrigger>
              {myId && <TabsTrigger value="history">My History</TabsTrigger>}
            </TabsList>
            {activeTab === 'requests' && (
              <Select value={statusFilter} onValueChange={(v) => { setStatusFilter(v); setPage(1); }}>
                <SelectTrigger className="w-[150px]" aria-label="Filter by status"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Status</SelectItem>
                  <SelectItem value="PENDING">Pending</SelectItem>
                  <SelectItem value="APPROVED">Approved</SelectItem>
                  <SelectItem value="REJECTED">Rejected</SelectItem>
                  <SelectItem value="CANCELLED">Cancelled</SelectItem>
                </SelectContent>
              </Select>
            )}
          </div>

          <TabsContent value="requests" className="mt-4">
            <Card>
              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <table className="data-table">
                    <thead className="table-header"><tr>{columns.map((c) => <th key={c}>{c}</th>)}</tr></thead>
                    <tbody>
                      {isLoading || requests.length === 0 ? (
                        <tr>
                          <td colSpan={columns.length} className="py-8 text-center text-muted-foreground">
                            {isLoading ? 'Loading...' : isError ? 'The leave requests could not be loaded.' : 'No leave requests found.'}
                          </td>
                        </tr>
                      ) : (
                        requests.map((request) => (
                          <tr key={request.id}>
                            <td>
                              <div className="flex items-center gap-3">
                                <Avatar className="h-8 w-8">
                                  <AvatarImage src={request.employee?.avatar} />
                                  <AvatarFallback>{getInitials(whoName(request))}</AvatarFallback>
                                </Avatar>
                                <span>{whoName(request)}</span>
                              </div>
                            </td>
                            <td><Badge variant="outline">{typeName(request)}</Badge></td>
                            <td>
                              <div className="flex items-center gap-1 whitespace-nowrap">
                                <Calendar className="h-4 w-4 text-muted-foreground" />
                                {dates(request)}
                              </div>
                            </td>
                            <td>{request.totalDays}</td>
                            <td className="max-w-[200px] truncate" title={request.reason}>{request.reason || '-'}</td>
                            <td><StatusBadge status={request.status} /></td>
                            {canApprove && (
                              <td>
                                {request.status === 'PENDING' && (request.employee?.id === myId ? (
                                  <span className="text-xs text-muted-foreground">Someone else approves yours</span>
                                ) : (
                                  <div className="flex items-center gap-2">
                                    <Button
                                      variant="ghost"
                                      size="icon-sm"
                                      aria-label="Approve"
                                      title="Approve"
                                      disabled={approveMutation.isPending}
                                      onClick={() => approveMutation.mutate(request.id)}
                                      className="text-green-600 hover:text-green-700 hover:bg-green-100"
                                    >
                                      <CheckCircle2 className="h-4 w-4" />
                                    </Button>
                                    <Button
                                      variant="ghost"
                                      size="icon-sm"
                                      aria-label="Reject"
                                      title="Reject"
                                      onClick={() => setRejecting(request)}
                                      className="text-red-600 hover:text-red-700 hover:bg-red-100"
                                    >
                                      <XCircle className="h-4 w-4" />
                                    </Button>
                                  </div>
                                ))}
                              </td>
                            )}
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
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
          </TabsContent>

          <TabsContent value="calendar" className="mt-4"><LeaveCalendar /></TabsContent>
          {myId && <TabsContent value="history" className="mt-4"><MyHistory /></TabsContent>}
        </Tabs>
      </div>

      <RejectDialog
        request={rejecting}
        pending={rejectMutation.isPending}
        onReject={(comment) => rejecting && rejectMutation.mutate({ id: rejecting.id, comment })}
        onClose={() => setRejecting(null)}
      />
    </div>
  );
}
