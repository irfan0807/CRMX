'use client';

import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Upload,
  Download,
  FileSpreadsheet,
  Check,
  X,
  AlertCircle,
  ChevronRight,
  RefreshCw,
  Eye,
} from 'lucide-react';
import { toast } from 'sonner';
import { Header } from '@/components/layout/header';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { importApi } from '@/lib/api';
import { formatDate, formatRelativeTime } from '@/lib/utils';

const importTemplates = [
  {
    type: 'employees',
    name: 'Employees',
    description: 'Import employee data including personal info, department, and designation',
    columns: ['firstName', 'lastName', 'email', 'phone', 'department', 'designation', 'hireDate'],
  },
  {
    type: 'attendance',
    name: 'Attendance',
    description: 'Bulk upload attendance records',
    columns: ['employeeId', 'date', 'clockIn', 'clockOut', 'status'],
  },
  {
    type: 'salaries',
    name: 'Salary Records',
    description: 'Import salary information for employees',
    columns: ['employeeId', 'basicSalary', 'allowances', 'deductions', 'effectiveFrom'],
  },
  {
    type: 'leaves',
    name: 'Leave Balances',
    description: 'Set up initial leave balances',
    columns: ['employeeId', 'leaveType', 'allocated', 'used', 'year'],
  },
  {
    type: 'assets',
    name: 'Assets',
    description: 'Import asset inventory',
    columns: ['name', 'category', 'serialNumber', 'purchaseDate', 'value', 'assignedTo'],
  },
];

