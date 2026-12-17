'use client';

import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Loader2, Plug, RefreshCw, CheckCircle2, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import { Header } from '@/components/layout/header';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { integrationsApi } from '@/lib/api';
import { formatRelativeTime } from '@/lib/utils';

// The HR systems CRMX can read people from. Fields follow each vendor's documented API.
const SYSTEMS = {
  SAP: {
    name: 'SAP SuccessFactors',
    description: 'Reads people from the SuccessFactors OData API (User entity), including managers and people who left.',
    fields: [
      { key: 'apiUrl', label: 'API address', placeholder: 'https://api4.successfactors.com', secret: false },
      { key: 'companyId', label: 'Company ID', placeholder: 'SUPERMOLOGYP', secret: false },
      { key: 'username', label: 'API user', placeholder: 'crmx_api', secret: false },
      { key: 'password', label: 'Password', placeholder: '', secret: true },
    ],
  },
  SALESFORCE: {
    name: 'Salesforce',
    description: 'Reads people from the Salesforce User object through a connected app (client credentials).',
    fields: [
      { key: 'instanceUrl', label: 'My Domain address', placeholder: 'https://yourcompany.my.salesforce.com', secret: false },
      { key: 'clientId', label: 'Consumer key', placeholder: '', secret: false },
      { key: 'clientSecret', label: 'Consumer secret', placeholder: '', secret: true },
    ],
  },
} as const;
type SystemType = keyof typeof SYSTEMS;

interface Integration {
  _id: string;
  type: string;
  name: string;
  status?: string;
  lastSyncAt?: string;
  isActive: boolean;
  _count?: { syncLogs: number };
}

type ApiErr = { response?: { data?: { error?: string; message?: string } } };
const errText = (e: unknown, fallback: string) => (e as ApiErr).response?.data?.error || (e as ApiErr).response?.data?.message || fallback;

function SyncHistory({ id }: { id: string }) {
  const { data } = useQuery({
    queryKey: ['integration-logs', id],
    queryFn: () => integrationsApi.getSyncLogs(id, { limit: 5 }),
    refetchInterval: (q) => ((q.state.data?.data?.data || []).some((l: { status: string }) => l.status === 'IN_PROGRESS') ? 3000 : false),
  });
  const logs: Array<{ _id: string; status: string; startedAt: string; recordsCreated: number; recordsUpdated: number; recordsFailed: number; errorMessages?: string[] }> =
    data?.data?.data || [];
  if (!logs.length) return <p className="text-xs text-muted-foreground">Not synced yet.</p>;
  return (
    <ul className="space-y-1 text-xs">
      {logs.map((l) => (
        <li key={l._id}>
          <Badge variant={l.status === 'SUCCESS' ? 'success' : l.status === 'FAILED' ? 'error' : l.status === 'PARTIAL' ? 'warning' : 'outline'}>
            {l.status === 'IN_PROGRESS' ? 'running' : l.status.toLowerCase()}
          </Badge>{' '}
          {formatRelativeTime(l.startedAt)}: {l.recordsCreated} added, {l.recordsUpdated} updated, {l.recordsFailed} refused
          {l.errorMessages?.[0] && <span className="text-destructive"> ({l.errorMessages[0]})</span>}
        </li>
      ))}
    </ul>
  );
}

