'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Calendar, Plus, Target, Trash2, User } from 'lucide-react';
import { toast } from 'sonner';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { EmployeeSelect } from '@/components/employee-select';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { performanceApi } from '@/lib/api';
import { companyToday, formatDay } from '@/lib/company-time';
import { apiError } from '@/lib/errors';
import { useAuthStore } from '@/store/auth.store';
import { asList, fullName, Person } from './shared';

interface Goal {
  id: string;
  employeeId: string;
  employee?: Person;
  createdById: string;
  title: string;
  description?: string;
  dueDate: string;
  priority: 'LOW' | 'MEDIUM' | 'HIGH';
  status: 'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';
  progress: number;
}

const PRIORITY = { HIGH: { label: 'High', variant: 'error' }, MEDIUM: { label: 'Medium', variant: 'warning' }, LOW: { label: 'Low', variant: 'secondary' } } as const;

function GoalStatus({ goal }: { goal: Goal }) {
  if (goal.status === 'COMPLETED') return <Badge variant="success">Completed</Badge>;
  if (goal.status === 'CANCELLED') return <Badge variant="secondary">Cancelled</Badge>;
  if (goal.dueDate.slice(0, 10) < companyToday()) return <Badge variant="error">Overdue</Badge>;
  return goal.status === 'IN_PROGRESS' ? <Badge variant="info">In progress</Badge> : <Badge variant="secondary">Not started</Badge>;
}

