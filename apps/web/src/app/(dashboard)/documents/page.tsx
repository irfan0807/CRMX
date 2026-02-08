'use client';

import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  FileText,
  Upload,
  Download,
  Folder,
  FolderOpen,
  Plus,
  Search,
  Filter,
  MoreVertical,
  Trash2,
  Eye,
  Share2,
  Lock,
  File,
  FileImage,
  FileVideo,
  FileType,
  Grid,
  List,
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
import { documentsApi } from '@/lib/api';
import { formatDate, formatFileSize } from '@/lib/utils';

const documentCategories = [
  { id: 'all', name: 'All Documents', icon: FileText },
  { id: 'policies', name: 'Company Policies', icon: File },
  { id: 'contracts', name: 'Contracts', icon: File },
  { id: 'personal', name: 'Personal Documents', icon: Folder },
  { id: 'templates', name: 'Templates', icon: Folder },
  { id: 'training', name: 'Training Materials', icon: FileVideo },
];

const getFileIcon = (type: string) => {
  if (type.includes('image')) return FileImage;
  if (type.includes('video')) return FileVideo;
  if (type.includes('pdf')) return FileType;
  return FileText;
};

export default function DocumentsPage() {
  const queryClient = useQueryClient();
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('list');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [search, setSearch] = useState('');
  const [isUploadOpen, setIsUploadOpen] = useState(false);

  // Fetch documents
  const { data, isLoading } = useQuery({
    queryKey: ['documents', selectedCategory],
    queryFn: () => documentsApi.getAll({ category: selectedCategory !== 'all' ? selectedCategory : undefined }),
  });

  const documents = data?.data?.data || [];

  // Sample documents for demo
  const sampleDocuments = [
    { id: '1', name: 'Employee Handbook 2024.pdf', type: 'application/pdf', size: 2456000, category: 'policies', uploadedBy: 'HR Admin', uploadedAt: '2024-01-05', access: 'public' },
    { id: '2', name: 'Leave Policy.pdf', type: 'application/pdf', size: 1234000, category: 'policies', uploadedBy: 'HR Admin', uploadedAt: '2024-01-03', access: 'public' },
    { id: '3', name: 'John_Smith_Contract.pdf', type: 'application/pdf', size: 567000, category: 'contracts', uploadedBy: 'HR Manager', uploadedAt: '2023-12-20', access: 'private' },
    { id: '4', name: 'Offer_Letter_Template.docx', type: 'application/docx', size: 45000, category: 'templates', uploadedBy: 'HR Admin', uploadedAt: '2023-11-15', access: 'department' },
    { id: '5', name: 'Onboarding_Presentation.pptx', type: 'application/pptx', size: 8900000, category: 'training', uploadedBy: 'Training Team', uploadedAt: '2023-10-01', access: 'public' },
    { id: '6', name: 'Code_of_Conduct.pdf', type: 'application/pdf', size: 890000, category: 'policies', uploadedBy: 'Legal', uploadedAt: '2023-09-20', access: 'public' },
    { id: '7', name: 'Performance_Review_Form.xlsx', type: 'application/xlsx', size: 78000, category: 'templates', uploadedBy: 'HR Admin', uploadedAt: '2023-08-15', access: 'department' },
  ];

  const filteredDocuments = sampleDocuments.filter((doc) => {
    const matchesCategory = selectedCategory === 'all' || doc.category === selectedCategory;
    const matchesSearch = doc.name.toLowerCase().includes(search.toLowerCase());
    return matchesCategory && matchesSearch;
  });

  const getAccessBadge = (access: string) => {
    switch (access) {
      case 'public':
        return <Badge variant="success">Public</Badge>;
      case 'private':
        return (
          <Badge variant="error">
            <Lock className="h-3 w-3 mr-1" />
            Private
          </Badge>
        );
      case 'department':
        return <Badge variant="warning">Department</Badge>;
      default:
        return <Badge variant="secondary">{access}</Badge>;
    }
  };

  return (
    <div className="flex flex-col">
      <Header
        title="Documents"
        subtitle="Manage company documents and files"
      />

      <div className="flex-1 p-6">
        <div className="flex gap-6">
          {/* Sidebar */}
          <div className="w-64 shrink-0">
            <Card>
              <CardHeader>
                <CardTitle className="text-lg">Categories</CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                <nav className="space-y-1 p-2">
                  {documentCategories.map((category) => {
                    const Icon = category.icon;
                    return (
                      <button
                        key={category.id}
                        onClick={() => setSelectedCategory(category.id)}
                        className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition-colors ${
                          selectedCategory === category.id
                            ? 'bg-primary text-primary-foreground'
                            : 'hover:bg-muted'
                        }`}
                      >
                        <Icon className="h-4 w-4" />
                        {category.name}
                      </button>
                    );
                  })}
                </nav>
              </CardContent>
            </Card>

            <Card className="mt-4">
              <CardHeader>
                <CardTitle className="text-lg">Storage</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-2">
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground">Used</span>
                    <span>24.5 GB / 50 GB</span>
                  </div>
                  <div className="h-2 bg-muted rounded-full overflow-hidden">
                    <div className="h-full w-[49%] bg-primary rounded-full" />
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Main Content */}
          <div className="flex-1">
            <Card>
              <CardHeader className="border-b">
                <div className="flex items-center justify-between">
                  <div>
                    <CardTitle>
                      {documentCategories.find((c) => c.id === selectedCategory)?.name || 'All Documents'}
                    </CardTitle>
                    <CardDescription>
                      {filteredDocuments.length} files
                    </CardDescription>
                  </div>
                  <div className="flex items-center gap-2">
                    <Dialog open={isUploadOpen} onOpenChange={setIsUploadOpen}>
                      <DialogTrigger asChild>
                        <Button>
                          <Upload className="h-4 w-4 mr-2" />
                          Upload
                        </Button>
                      </DialogTrigger>
                      <DialogContent>
                        <DialogHeader>
                          <DialogTitle>Upload Document</DialogTitle>
                          <DialogDescription>
                            Upload a new document to the system
                          </DialogDescription>
                        </DialogHeader>
                        <div className="grid gap-4 py-4">
                          <div className="border-2 border-dashed rounded-lg p-6 text-center">
                            <Upload className="h-10 w-10 mx-auto text-muted-foreground mb-3" />
                            <p className="text-sm text-muted-foreground mb-2">
                              Drag and drop files here, or click to browse
                            </p>
                            <Input type="file" className="hidden" id="file-upload" />
                            <label htmlFor="file-upload">
                              <Button variant="outline" asChild>
                                <span>Choose Files</span>
                              </Button>
                            </label>
                          </div>
                          <div className="grid gap-2">
                            <Label>Category</Label>
                            <Select defaultValue="policies">
                              <SelectTrigger>
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                {documentCategories.slice(1).map((cat) => (
                                  <SelectItem key={cat.id} value={cat.id}>
                                    {cat.name}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                          <div className="grid gap-2">
                            <Label>Access Level</Label>
                            <Select defaultValue="department">
                              <SelectTrigger>
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="public">Public - All Employees</SelectItem>
                                <SelectItem value="department">Department Only</SelectItem>
                                <SelectItem value="private">Private - Admin Only</SelectItem>
                              </SelectContent>
                            </Select>
                          </div>
                        </div>
                        <DialogFooter>
                          <Button variant="outline" onClick={() => setIsUploadOpen(false)}>
                            Cancel
                          </Button>
                          <Button>Upload</Button>
                        </DialogFooter>
                      </DialogContent>
                    </Dialog>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="p-0">
                {/* Search and filters */}
                <div className="flex items-center gap-4 p-4 border-b">
                  <div className="relative flex-1 max-w-sm">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input
                      placeholder="Search documents..."
                      className="pl-9"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      variant={viewMode === 'list' ? 'secondary' : 'ghost'}
                      size="icon"
                      onClick={() => setViewMode('list')}
                    >
                      <List className="h-4 w-4" />
                    </Button>
                    <Button
                      variant={viewMode === 'grid' ? 'secondary' : 'ghost'}
                      size="icon"
                      onClick={() => setViewMode('grid')}
                    >
                      <Grid className="h-4 w-4" />
                    </Button>
                  </div>
                </div>

                {/* Document List/Grid */}
                {viewMode === 'list' ? (
                  <table className="data-table">
                    <thead className="table-header">
                      <tr>
                        <th>Name</th>
                        <th>Category</th>
                        <th>Size</th>
                        <th>Uploaded By</th>
                        <th>Date</th>
                        <th>Access</th>
                        <th className="w-[50px]">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredDocuments.map((doc) => {
                        const FileIcon = getFileIcon(doc.type);
                        return (
                          <tr key={doc.id}>
                            <td>
                              <div className="flex items-center gap-3">
                                <div className="w-10 h-10 bg-muted rounded flex items-center justify-center">
                                  <FileIcon className="h-5 w-5 text-primary" />
                                </div>
                                <span className="font-medium">{doc.name}</span>
                              </div>
                            </td>
                            <td>
                              <Badge variant="outline">
                                {documentCategories.find((c) => c.id === doc.category)?.name}
                              </Badge>
                            </td>
                            <td className="text-muted-foreground">
                              {formatFileSize(doc.size)}
                            </td>
                            <td className="text-muted-foreground">{doc.uploadedBy}</td>
                            <td className="text-muted-foreground">
                              {formatDate(doc.uploadedAt)}
                            </td>
                            <td>{getAccessBadge(doc.access)}</td>
                            <td>
                              <DropdownMenu>
                                <DropdownMenuTrigger asChild>
                                  <Button variant="ghost" size="sm">
                                    <MoreVertical className="h-4 w-4" />
                                  </Button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="end">
                                  <DropdownMenuItem>
                                    <Eye className="h-4 w-4 mr-2" />
                                    Preview
                                  </DropdownMenuItem>
                                  <DropdownMenuItem>
                                    <Download className="h-4 w-4 mr-2" />
                                    Download
                                  </DropdownMenuItem>
                                  <DropdownMenuItem>
                                    <Share2 className="h-4 w-4 mr-2" />
                                    Share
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
                ) : (
                  <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 p-4">
                    {filteredDocuments.map((doc) => {
                      const FileIcon = getFileIcon(doc.type);
                      return (
                        <Card key={doc.id} className="hover:border-primary cursor-pointer">
                          <CardContent className="p-4">
                            <div className="w-full h-24 bg-muted rounded flex items-center justify-center mb-3">
                              <FileIcon className="h-10 w-10 text-primary" />
                            </div>
                            <p className="font-medium text-sm truncate" title={doc.name}>
                              {doc.name}
                            </p>
                            <p className="text-xs text-muted-foreground mt-1">
                              {formatFileSize(doc.size)}
                            </p>
                          </CardContent>
                        </Card>
                      );
                    })}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
    </div>
  );
}
