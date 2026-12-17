'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Upload, Download, FileSpreadsheet, AlertCircle, Loader2, Plug } from 'lucide-react';
import { toast } from 'sonner';
import { Header } from '@/components/layout/header';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { importApi } from '@/lib/api';
import { formatRelativeTime } from '@/lib/utils';

const TYPES = [
  { type: 'employees', name: 'Employees', description: 'Everyone in the company, with department, manager and joining date' },
  { type: 'departments', name: 'Departments', description: 'Department names and codes' },
  { type: 'attendance', name: 'Attendance', description: 'Past attendance records' },
  { type: 'leaves', name: 'Leave history', description: 'Leave already taken' },
  { type: 'assets', name: 'Assets', description: 'Laptops, phones and other company assets' },
];

// What each column of an employee sheet can be matched to.
const EMPLOYEE_FIELDS: Array<{ key: string; label: string }> = [
  { key: 'employeeNumber', label: 'Employee number' },
  { key: 'firstName', label: 'First name' },
  { key: 'lastName', label: 'Last name' },
  { key: 'fullName', label: 'Full name (split into first and last)' },
  { key: 'email', label: 'Work email' },
  { key: 'phone', label: 'Phone' },
  { key: 'departmentName', label: 'Department name' },
  { key: 'departmentCode', label: 'Department code' },
  { key: 'jobTitle', label: 'Job title' },
  { key: 'managerRef', label: 'Manager (number or email)' },
  { key: 'hireDate', label: 'Joining date' },
  { key: 'dateOfBirth', label: 'Date of birth' },
  { key: 'gender', label: 'Gender' },
  { key: 'employmentType', label: 'Employment type' },
  { key: 'status', label: 'Status' },
  { key: 'city', label: 'City' },
  { key: 'country', label: 'Country' },
];

interface Preview {
  importJobId: string;
  fileName: string;
  entity: string;
  summary: { totalRows: number; previewedRows: number; validRows: number; invalidRows: number };
  columns: string[];
  suggestedMappings: Record<string, string>;
  unmappedRequired: string[];
  preview: Array<{ rowNumber: number; data: Record<string, unknown>; isValid: boolean; errors: string[]; warnings: string[] }>;
}

interface RunResult {
  status?: string;
  created?: number;
  updated?: number;
  unchanged?: number;
  failed?: number;
  departmentsCreated?: number;
  managersLinked?: number;
  errors?: Array<{ row: number; error: string; label?: string }>;
  message?: string;
}

const statusTone: Record<string, 'success' | 'warning' | 'error' | 'outline'> = {
  COMPLETED: 'success',
  PARTIAL: 'warning',
  FAILED: 'error',
  PROCESSING: 'outline',
  PENDING: 'outline',
};

type ApiErr = { response?: { data?: { error?: string; message?: string } } };
const errText = (e: unknown, fallback: string) => (e as ApiErr).response?.data?.error || (e as ApiErr).response?.data?.message || fallback;