function AddGoal({ isOpen, forOthers, onClose, onDone }: { isOpen: boolean; forOthers: boolean; onClose: () => void; onDone: () => void }) {
  const { user } = useAuthStore();
  const me: Person | null = user?.employee ? { id: user.employee.id, firstName: user.firstName, lastName: user.lastName } : null;
  const blank = { title: '', description: '', dueDate: '', priority: 'MEDIUM' };
  const [form, setForm] = useState(blank);
  const [person, setPerson] = useState<Person | null>(me);
  const create = useMutation({
    mutationFn: () => performanceApi.createGoal({ ...form, employeeId: person?.id }),
    onSuccess: () => { toast.success('Goal created'); setForm(blank); setPerson(me); onDone(); },
    onError: (e) => toast.error(apiError(e, 'The goal could not be created')),
  });
  return (
    <Dialog open={isOpen} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <form onSubmit={(e) => { e.preventDefault(); if (!person) return void toast.error('Choose who the goal is for from the list'); create.mutate(); }}>
          <DialogHeader>
            <DialogTitle>Create New Goal</DialogTitle>
            <DialogDescription>{forOthers ? 'For yourself or for someone you manage' : 'For yourself. Your manager and HR can see it.'}</DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="goal-title">Goal Title</Label>
              <Input id="goal-title" required maxLength={200} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="goal-description">Description</Label>
              <Textarea id="goal-description" maxLength={2000} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            </div>
            {forOthers && (
              <div className="space-y-2">
                <Label htmlFor="goal-person">Assigned To</Label>
                <EmployeeSelect id="goal-person" value={person} onChange={setPerson} />
              </div>
            )}
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="goal-due">Due Date</Label>
                <Input id="goal-due" type="date" required value={form.dueDate} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="goal-priority">Priority</Label>
                <Select value={form.priority} onValueChange={(priority) => setForm({ ...form, priority })}>
                  <SelectTrigger id="goal-priority"><SelectValue /></SelectTrigger>
                  <SelectContent>{Object.entries(PRIORITY).map(([v, p]) => <SelectItem key={v} value={v}>{p.label}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={create.isPending}>{create.isPending ? 'Creating...' : 'Create Goal'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function Goals() {
  const queryClient = useQueryClient();
  const { user, hasPermission } = useAuthStore();
  const myId = user?.employee?.id;
  const forOthers = hasPermission('performance:write');
  const [adding, setAdding] = useState(false);
  const [deleting, setDeleting] = useState<Goal | null>(null);
  const { data, isLoading, isError } = useQuery({
    queryKey: ['performance', 'goals'],
    queryFn: () => performanceApi.listGoals({ limit: 100 }).then((r) => asList(r.data) as Goal[]),
  });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['performance'] });
  const move = useMutation({
    mutationFn: ({ id, progress }: { id: string; progress: number }) => performanceApi.updateGoal(id, { progress }),
    onSuccess: refresh,
    onError: (e) => toast.error(apiError(e, 'The progress could not be saved')),
  });
  const remove = useMutation({
    mutationFn: (id: string) => performanceApi.deleteGoal(id),
    onSuccess: () => { toast.success('Goal deleted'); setDeleting(null); refresh(); },
    onError: (e) => toast.error(apiError(e, 'The goal could not be deleted')),
  });
  const goals = data || [];
  const manages = (g: Goal) => hasPermission('performance:manage') || (forOthers && g.employeeId !== myId);

  return (
    <Card>
      <CardHeader className="border-b">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle>Goals & OKRs</CardTitle>
            <CardDescription>What each person is working towards, soonest due first</CardDescription>
          </div>
          {(myId || forOthers) && <Button onClick={() => setAdding(true)}><Plus className="mr-2 h-4 w-4" />Add Goal</Button>}
        </div>
      </CardHeader>
      <CardContent className="space-y-4 pt-6">
        {isLoading || goals.length === 0 ? (
          <p className="py-6 text-center text-muted-foreground">{isLoading ? 'Loading...' : isError ? 'The goals could not be loaded.' : 'No goals yet.'}</p>
        ) : goals.map((g) => (
          <div key={g.id} className="rounded-lg border p-4">
            <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
              <div className="flex items-start gap-3">
                <Target className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
                <div>
                  <h4 className="font-medium">{g.title}</h4>
                  {g.description && <p className="text-sm text-muted-foreground">{g.description}</p>}
                  <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                    <User className="h-3 w-3" />{g.employeeId === myId ? 'You' : fullName(g.employee)}
                    <Calendar className="h-3 w-3" />Due {formatDay(g.dueDate)}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Badge variant={PRIORITY[g.priority].variant}>{PRIORITY[g.priority].label}</Badge>
                <GoalStatus goal={g} />
                {(g.createdById === user?.id || manages(g)) && (
                  <Button variant="ghost" size="icon-sm" aria-label={`Delete goal ${g.title}`} onClick={() => setDeleting(g)}><Trash2 className="h-4 w-4" /></Button>
                )}
              </div>
            </div>
            <div className="flex items-center gap-3">
              <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
                <div className={`h-full rounded-full ${g.progress >= 100 ? 'bg-green-500' : 'bg-primary'}`} style={{ width: `${g.progress}%` }} />
              </div>
              {g.status !== 'CANCELLED' && (g.employeeId === myId || manages(g)) ? (
                <select
                  aria-label={`Progress of ${g.title}`}
                  className="rounded-md border bg-background px-2 py-1 text-sm"
                  value={g.progress}
                  disabled={move.isPending}
                  onChange={(e) => move.mutate({ id: g.id, progress: Number(e.target.value) })}
                >
                  {[...new Set([0, 10, 25, 50, 75, 90, 100, g.progress])].sort((a, b) => a - b).map((n) => <option key={n} value={n}>{n}%</option>)}
                </select>
              ) : <span className="text-sm font-medium">{g.progress}%</span>}
            </div>
          </div>
        ))}
      </CardContent>
      <AddGoal isOpen={adding} forOthers={forOthers} onClose={() => setAdding(false)} onDone={() => { setAdding(false); refresh(); }} />
      <ConfirmDialog
        open={!!deleting}
        title="Delete this goal?"
        description={deleting ? `"${deleting.title}" and its progress will be gone for good.` : ''}
        pending={remove.isPending}
        onConfirm={() => deleting && remove.mutate(deleting.id)}
        onClose={() => setDeleting(null)}
      />
    </Card>
  );
}
