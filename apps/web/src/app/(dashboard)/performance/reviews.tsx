'use client';

import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { toast } from 'sonner';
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
import { formatDay } from '@/lib/company-time';
import { apiError } from '@/lib/errors';
import { useAuthStore } from '@/store/auth.store';
import { fullName, Person, RatingInput, Stars } from './shared';

interface Review {
  id: string;
  employeeId: string;
  reviewerId: string;
  employee?: Person;
  reviewer?: Person;
  reviewType: string;
  reviewPeriod: string;
  dueDate: string;
  status: string;
  overallRating?: number;
  achievements?: string;
  areasOfImprovement?: string;
  managerComments?: string;
  recommendations?: string;
  employeeComments?: string;
}

const TYPES: Record<string, string> = {
  ANNUAL: 'Annual', SEMI_ANNUAL: 'Half-yearly', QUARTERLY: 'Quarterly', PROBATION: 'Probation', PROJECT: 'Project', SPECIAL: 'Special',
};
const STATUS: Record<string, { label: string; variant: 'success' | 'info' | 'warning' | 'secondary' }> = {
  PENDING: { label: 'Not started', variant: 'warning' },
  IN_PROGRESS: { label: 'In progress', variant: 'info' },
  SUBMITTED: { label: 'Waiting for the employee', variant: 'info' },
  ACKNOWLEDGED: { label: 'Read by the employee', variant: 'info' },
  COMPLETED: { label: 'Completed', variant: 'success' },
  CANCELLED: { label: 'Cancelled', variant: 'secondary' },
};
const PER_PAGE = 20;
const open = (r: Review) => r.status === 'PENDING' || r.status === 'IN_PROGRESS';

