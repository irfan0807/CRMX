'use client';

import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Building2,
  Plus,
  Search,
  Edit,
  Trash2,
  MoreVertical,
  Users,
  ChevronRight,
  ChevronDown,
  FolderTree,
} from 'lucide-react';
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
  DialogTrigger,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { departmentsApi } from '@/lib/api';

interface Department {
  id: string;
  name: string;
  code: string;
  description?: string;
  parentId?: string;
  headId?: string;
  head?: {
    id: string;
    firstName: string;
    lastName: string;
  };
  _count?: {
    employees: number;
    children: number;
  };
  children?: Department[];
  isExpanded?: boolean;
}

// Radix Select doesn't allow an empty string as an item value.
const NO_PARENT = 'none';

export default function DepartmentsPage() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [expandedDepts, setExpandedDepts] = useState<Set<string>>(new Set());

  // Form state
  const [formData, setFormData] = useState({
    name: '',
    code: '',
    description: '',
    parentId: '',
  });

  // Fetch departments
  const { data, isLoading } = useQuery({
    queryKey: ['departments'],
    queryFn: () => departmentsApi.getAll(),
  });

  const departments: Department[] = data?.data?.data || [];

  // Create department mutation
  const createMutation = useMutation({
    mutationFn: (data: any) => departmentsApi.create(data),
    onSuccess: () => {
      toast.success('Department created successfully');
      queryClient.invalidateQueries({ queryKey: ['departments'] });
      setIsAddOpen(false);
      resetForm();
    },
    onError: () => {
      toast.error('Failed to create department');
    },
  });

  // Delete department mutation
  const deleteMutation = useMutation({
    mutationFn: (id: string) => departmentsApi.delete(id),
    onSuccess: () => {
      toast.success('Department deleted successfully');
      queryClient.invalidateQueries({ queryKey: ['departments'] });
    },
    onError: () => {
      toast.error('Failed to delete department');
    },
  });

  const resetForm = () => {
    setFormData({
      name: '',
      code: '',
      description: '',
      parentId: '',
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    createMutation.mutate({ ...formData, parentId: formData.parentId || undefined });
  };

  const toggleExpand = (id: string) => {
    setExpandedDepts((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  // Build department tree
  const buildTree = (depts: Department[], parentId: string | null = null): Department[] => {
    return depts
      .filter((d) => (d.parentId ?? null) === parentId)
      .map((dept) => ({
        ...dept,
        children: buildTree(depts, dept.id),
      }));
  };

  const departmentTree = buildTree(departments);

  // Filter departments
  const filterDepartments = (depts: Department[]): Department[] => {
    if (!search) return depts;
    return departments.filter(
      (d) =>
        d.name.toLowerCase().includes(search.toLowerCase()) ||
        d.code.toLowerCase().includes(search.toLowerCase())
    );
  };

  const filteredDepartments = search ? filterDepartments(departments) : departmentTree;

  // Render department row
  const renderDepartmentRow = (dept: Department, level: number = 0): React.ReactNode => {
    const hasChildren = dept.children && dept.children.length > 0;
    const isExpanded = expandedDepts.has(dept.id);

    return (
      <>
        <tr key={dept.id}>
          <td>
            <div className="flex items-center gap-2" style={{ paddingLeft: `${level * 24}px` }}>
              {hasChildren ? (
                <button
                  onClick={() => toggleExpand(dept.id)}
                  className="p-1 hover:bg-muted rounded"
                >
                  {isExpanded ? (
                    <ChevronDown className="h-4 w-4" />
                  ) : (
                    <ChevronRight className="h-4 w-4" />
                  )}
                </button>
              ) : (
                <span className="w-6" />
              )}
              <Building2 className="h-4 w-4 text-muted-foreground" />
              <span className="font-medium">{dept.name}</span>
            </div>
          </td>
          <td>
            <Badge variant="outline">{dept.code}</Badge>
          </td>
          <td className="text-muted-foreground">{dept.description || '-'}</td>
          <td>
            {dept.head ? (
              <span>
                {dept.head.firstName} {dept.head.lastName}
              </span>
            ) : (
              <span className="text-muted-foreground">Not assigned</span>
            )}
          </td>
          <td>
            <div className="flex items-center gap-1">
              <Users className="h-4 w-4 text-muted-foreground" />
              <span>{dept._count?.employees || 0}</span>
            </div>
          </td>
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
                  className="text-red-600"
                  onClick={() => deleteMutation.mutate(dept.id)}
                >
                  <Trash2 className="h-4 w-4 mr-2" />
                  Delete
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </td>
        </tr>
        {hasChildren && isExpanded && dept.children?.map((child) => renderDepartmentRow(child, level + 1))}
      </>
    );
  };

  return (
    <div className="flex flex-col">
      <Header
        title="Departments"
        subtitle="Manage company departments and hierarchy"
      />

      <div className="flex-1 space-y-6 p-6">
        {/* Stats Cards */}
        <div className="grid gap-4 md:grid-cols-4">
          <Card>
            <CardHeader className="pb-2">
              <CardDescription>Total Departments</CardDescription>
              <CardTitle className="text-3xl">{departments.length}</CardTitle>
            </CardHeader>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardDescription>Root Departments</CardDescription>
              <CardTitle className="text-3xl">
                {departments.filter((d) => !d.parentId).length}
              </CardTitle>
            </CardHeader>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardDescription>With Head Assigned</CardDescription>
              <CardTitle className="text-3xl">
                {departments.filter((d) => d.headId).length}
              </CardTitle>
            </CardHeader>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardDescription>Total Employees</CardDescription>
              <CardTitle className="text-3xl">
                {departments.reduce((sum, d) => sum + (d._count?.employees || 0), 0)}
              </CardTitle>
            </CardHeader>
          </Card>
        </div>

        {/* Main Content */}
        <Card>
          <CardHeader className="border-b">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle>Department Structure</CardTitle>
                <CardDescription>
                  View and manage organizational hierarchy
                </CardDescription>
              </div>
              <Dialog open={isAddOpen} onOpenChange={setIsAddOpen}>
                <DialogTrigger asChild>
                  <Button>
                    <Plus className="h-4 w-4 mr-2" />
                    Add Department
                  </Button>
                </DialogTrigger>
                <DialogContent>
                  <form onSubmit={handleSubmit}>
                    <DialogHeader>
                      <DialogTitle>Add New Department</DialogTitle>
                      <DialogDescription>
                        Create a new department in your organization
                      </DialogDescription>
                    </DialogHeader>
                    <div className="grid gap-4 py-4">
                      <div className="grid gap-2">
                        <Label htmlFor="name">Department Name</Label>
                        <Input
                          id="name"
                          placeholder="e.g., Engineering"
                          value={formData.name}
                          onChange={(e) =>
                            setFormData({ ...formData, name: e.target.value })
                          }
                          required
                        />
                      </div>
                      <div className="grid gap-2">
                        <Label htmlFor="code">Department Code</Label>
                        <Input
                          id="code"
                          placeholder="e.g., ENG"
                          value={formData.code}
                          onChange={(e) =>
                            setFormData({ ...formData, code: e.target.value.toUpperCase() })
                          }
                          required
                        />
                      </div>
                      <div className="grid gap-2">
                        <Label htmlFor="parentId">Parent Department</Label>
                        <Select
                          value={formData.parentId || NO_PARENT}
                          onValueChange={(value) =>
                            setFormData({ ...formData, parentId: value === NO_PARENT ? '' : value })
                          }
                        >
                          <SelectTrigger>
                            <SelectValue placeholder="Select parent (optional)" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value={NO_PARENT}>No Parent</SelectItem>
                            {departments.map((dept) => (
                              <SelectItem key={dept.id} value={dept.id}>
                                {dept.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="grid gap-2">
                        <Label htmlFor="description">Description</Label>
                        <Input
                          id="description"
                          placeholder="Brief description"
                          value={formData.description}
                          onChange={(e) =>
                            setFormData({ ...formData, description: e.target.value })
                          }
                        />
                      </div>
                    </div>
                    <DialogFooter>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => setIsAddOpen(false)}
                      >
                        Cancel
                      </Button>
                      <Button type="submit" disabled={createMutation.isPending}>
                        {createMutation.isPending ? 'Creating...' : 'Create Department'}
                      </Button>
                    </DialogFooter>
                  </form>
                </DialogContent>
              </Dialog>
            </div>
          </CardHeader>
          <CardContent className="p-0">
            {/* Search */}
            <div className="p-4 border-b">
              <div className="relative max-w-sm">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Search departments..."
                  className="pl-9"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
            </div>

            {/* Table */}
            <div className="overflow-x-auto"><table className="data-table">
              <thead className="table-header">
                <tr>
                  <th>Department</th>
                  <th>Code</th>
                  <th>Description</th>
                  <th>Head</th>
                  <th>Employees</th>
                  <th className="w-[50px]">Actions</th>
                </tr>
              </thead>
              <tbody>
                {isLoading ? (
                  <tr>
                    <td colSpan={6} className="text-center py-8 text-muted-foreground">
                      Loading departments...
                    </td>
                  </tr>
                ) : filteredDepartments.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="text-center py-8 text-muted-foreground">
                      No departments found
                    </td>
                  </tr>
                ) : search ? (
                  filteredDepartments.map((dept) => renderDepartmentRow(dept as Department))
                ) : (
                  (filteredDepartments as Department[]).map((dept) => renderDepartmentRow(dept))
                )}
              </tbody>
            </table></div>
          </CardContent>
        </Card>

        {/* Org Chart View */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <FolderTree className="h-5 w-5" />
              Organization Chart
            </CardTitle>
            <CardDescription>
              Visual representation of department hierarchy
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="flex flex-wrap gap-6 justify-center">
              {departmentTree.map((dept) => (
                <div key={dept.id} className="text-center">
                  <div className="p-4 bg-primary text-primary-foreground rounded-lg mb-2">
                    <Building2 className="h-6 w-6 mx-auto mb-2" />
                    <p className="font-medium">{dept.name}</p>
                    <p className="text-sm opacity-80">
                      {dept._count?.employees || 0} employees
                    </p>
                  </div>
                  {dept.children && dept.children.length > 0 && (
                    <div className="flex gap-2 justify-center flex-wrap">
                      {dept.children.map((child) => (
                        <div
                          key={child.id}
                          className="p-3 bg-muted rounded-lg text-sm"
                        >
                          <p className="font-medium">{child.name}</p>
                          <p className="text-muted-foreground">
                            {child._count?.employees || 0} employees
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
