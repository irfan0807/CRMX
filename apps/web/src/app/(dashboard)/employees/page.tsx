'use client';

import { useEffect, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Plus,
  Search,
  Filter,
  MoreHorizontal,
  Eye,
  Edit,
  Trash2,
  Download,
  Upload,
  Mail,
  Phone,
  Building2,
  Calendar,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { toast } from 'sonner';
import { Header } from '@/components/layout/header';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { employeesApi, departmentsApi } from '@/lib/api';
import { formatDay } from '@/lib/company-time';
import { downloadCsv, fetchAll } from '@/lib/csv';
import { apiError } from '@/lib/errors';
import { useAuthStore } from '@/store/auth.store';
import { getInitials } from '@/lib/utils';
import Link from 'next/link';

interface Employee {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone?: string;
  employeeNumber: string;
  department: { id: string; name: string };
  designation: { id: string; title: string };
  hireDate: string;
  status: string;
  avatar?: string;
}

export default function EmployeesPage() {
  const queryClient = useQueryClient();
  const { hasPermission } = useAuthStore();
  const canCreate = hasPermission('employees:create');
  const canEdit = hasPermission('employees:update');
  const canDelete = hasPermission('employees:delete');
  const canImport = hasPermission('import:read');
  const [deleting, setDeleting] = useState<Employee | null>(null);
  const [exporting, setExporting] = useState(false);
  const [search, setSearch] = useState('');
  // The search box at the top of every page sends people here with ?search=
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get('search');
    if (q) setSearch(q);
  }, []);
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [departmentFilter, setDepartmentFilter] = useState<string>('all');
  const [page, setPage] = useState(1);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const emptyNewEmployee = {
    employeeNumber: '',
    firstName: '',
    lastName: '',
    email: '',
    departmentId: '',
    hireDate: new Date().toISOString().slice(0, 10),
  };
  const [newEmployee, setNewEmployee] = useState(emptyNewEmployee);
  const setField = (field: keyof typeof emptyNewEmployee) =>
    (e: React.ChangeEvent<HTMLInputElement>) => setNewEmployee({ ...newEmployee, [field]: e.target.value });
  const limit = 10;

  // Fetch employees
  const filters = {
    search: search || undefined,
    status: statusFilter !== 'all' ? statusFilter : undefined,
    departmentId: departmentFilter !== 'all' ? departmentFilter : undefined,
  };
  const { data: employeesData, isLoading, isError } = useQuery({
    queryKey: ['employees', { search, status: statusFilter, department: departmentFilter, page, limit }],
    queryFn: () =>
      employeesApi.getAll({ ...filters, page, limit }),
  });

  // Fetch departments for filter
  const { data: departmentsData } = useQuery({
    queryKey: ['departments', 'all'],
    queryFn: () => fetchAll<{ id: string; name: string }>((p) => departmentsApi.getAll({ page: p, limit: 100 })),
    enabled: hasPermission('departments:read'),
  });

  const employees: Employee[] = employeesData?.data?.data || [];
  const pagination = employeesData?.data?.meta || employeesData?.data?.pagination || { page: 1, limit: 10, total: 0, totalPages: 0 };
  const departments = departmentsData || [];

  const exportCsv = async () => {
    setExporting(true);
    try {
      const rows = await fetchAll<Employee>((p) => employeesApi.getAll({ ...filters, page: p, limit: 100 }));
      if (rows.length === 0) return void toast.info('There are no employees to export for these filters');
      downloadCsv('employees.csv', ['Employee number', 'First name', 'Last name', 'Email', 'Phone', 'Department', 'Designation', 'Hire date', 'Status'],
        rows.map((e) => [e.employeeNumber, e.firstName, e.lastName, e.email, e.phone, e.department?.name, e.designation?.title, e.hireDate?.slice(0, 10), e.status]));
      toast.success(`Exported ${rows.length} employees`);
    } catch (error) {
      toast.error(apiError(error, 'The employees could not be exported'));
    } finally {
      setExporting(false);
    }
  };

  // Create mutation
  const createMutation = useMutation({
    mutationFn: (data: typeof emptyNewEmployee) => employeesApi.create(data),
    onSuccess: () => {
      toast.success('Employee added');
      queryClient.invalidateQueries({ queryKey: ['employees'] });
      setIsAddModalOpen(false);
      setNewEmployee(emptyNewEmployee);
    },
    onError: (error) => toast.error(apiError(error, 'Failed to add employee')),
  });

  const handleAddEmployee = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newEmployee.departmentId) {
      toast.error('Please select a department');
      return;
    }
    createMutation.mutate(newEmployee);
  };

  // Delete mutation
  const deleteMutation = useMutation({
    mutationFn: (id: string) => employeesApi.delete(id),
    onSuccess: () => {
      toast.success('Employee deleted successfully');
      queryClient.invalidateQueries({ queryKey: ['employees'] });
      setDeleting(null);
    },
    onError: (error) => {
      toast.error(apiError(error, 'Failed to delete employee'));
      setDeleting(null);
    },
  });

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'ACTIVE':
        return <Badge variant="success">Active</Badge>;
      case 'ON_LEAVE':
        return <Badge variant="warning">On Leave</Badge>;
      case 'TERMINATED':
        return <Badge variant="error">Terminated</Badge>;
      case 'PROBATION':
        return <Badge variant="info">Probation</Badge>;
      default:
        return <Badge variant="secondary">{status}</Badge>;
    }
  };

  return (
    <div className="flex flex-col">
      <Header
        title="Employees"
        subtitle={`Manage your workforce • ${pagination.total} total employees`}
        actions={
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={exportCsv} disabled={exporting}>
              <Download className="h-4 w-4 mr-2" />
              {exporting ? 'Exporting...' : 'Export'}
            </Button>
            {canImport && (
              <Button variant="outline" size="sm" asChild>
                <Link href="/import">
                  <Upload className="h-4 w-4 mr-2" />
                  Import
                </Link>
              </Button>
            )}
            {canCreate && (
            <Dialog open={isAddModalOpen} onOpenChange={setIsAddModalOpen}>
              <DialogTrigger asChild>
                <Button size="sm">
                  <Plus className="h-4 w-4 mr-2" />
                  Add Employee
                </Button>
              </DialogTrigger>
              <DialogContent className="max-w-2xl">
                <form onSubmit={handleAddEmployee}>
                <DialogHeader>
                  <DialogTitle>Add New Employee</DialogTitle>
                  <DialogDescription>
                    Enter the employee details to add them to the system.
                  </DialogDescription>
                </DialogHeader>
                <div className="grid gap-4 py-4">
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label htmlFor="firstName">First Name</Label>
                      <Input id="firstName" placeholder="John" required value={newEmployee.firstName} onChange={setField('firstName')} />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="lastName">Last Name</Label>
                      <Input id="lastName" placeholder="Doe" required value={newEmployee.lastName} onChange={setField('lastName')} />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label htmlFor="email">Email</Label>
                      <Input id="email" type="email" placeholder="john.doe@company.com" required value={newEmployee.email} onChange={setField('email')} />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="employeeNumber">Employee Number</Label>
                      <Input id="employeeNumber" placeholder="EMP010" required value={newEmployee.employeeNumber} onChange={setField('employeeNumber')} />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label htmlFor="department">Department</Label>
                      <Select
                        value={newEmployee.departmentId}
                        onValueChange={(value) => setNewEmployee({ ...newEmployee, departmentId: value })}
                      >
                        <SelectTrigger id="department">
                          <SelectValue placeholder="Select department" />
                        </SelectTrigger>
                        <SelectContent>
                          {departments.map((dept: { id: string; name: string }) => (
                            <SelectItem key={dept.id} value={dept.id}>
                              {dept.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="hireDate">Hire Date</Label>
                      <Input id="hireDate" type="date" required value={newEmployee.hireDate} onChange={setField('hireDate')} />
                    </div>
                  </div>
                </div>
                <DialogFooter>
                  <Button type="button" variant="outline" onClick={() => setIsAddModalOpen(false)}>
                    Cancel
                  </Button>
                  <Button type="submit" disabled={createMutation.isPending}>
                    {createMutation.isPending ? 'Adding...' : 'Add Employee'}
                  </Button>
                </DialogFooter>
                </form>
              </DialogContent>
            </Dialog>
            )}
          </div>
        }
      />

      <div className="flex-1 space-y-6 p-6">
        {/* Filters */}
        <Card>
          <CardContent className="p-4">
            <div className="flex flex-col md:flex-row gap-4">
              <div className="flex-1">
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    placeholder="Search employees by name, email, or ID..."
                    value={search}
                    onChange={(e) => { setSearch(e.target.value); setPage(1); }}
                    className="pl-9"
                  />
                </div>
              </div>
              <div className="flex gap-2">
                <Select value={statusFilter} onValueChange={(v) => { setStatusFilter(v); setPage(1); }}>
                  <SelectTrigger className="w-[150px]">
                    <SelectValue placeholder="Status" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Status</SelectItem>
                    <SelectItem value="ACTIVE">Active</SelectItem>
                    <SelectItem value="ON_LEAVE">On Leave</SelectItem>
                    <SelectItem value="PROBATION">Probation</SelectItem>
                    <SelectItem value="NOTICE_PERIOD">Notice period</SelectItem>
                    <SelectItem value="TERMINATED">Terminated</SelectItem>
                    <SelectItem value="RESIGNED">Resigned</SelectItem>
                  </SelectContent>
                </Select>
                <Select value={departmentFilter} onValueChange={(v) => { setDepartmentFilter(v); setPage(1); }}>
                  <SelectTrigger className="w-[180px]">
                    <SelectValue placeholder="Department" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Departments</SelectItem>
                    {departments.map((dept: { id: string; name: string }) => (
                      <SelectItem key={dept.id} value={dept.id}>
                        {dept.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Employee Table */}
        <Card>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="data-table">
                <thead className="table-header">
                  <tr>
                    <th>Employee</th>
                    <th>Department</th>
                    <th>Designation</th>
                    <th>Contact</th>
                    <th>Hire Date</th>
                    <th>Status</th>
                    <th className="w-[70px]">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {isLoading ? (
                    <tr>
                      <td colSpan={7} className="text-center py-8">
                        <div className="flex items-center justify-center gap-2">
                          <div className="h-4 w-4 animate-spin rounded-full border-2 border-primary border-t-transparent" />
                          Loading employees...
                        </div>
                      </td>
                    </tr>
                  ) : employees.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="text-center py-8 text-muted-foreground">
                        {isError ? 'The employees could not be loaded.' : 'No employees found. Try adjusting your filters.'}
                      </td>
                    </tr>
                  ) : (
                    employees.map((employee) => (
                      <tr key={employee.id}>
                        <td>
                          <div className="flex items-center gap-3">
                            <Avatar className="h-9 w-9">
                              <AvatarImage src={employee.avatar} />
                              <AvatarFallback>
                                {getInitials(`${employee.firstName} ${employee.lastName}`)}
                              </AvatarFallback>
                            </Avatar>
                            <div>
                              <p className="font-medium">
                                {employee.firstName} {employee.lastName}
                              </p>
                              <p className="text-sm text-muted-foreground">
                                {employee.employeeNumber}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td>
                          <div className="flex items-center gap-2">
                            <Building2 className="h-4 w-4 text-muted-foreground" />
                            {employee.department?.name || '-'}
                          </div>
                        </td>
                        <td>{employee.designation?.title || '-'}</td>
                        <td>
                          <div className="space-y-1">
                            <div className="flex items-center gap-1 text-sm">
                              <Mail className="h-3 w-3 text-muted-foreground" />
                              <span className="truncate max-w-[150px]">{employee.email}</span>
                            </div>
                            {employee.phone && (
                              <div className="flex items-center gap-1 text-sm text-muted-foreground">
                                <Phone className="h-3 w-3" />
                                {employee.phone}
                              </div>
                            )}
                          </div>
                        </td>
                        <td>
                          <div className="flex items-center gap-2">
                            <Calendar className="h-4 w-4 text-muted-foreground" />
                            {employee.hireDate ? formatDay(employee.hireDate) : '-'}
                          </div>
                        </td>
                        <td>{getStatusBadge(employee.status)}</td>
                        <td>
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${employee.firstName} ${employee.lastName}`}>
                                <MoreHorizontal className="h-4 w-4" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuLabel>Actions</DropdownMenuLabel>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem asChild>
                                <Link href={`/employees/${employee.id}`}>
                                  <Eye className="h-4 w-4 mr-2" />
                                  View Profile
                                </Link>
                              </DropdownMenuItem>
                              {canEdit && (
                                <DropdownMenuItem asChild>
                                  <Link href={`/employees/${employee.id}/edit`}>
                                    <Edit className="h-4 w-4 mr-2" />
                                    Edit
                                  </Link>
                                </DropdownMenuItem>
                              )}
                              {canDelete && (
                                <>
                                  <DropdownMenuSeparator />
                                  <DropdownMenuItem className="text-destructive" onClick={() => setDeleting(employee)}>
                                    <Trash2 className="h-4 w-4 mr-2" />
                                    Delete
                                  </DropdownMenuItem>
                                </>
                              )}
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* Pagination */}
            {pagination.totalPages > 1 && (
              <div className="flex items-center justify-between border-t px-4 py-3">
                <p className="text-sm text-muted-foreground">
                  Showing {(page - 1) * limit + 1} to{' '}
                  {Math.min(page * limit, pagination.total)} of {pagination.total} employees
                </p>
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setPage(page - 1)}
                    disabled={page === 1}
                  >
                    <ChevronLeft className="h-4 w-4" />
                    Previous
                  </Button>
                  <div className="flex items-center gap-1">
                    {Array.from({ length: Math.min(5, pagination.totalPages) }, (_, i) => {
                      const first = Math.max(1, Math.min(page - 2, pagination.totalPages - 4));
                      const pageNum = first + i;
                      return (
                        <Button
                          key={pageNum}
                          variant={page === pageNum ? 'default' : 'ghost'}
                          size="sm"
                          onClick={() => setPage(pageNum)}
                          className="w-8"
                        >
                          {pageNum}
                        </Button>
                      );
                    })}
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setPage(page + 1)}
                    disabled={page === pagination.totalPages}
                  >
                    Next
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <ConfirmDialog
        open={!!deleting}
        title={deleting ? `Delete ${deleting.firstName} ${deleting.lastName}?` : 'Delete employee?'}
        description="Their record leaves every list and they can no longer sign in. If they have left the company, set their status to Resigned or Terminated instead, so their history stays."
        pending={deleteMutation.isPending}
        onConfirm={() => deleting && deleteMutation.mutate(deleting.id)}
        onClose={() => setDeleting(null)}
      />
    </div>
  );
}