function StartReview({ isOpen, onClose, onDone }: { isOpen: boolean; onClose: () => void; onDone: () => void }) {
  const [employee, setEmployee] = useState<Person | null>(null);
  const [reviewer, setReviewer] = useState<Person | null>(null);
  const [form, setForm] = useState({ reviewType: 'ANNUAL', reviewPeriod: String(new Date().getFullYear()), dueDate: '' });
  const create = useMutation({
    mutationFn: () => performanceApi.createReview({ ...form, employeeId: employee!.id, reviewerId: reviewer!.id }),
    onSuccess: () => { toast.success('Review started. The reviewer has been told.'); setEmployee(null); setReviewer(null); onDone(); },
    onError: (e) => toast.error(apiError(e, 'The review could not be started')),
  });
  return (
    <Dialog open={isOpen} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <form onSubmit={(e) => { e.preventDefault(); if (!employee || !reviewer) return void toast.error('Choose the employee and the reviewer from the list'); create.mutate(); }}>
          <DialogHeader>
            <DialogTitle>Start Performance Review</DialogTitle>
            <DialogDescription>The reviewer writes it, then the employee reads and answers it.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="review-employee">Employee</Label>
                <EmployeeSelect id="review-employee" value={employee} onChange={setEmployee} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="review-reviewer">Reviewer</Label>
                <EmployeeSelect id="review-reviewer" value={reviewer} onChange={setReviewer} exclude={employee ? [employee.id] : []} />
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="review-type">Review Type</Label>
                <Select value={form.reviewType} onValueChange={(reviewType) => setForm({ ...form, reviewType })}>
                  <SelectTrigger id="review-type"><SelectValue /></SelectTrigger>
                  <SelectContent>{Object.entries(TYPES).map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="review-period">Period it covers</Label>
                <Input id="review-period" required maxLength={40} placeholder="2026 or Q4 2026" value={form.reviewPeriod} onChange={(e) => setForm({ ...form, reviewPeriod: e.target.value })} />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="review-due">Due date</Label>
              <Input id="review-due" type="date" required value={form.dueDate} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={create.isPending}>{create.isPending ? 'Starting...' : 'Start Review'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

const TEXTS = [
  { key: 'achievements', label: 'What went well' },
  { key: 'areasOfImprovement', label: 'What to work on' },
  { key: 'managerComments', label: 'Comments' },
] as const;

/** One review: read it, write it, submit it, answer it or close it, depending on who is looking. */
function ReviewDialog({ id, onClose, onChanged }: { id: string | null; onClose: () => void; onChanged: () => void }) {
  const { user, hasPermission } = useAuthStore();
  const manages = hasPermission('performance:manage');
  const { data: review, isError } = useQuery({
    queryKey: ['performance', 'review', id],
    queryFn: () => performanceApi.getReviewById(id!).then((r) => r.data as Review),
    enabled: !!id,
  });
  const [form, setForm] = useState({ achievements: '', areasOfImprovement: '', managerComments: '', overallRating: 0 });
  const [answer, setAnswer] = useState('');
  useEffect(() => {
    if (review) {
      setForm({
        achievements: review.achievements || '', areasOfImprovement: review.areasOfImprovement || '',
        managerComments: review.managerComments || '', overallRating: review.overallRating || 0,
      });
      setAnswer('');
    }
  }, [review]);

  const step = useMutation({
    mutationFn: ({ run }: { run: () => Promise<unknown>; done: string }) => run(),
    onSuccess: (_, { done }) => { toast.success(done); onChanged(); onClose(); },
    onError: (e) => toast.error(apiError(e, 'That could not be saved')),
  });

  const myId = user?.employee?.id;
  const writing = !!review && open(review) && (review.reviewerId === myId || manages);
  const answering = !!review && review.status === 'SUBMITTED' && review.employeeId === myId;
  const body = { ...form, overallRating: form.overallRating || undefined };

  return (
    <Dialog open={!!id} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{review ? `${TYPES[review.reviewType] || review.reviewType} review, ${review.reviewPeriod}` : 'Performance review'}</DialogTitle>
          <DialogDescription>
            {review ? `${fullName(review.employee)}, reviewed by ${fullName(review.reviewer)}. Due ${formatDay(review.dueDate)}.` : isError ? 'This review could not be loaded.' : 'Loading...'}
          </DialogDescription>
        </DialogHeader>
        {review && (
          <div className="space-y-4">
            <Badge variant={STATUS[review.status]?.variant || 'secondary'}>{STATUS[review.status]?.label || review.status}</Badge>
            {writing ? (
              <>
                <RatingInput id="review-rating" value={form.overallRating} onChange={(overallRating) => setForm({ ...form, overallRating })} />
                {TEXTS.map((t) => (
                  <div key={t.key} className="space-y-2">
                    <Label htmlFor={`review-${t.key}`}>{t.label}</Label>
                    <Textarea id={`review-${t.key}`} value={form[t.key]} onChange={(e) => setForm({ ...form, [t.key]: e.target.value })} />
                  </div>
                ))}
              </>
            ) : (
              <dl className="space-y-3 text-sm">
                <div><dt className="text-muted-foreground">Rating</dt><dd className="mt-1">{review.overallRating ? <Stars rating={review.overallRating} /> : 'Not rated yet'}</dd></div>
                {TEXTS.map((t) => <div key={t.key}><dt className="text-muted-foreground">{t.label}</dt><dd className="whitespace-pre-wrap">{review[t.key] || '-'}</dd></div>)}
                {review.employeeComments && <div><dt className="text-muted-foreground">The employee&apos;s answer</dt><dd className="whitespace-pre-wrap">{review.employeeComments}</dd></div>}
              </dl>
            )}
            {answering && (
              <div className="space-y-2">
                <Label htmlFor="review-answer">Your answer (optional)</Label>
                <Textarea id="review-answer" value={answer} onChange={(e) => setAnswer(e.target.value)} />
              </div>
            )}
          </div>
        )}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>Close</Button>
          {writing && (
            <>
              <Button type="button" variant="outline" disabled={step.isPending} onClick={() => step.mutate({ run: () => performanceApi.updateReview(review.id, { ...body, status: 'IN_PROGRESS' }), done: 'Draft saved' })}>Save draft</Button>
              <Button type="button" disabled={step.isPending} onClick={() => {
                if (!form.overallRating) return void toast.error('Choose a rating before you submit');
                step.mutate({ run: () => performanceApi.submitReview(review.id, body), done: 'Review submitted. The employee can read it now.' });
              }}>Submit review</Button>
            </>
          )}
          {answering && <Button type="button" disabled={step.isPending} onClick={() => step.mutate({ run: () => performanceApi.acknowledgeReview(review.id, { employeeComments: answer || undefined }), done: 'Marked as read' })}>I have read this</Button>}
          {review?.status === 'ACKNOWLEDGED' && manages && <Button type="button" disabled={step.isPending} onClick={() => step.mutate({ run: () => performanceApi.finalizeReview(review.id), done: 'Review completed' })}>Complete review</Button>}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function Reviews() {
  const queryClient = useQueryClient();
  const { user, hasPermission } = useAuthStore();
  const canList = hasPermission('performance:read');
  const manages = hasPermission('performance:manage');
  const myId = user?.employee?.id;
  const [page, setPage] = useState(1);
  const [starting, setStarting] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);

  const { data, isLoading, isError } = useQuery({
    queryKey: ['performance', 'reviews', canList, page],
    queryFn: () => (canList ? performanceApi.getReviews : performanceApi.getMyReviews)({ page, limit: PER_PAGE }).then((r) => r.data),
    enabled: canList || !!myId,
  });
  // Someone without the list may still have been asked to review a colleague.
  const { data: toWrite } = useQuery({
    queryKey: ['performance', 'to-write'],
    queryFn: () => performanceApi.getPendingReviews().then((r) => r.data as Review[]),
    enabled: !canList && !!myId,
  });
  const reviews: Review[] = [...(toWrite || []), ...(data?.data || [])];
  const totalPages = data?.meta?.totalPages || 1;
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['performance'] });
  const action = (r: Review) => (open(r) && (r.reviewerId === myId || manages) ? 'Write review' : r.status === 'SUBMITTED' && r.employeeId === myId ? 'Read and answer' : 'View');

  return (
    <Card>
      <CardHeader className="border-b">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle>Performance Reviews</CardTitle>
            <CardDescription>{manages ? 'Everyone in the company' : canList ? 'Yours, your team\'s and the ones you write' : 'Yours, and any you were asked to write'}</CardDescription>
          </div>
          {manages && <Button onClick={() => setStarting(true)}><Plus className="mr-2 h-4 w-4" />Start Review</Button>}
        </div>
      </CardHeader>
      <CardContent className="p-0">
        <div className="overflow-x-auto">
          <table className="data-table">
            <thead className="table-header"><tr><th>Employee</th><th>Review Type</th><th>Period</th><th>Rating</th><th>Reviewer</th><th>Status</th><th>Actions</th></tr></thead>
            <tbody>
              {isLoading || reviews.length === 0 ? (
                <tr><td colSpan={7} className="py-8 text-center text-muted-foreground">{isLoading ? 'Loading...' : isError ? 'The reviews could not be loaded.' : 'No reviews yet.'}</td></tr>
              ) : reviews.map((r) => (
                <tr key={r.id}>
                  <td className="font-medium">{r.employee ? fullName(r.employee) : r.employeeId === myId ? `${user?.firstName} ${user?.lastName}` : 'Former employee'}</td>
                  <td><Badge variant="outline">{TYPES[r.reviewType] || r.reviewType}</Badge></td>
                  <td className="text-muted-foreground">{r.reviewPeriod}</td>
                  <td>{r.overallRating ? <Stars rating={r.overallRating} /> : '-'}</td>
                  <td className="text-muted-foreground">{r.reviewer ? fullName(r.reviewer) : r.reviewerId === myId ? 'You' : '-'}</td>
                  <td><Badge variant={STATUS[r.status]?.variant || 'secondary'}>{STATUS[r.status]?.label || r.status}</Badge></td>
                  <td><Button variant="outline" size="sm" onClick={() => setOpenId(r.id)}>{action(r)}</Button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {totalPages > 1 && (
          <div className="flex items-center justify-between border-t px-4 py-3 text-sm text-muted-foreground">
            <span>Page {page} of {totalPages}</span>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}><ChevronLeft className="h-4 w-4" />Previous</Button>
              <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => setPage(page + 1)}>Next<ChevronRight className="h-4 w-4" /></Button>
            </div>
          </div>
        )}
      </CardContent>
      <StartReview isOpen={starting} onClose={() => setStarting(false)} onDone={() => { setStarting(false); refresh(); }} />
      <ReviewDialog id={openId} onClose={() => setOpenId(null)} onChanged={refresh} />
    </Card>
  );
}
