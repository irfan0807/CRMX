'use client';

import { useRef, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { FileText, Upload, Search, Download, Trash2, Loader2, Lock, AlertTriangle } from 'lucide-react';
import { toast } from 'sonner';
import { Header } from '@/components/layout/header';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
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
import { documentsApi, employeesApi } from '@/lib/api';
import { downloadFile, formatDate } from '@/lib/utils';
import { useAuthStore } from '@/store/auth.store';

type Doc = {
  id: string;
  name: string;
  description?: string;
  category: string;
  fileName: string;
  fileType: string;
  fileSize?: number;
  expiryDate?: string;
  isConfidential: boolean;
  isVerified?: boolean;
  createdAt: string;
  employeeId?: string;
  employee?: { firstName: string; lastName: string; employeeNumber?: string } | null;
  uploadedBy?: { firstName: string; lastName: string } | null;
};
type Stats = { totalDocuments: number; byCategory: { category: string; _count: number }[]; totalStorageUsed: number; recentUploads: number };

const CATEGORIES = ['PERSONAL', 'CONTRACT', 'CERTIFICATE', 'IDENTIFICATION', 'EDUCATION', 'MEDICAL', 'LEGAL', 'FINANCIAL', 'PERFORMANCE', 'TRAINING', 'OTHER'];
const ACCEPT = '.pdf,.doc,.docx,.xls,.xlsx,.jpg,.jpeg,.png';
const label = (v: string) => v.charAt(0) + v.slice(1).toLowerCase();
const errText = (err: any, fallback: string) => err?.response?.data?.message || fallback;

function fileSize(bytes?: number) {
  if (!bytes) return '–';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

function expiryBadge(date?: string) {
  if (!date) return null;
  const days = Math.ceil((new Date(date).getTime() - Date.now()) / 86400000);
  if (days < 0) return <Badge variant="error">Expired {formatDate(date)}</Badge>;
  if (days <= 30) return <Badge variant="warning">Expires {formatDate(date)}</Badge>;
  return <span className="text-xs text-muted-foreground">Valid to {formatDate(date)}</span>;
}

const emptyUpload = { name: '', category: 'PERSONAL', description: '', expiryDate: '', isConfidential: false, employeeId: '' };

export default function DocumentsPage() {
  const queryClient = useQueryClient();
  const { user, hasPermission } = useAuthStore();
  const canRead = hasPermission('documents:read');
  const canManage = hasPermission('documents:manage');
  const myEmployeeId = user?.employee?.id;

  const [tab, setTab] = useState(canRead ? 'all' : 'mine');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('ALL');
  const [page, setPage] = useState(1);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [form, setForm] = useState(emptyUpload);
  const [file, setFile] = useState<File | null>(null);
  const [employeeSearch, setEmployeeSearch] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);

  const allQ = useQuery({
    queryKey: ['documents', 'all', search, category, page],
    queryFn: () =>
      documentsApi
        .getAll({ page, limit: 25, search: search || undefined, category: category === 'ALL' ? undefined : category })
        .then((r) => r.data),
    enabled: canRead && tab === 'all',
  });
  const myQ = useQuery({
    queryKey: ['documents', 'mine'],
    queryFn: () => documentsApi.getMy({ limit: 100 }).then((r) => r.data),
    enabled: tab === 'mine',
    retry: false,
  });
  const statsQ = useQuery({
    queryKey: ['documents', 'stats'],
    queryFn: () => documentsApi.getStats().then((r) => r.data as Stats),
    enabled: canRead,
  });
  const expiringQ = useQuery({
    queryKey: ['documents', 'expiring'],
    queryFn: () => documentsApi.getExpiring(30).then((r) => r.data as Doc[]),
    enabled: canRead,
  });
  const employeesQ = useQuery({
    queryKey: ['employees', 'pick', employeeSearch],
    queryFn: () => employeesApi.getAll({ limit: 20, search: employeeSearch || undefined }).then((r) => r.data?.data || []),
    enabled: uploadOpen && canManage,
  });

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['documents'] });

  const upload = useMutation({
    mutationFn: () => {
      const data = new FormData();
      data.append('file', file!);
      data.append('name', form.name);
      data.append('category', form.category);
      if (form.description) data.append('description', form.description);
      if (form.expiryDate) data.append('expiryDate', form.expiryDate);
      data.append('isConfidential', String(form.isConfidential));
      if (form.employeeId) data.append('employeeId', form.employeeId);
      return documentsApi.upload(data);
    },
    onSuccess: () => {
      toast.success('Document uploaded');
      setUploadOpen(false);
      setForm(emptyUpload);
      setFile(null);
      refresh();
    },
    onError: (err) => toast.error(errText(err, 'The document could not be uploaded')),
  });

  const remove = useMutation({
    mutationFn: (id: string) => documentsApi.delete(id),
    onSuccess: () => {
      toast.success('Document removed');
      refresh();
    },
    onError: (err) => toast.error(errText(err, 'The document could not be removed')),
  });

  const download = async (doc: Doc) => {
    try {
      const res = await documentsApi.downloadFile(doc.id);
      downloadFile(res.data, doc.fileName);
    } catch (err) {
      toast.error(errText(err, 'The file could not be downloaded'));
    }
  };

  const canDelete = (doc: Doc) => canManage || (!!myEmployeeId && String(doc.employeeId) === String(myEmployeeId));

  const renderList = (docs: Doc[], loading: boolean, showOwner: boolean, empty: string) =>
    loading ? (
      <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
    ) : docs.length === 0 ? (
      <div className="flex flex-col items-center gap-2 py-10 text-center text-muted-foreground">
        <FileText className="h-8 w-8" />
        <p>{empty}</p>
      </div>
    ) : (
      <div className="divide-y">
        {docs.map((d) => (
          <div key={d.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center">
            <div className="flex min-w-0 flex-1 items-start gap-3">
              <FileText className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
              <div className="min-w-0">
                <p className="flex items-center gap-2 font-medium">
                  <span className="truncate">{d.name}</span>
                  {d.isConfidential && <Lock className="h-3 w-3 shrink-0 text-muted-foreground" aria-label="Confidential" />}
                </p>
                <p className="text-sm text-muted-foreground">
                  {showOwner && d.employee ? `${d.employee.firstName} ${d.employee.lastName} · ` : ''}
                  {label(d.category)} · {fileSize(d.fileSize)} · added {formatDate(d.createdAt)}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 pl-7 sm:pl-0">
              {expiryBadge(d.expiryDate)}
              <Button size="sm" variant="outline" onClick={() => download(d)}>
                <Download className="mr-1 h-4 w-4" /> Download
              </Button>
              {canDelete(d) && (
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label="Remove document"
                  onClick={() => {
                    if (window.confirm(`Remove ${d.name}?`)) remove.mutate(d.id);
                  }}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              )}
            </div>
          </div>
        ))}
      </div>
    );

  const stats = statsQ.data;
  const all: Doc[] = allQ.data?.data || [];
  const meta = allQ.data?.meta;
  const mine: Doc[] = myQ.data?.data || [];
  const expiring = expiringQ.data || [];

  return (
    <div className="flex flex-col">
      <Header title="Documents" subtitle="Contracts, ID proofs, certificates and letters" />

      <div className="space-y-6 p-4 md:p-6">
        {canRead && (
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Documents</CardDescription>
                <CardTitle className="text-3xl">{stats?.totalDocuments ?? '–'}</CardTitle>
              </CardHeader>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Added this week</CardDescription>
                <CardTitle className="text-3xl">{stats?.recentUploads ?? '–'}</CardTitle>
              </CardHeader>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Expiring in 30 days</CardDescription>
                <CardTitle className="text-3xl">{expiringQ.data ? expiring.length : '–'}</CardTitle>
              </CardHeader>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Storage used</CardDescription>
                <CardTitle className="text-2xl">{stats ? fileSize(stats.totalStorageUsed) : '–'}</CardTitle>
              </CardHeader>
            </Card>
          </div>
        )}

        {canRead && expiring.length > 0 && (
          <Card className="border-yellow-300 dark:border-yellow-800">
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-base">
                <AlertTriangle className="h-4 w-4 text-yellow-600" /> Renew soon
              </CardTitle>
              <CardDescription>These documents run out within 30 days.</CardDescription>
            </CardHeader>
            <CardContent>{renderList(expiring.slice(0, 5), false, true, '')}</CardContent>
          </Card>
        )}

        <Tabs value={tab} onValueChange={setTab}>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <TabsList>
              {canRead && <TabsTrigger value="all">Everyone&apos;s</TabsTrigger>}
              <TabsTrigger value="mine">Mine</TabsTrigger>
            </TabsList>
            <Button onClick={() => setUploadOpen(true)}>
              <Upload className="mr-2 h-4 w-4" /> Upload
            </Button>
          </div>

          {canRead && (
            <TabsContent value="all" className="mt-4">
              <Card>
                <CardHeader className="flex flex-col gap-2 sm:flex-row">
                  <div className="relative sm:w-72">
                    <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      className="pl-9"
                      placeholder="Search documents"
                      value={search}
                      onChange={(e) => {
                        setSearch(e.target.value);
                        setPage(1);
                      }}
                    />
                  </div>
                  <Select
                    value={category}
                    onValueChange={(v) => {
                      setCategory(v);
                      setPage(1);
                    }}
                  >
                    <SelectTrigger className="sm:w-48"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ALL">Every type</SelectItem>
                      {CATEGORIES.map((c) => <SelectItem key={c} value={c}>{label(c)}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </CardHeader>
                <CardContent>
                  {renderList(all, allQ.isLoading, true, search || category !== 'ALL' ? 'No documents match.' : 'No documents uploaded yet.')}
                  {meta && meta.totalPages > 1 && (
                    <div className="mt-4 flex items-center justify-between text-sm text-muted-foreground">
                      <span>Page {meta.page} of {meta.totalPages} · {meta.total} documents</span>
                      <div className="flex gap-2">
                        <Button size="sm" variant="outline" disabled={!meta.hasPrev} onClick={() => setPage((p) => p - 1)}>Previous</Button>
                        <Button size="sm" variant="outline" disabled={!meta.hasNext} onClick={() => setPage((p) => p + 1)}>Next</Button>
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>
            </TabsContent>
          )}

          <TabsContent value="mine" className="mt-4">
            <Card>
              <CardHeader>
                <CardTitle>My documents</CardTitle>
                <CardDescription>Only you and HR can see these.</CardDescription>
              </CardHeader>
              <CardContent>
                {myQ.isError ? (
                  <p className="py-8 text-center text-muted-foreground">Your sign-in is not linked to an employee record, so there is nothing to show here.</p>
                ) : (
                  renderList(mine, myQ.isLoading, false, 'You have not uploaded anything yet.')
                )}
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </div>

      <Dialog open={uploadOpen} onOpenChange={setUploadOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Upload a document</DialogTitle>
            <DialogDescription>PDF, Word, Excel or a photo, up to 50 MB.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>File</Label>
              <div className="flex items-center gap-3">
                <Button type="button" variant="outline" onClick={() => fileInput.current?.click()}>Choose file</Button>
                <span className="truncate text-sm text-muted-foreground">{file ? file.name : 'Nothing chosen'}</span>
              </div>
              <input
                ref={fileInput}
                type="file"
                accept={ACCEPT}
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0] || null;
                  setFile(f);
                  if (f && !form.name) setForm((cur) => ({ ...cur, name: f.name.replace(/\.[^.]+$/, '') }));
                }}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="d-name">Name</Label>
              <Input id="d-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label>Type</Label>
                <Select value={form.category} onValueChange={(v) => setForm({ ...form, category: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{CATEGORIES.map((c) => <SelectItem key={c} value={c}>{label(c)}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="d-expiry">Valid until (optional)</Label>
                <Input id="d-expiry" type="date" value={form.expiryDate} onChange={(e) => setForm({ ...form, expiryDate: e.target.value })} />
              </div>
            </div>
            {canManage && (
              <div className="space-y-2">
                <Label>For employee (leave empty for yourself)</Label>
                <Input placeholder="Search by name" value={employeeSearch} onChange={(e) => setEmployeeSearch(e.target.value)} />
                <Select value={form.employeeId || 'SELF'} onValueChange={(v) => setForm({ ...form, employeeId: v === 'SELF' ? '' : v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="SELF">Myself</SelectItem>
                    {((employeesQ.data as any[]) || []).map((e) => (
                      <SelectItem key={e.id} value={e.id}>{e.firstName} {e.lastName} ({e.employeeNumber})</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={form.isConfidential} onChange={(e) => setForm({ ...form, isConfidential: e.target.checked })} />
              Confidential: only the employee and HR managers can open it
            </label>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setUploadOpen(false)}>Cancel</Button>
            <Button disabled={!file || !form.name.trim() || upload.isPending} onClick={() => upload.mutate()}>
              {upload.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Upload
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