export default function ImportPage() {
  const queryClient = useQueryClient();
  const [entity, setEntity] = useState('employees');
  const [preview, setPreview] = useState<Preview | null>(null);
  // field -> column in the uploaded sheet
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [result, setResult] = useState<RunResult | null>(null);

  const { data: jobsData } = useQuery({ queryKey: ['import-jobs'], queryFn: () => importApi.getJobs({ limit: 10 }) });
  const jobs: Array<{ _id: string; fileName: string; type: string; status: string; successRows?: number; failedRows?: number; createdAt: string }> =
    jobsData?.data?.data || [];

  const upload = useMutation({
    mutationFn: (file: File) => {
      const form = new FormData();
      form.append('file', file);
      form.append('entity', entity);
      return importApi.previewFile(form);
    },
    onSuccess: (res) => {
      setPreview(res.data);
      setMapping(res.data.suggestedMappings || {});
      setResult(null);
    },
    onError: (e) => toast.error(errText(e, "Couldn't read the file")),
  });

  const run = useMutation({
    mutationFn: () => importApi.executeImport({ importJobId: preview!.importJobId, columnMappings: mapping }),
    onSuccess: (res) => {
      setResult(res.data);
      setPreview(null);
      queryClient.invalidateQueries({ queryKey: ['import-jobs'] });
      queryClient.invalidateQueries({ queryKey: ['employees'] });
    },
    onError: (e) => {
      setResult({ status: 'FAILED', message: errText(e, 'The import failed') });
      setPreview(null);
      queryClient.invalidateQueries({ queryKey: ['import-jobs'] });
    },
  });

  const downloadTemplate = async (type: string) => {
    try {
      const res = await importApi.downloadTemplate(type);
      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${type}-template.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      toast.error("Couldn't download the template");
    }
  };

  const setField = (field: string, column: string) =>
    setMapping((m) => {
      const next = { ...m };
      if (column) next[field] = column;
      else delete next[field];
      return next;
    });

  const missingRequired: string[] =
    entity === 'employees'
      ? [
          !mapping.email ? 'work email' : '',
          !mapping.fullName && !mapping.firstName ? 'first name' : '',
          !mapping.fullName && !mapping.lastName ? 'last name' : '',
        ].filter(Boolean)
      : preview?.unmappedRequired || [];

  return (
    <div className="flex flex-col">
      <Header title="Bring in company data" subtitle="Upload an Excel or CSV file, or connect SAP SuccessFactors or Salesforce" />

      <div className="flex-1 space-y-6 p-6">
        <Card>
          <CardHeader>
            <CardTitle>Connect your HR system instead</CardTitle>
            <CardDescription>
              SAP SuccessFactors and Salesforce can keep CRMX up to date, including people who join, move or leave.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button variant="outline" asChild>
              <Link href="/integrations"><Plug className="mr-2 h-4 w-4" />Set up SAP or Salesforce</Link>
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Upload a file</CardTitle>
            <CardDescription>
              Your own HR export works: common column names like Employee ID, Official Email, Department and Date of Joining are matched for you.
              Running the same file again updates people instead of adding them twice.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-2 md:grid-cols-5">
              {TYPES.map((t) => (
                <button
                  key={t.type}
                  type="button"
                  onClick={() => { setEntity(t.type); setPreview(null); setResult(null); }}
                  className={`rounded-md border p-3 text-left text-sm ${entity === t.type ? 'border-primary bg-primary/5' : 'hover:bg-muted/50'}`}
                >
                  <div className="font-medium">{t.name}</div>
                  <div className="text-xs text-muted-foreground">{t.description}</div>
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex cursor-pointer items-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground">
                {upload.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Upload className="mr-2 h-4 w-4" />}
                Choose a file
                <input
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) upload.mutate(f);
                    e.target.value = '';
                  }}
                />
              </label>
              <Button variant="ghost" onClick={() => downloadTemplate(entity)}>
                <Download className="mr-2 h-4 w-4" />Download a blank template
              </Button>
            </div>
          </CardContent>
        </Card>

        {preview && (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2"><FileSpreadsheet className="h-5 w-5" />{preview.fileName}</CardTitle>
              <CardDescription>
                {preview.summary.totalRows} rows. In the first {preview.summary.previewedRows}, {preview.summary.invalidRows} have a problem.
                Check the column matches, then start the import.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {entity === 'employees' && (
                <div className="grid gap-2 md:grid-cols-2">
                  {EMPLOYEE_FIELDS.map((f) => (
                    <label key={f.key} className="flex items-center justify-between gap-2 text-sm">
                      <span>{f.label}</span>
                      <select
                        className="w-56 rounded-md border bg-background px-2 py-1"
                        value={mapping[f.key] || ''}
                        onChange={(e) => setField(f.key, e.target.value)}
                      >
                        <option value="">Not in this file</option>
                        {preview.columns.map((c) => <option key={c} value={c}>{c}</option>)}
                      </select>
                    </label>
                  ))}
                </div>
              )}

              {missingRequired.length > 0 && (
                <div className="flex items-center gap-2 rounded-md bg-destructive/10 p-3 text-sm text-destructive">
                  <AlertCircle className="h-4 w-4" />Match a column for: {missingRequired.join(', ')}
                </div>
              )}

              <div className="max-h-72 overflow-auto rounded-md border">
                <table className="w-full text-xs">
                  <thead className="sticky top-0 bg-muted">
                    <tr>
                      <th className="p-2 text-left">Row</th>
                      {Object.keys(mapping).slice(0, 8).map((f) => <th key={f} className="p-2 text-left">{mapping[f]}</th>)}
                      <th className="p-2 text-left">Problems</th>
                    </tr>
                  </thead>
                  <tbody>
                    {preview.preview.slice(0, 25).map((r) => (
                      <tr key={r.rowNumber} className={r.isValid ? '' : 'bg-destructive/5'}>
                        <td className="p-2">{r.rowNumber}</td>
                        {Object.keys(mapping).slice(0, 8).map((f) => {
                          const v = r.data[f];
                          return <td key={f} className="p-2">{v === undefined || v === null ? '' : String(v)}</td>;
                        })}
                        <td className="p-2 text-destructive">{[...r.errors, ...r.warnings].join('; ')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex gap-2">
                <Button onClick={() => run.mutate()} disabled={run.isPending || missingRequired.length > 0}>
                  {run.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  Import {preview.summary.totalRows} rows
                </Button>
                <Button variant="ghost" onClick={() => setPreview(null)}>Cancel</Button>
              </div>
            </CardContent>
          </Card>
        )}

        {result && (
          <Card>
            <CardHeader>
              <CardTitle>{result.status === 'FAILED' ? 'Nothing was imported' : 'Import finished'}</CardTitle>
              <CardDescription>
                {result.created === undefined
                  ? result.message
                  : `${result.created} added, ${result.updated ?? 0} updated, ${result.unchanged ?? 0} unchanged, ${result.failed ?? 0} refused` +
                    (result.departmentsCreated ? `, ${result.departmentsCreated} new departments` : '')}
              </CardDescription>
            </CardHeader>
            {!!result.errors?.length && (
              <CardContent>
                <ul className="space-y-1 text-sm">
                  {result.errors.slice(0, 50).map((e, i) => (
                    <li key={i}>Row {e.row}{e.label ? ` (${e.label})` : ''}: {e.error}</li>
                  ))}
                </ul>
              </CardContent>
            )}
          </Card>
        )}

        <Card>
          <CardHeader>
            <CardTitle>Recent imports</CardTitle>
          </CardHeader>
          <CardContent>
            {jobs.length === 0 ? (
              <p className="text-sm text-muted-foreground">No imports yet.</p>
            ) : (
              <ul className="divide-y text-sm">
                {jobs.map((j) => (
                  <li key={j._id} className="flex items-center justify-between py-2">
                    <span>{j.fileName} <span className="text-muted-foreground">({j.type})</span></span>
                    <span className="flex items-center gap-3">
                      <span className="text-muted-foreground">{j.successRows ?? 0} ok, {j.failedRows ?? 0} refused</span>
                      <Badge variant={statusTone[j.status] || 'outline'}>{j.status.toLowerCase()}</Badge>
                      <span className="text-muted-foreground">{formatRelativeTime(j.createdAt)}</span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
