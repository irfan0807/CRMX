'use client';

import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Megaphone,
  Plus,
  Search,
  Pin,
  Calendar,
  FileText,
  Eye,
  Trash2,
  Loader2,
  CheckCircle2,
} from 'lucide-react';
import { toast } from 'sonner';
import { Header } from '@/components/layout/header';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { announcementsApi } from '@/lib/api';
import { formatDate, formatRelativeTime } from '@/lib/utils';
import { useAuthStore } from '@/store/auth.store';

type Announcement = {
  id: string;
  title: string;
  content: string;
  type: string;
  priority: string;
  isPinned: boolean;
  viewCount?: number;
  expiresAt?: string | null;
  publishAt?: string;
  createdAt: string;
  requireAcknowledgment?: boolean;
  acknowledgments?: { userId: string }[];
  author?: { firstName: string; lastName: string } | null;
};
type Holiday = { id: string; name: string; date: string; type: string; description?: string };
type Policy = { id: string; title: string; category: string; version: string; effectiveDate: string; isActive: boolean; content: string };

const TYPES = ['GENERAL', 'URGENT', 'EVENT', 'UPDATE', 'CELEBRATION', 'POLICY'];
const PRIORITIES = ['LOW', 'NORMAL', 'HIGH', 'URGENT'];
const HOLIDAY_TYPES = ['PUBLIC', 'COMPANY', 'OPTIONAL', 'REGIONAL'];
const POLICY_CATEGORIES = ['HR', 'FINANCE', 'IT', 'OPERATIONS', 'COMPLIANCE', 'SAFETY', 'GENERAL'];

const label = (v: string) => v.charAt(0) + v.slice(1).toLowerCase();
const errText = (err: any, fallback: string) => err?.response?.data?.message || fallback;

function typeBadge(type: string) {
  const variant = type === 'URGENT' ? 'error' : type === 'POLICY' ? 'info' : type === 'CELEBRATION' || type === 'EVENT' ? 'success' : 'secondary';
  return <Badge variant={variant as any}>{label(type)}</Badge>;
}

function priorityBadge(priority: string) {
  const variant = priority === 'URGENT' || priority === 'HIGH' ? 'error' : priority === 'NORMAL' ? 'warning' : 'secondary';
  return <Badge variant={variant as any}>{label(priority)}</Badge>;
}

const emptyAnnouncement = { title: '', content: '', type: 'GENERAL', priority: 'NORMAL', expiresAt: '', isPinned: false, requireAcknowledgment: false };

