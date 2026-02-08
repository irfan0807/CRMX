'use client';

import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Megaphone,
  Plus,
  Search,
  Calendar,
  Bell,
  FileText,
  Pin,
  Edit,
  Trash2,
  MoreVertical,
  Eye,
  Clock,
  Users,
  Tag,
  Send,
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
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { announcementsApi } from '@/lib/api';
import { formatDate, formatRelativeTime } from '@/lib/utils';

const sampleAnnouncements = [
  {
    id: '1',
    title: 'New Year Holiday Schedule',
    content: 'The office will be closed from December 31st to January 2nd for the New Year holiday. Please plan accordingly.',
    type: 'HOLIDAY',
    priority: 'HIGH',
    author: 'HR Admin',
    createdAt: '2023-12-20T10:00:00',
    expiresAt: '2024-01-03',
    isPinned: true,
    views: 156,
    audience: 'All Employees',
  },
  {
    id: '2',
    title: 'Updated Remote Work Policy',
    content: 'We are pleased to announce our updated remote work policy effective from January 15th. Employees can now work remotely up to 3 days per week.',
    type: 'POLICY',
    priority: 'HIGH',
    author: 'CEO',
    createdAt: '2024-01-05T09:00:00',
    expiresAt: null,
    isPinned: true,
    views: 234,
    audience: 'All Employees',
  },
  {
    id: '3',
    title: 'IT Maintenance Scheduled',
    content: 'System maintenance will be performed this Saturday from 2 AM to 6 AM. Some services may be unavailable during this time.',
    type: 'GENERAL',
    priority: 'MEDIUM',
    author: 'IT Department',
    createdAt: '2024-01-08T14:00:00',
    expiresAt: '2024-01-13',
    isPinned: false,
    views: 89,
    audience: 'All Employees',
  },
  {
    id: '4',
    title: 'Welcome New Team Members',
    content: 'Please join us in welcoming our new team members: John Doe (Engineering), Jane Smith (Marketing), and Bob Wilson (Sales).',
    type: 'GENERAL',
    priority: 'LOW',
    author: 'HR Manager',
    createdAt: '2024-01-10T11:00:00',
    expiresAt: null,
    isPinned: false,
    views: 67,
    audience: 'All Employees',
  },
];

const sampleHolidays = [
  { id: '1', name: 'New Year', date: '2024-01-01', type: 'PUBLIC' },
  { id: '2', name: 'Martin Luther King Jr. Day', date: '2024-01-15', type: 'PUBLIC' },
  { id: '3', name: 'Presidents Day', date: '2024-02-19', type: 'PUBLIC' },
  { id: '4', name: 'Memorial Day', date: '2024-05-27', type: 'PUBLIC' },
  { id: '5', name: 'Independence Day', date: '2024-07-04', type: 'PUBLIC' },
  { id: '6', name: 'Labor Day', date: '2024-09-02', type: 'PUBLIC' },
  { id: '7', name: 'Thanksgiving', date: '2024-11-28', type: 'PUBLIC' },
  { id: '8', name: 'Christmas', date: '2024-12-25', type: 'PUBLIC' },
  { id: '9', name: 'Company Anniversary', date: '2024-03-15', type: 'COMPANY' },
];

const samplePolicies = [
  { id: '1', name: 'Employee Handbook', version: '2024.1', lastUpdated: '2024-01-01', status: 'ACTIVE' },
  { id: '2', name: 'Code of Conduct', version: '3.2', lastUpdated: '2023-09-15', status: 'ACTIVE' },
  { id: '3', name: 'Remote Work Policy', version: '2.0', lastUpdated: '2024-01-05', status: 'ACTIVE' },
  { id: '4', name: 'Leave Policy', version: '4.1', lastUpdated: '2023-11-20', status: 'ACTIVE' },
  { id: '5', name: 'IT Security Policy', version: '1.5', lastUpdated: '2023-08-10', status: 'ACTIVE' },
  { id: '6', name: 'Anti-Harassment Policy', version: '2.1', lastUpdated: '2023-07-01', status: 'ACTIVE' },
];

