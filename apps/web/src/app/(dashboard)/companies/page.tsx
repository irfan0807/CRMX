'use client';

import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Building2, Loader2, Plus, UserMinus, UserPlus } from 'lucide-react';
import { toast } from 'sonner';
import { Header } from '@/components/layout/header';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { tenantsApi } from '@/lib/api';
import { useAuthStore } from '@/store/auth.store';

const TIERS = ['STARTER', 'PROFESSIONAL', 'ENTERPRISE', 'UNLIMITED'];
const STATUSES = ['ACTIVE', 'PAST_DUE', 'SUSPENDED', 'CANCELLED'];

interface Company {
  _id: string;
  name: string;
  slug: string;
  domain?: string;
  subscriptionTier: string;
  subscriptionStatus: string;
  maxEmployees?: number;
  maxAdmins?: number;
  isActive: boolean;
  _count?: { employees: number; users: number; departments: number; admins: number };
}

type ApiErr = { response?: { data?: { error?: string; message?: string } } };
const errText = (e: unknown, fallback: string) => (e as ApiErr).response?.data?.error || (e as ApiErr).response?.data?.message || fallback;

function Admins({ company }: { company: Company }) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState({ email: '', firstName: '', lastName: '', password: '' });
  const { data } = useQuery({ queryKey: ['tenant-admins', company._id], queryFn: () => tenantsApi.getAdmins(company._id) });
  const admins: Array<{ _id: string; email: string; firstName: string; lastName: string; status: string }> = data?.data?.data || [];
  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['tenant-admins', company._id] });
    queryClient.invalidateQueries({ queryKey: ['tenants'] });
  };
  const add = useMutation({
    mutationFn: () => tenantsApi.addAdmin(company._id, form),
    onSuccess: () => { toast.success('Admin added. Share the sign-in privately with them.'); setForm({ email: '', firstName: '', lastName: '', password: '' }); refresh(); },
    onError: (e) => toast.error(errText(e, "Couldn't add the admin")),
  });
  const remove = useMutation({
    mutationFn: (userId: string) => tenantsApi.removeAdmin(company._id, userId),
    onSuccess: () => { toast.success('Admin removed and signed out'); refresh(); },
    onError: (e) => toast.error(errText(e, "Couldn't remove the admin")),
  });
  return (
    <div className="space-y-3 border-t pt-3">
      <p className="text-sm font-medium">Admins ({admins.filter((a) => a.status === 'ACTIVE').length} of {company.maxAdmins ?? 5})</p>
      <ul className="space-y-1 text-sm">
        {admins.map((a) => (
          <li key={a._id} className="flex items-center justify-between">
            <span>{a.firstName} {a.lastName} <span className="text-muted-foreground">{a.email}</span>{a.status !== 'ACTIVE' && <Badge variant="outline" className="ml-2">removed</Badge>}</span>
            {a.status === 'ACTIVE' && (
              <Button variant="ghost" size="sm" onClick={() => remove.mutate(a._id)} disabled={remove.isPending}>
                <UserMinus className="mr-1 h-4 w-4" />Remove
              </Button>
            )}
          </li>
        ))}
      </ul>
      <div className="grid gap-2 md:grid-cols-5">
        <Input placeholder="Work email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
        <Input placeholder="First name" value={form.firstName} onChange={(e) => setForm({ ...form, firstName: e.target.value })} />
        <Input placeholder="Last name" value={form.lastName} onChange={(e) => setForm({ ...form, lastName: e.target.value })} />
        <Input placeholder="Starting password" type="password" autoComplete="new-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
        <Button onClick={() => add.mutate()} disabled={add.isPending || !form.email || form.password.length < 8}>
          <UserPlus className="mr-1 h-4 w-4" />Add admin
        </Button>
      </div>
    </div>
  );
}