export default function AnnouncementsPage() {
  const queryClient = useQueryClient();
  const { user, hasPermission } = useAuthStore();
  const canManage = hasPermission('announcements:manage');
  const canHolidays = hasPermission('holidays:manage');
  const canPolicies = hasPermission('policies:manage');

  const [search, setSearch] = useState('');
  const [year, setYear] = useState(new Date().getFullYear());
  const [createOpen, setCreateOpen] = useState(false);
  const [holidayOpen, setHolidayOpen] = useState(false);
  const [policyOpen, setPolicyOpen] = useState(false);
  const [openPolicy, setOpenPolicy] = useState<Policy | null>(null);
  const [form, setForm] = useState(emptyAnnouncement);
  const [holiday, setHoliday] = useState({ name: '', date: '', type: 'PUBLIC' });
  const [policy, setPolicy] = useState({ title: '', category: 'HR', version: '1.0', content: '' });

  const announcementsQ = useQuery({
    queryKey: ['announcements'],
    queryFn: () => announcementsApi.getAnnouncements({ limit: 100 }).then((r) => r.data),
  });
  const holidaysQ = useQuery({
    queryKey: ['holidays', year],
    queryFn: () => announcementsApi.getHolidays({ year }).then((r) => r.data as Holiday[]),
  });
  const policiesQ = useQuery({
    queryKey: ['policies'],
    queryFn: () => announcementsApi.getPolicies().then((r) => r.data as Policy[]),
  });

  const announcements: Announcement[] = announcementsQ.data?.data || [];
  const total: number = announcementsQ.data?.meta?.total ?? announcements.length;
  const now = new Date();
  const filtered = announcements.filter((a) => {
    const q = search.trim().toLowerCase();
    return !q || a.title.toLowerCase().includes(q) || a.content.toLowerCase().includes(q);
  });

  const refresh = (key: string) => queryClient.invalidateQueries({ queryKey: [key] });

  const createAnnouncement = useMutation({
    mutationFn: () =>
      announcementsApi.createAnnouncement({
        ...form,
        expiresAt: form.expiresAt || undefined,
      }),
    onSuccess: () => {
      toast.success('Announcement posted');
      setCreateOpen(false);
      setForm(emptyAnnouncement);
      refresh('announcements');
    },
    onError: (err) => toast.error(errText(err, 'The announcement could not be posted')),
  });

  const deleteAnnouncement = useMutation({
    mutationFn: (id: string) => announcementsApi.deleteAnnouncement(id),
    onSuccess: () => {
      toast.success('Announcement removed');
      refresh('announcements');
    },
    onError: (err) => toast.error(errText(err, 'The announcement could not be removed')),
  });

  const acknowledge = useMutation({
    mutationFn: (id: string) => announcementsApi.acknowledgeAnnouncement(id),
    onSuccess: () => {
      toast.success('Marked as read');
      refresh('announcements');
    },
    onError: (err) => toast.error(errText(err, 'Could not mark it as read')),
  });

  const createHoliday = useMutation({
    mutationFn: () => announcementsApi.createHoliday(holiday),
    onSuccess: () => {
      toast.success('Holiday added');
      setHolidayOpen(false);
      setHoliday({ name: '', date: '', type: 'PUBLIC' });
      refresh('holidays');
    },
    onError: (err) => toast.error(errText(err, 'The holiday could not be added')),
  });

  const deleteHoliday = useMutation({
    mutationFn: (id: string) => announcementsApi.deleteHoliday(id),
    onSuccess: () => {
      toast.success('Holiday removed');
      refresh('holidays');
    },
    onError: (err) => toast.error(errText(err, 'The holiday could not be removed')),
  });

  const createPolicy = useMutation({
    mutationFn: () => announcementsApi.createPolicy(policy),
    onSuccess: () => {
      toast.success('Policy published');
      setPolicyOpen(false);
      setPolicy({ title: '', category: 'HR', version: '1.0', content: '' });
      refresh('policies');
    },
    onError: (err) => toast.error(errText(err, 'The policy could not be published')),
  });

  const holidays = [...(holidaysQ.data || [])].sort((a, b) => a.date.localeCompare(b.date));
  const upcoming = holidays.filter((h) => new Date(h.date) >= new Date(now.toDateString()));
  const policies = policiesQ.data || [];

  const stats = [
    { label: 'Announcements', value: total },
    { label: 'Pinned', value: announcements.filter((a) => a.isPinned).length },
    { label: 'Holidays left this year', value: year === now.getFullYear() ? upcoming.length : holidays.length },
    { label: 'Active policies', value: policies.filter((p) => p.isActive).length },
  ];

  return (
    <div className="flex flex-col">
      <Header title="Announcements" subtitle="Company news, holidays and policies" />

      <div className="space-y-6 p-4 md:p-6">
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          {stats.map((s) => (
            <Card key={s.label}>
              <CardHeader className="pb-2">
                <CardDescription>{s.label}</CardDescription>
                <CardTitle className="text-3xl">{s.value}</CardTitle>
              </CardHeader>
            </Card>
          ))}
        </div>

        <Tabs defaultValue="announcements">
          <TabsList className="w-full justify-start overflow-x-auto">
            <TabsTrigger value="announcements">Announcements</TabsTrigger>
            <TabsTrigger value="holidays">Holidays</TabsTrigger>
            <TabsTrigger value="policies">Policies</TabsTrigger>
          </TabsList>

          <TabsContent value="announcements" className="mt-6 space-y-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="relative w-full sm:max-w-sm">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input className="pl-9" placeholder="Search announcements" value={search} onChange={(e) => setSearch(e.target.value)} />
              </div>
              {canManage && (
                <Button onClick={() => setCreateOpen(true)}>
                  <Plus className="mr-2 h-4 w-4" /> New announcement
                </Button>
              )}
            </div>

            {announcementsQ.isLoading ? (
              <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
            ) : filtered.length === 0 ? (
              <Card>
                <CardContent className="flex flex-col items-center gap-2 py-12 text-center text-muted-foreground">
                  <Megaphone className="h-8 w-8" />
                  <p>{search ? 'No announcements match your search.' : 'No announcements yet.'}</p>
                  {canManage && !search && <p className="text-sm">Post the first one with New announcement.</p>}
                </CardContent>
              </Card>
            ) : (
              filtered.map((a) => {
                const acked = !!user && (a.acknowledgments || []).some((k) => String(k.userId) === String(user.id));
                const expired = a.expiresAt && new Date(a.expiresAt) < now;
                return (
                  <Card key={a.id} className={a.isPinned ? 'border-primary/40' : undefined}>
                    <CardHeader className="pb-2">
                      <div className="flex flex-wrap items-center gap-2">
                        {a.isPinned && <Pin className="h-4 w-4 text-primary" />}
                        <CardTitle className="text-lg">{a.title}</CardTitle>
                        {typeBadge(a.type)}
                        {priorityBadge(a.priority)}
                        {expired && <Badge variant="outline">Expired</Badge>}
                      </div>
                      <CardDescription>
                        {a.author ? `${a.author.firstName} ${a.author.lastName} · ` : ''}
                        {formatRelativeTime(a.publishAt || a.createdAt)}
                        {a.expiresAt ? ` · until ${formatDate(a.expiresAt)}` : ''}
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-3">
                      <p className="whitespace-pre-line text-sm">{a.content}</p>
                      <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
                        <span className="flex items-center gap-1"><Eye className="h-4 w-4" /> {a.viewCount ?? 0} views</span>
                        {a.requireAcknowledgment && (
                          <span>{(a.acknowledgments || []).length} have read it</span>
                        )}
                        <div className="ml-auto flex gap-2">
                          {a.requireAcknowledgment && (
                            acked ? (
                              <Badge variant="success"><CheckCircle2 className="mr-1 h-3 w-3" /> Read</Badge>
                            ) : (
                              <Button size="sm" variant="outline" onClick={() => acknowledge.mutate(a.id)} disabled={acknowledge.isPending}>
                                Mark as read
                              </Button>
                            )
                          )}
                          {canManage && (
                            <Button
                              size="sm"
                              variant="ghost"
                              aria-label="Remove announcement"
                              onClick={() => {
                                if (window.confirm(`Remove "${a.title}"?`)) deleteAnnouncement.mutate(a.id);
                              }}
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          )}
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                );
              })
            )}
          </TabsContent>

          <TabsContent value="holidays" className="mt-6">
            <Card>
              <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <CardTitle>Holiday calendar</CardTitle>
                  <CardDescription>Days the office is closed in {year}</CardDescription>
                </div>
                <div className="flex gap-2">
                  <Select value={String(year)} onValueChange={(v) => setYear(Number(v))}>
                    <SelectTrigger className="w-28"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {[now.getFullYear() - 1, now.getFullYear(), now.getFullYear() + 1].map((y) => (
                        <SelectItem key={y} value={String(y)}>{y}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {canHolidays && (
                    <Button onClick={() => setHolidayOpen(true)}><Plus className="mr-2 h-4 w-4" /> Add holiday</Button>
                  )}
                </div>
              </CardHeader>
              <CardContent>
                {holidaysQ.isLoading ? (
                  <div className="flex justify-center py-8"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
                ) : holidays.length === 0 ? (
                  <p className="py-8 text-center text-muted-foreground">No holidays added for {year} yet.</p>
                ) : (
                  <div className="divide-y">
                    {holidays.map((h) => {
                      const past = new Date(h.date) < new Date(now.toDateString());
                      return (
                        <div key={h.id} className={`flex items-center gap-3 py-3 ${past ? 'opacity-60' : ''}`}>
                          <Calendar className="h-4 w-4 shrink-0 text-muted-foreground" />
                          <div className="min-w-0 flex-1">
                            <p className="font-medium">{h.name}</p>
                            <p className="text-sm text-muted-foreground">
                              {new Date(h.date).toLocaleDateString('en-IN', { weekday: 'long', day: '2-digit', month: 'short', year: 'numeric' })}
                            </p>
                          </div>
                          <Badge variant={h.type === 'PUBLIC' ? 'success' : h.type === 'OPTIONAL' ? 'warning' : 'info'}>{label(h.type)}</Badge>
                          {canHolidays && (
                            <Button
                              size="sm"
                              variant="ghost"
                              aria-label="Remove holiday"
                              onClick={() => {
                                if (window.confirm(`Remove ${h.name}?`)) deleteHoliday.mutate(h.id);
                              }}
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="policies" className="mt-6">
            <Card>
              <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <CardTitle>Company policies</CardTitle>
                  <CardDescription>The rules everyone works by</CardDescription>
                </div>
                {canPolicies && (
                  <Button onClick={() => setPolicyOpen(true)}><Plus className="mr-2 h-4 w-4" /> Add policy</Button>
                )}
              </CardHeader>
              <CardContent>
                {policiesQ.isLoading ? (
                  <div className="flex justify-center py-8"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
                ) : policies.length === 0 ? (
                  <p className="py-8 text-center text-muted-foreground">No policies published yet.</p>
                ) : (
                  <div className="divide-y">
                    {policies.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        className="flex w-full items-center gap-3 py-3 text-left hover:bg-muted/40"
                        onClick={() => setOpenPolicy(p)}
                      >
                        <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
                        <div className="min-w-0 flex-1">
                          <p className="font-medium">{p.title}</p>
                          <p className="text-sm text-muted-foreground">
                            Version {p.version} · in force from {formatDate(p.effectiveDate)}
                          </p>
                        </div>
                        <Badge variant="outline">{p.category}</Badge>
                        {!p.isActive && <Badge variant="secondary">Retired</Badge>}
                      </button>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </div>

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>New announcement</DialogTitle>
            <DialogDescription>Everyone in the company will see it. High and urgent ones also send a notification.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="a-title">Title</Label>
              <Input id="a-title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="a-content">Message</Label>
              <Textarea id="a-content" rows={5} value={form.content} onChange={(e) => setForm({ ...form, content: e.target.value })} />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Type</Label>
                <Select value={form.type} onValueChange={(v) => setForm({ ...form, type: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{TYPES.map((t) => <SelectItem key={t} value={t}>{label(t)}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Priority</Label>
                <Select value={form.priority} onValueChange={(v) => setForm({ ...form, priority: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{PRIORITIES.map((t) => <SelectItem key={t} value={t}>{label(t)}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="a-expires">Show until (optional)</Label>
              <Input id="a-expires" type="date" value={form.expiresAt} onChange={(e) => setForm({ ...form, expiresAt: e.target.value })} />
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={form.isPinned} onChange={(e) => setForm({ ...form, isPinned: e.target.checked })} />
              Pin to the top
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={form.requireAcknowledgment}
                onChange={(e) => setForm({ ...form, requireAcknowledgment: e.target.checked })}
              />
              Ask everyone to mark it as read
            </label>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button
              disabled={!form.title.trim() || !form.content.trim() || createAnnouncement.isPending}
              onClick={() => createAnnouncement.mutate()}
            >
              {createAnnouncement.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Post
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={holidayOpen} onOpenChange={setHolidayOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Add holiday</DialogTitle>
            <DialogDescription>Leave requests will not count this day.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="h-name">Name</Label>
              <Input id="h-name" placeholder="Republic Day" value={holiday.name} onChange={(e) => setHoliday({ ...holiday, name: e.target.value })} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="h-date">Date</Label>
              <Input id="h-date" type="date" value={holiday.date} onChange={(e) => setHoliday({ ...holiday, date: e.target.value })} />
            </div>
            <div className="space-y-2">
              <Label>Type</Label>
              <Select value={holiday.type} onValueChange={(v) => setHoliday({ ...holiday, type: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{HOLIDAY_TYPES.map((t) => <SelectItem key={t} value={t}>{label(t)}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setHolidayOpen(false)}>Cancel</Button>
            <Button disabled={!holiday.name.trim() || !holiday.date || createHoliday.isPending} onClick={() => createHoliday.mutate()}>
              {createHoliday.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Add
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={policyOpen} onOpenChange={setPolicyOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Add policy</DialogTitle>
            <DialogDescription>Publish a policy for everyone to read.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="p-title">Title</Label>
              <Input id="p-title" value={policy.title} onChange={(e) => setPolicy({ ...policy, title: e.target.value })} />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Category</Label>
                <Select value={policy.category} onValueChange={(v) => setPolicy({ ...policy, category: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{POLICY_CATEGORIES.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="p-version">Version</Label>
                <Input id="p-version" value={policy.version} onChange={(e) => setPolicy({ ...policy, version: e.target.value })} />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="p-content">Policy text</Label>
              <Textarea id="p-content" rows={8} value={policy.content} onChange={(e) => setPolicy({ ...policy, content: e.target.value })} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPolicyOpen(false)}>Cancel</Button>
            <Button disabled={!policy.title.trim() || !policy.content.trim() || createPolicy.isPending} onClick={() => createPolicy.mutate()}>
              {createPolicy.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Publish
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!openPolicy} onOpenChange={(o) => !o && setOpenPolicy(null)}>
        <DialogContent className="max-h-[85vh] max-w-2xl overflow-y-auto">
          {openPolicy && (
            <>
              <DialogHeader>
                <DialogTitle>{openPolicy.title}</DialogTitle>
                <DialogDescription>
                  {openPolicy.category} · version {openPolicy.version} · in force from {formatDate(openPolicy.effectiveDate)}
                </DialogDescription>
              </DialogHeader>
              <p className="whitespace-pre-line text-sm">{openPolicy.content}</p>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