export default function AnnouncementsPage() {
  const queryClient = useQueryClient();
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [isHolidayOpen, setIsHolidayOpen] = useState(false);
  const [search, setSearch] = useState('');

  const [formData, setFormData] = useState({
    title: '',
    content: '',
    type: 'GENERAL',
    priority: 'MEDIUM',
    audience: 'ALL',
    expiresAt: '',
    isPinned: false,
  });

  const getTypeBadge = (type: string) => {
    switch (type) {
      case 'HOLIDAY':
        return <Badge variant="success">Holiday</Badge>;
      case 'POLICY':
        return <Badge variant="info">Policy</Badge>;
      case 'URGENT':
        return <Badge variant="error">Urgent</Badge>;
      default:
        return <Badge variant="secondary">General</Badge>;
    }
  };

  const getPriorityBadge = (priority: string) => {
    switch (priority) {
      case 'HIGH':
        return <Badge variant="error">High</Badge>;
      case 'MEDIUM':
        return <Badge variant="warning">Medium</Badge>;
      default:
        return <Badge variant="secondary">Low</Badge>;
    }
  };

  const filteredAnnouncements = sampleAnnouncements.filter(
    (a) =>
      a.title.toLowerCase().includes(search.toLowerCase()) ||
      a.content.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="flex flex-col">
      <Header
        title="Announcements"
        subtitle="Manage company announcements, policies, and holidays"
      />

      <div className="flex-1 space-y-6 p-6">
        <Tabs defaultValue="announcements">
          <TabsList>
            <TabsTrigger value="announcements">Announcements</TabsTrigger>
            <TabsTrigger value="holidays">Holidays</TabsTrigger>
            <TabsTrigger value="policies">Policies</TabsTrigger>
          </TabsList>

          <TabsContent value="announcements" className="mt-6 space-y-6">
            {/* Stats */}
            <div className="grid gap-4 md:grid-cols-4">
              <Card>
                <CardHeader className="pb-2">
                  <CardDescription>Total</CardDescription>
                  <CardTitle className="text-3xl">{sampleAnnouncements.length}</CardTitle>
                </CardHeader>
              </Card>
              <Card>
                <CardHeader className="pb-2">
                  <CardDescription>Pinned</CardDescription>
                  <CardTitle className="text-3xl">
                    {sampleAnnouncements.filter((a) => a.isPinned).length}
                  </CardTitle>
                </CardHeader>
              </Card>
              <Card>
                <CardHeader className="pb-2">
                  <CardDescription>Active</CardDescription>
                  <CardTitle className="text-3xl">
                    {sampleAnnouncements.filter((a) => !a.expiresAt || new Date(a.expiresAt) > new Date()).length}
                  </CardTitle>
                </CardHeader>
              </Card>
              <Card>
                <CardHeader className="pb-2">
                  <CardDescription>Total Views</CardDescription>
                  <CardTitle className="text-3xl">
                    {sampleAnnouncements.reduce((sum, a) => sum + a.views, 0)}
                  </CardTitle>
                </CardHeader>
              </Card>
            </div>

            {/* Main Content */}
            <Card>
              <CardHeader className="border-b">
                <div className="flex items-center justify-between">
                  <div>
                    <CardTitle>Company Announcements</CardTitle>
                    <CardDescription>
                      Create and manage announcements for your organization
                    </CardDescription>
                  </div>
                  <Dialog open={isCreateOpen} onOpenChange={setIsCreateOpen}>
                    <DialogTrigger asChild>
                      <Button>
                        <Plus className="h-4 w-4 mr-2" />
                        New Announcement
                      </Button>
                    </DialogTrigger>
                    <DialogContent className="max-w-2xl">
                      <DialogHeader>
                        <DialogTitle>Create Announcement</DialogTitle>
                        <DialogDescription>
                          Create a new announcement for your organization
                        </DialogDescription>
                      </DialogHeader>
                      <div className="grid gap-4 py-4">
                        <div className="grid gap-2">
                          <Label>Title</Label>
                          <Input
                            placeholder="Announcement title"
                            value={formData.title}
                            onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                          />
                        </div>
                        <div className="grid gap-2">
                          <Label>Content</Label>
                          <textarea
                            className="flex min-h-[120px] w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            placeholder="Write your announcement..."
                            value={formData.content}
                            onChange={(e) => setFormData({ ...formData, content: e.target.value })}
                          />
                        </div>
                        <div className="grid grid-cols-3 gap-4">
                          <div className="grid gap-2">
                            <Label>Type</Label>
                            <Select
                              value={formData.type}
                              onValueChange={(value) => setFormData({ ...formData, type: value })}
                            >
                              <SelectTrigger>
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="GENERAL">General</SelectItem>
                                <SelectItem value="POLICY">Policy</SelectItem>
                                <SelectItem value="HOLIDAY">Holiday</SelectItem>
                                <SelectItem value="URGENT">Urgent</SelectItem>
                              </SelectContent>
                            </Select>
                          </div>
                          <div className="grid gap-2">
                            <Label>Priority</Label>
                            <Select
                              value={formData.priority}
                              onValueChange={(value) => setFormData({ ...formData, priority: value })}
                            >
                              <SelectTrigger>
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="LOW">Low</SelectItem>
                                <SelectItem value="MEDIUM">Medium</SelectItem>
                                <SelectItem value="HIGH">High</SelectItem>
                              </SelectContent>
                            </Select>
                          </div>
                          <div className="grid gap-2">
                            <Label>Audience</Label>
                            <Select
                              value={formData.audience}
                              onValueChange={(value) => setFormData({ ...formData, audience: value })}
                            >
                              <SelectTrigger>
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="ALL">All Employees</SelectItem>
                                <SelectItem value="MANAGERS">Managers Only</SelectItem>
                                <SelectItem value="DEPARTMENT">By Department</SelectItem>
                              </SelectContent>
                            </Select>
                          </div>
                        </div>
                        <div className="grid grid-cols-2 gap-4">
                          <div className="grid gap-2">
                            <Label>Expiration Date</Label>
                            <Input
                              type="date"
                              value={formData.expiresAt}
                              onChange={(e) => setFormData({ ...formData, expiresAt: e.target.value })}
                            />
                          </div>
                          <div className="grid gap-2">
                            <Label>Options</Label>
                            <label className="flex items-center gap-2 mt-2">
                              <input
                                type="checkbox"
                                checked={formData.isPinned}
                                onChange={(e) => setFormData({ ...formData, isPinned: e.target.checked })}
                                className="rounded"
                              />
                              <span className="text-sm">Pin this announcement</span>
                            </label>
                          </div>
                        </div>
                      </div>
                      <DialogFooter>
                        <Button variant="outline" onClick={() => setIsCreateOpen(false)}>
                          Cancel
                        </Button>
                        <Button>
                          <Send className="h-4 w-4 mr-2" />
                          Publish
                        </Button>
                      </DialogFooter>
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
                      placeholder="Search announcements..."
                      className="pl-9"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                    />
                  </div>
                </div>

                {/* Announcements List */}
                <div className="divide-y">
                  {filteredAnnouncements.map((announcement) => (
                    <div key={announcement.id} className="p-4 hover:bg-muted/50">
                      <div className="flex items-start justify-between gap-4">
                        <div className="flex-1">
                          <div className="flex items-center gap-2 mb-1">
                            {announcement.isPinned && (
                              <Pin className="h-4 w-4 text-primary" />
                            )}
                            <h3 className="font-semibold">{announcement.title}</h3>
                            {getTypeBadge(announcement.type)}
                            {getPriorityBadge(announcement.priority)}
                          </div>
                          <p className="text-sm text-muted-foreground line-clamp-2 mb-2">
                            {announcement.content}
                          </p>
                          <div className="flex items-center gap-4 text-xs text-muted-foreground">
                            <span className="flex items-center gap-1">
                              <Users className="h-3 w-3" />
                              {announcement.audience}
                            </span>
                            <span className="flex items-center gap-1">
                              <Clock className="h-3 w-3" />
                              {formatRelativeTime(announcement.createdAt)}
                            </span>
                            <span className="flex items-center gap-1">
                              <Eye className="h-3 w-3" />
                              {announcement.views} views
                            </span>
                            <span>By {announcement.author}</span>
                          </div>
                        </div>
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
                            <DropdownMenuItem>
                              <Pin className="h-4 w-4 mr-2" />
                              {announcement.isPinned ? 'Unpin' : 'Pin'}
                            </DropdownMenuItem>
                            <DropdownMenuItem className="text-red-600">
                              <Trash2 className="h-4 w-4 mr-2" />
                              Delete
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="holidays" className="mt-6">
            <Card>
              <CardHeader className="border-b">
                <div className="flex items-center justify-between">
                  <div>
                    <CardTitle>Holiday Calendar</CardTitle>
                    <CardDescription>
                      Manage company holidays and observances
                    </CardDescription>
                  </div>
                  <Dialog open={isHolidayOpen} onOpenChange={setIsHolidayOpen}>
                    <DialogTrigger asChild>
                      <Button>
                        <Plus className="h-4 w-4 mr-2" />
                        Add Holiday
                      </Button>
                    </DialogTrigger>
                    <DialogContent>
                      <DialogHeader>
                        <DialogTitle>Add Holiday</DialogTitle>
                        <DialogDescription>
                          Add a new holiday to the calendar
                        </DialogDescription>
                      </DialogHeader>
                      <div className="grid gap-4 py-4">
                        <div className="grid gap-2">
                          <Label>Holiday Name</Label>
                          <Input placeholder="e.g., Independence Day" />
                        </div>
                        <div className="grid gap-2">
                          <Label>Date</Label>
                          <Input type="date" />
                        </div>
                        <div className="grid gap-2">
                          <Label>Type</Label>
                          <Select defaultValue="PUBLIC">
                            <SelectTrigger>
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="PUBLIC">Public Holiday</SelectItem>
                              <SelectItem value="COMPANY">Company Holiday</SelectItem>
                              <SelectItem value="OPTIONAL">Optional Holiday</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                      </div>
                      <DialogFooter>
                        <Button variant="outline" onClick={() => setIsHolidayOpen(false)}>
                          Cancel
                        </Button>
                        <Button>Add Holiday</Button>
                      </DialogFooter>
                    </DialogContent>
                  </Dialog>
                </div>
              </CardHeader>
              <CardContent className="p-0">
                <table className="data-table">
                  <thead className="table-header">
                    <tr>
                      <th>Holiday</th>
                      <th>Date</th>
                      <th>Day</th>
                      <th>Type</th>
                      <th className="w-[100px]">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sampleHolidays.map((holiday) => (
                      <tr key={holiday.id}>
                        <td>
                          <div className="flex items-center gap-2">
                            <Calendar className="h-4 w-4 text-muted-foreground" />
                            <span className="font-medium">{holiday.name}</span>
                          </div>
                        </td>
                        <td>{formatDate(holiday.date)}</td>
                        <td className="text-muted-foreground">
                          {new Date(holiday.date).toLocaleDateString('en-US', { weekday: 'long' })}
                        </td>
                        <td>
                          <Badge variant={holiday.type === 'COMPANY' ? 'info' : 'success'}>
                            {holiday.type}
                          </Badge>
                        </td>
                        <td>
                          <div className="flex gap-1">
                            <Button variant="ghost" size="sm">
                              <Edit className="h-4 w-4" />
                            </Button>
                            <Button variant="ghost" size="sm" className="text-red-600">
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="policies" className="mt-6">
            <Card>
              <CardHeader className="border-b">
                <div className="flex items-center justify-between">
                  <div>
                    <CardTitle>Company Policies</CardTitle>
                    <CardDescription>
                      Manage and publish company policies
                    </CardDescription>
                  </div>
                  <Button>
                    <Plus className="h-4 w-4 mr-2" />
                    Add Policy
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="p-0">
                <table className="data-table">
                  <thead className="table-header">
                    <tr>
                      <th>Policy</th>
                      <th>Version</th>
                      <th>Last Updated</th>
                      <th>Status</th>
                      <th className="w-[150px]">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {samplePolicies.map((policy) => (
                      <tr key={policy.id}>
                        <td>
                          <div className="flex items-center gap-2">
                            <FileText className="h-4 w-4 text-muted-foreground" />
                            <span className="font-medium">{policy.name}</span>
                          </div>
                        </td>
                        <td>
                          <code className="text-xs bg-muted px-2 py-1 rounded">
                            v{policy.version}
                          </code>
                        </td>
                        <td className="text-muted-foreground">
                          {formatDate(policy.lastUpdated)}
                        </td>
                        <td>
                          <Badge variant="success">{policy.status}</Badge>
                        </td>
                        <td>
                          <div className="flex gap-1">
                            <Button variant="ghost" size="sm">
                              <Eye className="h-4 w-4" />
                            </Button>
                            <Button variant="ghost" size="sm">
                              <Edit className="h-4 w-4" />
                            </Button>
                            <Button variant="ghost" size="sm" className="text-red-600">
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}