function CompanyCard({ company }: { company: Company }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [plan, setPlan] = useState({
    subscriptionTier: company.subscriptionTier,
    subscriptionStatus: company.subscriptionStatus,
    maxEmployees: String(company.maxEmployees ?? ''),
    maxAdmins: String(company.maxAdmins ?? ''),
  });
  const save = useMutation({
    mutationFn: (extra: Record<string, unknown> = {}) =>
      tenantsApi.update(company._id, {
        subscriptionTier: plan.subscriptionTier,
        subscriptionStatus: plan.subscriptionStatus,
        maxEmployees: Number(plan.maxEmployees),
        maxAdmins: Number(plan.maxAdmins),
        ...extra,
      }),
    onSuccess: () => { toast.success('Saved'); queryClient.invalidateQueries({ queryKey: ['tenants'] }); },
    onError: (e) => toast.error(errText(e, "Couldn't save")),
  });
  const switchOn = useMutation({
    mutationFn: (isActive: boolean) => tenantsApi.update(company._id, { isActive }),
    onSuccess: (_r, isActive) => { toast.success(isActive ? 'Switched back on' : 'Switched off: everyone there is signed out'); queryClient.invalidateQueries({ queryKey: ['tenants'] }); },
    onError: (e) => toast.error(errText(e, "Couldn't change it")),
  });
  const used = company._count?.employees ?? 0;
  const limit = company.maxEmployees ?? 0;
  const blocked = !company.isActive || ['SUSPENDED', 'CANCELLED'].includes(company.subscriptionStatus);
  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between space-y-0">
        <div>
          <CardTitle className="flex items-center gap-2"><Building2 className="h-4 w-4" />{company.name}</CardTitle>
          <CardDescription>{company.domain || company.slug}</CardDescription>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="info">{company.subscriptionTier.toLowerCase()}</Badge>
          <Badge variant={blocked ? 'error' : company.subscriptionStatus === 'PAST_DUE' ? 'warning' : 'success'}>
            {!company.isActive ? 'switched off' : company.subscriptionStatus.toLowerCase().replace('_', ' ')}
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap gap-6 text-sm">
          <span><strong>{used}</strong> of {limit} employees</span>
          <span><strong>{company._count?.admins ?? 0}</strong> admins</span>
          <span><strong>{company._count?.departments ?? 0}</strong> departments</span>
        </div>
        <div className="h-2 w-full rounded bg-muted">
          <div className={`h-2 rounded ${used >= limit ? 'bg-destructive' : 'bg-primary'}`} style={{ width: `${Math.min(100, limit ? (used / limit) * 100 : 0)}%` }} />
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => setOpen(!open)}>{open ? 'Close' : 'Manage plan and admins'}</Button>
          <Button variant={company.isActive ? 'destructive' : 'default'} size="sm" onClick={() => switchOn.mutate(!company.isActive)} disabled={switchOn.isPending}>
            {company.isActive ? 'Switch off' : 'Switch back on'}
          </Button>
        </div>
        {open && (
          <>
            <div className="grid gap-3 border-t pt-3 md:grid-cols-4">
              <div className="space-y-1">
                <Label>Plan</Label>
                <select className="w-full rounded-md border bg-background px-2 py-2 text-sm" value={plan.subscriptionTier} onChange={(e) => setPlan({ ...plan, subscriptionTier: e.target.value })}>
                  {TIERS.map((t) => <option key={t} value={t}>{t.toLowerCase()}</option>)}
                </select>
              </div>
              <div className="space-y-1">
                <Label>Subscription</Label>
                <select className="w-full rounded-md border bg-background px-2 py-2 text-sm" value={plan.subscriptionStatus} onChange={(e) => setPlan({ ...plan, subscriptionStatus: e.target.value })}>
                  {STATUSES.map((t) => <option key={t} value={t}>{t.toLowerCase().replace('_', ' ')}</option>)}
                </select>
              </div>
              <div className="space-y-1">
                <Label>Employee limit</Label>
                <Input type="number" value={plan.maxEmployees} onChange={(e) => setPlan({ ...plan, maxEmployees: e.target.value })} />
              </div>
              <div className="space-y-1">
                <Label>Admin limit</Label>
                <Input type="number" value={plan.maxAdmins} onChange={(e) => setPlan({ ...plan, maxAdmins: e.target.value })} />
              </div>
            </div>
            <div className="flex gap-2">
              <Button size="sm" onClick={() => save.mutate({})} disabled={save.isPending}>Save plan</Button>
              {Number(plan.maxEmployees) < used && (
                <Button size="sm" variant="outline" onClick={() => save.mutate({ allowBelowCurrent: true })}>
                  Save anyway (no one is removed, new hires are blocked)
                </Button>
              )}
            </div>
            <Admins company={company} />
          </>
        )}
      </CardContent>
    </Card>
  );
}

