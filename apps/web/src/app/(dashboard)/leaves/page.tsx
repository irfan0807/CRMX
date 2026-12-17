'use client';

import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Plus,
  Calendar,
  Clock,
  CheckCircle2,
  XCircle,
  AlertCircle,
  Filter,
  Download,
} from 'lucide-react';
import { toast } from 'sonner';
import { Header } from '@/components/layout/header';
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { leavesApi } from '@/lib/api';
import { formatDate, getInitials } from '@/lib/utils';
import { useAuthStore } from '@/store/auth.store';

interface LeaveRequest {
  id: string;
  employee: {
    id: string;
    firstName: string;
    lastName: string;
    avatar?: string;
  };
  leaveType: {
    id: string;
    name: string;
    code: string;
  };
  startDate: string;
  endDate: string;
  totalDays: number;
  reason: string;
  status: string;
  createdAt: string;
}

interface LeaveBalance {
  leaveType: { name: string; code: string };
  total: number;
  used: number;
  pending: number;
  available: number;
}

export default function LeavesPage() {
  const queryClient = useQueryClient();
  const { hasPermission } = useAuthStore();
  const [activeTab, setActiveTab] = useState('requests');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [isApplyModalOpen, setIsApplyModalOpen] = useState(false);
  const emptyLeaveForm = { leaveTypeId: '', startDate: '', endDate: '', reason: '' };
  const [leaveForm, setLeaveForm] = useState(emptyLeaveForm);

  const canApprove = hasPermission('leaves:approve');

  // Fetch leave requests
  const { data: requestsData, isLoading } = useQuery({
    queryKey: ['leave-requests', statusFilter],
    queryFn: () =>
      leavesApi.getRequests({
        status: statusFilter !== 'all' ? statusFilter : undefined,
      }),
  });

  // Fetch my leave balances
  const { data: balancesData } = useQuery({
    queryKey: ['leave-balances'],
    queryFn: () => leavesApi.getBalances(),
  });

  // Fetch leave types
  const { data: leaveTypesData } = useQuery({
    queryKey: ['leave-types'],
    queryFn: () => leavesApi.getTypes(),
  });

  // Some endpoints return a plain array, others a paginated { data } object.
  const asList = (body: any) => (Array.isArray(body) ? body : body?.data || []);
  const requests: LeaveRequest[] = asList(requestsData?.data);
  const balances: LeaveBalance[] = asList(balancesData?.data).map((b: any) => {
    const total = (b.allocated ?? 0) + (b.carryForward ?? 0);
    return {
      leaveType: { name: b.leaveTypeId?.name ?? 'Leave', code: b.leaveTypeId?.code ?? b.id },
      total,
      used: b.used ?? 0,
      pending: b.pending ?? 0,
      available: total - (b.used ?? 0) - (b.pending ?? 0),
    };
  });
  const leaveTypes = asList(leaveTypesData?.data);

  // Apply for leave
  const applyMutation = useMutation({
    mutationFn: (data: typeof emptyLeaveForm) => leavesApi.createRequest(data),
    onSuccess: () => {
      toast.success('Leave request submitted');
      queryClient.invalidateQueries({ queryKey: ['leave-requests'] });
      queryClient.invalidateQueries({ queryKey: ['leave-balances'] });
      setIsApplyModalOpen(false);
      setLeaveForm(emptyLeaveForm);
    },
    onError: (error: any) => {
      const data = error?.response?.data;
      toast.error(data?.error || data?.message || 'Failed to submit leave request');
    },
  });

  const handleApply = (e: React.FormEvent) => {
    e.preventDefault();
    if (!leaveForm.leaveTypeId) {
      toast.error('Please select a leave type');
      return;
    }
    applyMutation.mutate(leaveForm);
  };

  // Approve mutation
  const approveMutation = useMutation({
    mutationFn: (id: string) => leavesApi.approveRequest(id),
    onError: () => toast.error('Failed to approve leave request'),
    onSuccess: () => {
      toast.success('Leave request approved');
      queryClient.invalidateQueries({ queryKey: ['leave-requests'] });
    },
  });

  // Reject mutation
  const rejectMutation = useMutation({
    mutationFn: (id: string) => leavesApi.rejectRequest(id, { reason: 'Rejected by manager' }),
    onSuccess: () => {
      toast.success('Leave request rejected');
      queryClient.invalidateQueries({ queryKey: ['leave-requests'] });
    },
  });

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'APPROVED':
        return (
          <Badge variant="success" className="gap-1">
            <CheckCircle2 className="h-3 w-3" /> Approved
          </Badge>
        );
      case 'PENDING':
        return (
          <Badge variant="warning" className="gap-1">
            <AlertCircle className="h-3 w-3" /> Pending
          </Badge>
        );
      case 'REJECTED':
        return (
          <Badge variant="error" className="gap-1">
            <XCircle className="h-3 w-3" /> Rejected
          </Badge>
        );
      case 'CANCELLED':
        return <Badge variant="secondary">Cancelled</Badge>;
      default:
        return <Badge variant="secondary">{status}</Badge>;
    }
  };

  return (
    <div className="flex flex-col">
      <Header
        title="Leave Management"
        subtitle="Manage leave requests and balances"
        actions={
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm">
              <Download className="h-4 w-4 mr-2" />
              Export
            </Button>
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
                  <DialogDescription>
                    Submit a new leave request for approval.
                  </DialogDescription>
                </DialogHeader>
                <div className="grid gap-4 py-4">
                  <div className="space-y-2">
                    <Label htmlFor="leaveType">Leave Type</Label>
                    <Select
                      value={leaveForm.leaveTypeId}
                      onValueChange={(value) => setLeaveForm({ ...leaveForm, leaveTypeId: value })}
                    >
                      <SelectTrigger id="leaveType">
                        <SelectValue placeholder="Select leave type" />
                      </SelectTrigger>
                      <SelectContent>
                        {leaveTypes.map((type: { id: string; name: string }) => (
                          <SelectItem key={type.id} value={type.id}>
                            {type.name}
                          </SelectItem>
                        ))}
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
                    <textarea
                      id="reason"
                      className="flex min-h-[80px] w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                      placeholder="Enter reason for leave..."
                      value={leaveForm.reason}
                      onChange={(e) => setLeaveForm({ ...leaveForm, reason: e.target.value })}
                    />
                  </div>
                </div>
                <DialogFooter>
                  <Button type="button" variant="outline" onClick={() => setIsApplyModalOpen(false)}>
                    Cancel
                  </Button>
                  <Button type="submit" disabled={applyMutation.isPending}>
                    {applyMutation.isPending ? 'Submitting...' : 'Submit Request'}
                  </Button>
                </DialogFooter>
                </form>
              </DialogContent>
            </Dialog>
          </div>
        }
      />

      <div className="flex-1 space-y-6 p-6">
        {/* Leave Balance Cards */}
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          {balances.length > 0 ? (
            balances.slice(0, 4).map((balance) => (
              <Card key={balance.leaveType.code}>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-medium">
                    {balance.leaveType.name}
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="flex items-end justify-between">
                    <div>
                      <p className="text-2xl font-bold">{balance.available}</p>
                      <p className="text-xs text-muted-foreground">days available</p>
                    </div>
                    <div className="text-right text-xs text-muted-foreground">
                      <p>Used: {balance.used}</p>
                      <p>Total: {balance.total}</p>
                    </div>
                  </div>
                  <div className="mt-3 h-2 rounded-full bg-muted overflow-hidden">
                    <div
                      className="h-full bg-primary rounded-full"
                      style={{ width: `${(balance.used / balance.total) * 100}%` }}
                    />
                  </div>
                </CardContent>
              </Card>
            ))
          ) : (
            <>
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-medium">Annual Leave</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="flex items-end justify-between">
                    <div>
                      <p className="text-2xl font-bold">15</p>
                      <p className="text-xs text-muted-foreground">days available</p>
                    </div>
                    <div className="text-right text-xs text-muted-foreground">
                      <p>Used: 5</p>
                      <p>Total: 20</p>
                    </div>
                  </div>
                </CardContent>
              </Card>
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-medium">Sick Leave</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="flex items-end justify-between">
                    <div>
                      <p className="text-2xl font-bold">8</p>
                      <p className="text-xs text-muted-foreground">days available</p>
                    </div>
                    <div className="text-right text-xs text-muted-foreground">
                      <p>Used: 2</p>
                      <p>Total: 10</p>
                    </div>
                  </div>
                </CardContent>
              </Card>
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-medium">Casual Leave</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="flex items-end justify-between">
                    <div>
                      <p className="text-2xl font-bold">3</p>
                      <p className="text-xs text-muted-foreground">days available</p>
                    </div>
                    <div className="text-right text-xs text-muted-foreground">
                      <p>Used: 2</p>
                      <p>Total: 5</p>
                    </div>
                  </div>
                </CardContent>
              </Card>
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-medium">Pending Requests</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="flex items-end justify-between">
                    <div>
                      <p className="text-2xl font-bold">2</p>
                      <p className="text-xs text-muted-foreground">awaiting approval</p>
                    </div>
                    <Clock className="h-8 w-8 text-muted-foreground" />
                  </div>
                </CardContent>
              </Card>
            </>
          )}
        </div>

        {/* Tabs */}
        <Tabs value={activeTab} onValueChange={setActiveTab}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <TabsList>
              <TabsTrigger value="requests">Leave Requests</TabsTrigger>
              <TabsTrigger value="calendar">Calendar</TabsTrigger>
              <TabsTrigger value="history">My History</TabsTrigger>
            </TabsList>
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="w-[150px]">
                <SelectValue placeholder="Filter by status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Status</SelectItem>
                <SelectItem value="PENDING">Pending</SelectItem>
                <SelectItem value="APPROVED">Approved</SelectItem>
                <SelectItem value="REJECTED">Rejected</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <TabsContent value="requests" className="mt-4">
            <Card>
              <CardContent className="p-0">
                <div className="overflow-x-auto"><table className="data-table">
                  <thead className="table-header">
                    <tr>
                      <th>Employee</th>
                      <th>Leave Type</th>
                      <th>Duration</th>
                      <th>Days</th>
                      <th>Reason</th>
                      <th>Status</th>
                      {canApprove && <th>Actions</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {isLoading ? (
                      <tr>
                        <td colSpan={canApprove ? 7 : 6} className="text-center py-8">
                          Loading...
                        </td>
                      </tr>
                    ) : requests.length === 0 ? (
                      <tr>
                        <td colSpan={canApprove ? 7 : 6} className="text-center py-8 text-muted-foreground">
                          No leave requests found.
                        </td>
                      </tr>
                    ) : (
                      requests.map((request) => (
                        <tr key={request.id}>
                          <td>
                            <div className="flex items-center gap-3">
                              <Avatar className="h-8 w-8">
                                <AvatarImage src={request.employee?.avatar} />
                                <AvatarFallback>
                                  {getInitials(
                                    `${request.employee?.firstName} ${request.employee?.lastName}`
                                  )}
                                </AvatarFallback>
                              </Avatar>
                              <span>
                                {request.employee?.firstName} {request.employee?.lastName}
                              </span>
                            </div>
                          </td>
                          <td>
                            <Badge variant="outline">{request.leaveType?.name}</Badge>
                          </td>
                          <td>
                            <div className="flex items-center gap-1">
                              <Calendar className="h-4 w-4 text-muted-foreground" />
                              {formatDate(request.startDate)} - {formatDate(request.endDate)}
                            </div>
                          </td>
                          <td>{request.totalDays}</td>
                          <td className="max-w-[200px] truncate">{request.reason}</td>
                          <td>{getStatusBadge(request.status)}</td>
                          {canApprove && (
                            <td>
                              {request.status === 'PENDING' && (
                                <div className="flex items-center gap-2">
                                  <Button
                                    variant="ghost"
                                    size="icon-sm"
                                    aria-label="Approve"
                                    title="Approve"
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
                                    onClick={() => rejectMutation.mutate(request.id)}
                                    className="text-red-600 hover:text-red-700 hover:bg-red-100"
                                  >
                                    <XCircle className="h-4 w-4" />
                                  </Button>
                                </div>
                              )}
                            </td>
                          )}
                        </tr>
                      ))
                    )}
                  </tbody>
                </table></div>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="calendar" className="mt-4">
            <Card>
              <CardHeader>
                <CardTitle>Leave Calendar</CardTitle>
                <CardDescription>View all approved leaves across the organization</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="h-[400px] flex items-center justify-center border rounded-lg bg-muted/20">
                  <p className="text-muted-foreground">Calendar view coming soon...</p>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="history" className="mt-4">
            <Card>
              <CardHeader>
                <CardTitle>My Leave History</CardTitle>
                <CardDescription>View your past leave requests</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="text-center py-8 text-muted-foreground">
                  No leave history available.
                </div>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}
