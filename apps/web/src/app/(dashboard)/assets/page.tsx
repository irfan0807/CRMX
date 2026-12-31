'use client';

import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Package, Plus, Search, Loader2, UserPlus, UserMinus, Archive, Laptop, Download, Wrench } from 'lucide-react';
import { toast } from 'sonner';
import { Header } from '@/components/layout/header';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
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
import { assetsApi, employeesApi } from '@/lib/api';
import { formatCurrency, formatDate } from '@/lib/utils';
import { companyToday } from '@/lib/company-time';
import { downloadCsv, fetchAll } from '@/lib/csv';
import { useAuthStore } from '@/store/auth.store';
import { apiError } from '@/lib/errors';

type Asset = {
  id: string;
  name: string;
  assetTag: string;
  serialNumber?: string;
  status: string;
  manufacturer?: string;
  modelNumber?: string;
  purchaseDate?: string;
  purchasePrice?: number;
  currentValue?: number;
  warrantyExpiry?: string;
  assignedAt?: string;
  category?: { name: string } | null;
  assignedTo?: { id: string; firstName: string; lastName: string; department?: { name: string } | null } | null;
};
type Category = { _id?: string; id?: string; name: string; code: string; _count?: { assets: number } };
type Stats = {
  totalAssets: number;
  byStatus: { _id: string; count: number }[];
  totalValue: { currentValue: number; purchasePrice: number };
  warrantyExpiring: number;
};

const STATUSES = ['AVAILABLE', 'ASSIGNED', 'IN_USE', 'MAINTENANCE', 'RETIRED', 'LOST', 'DAMAGED'];
const label = (v: string) => (v.charAt(0) + v.slice(1).toLowerCase()).replace('_', ' ');
const catId = (c: Category) => String(c._id || c.id);

function statusBadge(status: string) {
  const variant =
    status === 'AVAILABLE' ? 'success' : status === 'ASSIGNED' || status === 'IN_USE' ? 'info' : status === 'MAINTENANCE' ? 'warning' : status === 'RETIRED' ? 'secondary' : 'error';
  return <Badge variant={variant as any}>{label(status)}</Badge>;
}

const emptyAsset = { name: '', assetTag: '', categoryId: '', serialNumber: '', manufacturer: '', model: '', purchaseDate: '', purchasePrice: '', warrantyExpiry: '' };