export default function CompaniesPage() {
  const queryClient = useQueryClient();
  const { hasPermission } = useAuthStore();
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({
    name: '', slug: '', domain: '', subscriptionTier: 'PROFESSIONAL', maxEmployees: '300', maxAdmins: '3',
    adminEmail: '', adminFirstName: '', adminLastName: '', adminPassword: '',
  });
  const { data, isLoading } = useQuery({
    queryKey: ['tenants'],
    queryFn: () => tenantsApi.getAll({ limit: 100 }),
    enabled: hasPermission('tenants:manage'),
  });
  const companies: Company[] = data?.data?.data || [];

  const create = useMutation({
    mutationFn: () =>
      tenantsApi.create({
        name: form.name,
        slug: form.slug,
        domain: form.domain || undefined,
        subscriptionTier: form.subscriptionTier,
        maxEmployees: Number(form.maxEmployees),
        maxAdmins: Number(form.maxAdmins),
        firstAdmin: form.adminEmail
          ? { email: form.adminEmail, firstName: form.adminFirstName, lastName: form.adminLastName, password: form.adminPassword }
          : undefined,
      }),
    onSuccess: () => {
      toast.success('Company created. Its admin can sign in now.');
      setCreating(false);
      queryClient.invalidateQueries({ queryKey: ['tenants'] });
    },
    onError: (e) => toast.error(errText(e, "Couldn't create the company")),
  });

  if (!hasPermission('tenants:manage')) {
    return (
      <div className="p-6 text-sm text-muted-foreground">Only the CRMX platform owner can see this page.</div>
    );
  }

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm({ ...form, [k]: e.target.value });

  return (
    <div className="flex flex-col">
      <Header
        title="Customer companies"
        subtitle="Every company subscribed to CRMX, with its plan, head count and admins"
        actions={<Button onClick={() => setCreating(!creating)}><Plus className="mr-2 h-4 w-4" />New company</Button>}
      />
      <div className="flex-1 space-y-4 p-6">
        {creating && (
          <Card>
            <CardHeader>
              <CardTitle>New company</CardTitle>
              <CardDescription>Create the company and its first admin together. The admin can then bring in their people by Excel, SAP, Salesforce or by hand.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="grid gap-2 md:grid-cols-3">
                <Input placeholder="Company name" value={form.name} onChange={set('name')} />
                <Input placeholder="Short name for links (e.g. kairos)" value={form.slug} onChange={set('slug')} />
                <Input placeholder="Email domain (e.g. kairoslogistics.in)" value={form.domain} onChange={set('domain')} />
                <select className="rounded-md border bg-background px-2 py-2 text-sm" value={form.subscriptionTier} onChange={set('subscriptionTier')}>
                  {TIERS.map((t) => <option key={t} value={t}>{t.toLowerCase()}</option>)}
                </select>
                <Input type="number" placeholder="Employee limit" value={form.maxEmployees} onChange={set('maxEmployees')} />
                <Input type="number" placeholder="Admin limit" value={form.maxAdmins} onChange={set('maxAdmins')} />
              </div>
              <p className="text-sm font-medium">First admin</p>
              <div className="grid gap-2 md:grid-cols-4">
                <Input placeholder="Work email" value={form.adminEmail} onChange={set('adminEmail')} />
                <Input placeholder="First name" value={form.adminFirstName} onChange={set('adminFirstName')} />
                <Input placeholder="Last name" value={form.adminLastName} onChange={set('adminLastName')} />
                <Input placeholder="Starting password" type="password" autoComplete="new-password" value={form.adminPassword} onChange={set('adminPassword')} />
              </div>
              <Button onClick={() => create.mutate()} disabled={create.isPending || !form.name || !form.slug}>
                {create.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Create company
              </Button>
            </CardContent>
          </Card>
        )}
        {isLoading ? <Loader2 className="h-5 w-5 animate-spin" /> : companies.map((c) => <CompanyCard key={c._id} company={c} />)}
      </div>
    </div>
  );
}
