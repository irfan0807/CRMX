'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Header } from '@/components/layout/header';
import { EmployeeOption, EmployeeSelect } from '@/components/employee-select';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { departmentsApi, employeesApi } from '@/lib/api';
import { fetchAll } from '@/lib/csv';
import { apiError } from '@/lib/errors';
import { useAuthStore } from '@/store/auth.store';

const STATUSES: Record<string, string> = {
  ACTIVE: 'Active', PROBATION: 'Probation', ON_LEAVE: 'On leave', NOTICE_PERIOD: 'Notice period',
  RESIGNED: 'Resigned', TERMINATED: 'Terminated', RETIRED: 'Retired', DECEASED: 'Deceased',
};
const LEAVERS = ['RESIGNED', 'TERMINATED', 'RETIRED', 'DECEASED'];
const TYPES: Record<string, string> = {
  FULL_TIME: 'Full time', PART_TIME: 'Part time', CONTRACT: 'Contract', INTERN: 'Intern', TEMPORARY: 'Temporary', FREELANCE: 'Freelance',
};

export default function EditEmployeePage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { hasPermission } = useAuthStore();
  const allowed = hasPermission('employees:update');
  const { data: employee, isLoading, error } = useQuery({
    queryKey: ['employee', id],
    queryFn: () => employeesApi.getById(id).then((r) => r.data),
    enabled: allowed,
    retry: false,
  });
  const { data: departments } = useQuery({
    queryKey: ['departments', 'all'],
    queryFn: () => fetchAll<{ id: string; name: string }>((page) => departmentsApi.getAll({ page, limit: 100 })),
    enabled: allowed,
  });
  const [form, setForm] = useState({ firstName: '', lastName: '', email: '', mobilePhone: '', departmentId: '', employmentType: 'FULL_TIME', status: 'ACTIVE', dateOfBirth: '', lastWorkingDay: '' });
  const [manager, setManager] = useState<EmployeeOption | null>(null);
  useEffect(() => {
    if (!employee) return;
    setForm({
      firstName: employee.firstName || '', lastName: employee.lastName || '', email: employee.email || '',
      mobilePhone: employee.mobilePhone || employee.phone || '', departmentId: employee.departmentId || '',
      employmentType: employee.employmentType || 'FULL_TIME', status: employee.status || 'ACTIVE',
      dateOfBirth: employee.dateOfBirth?.slice(0, 10) || '', lastWorkingDay: employee.lastWorkingDay?.slice(0, 10) || '',
    });
    setManager(employee.manager ? { ...employee.manager, id: employee.manager.id || employee.manager._id } : null);
  }, [employee]);

  const leaving = LEAVERS.includes(form.status);
  const save = useMutation({
    mutationFn: () => {
      const { dateOfBirth, lastWorkingDay, ...rest } = form;
      return employeesApi.update(id, {
        ...rest,
        managerId: manager?.id || '',
        ...(dateOfBirth && { dateOfBirth }),
        ...(lastWorkingDay && (leaving || form.status === 'NOTICE_PERIOD') && { lastWorkingDay }),
      });
    },
    onSuccess: () => {
      toast.success('Employee saved');
      queryClient.invalidateQueries({ queryKey: ['employee', id] });
      queryClient.invalidateQueries({ queryKey: ['employees'] });
      router.push(`/employees/${id}`);
    },
    onError: (e) => toast.error(apiError(e, 'The employee could not be saved')),
  });
  const field = (name: keyof typeof form, label: string, props: React.ComponentProps<typeof Input> = {}) => (
    <div className="space-y-2">
      <Label htmlFor={name}>{label}</Label>
      <Input id={name} value={form[name]} onChange={(e) => setForm({ ...form, [name]: e.target.value })} {...props} />
    </div>
  );
  const choice = (name: keyof typeof form, label: string, options: Array<[string, string]>) => (
    <div className="space-y-2">
      <Label htmlFor={name}>{label}</Label>
      <Select value={form[name]} onValueChange={(value) => setForm({ ...form, [name]: value })}>
        <SelectTrigger id={name}><SelectValue placeholder="Choose" /></SelectTrigger>
        <SelectContent>{options.map(([value, text]) => <SelectItem key={value} value={value}>{text}</SelectItem>)}</SelectContent>
      </Select>
    </div>
  );

  return (
    <div className="flex flex-col">
      <Header title={employee ? `Edit ${employee.firstName} ${employee.lastName}` : 'Edit employee'} subtitle={employee?.employeeNumber} />
      <div className="p-4 md:p-6">
        {!allowed ? (
          <p className="text-muted-foreground">Your role does not let you change employee records. Ask HR.</p>
        ) : isLoading ? (
          <p className="text-muted-foreground">Loading...</p>
        ) : !employee ? (
          <p className="text-muted-foreground">{apiError(error, 'This employee could not be loaded.')}</p>
        ) : (
          <Card className="max-w-3xl">
            <CardContent className="pt-6">
              <form className="space-y-6" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
                <div className="grid gap-4 sm:grid-cols-2">
                  {field('firstName', 'First Name', { required: true })}
                  {field('lastName', 'Last Name', { required: true })}
                  {field('email', 'Work email', { type: 'email', required: true })}
                  {field('mobilePhone', 'Phone', { type: 'tel' })}
                  {choice('departmentId', 'Department', (departments || []).map((d) => [d.id, d.name]))}
                  <div className="space-y-2">
                    <Label htmlFor="manager">Manager</Label>
                    <EmployeeSelect id="manager" value={manager} onChange={setManager} exclude={[id]} placeholder="Type a name, or leave empty" />
                  </div>
                  {choice('employmentType', 'Employment', Object.entries(TYPES))}
                  {choice('status', 'Status', Object.entries(STATUSES))}
                  {field('dateOfBirth', 'Date of birth', { type: 'date' })}
                  {(leaving || form.status === 'NOTICE_PERIOD') && field('lastWorkingDay', 'Last working day', { type: 'date' })}
                </div>
                {leaving && !LEAVERS.includes(employee.status) && (
                  <p className="rounded-lg border border-yellow-500/50 bg-yellow-500/10 p-3 text-sm">
                    Saving this status signs {employee.firstName} out and stops them signing in again.
                  </p>
                )}
                <div className="flex justify-end gap-2">
                  <Button type="button" variant="outline" asChild><Link href={`/employees/${id}`}>Cancel</Link></Button>
                  <Button type="submit" disabled={save.isPending}>{save.isPending ? 'Saving...' : 'Save changes'}</Button>
                </div>
              </form>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
