'use client';

import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useAuthStore } from '@/store/auth.store';
import {
  Target,
  Star,
  Plus,
  Search,
  Filter,
  Edit,
  Eye,
  MoreVertical,
  TrendingUp,
  Award,
  MessageSquare,
  Calendar,
  CheckCircle2,
  Clock,
  User,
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
import { performanceApi } from '@/lib/api';
import { formatDate } from '@/lib/utils';

export default function PerformancePage() {
  const queryClient = useQueryClient();
  const [isAddGoalOpen, setIsAddGoalOpen] = useState(false);
  const [isAddReviewOpen, setIsAddReviewOpen] = useState(false);

  // Fetch performance reviews
  const { data: reviewsData, isLoading: reviewsLoading } = useQuery({
    queryKey: ['performance', 'reviews'],
    queryFn: () => performanceApi.getReviews(),
  });

  // Fetch goals
  // Goals live on the signed-in user's own reviews, so they need an employee profile.
  const employeeId = useAuthStore((state) => state.user?.employee?.id);
  const { data: goalsData, isLoading: goalsLoading } = useQuery({
    queryKey: ['performance', 'goals', employeeId],
    queryFn: () => performanceApi.getGoals(employeeId!),
    enabled: Boolean(employeeId),
  });

  const asList = (body: any) => (Array.isArray(body) ? body : body?.data || []);
  const reviews = asList(reviewsData?.data);
  const goals = asList(goalsData?.data);

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'COMPLETED':
        return <Badge variant="success">Completed</Badge>;
      case 'IN_PROGRESS':
        return <Badge variant="info">In Progress</Badge>;
      case 'PENDING':
        return <Badge variant="warning">Pending</Badge>;
      case 'OVERDUE':
        return <Badge variant="error">Overdue</Badge>;
      case 'NOT_STARTED':
        return <Badge variant="secondary">Not Started</Badge>;
      default:
        return <Badge variant="secondary">{status}</Badge>;
    }
  };

  const getRatingStars = (rating: number) => {
    return Array.from({ length: 5 }, (_, i) => (
      <Star
        key={i}
        className={`h-4 w-4 ${
          i < rating ? 'text-yellow-500 fill-yellow-500' : 'text-muted-foreground'
        }`}
      />
    ));
  };

  return (
    <div className="flex flex-col">
      <Header
        title="Performance"
        subtitle="Manage goals, reviews, and employee performance"
      />

      <div className="flex-1 space-y-6 p-6">
        {/* Stats Cards */}
        <div className="grid gap-4 md:grid-cols-4">
          <Card>
            <CardHeader className="pb-2">
              <CardDescription>Pending Reviews</CardDescription>
              <CardTitle className="text-3xl">12</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-xs text-muted-foreground">
                Due this quarter
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardDescription>Active Goals</CardDescription>
              <CardTitle className="text-3xl">48</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-xs text-muted-foreground">
                Across all employees
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardDescription>Avg. Performance</CardDescription>
              <CardTitle className="text-3xl">4.2</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="flex gap-0.5">{getRatingStars(4)}</div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardDescription>Goals Completed</CardDescription>
              <CardTitle className="text-3xl">85%</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-xs text-green-600">
                +12% from last quarter
              </p>
            </CardContent>
          </Card>
        </div>

        <Tabs defaultValue="reviews">
          <TabsList>
            <TabsTrigger value="reviews">Performance Reviews</TabsTrigger>
            <TabsTrigger value="goals">Goals & OKRs</TabsTrigger>
            <TabsTrigger value="feedback">360° Feedback</TabsTrigger>
          </TabsList>

          <TabsContent value="reviews" className="mt-6 space-y-6">
            <Card>
              <CardHeader className="border-b">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <CardTitle>Performance Reviews</CardTitle>
                    <CardDescription>
                      Quarterly and annual performance evaluations
                    </CardDescription>
                  </div>
                  <Dialog open={isAddReviewOpen} onOpenChange={setIsAddReviewOpen}>
                    <DialogTrigger asChild>
                      <Button>
                        <Plus className="h-4 w-4 mr-2" />
                        Start Review
                      </Button>
                    </DialogTrigger>
                    <DialogContent className="max-w-2xl">
                      <DialogHeader>
                        <DialogTitle>Start Performance Review</DialogTitle>
                        <DialogDescription>
                          Initiate a new performance review cycle
                        </DialogDescription>
                      </DialogHeader>
                      <div className="grid gap-4 py-4">
                        <div className="grid grid-cols-2 gap-4">
                          <div className="grid gap-2">
                            <Label>Employee</Label>
                            <Select>
                              <SelectTrigger>
                                <SelectValue placeholder="Select employee" />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="1">John Smith</SelectItem>
                                <SelectItem value="2">Sarah Johnson</SelectItem>
                              </SelectContent>
                            </Select>
                          </div>
                          <div className="grid gap-2">
                            <Label>Review Type</Label>
                            <Select>
                              <SelectTrigger>
                                <SelectValue placeholder="Select type" />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="quarterly">Quarterly</SelectItem>
                                <SelectItem value="annual">Annual</SelectItem>
                                <SelectItem value="probation">Probation</SelectItem>
                              </SelectContent>
                            </Select>
                          </div>
                        </div>
                        <div className="grid gap-2">
                          <Label>Review Period</Label>
                          <div className="grid grid-cols-2 gap-4">
                            <Input type="date" />
                            <Input type="date" />
                          </div>
                        </div>
                      </div>
                      <DialogFooter>
                        <Button variant="outline" onClick={() => setIsAddReviewOpen(false)}>
                          Cancel
                        </Button>
                        <Button>Start Review</Button>
                      </DialogFooter>
                    </DialogContent>
                  </Dialog>
                </div>
              </CardHeader>
              <CardContent className="p-0">
                <div className="overflow-x-auto"><table className="data-table">
                  <thead className="table-header">
                    <tr>
                      <th>Employee</th>
                      <th>Review Type</th>
                      <th>Period</th>
                      <th>Rating</th>
                      <th>Reviewer</th>
                      <th>Status</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[
                      { name: 'John Smith', type: 'Quarterly', period: 'Q4 2023', rating: 4, reviewer: 'Manager A', status: 'COMPLETED' },
                      { name: 'Sarah Johnson', type: 'Annual', period: '2023', rating: 5, reviewer: 'Manager B', status: 'COMPLETED' },
                      { name: 'Mike Brown', type: 'Quarterly', period: 'Q4 2023', rating: null, reviewer: 'Manager A', status: 'PENDING' },
                      { name: 'Emily Davis', type: 'Probation', period: 'Dec 2023', rating: 4, reviewer: 'Manager C', status: 'IN_PROGRESS' },
                    ].map((review, index) => (
                      <tr key={index}>
                        <td>
                          <div className="flex items-center gap-3">
                            <div className="w-8 h-8 bg-primary/10 rounded-full flex items-center justify-center">
                              {review.name[0]}
                            </div>
                            <span className="font-medium">{review.name}</span>
                          </div>
                        </td>
                        <td>
                          <Badge variant="outline">{review.type}</Badge>
                        </td>
                        <td className="text-muted-foreground">{review.period}</td>
                        <td>
                          <div className="flex gap-0.5">
                            {review.rating ? getRatingStars(review.rating) : '-'}
                          </div>
                        </td>
                        <td className="text-muted-foreground">{review.reviewer}</td>
                        <td>{getStatusBadge(review.status)}</td>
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
                                View Details
                              </DropdownMenuItem>
                              <DropdownMenuItem>
                                <Edit className="h-4 w-4 mr-2" />
                                Edit Review
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table></div>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="goals" className="mt-6 space-y-6">
            <Card>
              <CardHeader className="border-b">
                <div className="flex items-center justify-between">
                  <div>
                    <CardTitle>Goals & OKRs</CardTitle>
                    <CardDescription>
                      Track objectives and key results
                    </CardDescription>
                  </div>
                  <Dialog open={isAddGoalOpen} onOpenChange={setIsAddGoalOpen}>
                    <DialogTrigger asChild>
                      <Button>
                        <Plus className="h-4 w-4 mr-2" />
                        Add Goal
                      </Button>
                    </DialogTrigger>
                    <DialogContent>
                      <DialogHeader>
                        <DialogTitle>Create New Goal</DialogTitle>
                        <DialogDescription>
                          Set a new goal or objective
                        </DialogDescription>
                      </DialogHeader>
                      <div className="grid gap-4 py-4">
                        <div className="grid gap-2">
                          <Label>Goal Title</Label>
                          <Input placeholder="Enter goal title" />
                        </div>
                        <div className="grid gap-2">
                          <Label>Description</Label>
                          <Input placeholder="Describe the goal" />
                        </div>
                        <div className="grid grid-cols-2 gap-4">
                          <div className="grid gap-2">
                            <Label>Assigned To</Label>
                            <Select>
                              <SelectTrigger>
                                <SelectValue placeholder="Select employee" />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="1">John Smith</SelectItem>
                                <SelectItem value="2">Sarah Johnson</SelectItem>
                              </SelectContent>
                            </Select>
                          </div>
                          <div className="grid gap-2">
                            <Label>Due Date</Label>
                            <Input type="date" />
                          </div>
                        </div>
                        <div className="grid gap-2">
                          <Label>Priority</Label>
                          <Select>
                            <SelectTrigger>
                              <SelectValue placeholder="Select priority" />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="high">High</SelectItem>
                              <SelectItem value="medium">Medium</SelectItem>
                              <SelectItem value="low">Low</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                      </div>
                      <DialogFooter>
                        <Button variant="outline" onClick={() => setIsAddGoalOpen(false)}>
                          Cancel
                        </Button>
                        <Button>Create Goal</Button>
                      </DialogFooter>
                    </DialogContent>
                  </Dialog>
                </div>
              </CardHeader>
              <CardContent className="pt-6">
                <div className="grid gap-4">
                  {[
                    { title: 'Increase team productivity by 20%', employee: 'John Smith', progress: 75, priority: 'High', dueDate: '2024-03-31', status: 'IN_PROGRESS' },
                    { title: 'Complete AWS certification', employee: 'Sarah Johnson', progress: 100, priority: 'Medium', dueDate: '2024-02-15', status: 'COMPLETED' },
                    { title: 'Launch new product feature', employee: 'Mike Brown', progress: 45, priority: 'High', dueDate: '2024-04-30', status: 'IN_PROGRESS' },
                    { title: 'Reduce customer churn by 10%', employee: 'Emily Davis', progress: 0, priority: 'Medium', dueDate: '2024-06-30', status: 'NOT_STARTED' },
                    { title: 'Implement CI/CD pipeline', employee: 'Alex Wilson', progress: 60, priority: 'High', dueDate: '2024-01-15', status: 'OVERDUE' },
                  ].map((goal, index) => (
                    <Card key={index}>
                      <CardContent className="p-4">
                        <div className="flex items-start justify-between mb-3">
                          <div className="flex items-start gap-3">
                            <Target className="h-5 w-5 text-primary mt-0.5" />
                            <div>
                              <h4 className="font-medium">{goal.title}</h4>
                              <p className="text-sm text-muted-foreground flex items-center gap-2 mt-1">
                                <User className="h-3 w-3" />
                                {goal.employee}
                                <span>•</span>
                                <Calendar className="h-3 w-3" />
                                Due {formatDate(goal.dueDate)}
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            <Badge
                              variant={
                                goal.priority === 'High'
                                  ? 'error'
                                  : goal.priority === 'Medium'
                                  ? 'warning'
                                  : 'secondary'
                              }
                            >
                              {goal.priority}
                            </Badge>
                            {getStatusBadge(goal.status)}
                          </div>
                        </div>
                        <div className="space-y-2">
                          <div className="flex items-center justify-between text-sm">
                            <span className="text-muted-foreground">Progress</span>
                            <span className="font-medium">{goal.progress}%</span>
                          </div>
                          <div className="h-2 bg-muted rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full ${
                                goal.progress === 100
                                  ? 'bg-green-500'
                                  : goal.status === 'OVERDUE'
                                  ? 'bg-red-500'
                                  : 'bg-primary'
                              }`}
                              style={{ width: `${goal.progress}%` }}
                            />
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="feedback" className="mt-6 space-y-6">
            <div className="grid gap-6 md:grid-cols-2">
              {/* Pending Feedback Requests */}
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <MessageSquare className="h-5 w-5" />
                    Pending Feedback Requests
                  </CardTitle>
                  <CardDescription>
                    Feedback waiting for your input
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="space-y-4">
                    {[
                      { from: 'John Smith', type: 'Peer Review', deadline: '2024-01-15' },
                      { from: 'Sarah Johnson', type: 'Self Assessment', deadline: '2024-01-20' },
                    ].map((request, index) => (
                      <div
                        key={index}
                        className="flex items-center justify-between p-3 border rounded-lg"
                      >
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 bg-primary/10 rounded-full flex items-center justify-center">
                            {request.from[0]}
                          </div>
                          <div>
                            <p className="font-medium">{request.from}</p>
                            <p className="text-sm text-muted-foreground">{request.type}</p>
                          </div>
                        </div>
                        <div className="text-right">
                          <p className="text-sm text-muted-foreground">
                            Due {formatDate(request.deadline)}
                          </p>
                          <Button size="sm" className="mt-1">
                            Provide Feedback
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>

              {/* Recent Feedback */}
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Award className="h-5 w-5" />
                    Recent Feedback Received
                  </CardTitle>
                  <CardDescription>
                    Latest feedback from peers and managers
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="space-y-4">
                    {[
                      { from: 'Manager A', message: 'Excellent work on the project!', rating: 5, date: '2024-01-10' },
                      { from: 'Peer B', message: 'Great team collaboration skills.', rating: 4, date: '2024-01-08' },
                    ].map((feedback, index) => (
                      <div
                        key={index}
                        className="p-4 border rounded-lg space-y-2"
                      >
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <div className="w-8 h-8 bg-primary/10 rounded-full flex items-center justify-center">
                              {feedback.from[0]}
                            </div>
                            <span className="font-medium">{feedback.from}</span>
                          </div>
                          <div className="flex gap-0.5">
                            {getRatingStars(feedback.rating)}
                          </div>
                        </div>
                        <p className="text-sm text-muted-foreground">{feedback.message}</p>
                        <p className="text-xs text-muted-foreground">{formatDate(feedback.date)}</p>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>

              {/* Top Performers */}
              <Card className="md:col-span-2">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <TrendingUp className="h-5 w-5" />
                    Top Performers This Quarter
                  </CardTitle>
                  <CardDescription>
                    Employees with highest performance ratings
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="grid gap-4 md:grid-cols-3">
                    {[
                      { name: 'Sarah Johnson', role: 'Senior Developer', rating: 4.9, goals: 12 },
                      { name: 'Alex Wilson', role: 'Product Manager', rating: 4.8, goals: 10 },
                      { name: 'Emily Davis', role: 'UX Designer', rating: 4.7, goals: 8 },
                    ].map((performer, index) => (
                      <Card key={index}>
                        <CardContent className="p-4 text-center">
                          <div className="w-16 h-16 bg-gradient-to-br from-primary to-primary/60 rounded-full flex items-center justify-center mx-auto mb-3 text-white text-xl font-bold">
                            {performer.name.split(' ').map((n) => n[0]).join('')}
                          </div>
                          <h4 className="font-semibold">{performer.name}</h4>
                          <p className="text-sm text-muted-foreground mb-2">{performer.role}</p>
                          <div className="flex justify-center gap-0.5 mb-2">
                            {getRatingStars(Math.round(performer.rating))}
                          </div>
                          <p className="text-sm">
                            <span className="font-medium">{performer.rating}</span>
                            <span className="text-muted-foreground"> avg rating</span>
                          </p>
                          <p className="text-xs text-green-600 mt-1">
                            {performer.goals} goals completed
                          </p>
                        </CardContent>
                      </Card>
                    ))}
                  </div>
                </CardContent>
              </Card>
            </div>
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}
