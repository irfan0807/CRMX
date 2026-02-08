'use client';

import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Plug,
  Plus,
  Settings,
  RefreshCw,
  CheckCircle2,
  XCircle,
  AlertCircle,
  ArrowUpRight,
  Zap,
  Database,
  Cloud,
  Link2,
  Key,
  History,
  PlayCircle,
  PauseCircle,
  Activity,
} from 'lucide-react';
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
  DialogTrigger,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { integrationsApi } from '@/lib/api';
import { formatDate, formatRelativeTime } from '@/lib/utils';

const availableIntegrations = [
  {
    id: 'sap',
    name: 'SAP ERP',
    description: 'Enterprise resource planning integration',
    icon: Database,
    category: 'ERP',
    status: 'connected',
    lastSync: '2024-01-10T10:30:00',
    syncStatus: 'success',
  },
  {
    id: 'quickbooks',
    name: 'QuickBooks',
    description: 'Accounting and payroll sync',
    icon: Database,
    category: 'Accounting',
    status: 'connected',
    lastSync: '2024-01-10T08:00:00',
    syncStatus: 'success',
  },
  {
    id: 'slack',
    name: 'Slack',
    description: 'Team notifications and alerts',
    icon: Cloud,
    category: 'Communication',
    status: 'connected',
    lastSync: null,
    syncStatus: null,
  },
  {
    id: 'google-workspace',
    name: 'Google Workspace',
    description: 'Calendar and directory sync',
    icon: Cloud,
    category: 'Productivity',
    status: 'disconnected',
    lastSync: null,
    syncStatus: null,
  },
  {
    id: 'microsoft-365',
    name: 'Microsoft 365',
    description: 'Email and calendar integration',
    icon: Cloud,
    category: 'Productivity',
    status: 'disconnected',
    lastSync: null,
    syncStatus: null,
  },
  {
    id: 'workday',
    name: 'Workday',
    description: 'HR and talent management sync',
    icon: Database,
    category: 'HR',
    status: 'pending',
    lastSync: null,
    syncStatus: null,
  },
  {
    id: 'adp',
    name: 'ADP',
    description: 'Payroll and benefits integration',
    icon: Database,
    category: 'Payroll',
    status: 'error',
    lastSync: '2024-01-09T14:00:00',
    syncStatus: 'failed',
  },
  {
    id: 'bamboohr',
    name: 'BambooHR',
    description: 'HR data synchronization',
    icon: Database,
    category: 'HR',
    status: 'disconnected',
    lastSync: null,
    syncStatus: null,
  },
];

const syncLogs = [
  { integration: 'SAP ERP', action: 'Employee Sync', status: 'success', records: 156, time: '2024-01-10T10:30:00' },
  { integration: 'QuickBooks', action: 'Payroll Export', status: 'success', records: 45, time: '2024-01-10T08:00:00' },
  { integration: 'SAP ERP', action: 'Department Sync', status: 'success', records: 12, time: '2024-01-10T06:00:00' },
  { integration: 'ADP', action: 'Benefits Sync', status: 'failed', records: 0, time: '2024-01-09T14:00:00', error: 'Authentication failed' },
  { integration: 'Slack', action: 'Notification', status: 'success', records: 1, time: '2024-01-09T11:30:00' },
];