export default function IntegrationsPage() {
  const queryClient = useQueryClient();
  const [adding, setAdding] = useState<SystemType | null>(null);
  const [form, setForm] = useState<Record<string, string>>({});

  const { data, isLoading } = useQuery({ queryKey: ['integrations'], queryFn: () => integrationsApi.getAll() });
  const integrations: Integration[] = (data?.data || []).filter((i: Integration) => i.isActive !== false);

  const create = useMutation({
    mutationFn: () => integrationsApi.create({ type: adding, name: SYSTEMS[adding!].name, credentials: form }),
    onSuccess: () => {
      toast.success('Saved. Test the connection next.');
      setAdding(null);
      setForm({});
      queryClient.invalidateQueries({ queryKey: ['integrations'] });
    },
    onError: (e) => toast.error(errText(e, "Couldn't save the connection")),
  });

  const test = useMutation({
    mutationFn: (id: string) => integrationsApi.testConnection(id),
    onSuccess: (res) => (res.data.success ? toast.success(res.data.message) : toast.error(res.data.message)),
    onError: (e) => toast.error(errText(e, 'The test failed')),
  });

  const sync = useMutation({
    mutationFn: (id: string) => integrationsApi.sync(id, { entities: ['employees'] }),
    onSuccess: (_res, id) => {
      toast.success('Sync started');
      queryClient.invalidateQueries({ queryKey: ['integration-logs', id] });
    },
    onError: (e) => toast.error(errText(e, "Couldn't start the sync")),
  });

  return (
    <div className="flex flex-col">
      <Header title="HR system connections" subtitle="Bring people in from SAP SuccessFactors or Salesforce and keep them up to date" />
      <div className="flex-1 space-y-6 p-6">
        {isLoading ? (
          <Loader2 className="h-5 w-5 animate-spin" />
        ) : (
          integrations.map((i) => (
            <Card key={i._id}>
              <CardHeader className="flex flex-row items-start justify-between space-y-0">
                <div>
                  <CardTitle className="flex items-center gap-2"><Plug className="h-4 w-4" />{i.name}</CardTitle>
                  <CardDescription>{i.lastSyncAt ? `Last synced ${formatRelativeTime(i.lastSyncAt)}` : 'Not synced yet'}</CardDescription>
                </div>
                <div className="flex gap-2">
                  <Button variant="outline" size="sm" onClick={() => test.mutate(i._id)} disabled={test.isPending}>
                    {test.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <CheckCircle2 className="mr-2 h-4 w-4" />}Test connection
                  </Button>
                  <Button size="sm" onClick={() => sync.mutate(i._id)} disabled={sync.isPending}>
                    <RefreshCw className="mr-2 h-4 w-4" />Sync people now
                  </Button>
                </div>
              </CardHeader>
              <CardContent>
                <SyncHistory id={i._id} />
              </CardContent>
            </Card>
          ))
        )}

        <div className="grid gap-4 md:grid-cols-2">
          {(Object.keys(SYSTEMS) as SystemType[]).map((t) => (
            <Card key={t}>
              <CardHeader>
                <CardTitle>{SYSTEMS[t].name}</CardTitle>
                <CardDescription>{SYSTEMS[t].description}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {adding === t ? (
                  <>
                    {SYSTEMS[t].fields.map((f) => (
                      <div key={f.key} className="space-y-1">
                        <Label htmlFor={`${t}-${f.key}`}>{f.label}</Label>
                        <Input
                          id={`${t}-${f.key}`}
                          type={f.secret ? 'password' : 'text'}
                          placeholder={f.placeholder}
                          autoComplete="off"
                          value={form[f.key] || ''}
                          onChange={(e) => setForm((s) => ({ ...s, [f.key]: e.target.value }))}
                        />
                      </div>
                    ))}
                    <p className="text-xs text-muted-foreground">Passwords and secrets are stored encrypted and never shown again.</p>
                    <div className="flex gap-2">
                      <Button onClick={() => create.mutate()} disabled={create.isPending || SYSTEMS[t].fields.some((f) => !form[f.key])}>
                        {create.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Save
                      </Button>
                      <Button variant="ghost" onClick={() => { setAdding(null); setForm({}); }}>
                        <XCircle className="mr-2 h-4 w-4" />Cancel
                      </Button>
                    </div>
                  </>
                ) : (
                  <Button variant="outline" onClick={() => { setAdding(t); setForm({}); }}>Connect {SYSTEMS[t].name}</Button>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    </div>
  );
}
