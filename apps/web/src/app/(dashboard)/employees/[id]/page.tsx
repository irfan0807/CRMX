'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Download, Edit } from 'lucide-react';
import { toast } from 'sonner';
import { Header } from '@/components/layout/header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { documentsApi, employeesApi } from '@/lib/api';
import { formatDay } from '@/lib/company-time';
import { apiError } from '@/lib/errors';
import { downloadFile, formatCurrency } from '@/lib/utils';
import { useAuthStore } from '@/store/auth.store';

const words = (value?: string) => (value ? value.charAt(0) + value.slice(1).toLowerCase().replace(/_/g, ' ') : undefined);

function Details({ title, rows }: { title: string; rows: Array<[string, React.ReactNode]> }) {
  const known = rows.filter(([, value]) => value !== undefined && value !== null && value !== '');
  if (known.length === 0) return null;
  return (
    <Card>
      <CardHeader><CardTitle className="text-base">{title}</CardTitle></CardHeader>
      <CardContent>
        <dl className="space-y-2 text-sm">
          {known.map(([label, value]) => (
            <div key={label} className="flex justify-between gap-4 border-b pb-2 last:border-0"><dt className="text-muted-foreground">{label}</dt><dd className="text-right">{value}</dd></div>
          ))}
        </dl>
      </CardContent>
    </Card>
  );
}

export default function EmployeePage() {
  const { id } = useParams<{ id: string }>();
  const { hasPermission } = useAuthStore();
  const { data: e, isLoading, error } = useQuery({
    queryKey: ['employee', id],
    queryFn: () => employeesApi.getById(id).then((r) => r.data),
    retry: false,
  });
  const documents = useQuery({
    queryKey: ['employee', id, 'documents'],
    queryFn: () => employeesApi.getDocuments(id).then((r) => (Array.isArray(r.data) ? r.data : []) as Array<{ id: string; name: string; fileName: string; createdAt: string }>),
    enabled: !!e,
  });
  const download = async (doc: { id: string; fileName: string }) => {
    try {
      downloadFile((await documentsApi.downloadFile(doc.id)).data, doc.fileName);
    } catch (err) {
      toast.error(apiError(err, 'The file could not be downloaded'));
    }
  };

  const name = e ? `${e.firstName} ${e.lastName}` : 'Employee';
  const salary = e?.salaryRecords?.[0];
  const year = new Date().getFullYear();
  const balances = (e?.leaveBalances || []).filter((b: any) => b.year === year);

  return (
    <div className="flex flex-col">
      <Header
        title={name}
        subtitle={e ? [e.designation?.title, e.department?.name, e.employeeNumber].filter(Boolean).join(' • ') : undefined}
        actions={
          <div className="flex gap-2">
            {hasPermission('employees:read') && (
              <Button variant="outline" size="sm" asChild><Link href="/employees"><ArrowLeft className="mr-2 h-4 w-4" />All employees</Link></Button>
            )}
            {e && hasPermission('employees:update') && (
              <Button size="sm" asChild><Link href={`/employees/${id}/edit`}><Edit className="mr-2 h-4 w-4" />Edit</Link></Button>
            )}
          </div>
        }
      />
      <div className="p-4 md:p-6">
        {isLoading ? (
          <p className="text-muted-foreground">Loading...</p>
        ) : !e ? (
          <p className="text-muted-foreground">{apiError(error, 'This employee could not be loaded.')}</p>
        ) : (
          <div className="grid gap-6 md:grid-cols-2">
            <Details
              title="Job"
              rows={[
                ['Status', <Badge key="s" variant={e.status === 'ACTIVE' ? 'success' : 'secondary'}>{words(e.status)}</Badge>],
                ['Employment', words(e.employmentType)],
                ['Department', e.department?.name],
                ['Designation', e.designation?.title],
                ['Manager', e.manager && `${e.manager.firstName} ${e.manager.lastName}`],
                ['Joined', e.hireDate && formatDay(e.hireDate)],
                ['Last working day', e.lastWorkingDay && formatDay(e.lastWorkingDay)],
                ['Basic salary', salary && `${formatCurrency(salary.basicSalary, salary.currency || 'INR')} a month`],
              ]}
            />
            <Details
              title="Contact"
              rows={[
                ['Email', e.email],
                ['Phone', e.mobilePhone || e.phone],
                ['Personal email', e.personalEmail],
                ['Date of birth', e.dateOfBirth && formatDay(e.dateOfBirth)],
                ['Address', e.currentAddress && [e.currentAddress.line1, e.currentAddress.line2, e.currentAddress.city, e.currentAddress.state, e.currentAddress.postalCode].filter(Boolean).join(', ')],
                ['Emergency contact', e.emergencyContact?.name && [e.emergencyContact.name, e.emergencyContact.phone].filter(Boolean).join(', ')],
              ]}
            />
            <Details title="People who report to them" rows={(e.directReports || []).map((r: any) => [`${r.firstName} ${r.lastName}`, <Link key={r.id} className="text-primary hover:underline" href={`/employees/${r.id || r._id}`}>Open</Link>])} />
            <Details title={`Leave in ${year}`} rows={balances.map((b: any) => [b.leaveType?.name || 'Leave', `${(b.allocated || 0) + (b.carryForward || 0) - (b.used || 0) - (b.pending || 0)} days left`])} />
            {(documents.data || []).length > 0 && (
              <Card>
                <CardHeader><CardTitle className="text-base">Documents</CardTitle></CardHeader>
                <CardContent className="space-y-2 text-sm">
                  {documents.data!.map((d) => (
                    <div key={d.id} className="flex items-center justify-between gap-2 border-b pb-2 last:border-0">
                      <span>{d.name}</span>
                      <Button variant="ghost" size="sm" onClick={() => download(d)}><Download className="mr-2 h-4 w-4" />Download</Button>
                    </div>
                  ))}
                </CardContent>
              </Card>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