export default function IntegrationsPage() {
  const queryClient = useQueryClient();
  const [isConfigOpen, setIsConfigOpen] = useState(false);
  const [selectedIntegration, setSelectedIntegration] = useState<any>(null);

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'connected':
        return (
          <Badge variant="success" className="gap-1">
            <CheckCircle2 className="h-3 w-3" /> Connected
          </Badge>
        );
      case 'disconnected':
        return (
          <Badge variant="secondary" className="gap-1">
            <XCircle className="h-3 w-3" /> Disconnected
          </Badge>
        );
      case 'pending':
        return (
          <Badge variant="warning" className="gap-1">
            <AlertCircle className="h-3 w-3" /> Pending
          </Badge>
        );
      case 'error':
        return (
          <Badge variant="error" className="gap-1">
            <XCircle className="h-3 w-3" /> Error
          </Badge>
        );
      default:
        return <Badge variant="secondary">{status}</Badge>;
    }
  };

  const getSyncStatusBadge = (status: string | null) => {
    if (!status) return null;
    switch (status) {
      case 'success':
        return <Badge variant="success">Synced</Badge>;
      case 'failed':
        return <Badge variant="error">Failed</Badge>;
      case 'syncing':
        return (
          <Badge variant="info" className="gap-1">
            <RefreshCw className="h-3 w-3 animate-spin" /> Syncing
          </Badge>
        );
      default:
        return <Badge variant="secondary">{status}</Badge>;
    }
  };

  const connectedIntegrations = availableIntegrations.filter(
    (i) => i.status === 'connected' || i.status === 'error'
  );
  const availableToConnect = availableIntegrations.filter(
    (i) => i.status === 'disconnected' || i.status === 'pending'
  );

  return (
    <div className="flex flex-col">
      <Header
        title="Integrations"
        subtitle="Connect and manage external services"
      />

      <div className="flex-1 space-y-6 p-6">
        {/* Stats */}
        <div className="grid gap-4 md:grid-cols-4">
          <Card>
            <CardHeader className="pb-2">
              <CardDescription>Connected</CardDescription>
              <CardTitle className="text-3xl text-green-600">
                {availableIntegrations.filter((i) => i.status === 'connected').length}
              </CardTitle>
            </CardHeader>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardDescription>Available</CardDescription>
              <CardTitle className="text-3xl">
                {availableIntegrations.filter((i) => i.status === 'disconnected').length}
              </CardTitle>
            </CardHeader>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardDescription>Pending Setup</CardDescription>
              <CardTitle className="text-3xl text-yellow-600">
                {availableIntegrations.filter((i) => i.status === 'pending').length}
              </CardTitle>
            </CardHeader>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardDescription>Errors</CardDescription>
              <CardTitle className="text-3xl text-red-600">
                {availableIntegrations.filter((i) => i.status === 'error').length}
              </CardTitle>
            </CardHeader>
          </Card>
        </div>

        <Tabs defaultValue="connected">
          <TabsList>
            <TabsTrigger value="connected">Connected</TabsTrigger>
            <TabsTrigger value="available">Available</TabsTrigger>
            <TabsTrigger value="logs">Sync Logs</TabsTrigger>
          </TabsList>

          <TabsContent value="connected" className="mt-6">
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {connectedIntegrations.map((integration) => {
                const Icon = integration.icon;
                return (
                  <Card key={integration.id}>
                    <CardHeader>
                      <div className="flex items-start justify-between">
                        <div className="flex items-center gap-3">
                          <div className="w-12 h-12 bg-primary/10 rounded-lg flex items-center justify-center">
                            <Icon className="h-6 w-6 text-primary" />
                          </div>
                          <div>
                            <CardTitle className="text-lg">{integration.name}</CardTitle>
                            <CardDescription>{integration.category}</CardDescription>
                          </div>
                        </div>
                        {getStatusBadge(integration.status)}
                      </div>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      <p className="text-sm text-muted-foreground">
                        {integration.description}
                      </p>

                      {integration.lastSync && (
                        <div className="flex items-center justify-between text-sm">
                          <span className="text-muted-foreground">Last sync:</span>
                          <div className="flex items-center gap-2">
                            <span>{formatRelativeTime(integration.lastSync)}</span>
                            {getSyncStatusBadge(integration.syncStatus)}
                          </div>
                        </div>
                      )}

                      <div className="flex gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          className="flex-1"
                          onClick={() => {
                            setSelectedIntegration(integration);
                            setIsConfigOpen(true);
                          }}
                        >
                          <Settings className="h-4 w-4 mr-2" />
                          Configure
                        </Button>
                        <Button variant="outline" size="sm">
                          <RefreshCw className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          className={integration.status === 'connected' ? '' : 'text-red-600'}
                        >
                          {integration.status === 'connected' ? (
                            <PauseCircle className="h-4 w-4" />
                          ) : (
                            <PlayCircle className="h-4 w-4" />
                          )}
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          </TabsContent>

          <TabsContent value="available" className="mt-6">
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {availableToConnect.map((integration) => {
                const Icon = integration.icon;
                return (
                  <Card key={integration.id} className="border-dashed">
                    <CardHeader>
                      <div className="flex items-start justify-between">
                        <div className="flex items-center gap-3">
                          <div className="w-12 h-12 bg-muted rounded-lg flex items-center justify-center">
                            <Icon className="h-6 w-6 text-muted-foreground" />
                          </div>
                          <div>
                            <CardTitle className="text-lg">{integration.name}</CardTitle>
                            <CardDescription>{integration.category}</CardDescription>
                          </div>
                        </div>
                        {getStatusBadge(integration.status)}
                      </div>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      <p className="text-sm text-muted-foreground">
                        {integration.description}
                      </p>
                      <Button className="w-full">
                        <Link2 className="h-4 w-4 mr-2" />
                        Connect
                      </Button>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          </TabsContent>

          <TabsContent value="logs" className="mt-6">
            <Card>
              <CardHeader className="border-b">
                <div className="flex items-center justify-between">
                  <div>
                    <CardTitle>Sync Activity</CardTitle>
                    <CardDescription>
                      Recent integration sync history
                    </CardDescription>
                  </div>
                  <Select defaultValue="all">
                    <SelectTrigger className="w-[180px]">
                      <SelectValue placeholder="Filter by integration" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Integrations</SelectItem>
                      <SelectItem value="sap">SAP ERP</SelectItem>
                      <SelectItem value="quickbooks">QuickBooks</SelectItem>
                      <SelectItem value="slack">Slack</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </CardHeader>
              <CardContent className="p-0">
                <table className="data-table">
                  <thead className="table-header">
                    <tr>
                      <th>Integration</th>
                      <th>Action</th>
                      <th>Records</th>
                      <th>Status</th>
                      <th>Time</th>
                      <th>Details</th>
                    </tr>
                  </thead>
                  <tbody>
                    {syncLogs.map((log, index) => (
                      <tr key={index}>
                        <td>
                          <div className="flex items-center gap-2">
                            <Database className="h-4 w-4 text-muted-foreground" />
                            <span className="font-medium">{log.integration}</span>
                          </div>
                        </td>
                        <td>{log.action}</td>
                        <td>{log.records}</td>
                        <td>
                          {log.status === 'success' ? (
                            <Badge variant="success">Success</Badge>
                          ) : (
                            <Badge variant="error">Failed</Badge>
                          )}
                        </td>
                        <td className="text-muted-foreground">
                          {formatRelativeTime(log.time)}
                        </td>
                        <td>
                          {log.error ? (
                            <span className="text-sm text-red-600">{log.error}</span>
                          ) : (
                            <Button variant="ghost" size="sm">
                              View
                            </Button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>

        {/* API Keys Section */}
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <Key className="h-5 w-5" />
                  API Keys
                </CardTitle>
                <CardDescription>
                  Manage API keys for external integrations
                </CardDescription>
              </div>
              <Button>
                <Plus className="h-4 w-4 mr-2" />
                Generate New Key
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              {[
                { name: 'Production API Key', created: '2024-01-01', lastUsed: '2024-01-10', status: 'active' },
                { name: 'Development API Key', created: '2023-12-15', lastUsed: '2024-01-08', status: 'active' },
                { name: 'Legacy Integration Key', created: '2023-06-01', lastUsed: '2023-10-20', status: 'revoked' },
              ].map((key, index) => (
                <div
                  key={index}
                  className="flex items-center justify-between p-4 border rounded-lg"
                >
                  <div className="flex items-center gap-4">
                    <div className="w-10 h-10 bg-primary/10 rounded flex items-center justify-center">
                      <Key className="h-5 w-5 text-primary" />
                    </div>
                    <div>
                      <p className="font-medium">{key.name}</p>
                      <p className="text-sm text-muted-foreground">
                        Created {formatDate(key.created)} • Last used{' '}
                        {formatRelativeTime(key.lastUsed)}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <Badge variant={key.status === 'active' ? 'success' : 'secondary'}>
                      {key.status}
                    </Badge>
                    <Button variant="outline" size="sm">
                      Manage
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Configuration Dialog */}
      <Dialog open={isConfigOpen} onOpenChange={setIsConfigOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Configure {selectedIntegration?.name}</DialogTitle>
            <DialogDescription>
              Update integration settings and credentials
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-4">
            <div className="grid gap-2">
              <Label>API Endpoint</Label>
              <Input
                placeholder="https://api.example.com"
                defaultValue="https://api.sap.example.com/v1"
              />
            </div>
            <div className="grid gap-2">
              <Label>API Key</Label>
              <Input type="password" placeholder="••••••••••••••••" />
            </div>
            <div className="grid gap-2">
              <Label>Sync Frequency</Label>
              <Select defaultValue="hourly">
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="realtime">Real-time</SelectItem>
                  <SelectItem value="hourly">Hourly</SelectItem>
                  <SelectItem value="daily">Daily</SelectItem>
                  <SelectItem value="weekly">Weekly</SelectItem>
                  <SelectItem value="manual">Manual Only</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-2">
              <Label>Data Sync Options</Label>
              <div className="space-y-2">
                {['Employees', 'Departments', 'Payroll', 'Attendance'].map((option) => (
                  <label key={option} className="flex items-center gap-2">
                    <input type="checkbox" defaultChecked className="rounded" />
                    <span className="text-sm">{option}</span>
                  </label>
                ))}
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsConfigOpen(false)}>
              Cancel
            </Button>
            <Button>Save Changes</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
