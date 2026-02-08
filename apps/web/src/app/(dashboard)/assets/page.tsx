'use client';

import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Package,
  Plus,
  Search,
  Filter,
  Edit,
  Trash2,
  MoreVertical,
  Laptop,
  Monitor,
  Smartphone,
  Car,
  Headphones,
  Building,
  QrCode,
  Download,
  UserPlus,
  History,
  AlertTriangle,
  CheckCircle2,
  Clock,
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
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { assetsApi } from '@/lib/api';
import { formatDate, formatCurrency } from '@/lib/utils';

const assetCategories = [
  { id: 'laptop', name: 'Laptops', icon: Laptop },
  { id: 'desktop', name: 'Desktops', icon: Monitor },
  { id: 'phone', name: 'Phones', icon: Smartphone },
  { id: 'vehicle', name: 'Vehicles', icon: Car },
  { id: 'accessories', name: 'Accessories', icon: Headphones },
  { id: 'furniture', name: 'Furniture', icon: Building },
];

export default function AssetsPage() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [isAssignOpen, setIsAssignOpen] = useState(false);
  const [selectedAsset, setSelectedAsset] = useState<any>(null);

  // Form state
  const [formData, setFormData] = useState({
    name: '',
    category: '',
    serialNumber: '',
    purchaseDate: '',
    purchasePrice: '',
    warrantyExpiry: '',
    description: '',
  });

  // Fetch assets
  const { data, isLoading } = useQuery({
    queryKey: ['assets', categoryFilter, statusFilter],
    queryFn: () => assetsApi.getAll({ category: categoryFilter !== 'all' ? categoryFilter : undefined }),
  });

  const assets = data?.data?.data || [];

  // Sample assets for demo
  const sampleAssets = [
    { id: '1', name: 'MacBook Pro 16"', category: 'laptop', serialNumber: 'MBP-2024-001', status: 'ASSIGNED', assignedTo: 'John Smith', purchaseDate: '2024-01-10', purchasePrice: 2499, warrantyExpiry: '2027-01-10' },
    { id: '2', name: 'Dell XPS 15', category: 'laptop', serialNumber: 'DELL-XPS-002', status: 'AVAILABLE', assignedTo: null, purchaseDate: '2023-11-15', purchasePrice: 1899, warrantyExpiry: '2026-11-15' },
    { id: '3', name: 'iPhone 15 Pro', category: 'phone', serialNumber: 'IPH-15P-003', status: 'ASSIGNED', assignedTo: 'Sarah Johnson', purchaseDate: '2023-12-01', purchasePrice: 1199, warrantyExpiry: '2024-12-01' },
    { id: '4', name: 'Dell Monitor 27"', category: 'desktop', serialNumber: 'MON-DELL-004', status: 'MAINTENANCE', assignedTo: null, purchaseDate: '2023-06-20', purchasePrice: 399, warrantyExpiry: '2026-06-20' },
    { id: '5', name: 'Standing Desk', category: 'furniture', serialNumber: 'DESK-001', status: 'ASSIGNED', assignedTo: 'Mike Brown', purchaseDate: '2023-03-15', purchasePrice: 699, warrantyExpiry: '2028-03-15' },
    { id: '6', name: 'Toyota Camry 2023', category: 'vehicle', serialNumber: 'VEH-TOY-001', status: 'ASSIGNED', assignedTo: 'Manager A', purchaseDate: '2023-02-01', purchasePrice: 35000, warrantyExpiry: '2026-02-01' },
    { id: '7', name: 'AirPods Pro', category: 'accessories', serialNumber: 'APP-001', status: 'RETIRED', assignedTo: null, purchaseDate: '2022-08-10', purchasePrice: 249, warrantyExpiry: '2023-08-10' },
  ];

  const filteredAssets = sampleAssets.filter((asset) => {
    const matchesCategory = categoryFilter === 'all' || asset.category === categoryFilter;
    const matchesStatus = statusFilter === 'all' || asset.status === statusFilter;
    const matchesSearch =
      asset.name.toLowerCase().includes(search.toLowerCase()) ||
      asset.serialNumber.toLowerCase().includes(search.toLowerCase());
    return matchesCategory && matchesStatus && matchesSearch;
  });

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'AVAILABLE':
        return <Badge variant="success">Available</Badge>;
      case 'ASSIGNED':
        return <Badge variant="info">Assigned</Badge>;
      case 'MAINTENANCE':
        return <Badge variant="warning">Maintenance</Badge>;
      case 'RETIRED':
        return <Badge variant="secondary">Retired</Badge>;
      default:
        return <Badge variant="secondary">{status}</Badge>;
    }
  };

  const getCategoryIcon = (category: string) => {
    const cat = assetCategories.find((c) => c.id === category);
    return cat ? cat.icon : Package;
  };

  // Calculate stats
  const stats = {
    total: sampleAssets.length,
    available: sampleAssets.filter((a) => a.status === 'AVAILABLE').length,
    assigned: sampleAssets.filter((a) => a.status === 'ASSIGNED').length,
    maintenance: sampleAssets.filter((a) => a.status === 'MAINTENANCE').length,
    totalValue: sampleAssets.reduce((sum, a) => sum + a.purchasePrice, 0),
  };

  return (
    <div className="flex flex-col">
      <Header
        title="Assets"
        subtitle="Track and manage company assets"
      />

      <div className="flex-1 space-y-6 p-6">
        {/* Stats Cards */}
        <div className="grid gap-4 md:grid-cols-5">
          <Card>
            <CardHeader className="pb-2">
              <CardDescription>Total Assets</CardDescription>
              <CardTitle className="text-3xl">{stats.total}</CardTitle>
            </CardHeader>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardDescription>Available</CardDescription>
              <CardTitle className="text-3xl text-green-600">{stats.available}</CardTitle>
            </CardHeader>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardDescription>Assigned</CardDescription>
              <CardTitle className="text-3xl text-blue-600">{stats.assigned}</CardTitle>
            </CardHeader>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardDescription>In Maintenance</CardDescription>
              <CardTitle className="text-3xl text-yellow-600">{stats.maintenance}</CardTitle>
            </CardHeader>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardDescription>Total Value</CardDescription>
              <CardTitle className="text-3xl">{formatCurrency(stats.totalValue)}</CardTitle>
            </CardHeader>
          </Card>
        </div>

        <Tabs defaultValue="inventory">
          <TabsList>
            <TabsTrigger value="inventory">Inventory</TabsTrigger>
            <TabsTrigger value="assignments">Assignments</TabsTrigger>
            <TabsTrigger value="maintenance">Maintenance</TabsTrigger>
          </TabsList>

          <TabsContent value="inventory" className="mt-6">
            <Card>
              <CardHeader className="border-b">
                <div className="flex items-center justify-between">
                  <div>
                    <CardTitle>Asset Inventory</CardTitle>
                    <CardDescription>
                      View and manage all company assets
                    </CardDescription>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button variant="outline">
                      <Download className="h-4 w-4 mr-2" />
                      Export
                    </Button>
                    <Dialog open={isAddOpen} onOpenChange={setIsAddOpen}>
                      <DialogTrigger asChild>
                        <Button>
                          <Plus className="h-4 w-4 mr-2" />
                          Add Asset
                        </Button>
                      </DialogTrigger>
                      <DialogContent className="max-w-2xl">
                        <DialogHeader>
                          <DialogTitle>Add New Asset</DialogTitle>
                          <DialogDescription>
                            Register a new asset in the system
                          </DialogDescription>
                        </DialogHeader>
                        <div className="grid gap-4 py-4">
                          <div className="grid grid-cols-2 gap-4">
                            <div className="grid gap-2">
                              <Label>Asset Name</Label>
                              <Input
                                placeholder="e.g., MacBook Pro 16"
                                value={formData.name}
                                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                              />
                            </div>
                            <div className="grid gap-2">
                              <Label>Category</Label>
                              <Select
                                value={formData.category}
                                onValueChange={(value) => setFormData({ ...formData, category: value })}
                              >
                                <SelectTrigger>
                                  <SelectValue placeholder="Select category" />
                                </SelectTrigger>
                                <SelectContent>
                                  {assetCategories.map((cat) => (
                                    <SelectItem key={cat.id} value={cat.id}>
                                      {cat.name}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            </div>
                          </div>
                          <div className="grid grid-cols-2 gap-4">
                            <div className="grid gap-2">
                              <Label>Serial Number</Label>
                              <Input
                                placeholder="Enter serial number"
                                value={formData.serialNumber}
                                onChange={(e) => setFormData({ ...formData, serialNumber: e.target.value })}
                              />
                            </div>
                            <div className="grid gap-2">
                              <Label>Purchase Price</Label>
                              <Input
                                type="number"
                                placeholder="0.00"
                                value={formData.purchasePrice}
                                onChange={(e) => setFormData({ ...formData, purchasePrice: e.target.value })}
                              />
                            </div>
                          </div>
                          <div className="grid grid-cols-2 gap-4">
                            <div className="grid gap-2">
                              <Label>Purchase Date</Label>
                              <Input
                                type="date"
                                value={formData.purchaseDate}
                                onChange={(e) => setFormData({ ...formData, purchaseDate: e.target.value })}
                              />
                            </div>
                            <div className="grid gap-2">
                              <Label>Warranty Expiry</Label>
                              <Input
                                type="date"
                                value={formData.warrantyExpiry}
                                onChange={(e) => setFormData({ ...formData, warrantyExpiry: e.target.value })}
                              />
                            </div>
                          </div>
                          <div className="grid gap-2">
                            <Label>Description</Label>
                            <Input
                              placeholder="Additional details"
                              value={formData.description}
                              onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                            />
                          </div>
                        </div>
                        <DialogFooter>
                          <Button variant="outline" onClick={() => setIsAddOpen(false)}>
                            Cancel
                          </Button>
                          <Button>Add Asset</Button>
                        </DialogFooter>
                      </DialogContent>
                    </Dialog>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="p-0">
                {/* Filters */}
                <div className="flex flex-wrap items-center gap-4 p-4 border-b">
                  <div className="relative flex-1 max-w-sm">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input
                      placeholder="Search assets..."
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
                      {assetCategories.map((cat) => (
                        <SelectItem key={cat.id} value={cat.id}>
                          {cat.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Select value={statusFilter} onValueChange={setStatusFilter}>
                    <SelectTrigger className="w-[150px]">
                      <SelectValue placeholder="Status" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Status</SelectItem>
                      <SelectItem value="AVAILABLE">Available</SelectItem>
                      <SelectItem value="ASSIGNED">Assigned</SelectItem>
                      <SelectItem value="MAINTENANCE">Maintenance</SelectItem>
                      <SelectItem value="RETIRED">Retired</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {/* Table */}
                <table className="data-table">
                  <thead className="table-header">
                    <tr>
                      <th>Asset</th>
                      <th>Serial Number</th>
                      <th>Category</th>
                      <th>Assigned To</th>
                      <th>Value</th>
                      <th>Warranty</th>
                      <th>Status</th>
                      <th className="w-[50px]">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredAssets.map((asset) => {
                      const CategoryIcon = getCategoryIcon(asset.category);
                      const warrantyExpired = new Date(asset.warrantyExpiry) < new Date();
                      return (
                        <tr key={asset.id}>
                          <td>
                            <div className="flex items-center gap-3">
                              <div className="w-10 h-10 bg-primary/10 rounded flex items-center justify-center">
                                <CategoryIcon className="h-5 w-5 text-primary" />
                              </div>
                              <span className="font-medium">{asset.name}</span>
                            </div>
                          </td>
                          <td>
                            <code className="text-xs bg-muted px-2 py-1 rounded">
                              {asset.serialNumber}
                            </code>
                          </td>
                          <td>
                            <Badge variant="outline">
                              {assetCategories.find((c) => c.id === asset.category)?.name}
                            </Badge>
                          </td>
                          <td>
                            {asset.assignedTo || (
                              <span className="text-muted-foreground">Unassigned</span>
                            )}
                          </td>
                          <td>{formatCurrency(asset.purchasePrice)}</td>
                          <td>
                            <div className="flex items-center gap-1">
                              {warrantyExpired ? (
                                <AlertTriangle className="h-4 w-4 text-red-500" />
                              ) : (
                                <CheckCircle2 className="h-4 w-4 text-green-500" />
                              )}
                              <span className={warrantyExpired ? 'text-red-500' : ''}>
                                {formatDate(asset.warrantyExpiry)}
                              </span>
                            </div>
                          </td>
                          <td>{getStatusBadge(asset.status)}</td>
                          <td>
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button variant="ghost" size="sm">
                                  <MoreVertical className="h-4 w-4" />
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end">
                                <DropdownMenuItem>
                                  <Edit className="h-4 w-4 mr-2" />
                                  Edit
                                </DropdownMenuItem>
                                <DropdownMenuItem
                                  onClick={() => {
                                    setSelectedAsset(asset);
                                    setIsAssignOpen(true);
                                  }}
                                >
                                  <UserPlus className="h-4 w-4 mr-2" />
                                  Assign
                                </DropdownMenuItem>
                                <DropdownMenuItem>
                                  <History className="h-4 w-4 mr-2" />
                                  View History
                                </DropdownMenuItem>
                                <DropdownMenuItem>
                                  <QrCode className="h-4 w-4 mr-2" />
                                  Generate QR
                                </DropdownMenuItem>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem className="text-red-600">
                                  <Trash2 className="h-4 w-4 mr-2" />
                                  Delete
                                </DropdownMenuItem>
                              </DropdownMenuContent>
                            </DropdownMenu>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="assignments" className="mt-6">
            <Card>
              <CardHeader>
                <CardTitle>Asset Assignments</CardTitle>
                <CardDescription>
                  Track asset assignments to employees
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="space-y-4">
                  {sampleAssets
                    .filter((a) => a.status === 'ASSIGNED')
                    .map((asset) => {
                      const CategoryIcon = getCategoryIcon(asset.category);
                      return (
                        <div
                          key={asset.id}
                          className="flex items-center justify-between p-4 border rounded-lg"
                        >
                          <div className="flex items-center gap-4">
                            <div className="w-12 h-12 bg-primary/10 rounded-lg flex items-center justify-center">
                              <CategoryIcon className="h-6 w-6 text-primary" />
                            </div>
                            <div>
                              <p className="font-medium">{asset.name}</p>
                              <p className="text-sm text-muted-foreground">
                                {asset.serialNumber}
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center gap-4">
                            <div className="text-right">
                              <p className="font-medium">{asset.assignedTo}</p>
                              <p className="text-sm text-muted-foreground">
                                Since {formatDate(asset.purchaseDate)}
                              </p>
                            </div>
                            <Button variant="outline" size="sm">
                              Unassign
                            </Button>
                          </div>
                        </div>
                      );
                    })}
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="maintenance" className="mt-6">
            <div className="grid gap-6 md:grid-cols-2">
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Clock className="h-5 w-5" />
                    Currently in Maintenance
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  {sampleAssets.filter((a) => a.status === 'MAINTENANCE').length === 0 ? (
                    <p className="text-center text-muted-foreground py-8">
                      No assets currently in maintenance
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {sampleAssets
                        .filter((a) => a.status === 'MAINTENANCE')
                        .map((asset) => {
                          const CategoryIcon = getCategoryIcon(asset.category);
                          return (
                            <div
                              key={asset.id}
                              className="flex items-center justify-between p-3 bg-yellow-50 dark:bg-yellow-950 rounded-lg"
                            >
                              <div className="flex items-center gap-3">
                                <CategoryIcon className="h-5 w-5 text-yellow-600" />
                                <div>
                                  <p className="font-medium">{asset.name}</p>
                                  <p className="text-xs text-muted-foreground">{asset.serialNumber}</p>
                                </div>
                              </div>
                              <Button size="sm" variant="outline">
                                Mark Ready
                              </Button>
                            </div>
                          );
                        })}
                    </div>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <AlertTriangle className="h-5 w-5" />
                    Warranty Expiring Soon
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="space-y-3">
                    {sampleAssets
                      .filter((a) => {
                        const expiry = new Date(a.warrantyExpiry);
                        const threeMonthsFromNow = new Date();
                        threeMonthsFromNow.setMonth(threeMonthsFromNow.getMonth() + 3);
                        return expiry < threeMonthsFromNow && expiry > new Date();
                      })
                      .map((asset) => {
                        const CategoryIcon = getCategoryIcon(asset.category);
                        return (
                          <div
                            key={asset.id}
                            className="flex items-center justify-between p-3 bg-orange-50 dark:bg-orange-950 rounded-lg"
                          >
                            <div className="flex items-center gap-3">
                              <CategoryIcon className="h-5 w-5 text-orange-600" />
                              <div>
                                <p className="font-medium">{asset.name}</p>
                                <p className="text-xs text-muted-foreground">
                                  Expires: {formatDate(asset.warrantyExpiry)}
                                </p>
                              </div>
                            </div>
                            <Button size="sm" variant="outline">
                              Renew
                            </Button>
                          </div>
                        );
                      })}
                  </div>
                </CardContent>
              </Card>
            </div>
          </TabsContent>
        </Tabs>
      </div>

      {/* Assign Dialog */}
      <Dialog open={isAssignOpen} onOpenChange={setIsAssignOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Assign Asset</DialogTitle>
            <DialogDescription>
              Assign {selectedAsset?.name} to an employee
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-4">
            <div className="grid gap-2">
              <Label>Select Employee</Label>
              <Select>
                <SelectTrigger>
                  <SelectValue placeholder="Choose employee" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="1">John Smith</SelectItem>
                  <SelectItem value="2">Sarah Johnson</SelectItem>
                  <SelectItem value="3">Mike Brown</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-2">
              <Label>Assignment Date</Label>
              <Input type="date" defaultValue={new Date().toISOString().split('T')[0]} />
            </div>
            <div className="grid gap-2">
              <Label>Notes</Label>
              <Input placeholder="Optional notes" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsAssignOpen(false)}>
              Cancel
            </Button>
            <Button>Assign Asset</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