function MyAssets() {
  const { user } = useAuthStore();
  const { data, isLoading } = useQuery({
    queryKey: ['assets', 'my'],
    queryFn: () => assetsApi.getMy().then((r) => r.data as Asset[]),
    enabled: Boolean(user?.employee),
  });
  const assets = data || [];
  return (
    <Card>
      <CardHeader>
        <CardTitle>Things the company has given you</CardTitle>
        <CardDescription>Ask HR or IT if something here is wrong.</CardDescription>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <div className="flex justify-center py-8"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
        ) : assets.length === 0 ? (
          <p className="py-8 text-center text-muted-foreground">No company equipment is assigned to you.</p>
        ) : (
          <div className="divide-y">
            {assets.map((a) => (
              <div key={a.id} className="flex items-center gap-3 py-3">
                <Laptop className="h-4 w-4 shrink-0 text-muted-foreground" />
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{a.name}</p>
                  <p className="text-sm text-muted-foreground">
                    {a.assetTag}
                    {a.serialNumber ? ` · serial ${a.serialNumber}` : ''}
                    {a.assignedAt ? ` · since ${formatDate(a.assignedAt)}` : ''}
                  </p>
                </div>
                {a.category && <Badge variant="outline">{a.category.name}</Badge>}
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export default function AssetsPage() {
  const queryClient = useQueryClient();
  const { user, hasPermission } = useAuthStore();
  const canRead = hasPermission('assets:read');
  const canManage = hasPermission('assets:manage');

  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('ALL');
  const [page, setPage] = useState(1);
  const [addOpen, setAddOpen] = useState(false);
  const [categoryOpen, setCategoryOpen] = useState(false);
  const [assigning, setAssigning] = useState<Asset | null>(null);
  const [retiring, setRetiring] = useState<Asset | null>(null);
  const [form, setForm] = useState(emptyAsset);
  const [category, setCategory] = useState({ name: '', code: '' });
  const [employeeSearch, setEmployeeSearch] = useState('');
  const [employeeId, setEmployeeId] = useState('');
  const [retireReason, setRetireReason] = useState('');
  const [repairing, setRepairing] = useState<Asset | null>(null);
  const [repair, setRepair] = useState({ description: '', cost: '' });
  const [exporting, setExporting] = useState(false);

  const listQ = useQuery({
    queryKey: ['assets', 'list', search, status, page],
    queryFn: () =>
      assetsApi
        .getAll({ page, limit: 25, search: search || undefined, status: status === 'ALL' ? undefined : status })
        .then((r) => r.data),
    enabled: canRead,
  });
  const statsQ = useQuery({
    queryKey: ['assets', 'stats'],
    queryFn: () => assetsApi.getStats().then((r) => r.data as Stats),
    enabled: canRead,
  });
  const categoriesQ = useQuery({
    queryKey: ['assets', 'categories'],
    queryFn: () => assetsApi.getCategories().then((r) => r.data as Category[]),
    enabled: canRead,
  });
  const employeesQ = useQuery({
    queryKey: ['employees', 'pick', employeeSearch],
    queryFn: () => employeesApi.getAll({ limit: 20, status: 'ACTIVE', search: employeeSearch || undefined }).then((r) => r.data?.data || []),
    enabled: !!assigning,
  });

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['assets'] });

  const addAsset = useMutation({
    mutationFn: () =>
      assetsApi.create({
        ...form,
        purchasePrice: form.purchasePrice ? Number(form.purchasePrice) : undefined,
        purchaseDate: form.purchaseDate || undefined,
        warrantyExpiry: form.warrantyExpiry || undefined,
      }),
    onSuccess: () => {
      toast.success('Asset added');
      setAddOpen(false);
      setForm(emptyAsset);
      refresh();
    },
    onError: (err) => toast.error(apiError(err, 'The asset could not be added')),
  });
  const addCategory = useMutation({
    mutationFn: () => assetsApi.createCategory(category),
    onSuccess: () => {
      toast.success('Category added');
      setCategoryOpen(false);
      setCategory({ name: '', code: '' });
      refresh();
    },
    onError: (err) => toast.error(apiError(err, 'The category could not be added')),
  });
  const assign = useMutation({
    mutationFn: () => assetsApi.assign(assigning!.id, { employeeId }),
    onSuccess: () => {
      toast.success('Asset handed over');
      setAssigning(null);
      setEmployeeId('');
      setEmployeeSearch('');
      refresh();
    },
    onError: (err) => toast.error(apiError(err, 'The asset could not be assigned')),
  });
  const unassign = useMutation({
    mutationFn: (id: string) => assetsApi.unassign(id, {}),
    onSuccess: () => {
      toast.success('Asset returned');
      refresh();
    },
    onError: (err) => toast.error(apiError(err, 'The asset could not be returned')),
  });
  const retire = useMutation({
    mutationFn: () => assetsApi.retire(retiring!.id, { reason: retireReason }),
    onSuccess: () => {
      toast.success('Asset retired');
      setRetiring(null);
      setRetireReason('');
      refresh();
    },
    onError: (err) => toast.error(apiError(err, 'The asset could not be retired')),
  });
  // An asset in repair comes back with the same form, which then also takes the cost.
  const comingBack = repairing?.status === 'MAINTENANCE';
  const saveRepair = useMutation({
    mutationFn: () =>
      assetsApi.addMaintenance(repairing!.id, {
        type: 'REPAIR',
        description: repair.description,
        ...(comingBack && { completedDate: companyToday(), cost: repair.cost || undefined }),
      }),
    onSuccess: () => {
      toast.success(comingBack ? 'Asset is back from repair' : 'Asset sent for repair');
      setRepairing(null);
      setRepair({ description: '', cost: '' });
      refresh();
    },
    onError: (err) => toast.error(apiError(err, 'The repair could not be saved')),
  });
  const exportCsv = async () => {
    setExporting(true);
    try {
      const rows = await fetchAll<Asset>((p) => assetsApi.getAll({ page: p, limit: 100, search: search || undefined, status: status === 'ALL' ? undefined : status }));
      if (rows.length === 0) return void toast.info('There are no assets to export for these filters');
      downloadCsv(`assets-${companyToday()}.csv`, ['Tag', 'Name', 'Category', 'Serial number', 'Status', 'With', 'Price paid', 'Value now', 'Warranty ends'],
        rows.map((a) => [a.assetTag, a.name, a.category?.name, a.serialNumber, label(a.status), a.assignedTo ? `${a.assignedTo.firstName} ${a.assignedTo.lastName}` : '', a.purchasePrice, a.currentValue, a.warrantyExpiry?.slice(0, 10)]));
      toast.success(`Exported ${rows.length} assets`);
    } catch (err) {
      toast.error(apiError(err, 'The assets could not be exported'));
    } finally {
      setExporting(false);
    }
  };

  if (!canRead) {
    return (
      <div className="flex flex-col">
        <Header title="My assets" subtitle="Company equipment you hold" />
        <div className="p-4 md:p-6"><MyAssets /></div>
      </div>
    );
  }

  const stats = statsQ.data;
  const count = (s: string) => stats?.byStatus.find((b) => b._id === s)?.count ?? 0;
  const assets: Asset[] = listQ.data?.data || [];
  const meta = listQ.data?.meta;
  const categories = categoriesQ.data || [];

  return (
    <div className="flex flex-col">
      <Header title="Assets" subtitle="Laptops, phones and other company equipment" />

      <div className="space-y-6 p-4 md:p-6">
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          <Card>
            <CardHeader className="pb-2">
              <CardDescription>All assets</CardDescription>
              <CardTitle className="text-3xl">{stats?.totalAssets ?? '–'}</CardTitle>
            </CardHeader>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardDescription>With employees</CardDescription>
              <CardTitle className="text-3xl">{stats ? count('ASSIGNED') + count('IN_USE') : '–'}</CardTitle>
            </CardHeader>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardDescription>Free to hand out</CardDescription>
              <CardTitle className="text-3xl">{stats ? count('AVAILABLE') : '–'}</CardTitle>
            </CardHeader>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardDescription>Value in use</CardDescription>
              <CardTitle className="text-2xl">{stats ? formatCurrency(stats.totalValue.currentValue) : '–'}</CardTitle>
              {!!stats?.warrantyExpiring && (
                <p className="text-xs text-muted-foreground">{stats.warrantyExpiring} warranties end within 30 days</p>
              )}
            </CardHeader>
          </Card>
        </div>

        <Card>
          <CardHeader className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div className="flex flex-col gap-2 sm:flex-row">
              <div className="relative sm:w-72">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  className="pl-9"
                  placeholder="Name, tag or serial"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                />
              </div>
              <Select
                value={status}
                onValueChange={(v) => {
                  setStatus(v);
                  setPage(1);
                }}
              >
                <SelectTrigger className="sm:w-44"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">Every status</SelectItem>
                  {STATUSES.map((s) => <SelectItem key={s} value={s}>{label(s)}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={exportCsv} disabled={exporting}>
                <Download className="mr-2 h-4 w-4" /> {exporting ? 'Exporting...' : 'Export'}
              </Button>
              {canManage && (
                <>
                  <Button variant="outline" onClick={() => setCategoryOpen(true)}>New category</Button>
                  <Button onClick={() => setAddOpen(true)} disabled={categories.length === 0} title={categories.length === 0 ? 'Add a category first' : undefined}>
                    <Plus className="mr-2 h-4 w-4" /> Add asset
                  </Button>
                </>
              )}
            </div>
          </CardHeader>
          <CardContent>
            {listQ.isLoading ? (
              <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
            ) : assets.length === 0 ? (
              <div className="flex flex-col items-center gap-2 py-10 text-center text-muted-foreground">
                <Package className="h-8 w-8" />
                <p>{search || status !== 'ALL' ? 'No assets match.' : 'No assets recorded yet.'}</p>
                {canManage && categories.length === 0 && <p className="text-sm">Start with New category, for example Laptops.</p>}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[720px] text-sm">
                  <thead>
                    <tr className="border-b text-left text-muted-foreground">
                      <th className="py-2 pr-3 font-medium">Asset</th>
                      <th className="py-2 pr-3 font-medium">Category</th>
                      <th className="py-2 pr-3 font-medium">Status</th>
                      <th className="py-2 pr-3 font-medium">With</th>
                      <th className="py-2 pr-3 text-right font-medium">Value</th>
                      <th className="py-2 pr-3 font-medium">Warranty</th>
                      {canManage && <th className="py-2" />}
                    </tr>
                  </thead>
                  <tbody>
                    {assets.map((a) => (
                      <tr key={a.id} className="border-b last:border-0">
                        <td className="py-3 pr-3">
                          <p className="font-medium">{a.name}</p>
                          <p className="text-xs text-muted-foreground">{a.assetTag}{a.serialNumber ? ` · ${a.serialNumber}` : ''}</p>
                        </td>
                        <td className="py-3 pr-3">{a.category?.name || '–'}</td>
                        <td className="py-3 pr-3">{statusBadge(a.status)}</td>
                        <td className="py-3 pr-3">
                          {a.assignedTo ? (
                            <>
                              <p>{a.assignedTo.firstName} {a.assignedTo.lastName}</p>
                              {a.assignedTo.department?.name && <p className="text-xs text-muted-foreground">{a.assignedTo.department.name}</p>}
                            </>
                          ) : '–'}
                        </td>
                        <td className="py-3 pr-3 text-right">{a.currentValue != null ? formatCurrency(a.currentValue) : '–'}</td>
                        <td className="py-3 pr-3">{a.warrantyExpiry ? formatDate(a.warrantyExpiry) : '–'}</td>
                        {canManage && (
                          <td className="py-3">
                            <div className="flex justify-end gap-1">
                              {a.status === 'AVAILABLE' && (
                                <Button size="sm" variant="outline" onClick={() => setAssigning(a)}>
                                  <UserPlus className="mr-1 h-4 w-4" /> Hand over
                                </Button>
                              )}
                              {(a.status === 'ASSIGNED' || a.status === 'IN_USE') && (
                                <Button size="sm" variant="outline" onClick={() => unassign.mutate(a.id)} disabled={unassign.isPending}>
                                  <UserMinus className="mr-1 h-4 w-4" /> Take back
                                </Button>
                              )}
                              {a.status !== 'RETIRED' && a.status !== 'LOST' && (
                                <Button size="sm" variant="ghost" onClick={() => setRepairing(a)}>
                                  <Wrench className="mr-1 h-4 w-4" /> {a.status === 'MAINTENANCE' ? 'Back from repair' : 'Repair'}
                                </Button>
                              )}
                              {a.status !== 'RETIRED' && a.status !== 'ASSIGNED' && a.status !== 'IN_USE' && (
                                <Button size="sm" variant="ghost" onClick={() => setRetiring(a)} aria-label="Retire asset">
                                  <Archive className="h-4 w-4" />
                                </Button>
                              )}
                            </div>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {meta && meta.totalPages > 1 && (
              <div className="mt-4 flex items-center justify-between text-sm text-muted-foreground">
                <span>Page {meta.page} of {meta.totalPages} · {meta.total} assets</span>
                <div className="flex gap-2">
                  <Button size="sm" variant="outline" disabled={!meta.hasPrev} onClick={() => setPage((p) => p - 1)}>Previous</Button>
                  <Button size="sm" variant="outline" disabled={!meta.hasNext} onClick={() => setPage((p) => p + 1)}>Next</Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {user?.employee && <MyAssets />}
      </div>

      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Add asset</DialogTitle>
            <DialogDescription>Record a piece of company equipment.</DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="as-name">Name</Label>
              <Input id="as-name" placeholder="Dell Latitude 5440" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="as-tag">Asset tag</Label>
              <Input id="as-tag" placeholder="LAP-0142" value={form.assetTag} onChange={(e) => setForm({ ...form, assetTag: e.target.value })} />
            </div>
            <div className="space-y-2">
              <Label>Category</Label>
              <Select value={form.categoryId} onValueChange={(v) => setForm({ ...form, categoryId: v })}>
                <SelectTrigger><SelectValue placeholder="Pick one" /></SelectTrigger>
                <SelectContent>{categories.map((c) => <SelectItem key={catId(c)} value={catId(c)}>{c.name}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="as-serial">Serial number</Label>
              <Input id="as-serial" value={form.serialNumber} onChange={(e) => setForm({ ...form, serialNumber: e.target.value })} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="as-make">Make</Label>
              <Input id="as-make" value={form.manufacturer} onChange={(e) => setForm({ ...form, manufacturer: e.target.value })} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="as-price">Price paid (₹)</Label>
              <Input id="as-price" type="number" min="0" value={form.purchasePrice} onChange={(e) => setForm({ ...form, purchasePrice: e.target.value })} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="as-bought">Bought on</Label>
              <Input id="as-bought" type="date" value={form.purchaseDate} onChange={(e) => setForm({ ...form, purchaseDate: e.target.value })} />
            </div>
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="as-warranty">Warranty ends</Label>
              <Input id="as-warranty" type="date" value={form.warrantyExpiry} onChange={(e) => setForm({ ...form, warrantyExpiry: e.target.value })} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAddOpen(false)}>Cancel</Button>
            <Button disabled={!form.name.trim() || !form.assetTag.trim() || !form.categoryId || addAsset.isPending} onClick={() => addAsset.mutate()}>
              {addAsset.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Add
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={categoryOpen} onOpenChange={setCategoryOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>New category</DialogTitle>
            <DialogDescription>For example Laptops, code LAP.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="c-name">Name</Label>
              <Input id="c-name" value={category.name} onChange={(e) => setCategory({ ...category, name: e.target.value })} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="c-code">Short code</Label>
              <Input id="c-code" value={category.code} onChange={(e) => setCategory({ ...category, code: e.target.value.toUpperCase() })} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCategoryOpen(false)}>Cancel</Button>
            <Button disabled={!category.name.trim() || !category.code.trim() || addCategory.isPending} onClick={() => addCategory.mutate()}>Add</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!assigning} onOpenChange={(o) => !o && setAssigning(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Hand over {assigning?.name}</DialogTitle>
            <DialogDescription>Pick who receives it.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <Input placeholder="Search by name or employee number" value={employeeSearch} onChange={(e) => setEmployeeSearch(e.target.value)} />
            <div className="max-h-64 divide-y overflow-y-auto rounded-md border">
              {employeesQ.isLoading ? (
                <div className="flex justify-center py-6"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
              ) : (employeesQ.data || []).length === 0 ? (
                <p className="py-6 text-center text-sm text-muted-foreground">No one found.</p>
              ) : (
                (employeesQ.data as any[]).map((e) => (
                  <button
                    key={e.id}
                    type="button"
                    className={`flex w-full items-center justify-between px-3 py-2 text-left text-sm hover:bg-muted/50 ${employeeId === e.id ? 'bg-muted' : ''}`}
                    onClick={() => setEmployeeId(e.id)}
                  >
                    <span>{e.firstName} {e.lastName}</span>
                    <span className="text-xs text-muted-foreground">{e.employeeNumber}</span>
                  </button>
                ))
              )}
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAssigning(null)}>Cancel</Button>
            <Button disabled={!employeeId || assign.isPending} onClick={() => assign.mutate()}>
              {assign.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Hand over
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!retiring} onOpenChange={(o) => !o && setRetiring(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Retire {retiring?.name}</DialogTitle>
            <DialogDescription>It stays in the records but can no longer be handed out.</DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="r-reason">Reason</Label>
            <Input id="r-reason" placeholder="Beyond repair" value={retireReason} onChange={(e) => setRetireReason(e.target.value)} />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRetiring(null)}>Cancel</Button>
            <Button variant="destructive" disabled={!retireReason.trim() || retire.isPending} onClick={() => retire.mutate()}>Retire</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!repairing} onOpenChange={(o) => !o && setRepairing(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>{comingBack ? `${repairing?.name} is back` : `Send ${repairing?.name} for repair`}</DialogTitle>
            <DialogDescription>
              {comingBack
                ? repairing?.assignedTo ? 'It goes back to the person who had it.' : 'It becomes free to hand out again.'
                : 'It cannot be handed out until it is marked as back.'}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="m-what">{comingBack ? 'What was done' : 'What is wrong'}</Label>
              <Input id="m-what" value={repair.description} onChange={(e) => setRepair({ ...repair, description: e.target.value })} />
            </div>
            {comingBack && (
              <div className="space-y-2">
                <Label htmlFor="m-cost">Cost (₹, optional)</Label>
                <Input id="m-cost" type="number" min="0" value={repair.cost} onChange={(e) => setRepair({ ...repair, cost: e.target.value })} />
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRepairing(null)}>Cancel</Button>
            <Button disabled={!repair.description.trim() || saveRepair.isPending} onClick={() => saveRepair.mutate()}>{comingBack ? 'Mark as back' : 'Send for repair'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