export default function ImportPage() {
  const queryClient = useQueryClient();
  const [selectedTemplate, setSelectedTemplate] = useState<string | null>(null);
  const [uploadedFile, setUploadedFile] = useState<File | null>(null);
  const [importStep, setImportStep] = useState<'select' | 'upload' | 'preview' | 'processing'>('select');

  // Fetch import jobs
  const { data: jobsData, isLoading } = useQuery({
    queryKey: ['import-jobs'],
    queryFn: () => importApi.getJobs(),
  });

  const jobs = jobsData?.data?.data || [];

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setUploadedFile(file);
      setImportStep('preview');
    }
  };

  const handleDownloadTemplate = async (type: string) => {
    try {
      const response = await importApi.downloadTemplate(type);
      const blob = new Blob([response.data], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${type}_template.xlsx`;
      link.click();
      window.URL.revokeObjectURL(url);
      toast.success('Template downloaded successfully');
    } catch (error) {
      toast.error('Failed to download template');
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'COMPLETED':
        return (
          <Badge variant="success" className="gap-1">
            <Check className="h-3 w-3" /> Completed
          </Badge>
        );
      case 'PROCESSING':
        return (
          <Badge variant="info" className="gap-1">
            <RefreshCw className="h-3 w-3 animate-spin" /> Processing
          </Badge>
        );
      case 'FAILED':
        return (
          <Badge variant="error" className="gap-1">
            <X className="h-3 w-3" /> Failed
          </Badge>
        );
      case 'PENDING':
        return (
          <Badge variant="warning" className="gap-1">
            <AlertCircle className="h-3 w-3" /> Pending
          </Badge>
        );
      default:
        return <Badge variant="secondary">{status}</Badge>;
    }
  };

  return (
    <div className="flex flex-col">
      <Header
        title="Import Data"
        subtitle="Bulk import data from Excel or CSV files"
      />

      <div className="flex-1 space-y-6 p-6">
        <Tabs defaultValue="import">
          <TabsList>
            <TabsTrigger value="import">New Import</TabsTrigger>
            <TabsTrigger value="history">Import History</TabsTrigger>
            <TabsTrigger value="templates">Templates</TabsTrigger>
          </TabsList>

          <TabsContent value="import" className="mt-6 space-y-6">
            {/* Import Wizard */}
            <Card>
              <CardHeader>
                <CardTitle>Import Wizard</CardTitle>
                <CardDescription>
                  Follow the steps to import your data
                </CardDescription>
              </CardHeader>
              <CardContent>
                {/* Progress Steps */}
                <div className="flex items-center justify-between mb-8">
                  {['Select Type', 'Upload File', 'Preview & Map', 'Process'].map((step, index) => (
                    <div key={step} className="flex items-center">
                      <div
                        className={`flex items-center justify-center w-8 h-8 rounded-full border-2 ${
                          index <= ['select', 'upload', 'preview', 'processing'].indexOf(importStep)
                            ? 'bg-primary border-primary text-primary-foreground'
                            : 'border-muted-foreground text-muted-foreground'
                        }`}
                      >
                        {index + 1}
                      </div>
                      <span className="ml-2 text-sm hidden md:inline">{step}</span>
                      {index < 3 && (
                        <ChevronRight className="h-4 w-4 mx-4 text-muted-foreground" />
                      )}
                    </div>
                  ))}
                </div>

                {/* Step Content */}
                {importStep === 'select' && (
                  <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                    {importTemplates.map((template) => (
                      <Card
                        key={template.type}
                        className={`cursor-pointer transition-all hover:border-primary ${
                          selectedTemplate === template.type ? 'border-primary bg-primary/5' : ''
                        }`}
                        onClick={() => {
                          setSelectedTemplate(template.type);
                          setImportStep('upload');
                        }}
                      >
                        <CardHeader>
                          <CardTitle className="text-lg flex items-center gap-2">
                            <FileSpreadsheet className="h-5 w-5" />
                            {template.name}
                          </CardTitle>
                          <CardDescription>{template.description}</CardDescription>
                        </CardHeader>
                        <CardContent>
                          <div className="flex flex-wrap gap-1">
                            {template.columns.slice(0, 4).map((col) => (
                              <Badge key={col} variant="secondary" className="text-xs">
                                {col}
                              </Badge>
                            ))}
                            {template.columns.length > 4 && (
                              <Badge variant="secondary" className="text-xs">
                                +{template.columns.length - 4} more
                              </Badge>
                            )}
                          </div>
                        </CardContent>
                      </Card>
                    ))}
                  </div>
                )}

                {importStep === 'upload' && (
                  <div className="max-w-xl mx-auto">
                    <div className="border-2 border-dashed rounded-lg p-8 text-center">
                      <Upload className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
                      <h3 className="text-lg font-medium mb-2">
                        Upload your {selectedTemplate} file
                      </h3>
                      <p className="text-sm text-muted-foreground mb-4">
                        Drag and drop your Excel (.xlsx) or CSV file here, or click to browse
                      </p>
                      <input
                        type="file"
                        accept=".xlsx,.xls,.csv"
                        onChange={handleFileUpload}
                        className="hidden"
                        id="file-upload"
                      />
                      <div className="flex items-center justify-center gap-4">
                        <label htmlFor="file-upload">
                          <Button asChild>
                            <span>Choose File</span>
                          </Button>
                        </label>
                        <Button
                          variant="outline"
                          onClick={() => handleDownloadTemplate(selectedTemplate!)}
                        >
                          <Download className="h-4 w-4 mr-2" />
                          Download Template
                        </Button>
                      </div>
                    </div>
                    <div className="mt-4 flex justify-between">
                      <Button variant="outline" onClick={() => setImportStep('select')}>
                        Back
                      </Button>
                    </div>
                  </div>
                )}

                {importStep === 'preview' && (
                  <div className="space-y-6">
                    <div className="flex items-center justify-between p-4 bg-muted/50 rounded-lg">
                      <div className="flex items-center gap-3">
                        <FileSpreadsheet className="h-8 w-8 text-green-600" />
                        <div>
                          <p className="font-medium">{uploadedFile?.name}</p>
                          <p className="text-sm text-muted-foreground">
                            {uploadedFile?.size ? `${(uploadedFile.size / 1024).toFixed(1)} KB` : ''}
                          </p>
                        </div>
                      </div>
                      <Badge variant="success">Ready for import</Badge>
                    </div>

                    {/* Preview Table */}
                    <div className="border rounded-lg overflow-hidden">
                      <table className="data-table">
                        <thead className="table-header">
                          <tr>
                            <th>Column</th>
                            <th>Sample Data</th>
                            <th>Map To</th>
                            <th>Status</th>
                          </tr>
                        </thead>
                        <tbody>
                          {importTemplates
                            .find((t) => t.type === selectedTemplate)
                            ?.columns.map((col, index) => (
                              <tr key={col}>
                                <td className="font-medium">{col}</td>
                                <td className="text-muted-foreground">Sample value {index + 1}</td>
                                <td>
                                  <Select defaultValue={col}>
                                    <SelectTrigger className="w-[150px]">
                                      <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                      <SelectItem value={col}>{col}</SelectItem>
                                      <SelectItem value="skip">Skip</SelectItem>
                                    </SelectContent>
                                  </Select>
                                </td>
                                <td>
                                  <Badge variant="success">
                                    <Check className="h-3 w-3" />
                                  </Badge>
                                </td>
                              </tr>
                            ))}
                        </tbody>
                      </table>
                    </div>

                    <div className="flex justify-between">
                      <Button variant="outline" onClick={() => setImportStep('upload')}>
                        Back
                      </Button>
                      <Button onClick={() => {
                        setImportStep('processing');
                        // Simulate processing
                        setTimeout(() => {
                          toast.success('Import completed successfully!');
                          setImportStep('select');
                          setSelectedTemplate(null);
                          setUploadedFile(null);
                        }, 2000);
                      }}>
                        Start Import
                      </Button>
                    </div>
                  </div>
                )}

                {importStep === 'processing' && (
                  <div className="text-center py-12">
                    <RefreshCw className="h-12 w-12 mx-auto text-primary animate-spin mb-4" />
                    <h3 className="text-lg font-medium mb-2">Processing Import...</h3>
                    <p className="text-sm text-muted-foreground">
                      Please wait while we import your data. This may take a few moments.
                    </p>
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="history" className="mt-6">
            <Card>
              <CardHeader>
                <CardTitle>Import History</CardTitle>
                <CardDescription>View past import jobs and their status</CardDescription>
              </CardHeader>
              <CardContent className="p-0">
                <table className="data-table">
                  <thead className="table-header">
                    <tr>
                      <th>Type</th>
                      <th>File</th>
                      <th>Records</th>
                      <th>Status</th>
                      <th>Date</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[
                      { type: 'Employees', file: 'employees_dec.xlsx', records: 45, success: 43, failed: 2, status: 'COMPLETED', date: '2024-01-10' },
                      { type: 'Attendance', file: 'attendance_jan.csv', records: 500, success: 500, failed: 0, status: 'COMPLETED', date: '2024-01-08' },
                      { type: 'Assets', file: 'assets_q4.xlsx', records: 120, success: 0, failed: 120, status: 'FAILED', date: '2024-01-05' },
                    ].map((job, index) => (
                      <tr key={index}>
                        <td>
                          <Badge variant="outline">{job.type}</Badge>
                        </td>
                        <td className="font-medium">{job.file}</td>
                        <td>
                          <span className="text-green-600">{job.success}</span>
                          {job.failed > 0 && (
                            <span className="text-red-600"> / {job.failed} failed</span>
                          )}
                        </td>
                        <td>{getStatusBadge(job.status)}</td>
                        <td className="text-muted-foreground">{formatDate(job.date)}</td>
                        <td>
                          <Button variant="ghost" size="sm">
                            <Eye className="h-4 w-4 mr-2" />
                            View Details
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="templates" className="mt-6">
            <Card>
              <CardHeader>
                <CardTitle>Download Templates</CardTitle>
                <CardDescription>
                  Get pre-formatted templates for bulk data import
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                  {importTemplates.map((template) => (
                    <Card key={template.type}>
                      <CardHeader>
                        <CardTitle className="text-lg">{template.name}</CardTitle>
                        <CardDescription>{template.description}</CardDescription>
                      </CardHeader>
                      <CardContent>
                        <Button
                          variant="outline"
                          className="w-full"
                          onClick={() => handleDownloadTemplate(template.type)}
                        >
                          <Download className="h-4 w-4 mr-2" />
                          Download Template
                        </Button>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}
