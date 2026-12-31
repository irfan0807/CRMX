'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Award, MessageSquare, Plus } from 'lucide-react';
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
import { formatDate } from '@/lib/utils';
import { useAuthStore } from '@/store/auth.store';
import { fullName, Person, RatingInput, Stars } from './shared';

interface FeedbackRequest {
  id: string;
  type: string;
  employee?: Person;
  responder?: Person;
  dueDate: string;
  question?: string;
  status: 'PENDING' | 'SUBMITTED' | 'CANCELLED';
  rating?: number;
  strengths?: string;
  improvements?: string;
}
interface Received {
  id: string;
  type: string;
  rating: number;
  strengths: string;
  improvements?: string;
  submittedAt: string;
  from: { firstName: string; lastName: string } | null;
}

const TYPES: Record<string, string> = { PEER: 'From a colleague', MANAGER: 'From their manager', UPWARD: 'From someone they manage', SELF: 'Self assessment' };

function AskDialog({ isOpen, onClose, onDone }: { isOpen: boolean; onClose: () => void; onDone: () => void }) {
  const [about, setAbout] = useState<Person | null>(null);
  const [responder, setResponder] = useState<Person | null>(null);
  const [form, setForm] = useState({ type: 'PEER', dueDate: '', question: '' });
  const self = form.type === 'SELF';
  const ask = useMutation({
    mutationFn: () => performanceApi.requestFeedback({ ...form, employeeId: about!.id, responderId: self ? about!.id : responder!.id }),
    onSuccess: () => { toast.success('Feedback requested'); setAbout(null); setResponder(null); setForm({ ...form, question: '' }); onDone(); },
    onError: (e) => toast.error(apiError(e, 'The request could not be sent')),
  });
  return (
    <Dialog open={isOpen} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <form onSubmit={(e) => { e.preventDefault(); if (!about || (!self && !responder)) return void toast.error('Choose the people from the list'); ask.mutate(); }}>
          <DialogHeader>
            <DialogTitle>Ask for feedback</DialogTitle>
            <DialogDescription>The employee sees the answer. They do not see which colleague or team member wrote it; you and HR do.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="feedback-type">Kind of feedback</Label>
              <Select value={form.type} onValueChange={(type) => setForm({ ...form, type })}>
                <SelectTrigger id="feedback-type"><SelectValue /></SelectTrigger>
                <SelectContent>{Object.entries(TYPES).map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="feedback-about">About</Label>
              <EmployeeSelect id="feedback-about" value={about} onChange={setAbout} />
            </div>
            {!self && (
              <div className="space-y-2">
                <Label htmlFor="feedback-responder">Who to ask</Label>
                <EmployeeSelect id="feedback-responder" value={responder} onChange={setResponder} exclude={about ? [about.id] : []} />
              </div>
            )}
            <div className="space-y-2">
              <Label htmlFor="feedback-due">Due date</Label>
              <Input id="feedback-due" type="date" required value={form.dueDate} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="feedback-question">Question (optional)</Label>
              <Textarea id="feedback-question" maxLength={1000} value={form.question} onChange={(e) => setForm({ ...form, question: e.target.value })} />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={ask.isPending}>{ask.isPending ? 'Asking...' : 'Ask for feedback'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function AnswerDialog({ request, onClose, onDone }: { request: FeedbackRequest | null; onClose: () => void; onDone: () => void }) {
  const blank = { rating: 0, strengths: '', improvements: '' };
  const [form, setForm] = useState(blank);
  const send = useMutation({
    mutationFn: () => performanceApi.submitFeedback(request!.id, form),
    onSuccess: () => { toast.success('Thank you, your feedback is saved'); setForm(blank); onDone(); },
    onError: (e) => toast.error(apiError(e, 'Your feedback could not be saved')),
  });
  return (
    <Dialog open={!!request} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <form onSubmit={(e) => { e.preventDefault(); if (!form.rating) return void toast.error('Choose a rating'); send.mutate(); }}>
          <DialogHeader>
            <DialogTitle>{request?.type === 'SELF' ? 'Your self assessment' : `Feedback about ${fullName(request?.employee)}`}</DialogTitle>
            <DialogDescription>
              {request?.question || (request?.type === 'MANAGER' ? 'They will see your name.' : request?.type === 'SELF' ? 'Your manager and HR can read it.' : 'They will not see your name. Their manager and HR can.')}
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-4">
            <RatingInput id="feedback-rating" value={form.rating} onChange={(rating) => setForm({ ...form, rating })} />
            <div className="space-y-2">
              <Label htmlFor="feedback-strengths">What works well</Label>
              <Textarea id="feedback-strengths" required maxLength={4000} value={form.strengths} onChange={(e) => setForm({ ...form, strengths: e.target.value })} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="feedback-improvements">What could be better (optional)</Label>
              <Textarea id="feedback-improvements" maxLength={4000} value={form.improvements} onChange={(e) => setForm({ ...form, improvements: e.target.value })} />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={send.isPending}>{send.isPending ? 'Sending...' : 'Send feedback'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function Feedback() {
  const queryClient = useQueryClient();
  const { hasPermission } = useAuthStore();
  const canAsk = hasPermission('performance:write');
  const [asking, setAsking] = useState(false);
  const [answering, setAnswering] = useState<FeedbackRequest | null>(null);
  const [reading, setReading] = useState<FeedbackRequest | null>(null);
  const toAnswer = useQuery({ queryKey: ['performance', 'feedback', 'to-answer'], queryFn: () => performanceApi.getFeedbackToAnswer().then((r) => r.data as FeedbackRequest[]) });
  const received = useQuery({ queryKey: ['performance', 'feedback', 'received'], queryFn: () => performanceApi.getFeedbackReceived().then((r) => r.data as Received[]) });
  const requests = useQuery({ queryKey: ['performance', 'feedback', 'all'], queryFn: () => performanceApi.getFeedbackRequests().then((r) => r.data as FeedbackRequest[]), enabled: canAsk });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['performance', 'feedback'] });
  const withdraw = useMutation({
    mutationFn: (id: string) => performanceApi.cancelFeedback(id),
    onSuccess: () => { toast.success('Request withdrawn'); refresh(); },
    onError: (e) => toast.error(apiError(e, 'The request could not be withdrawn')),
  });
  const note = (q: { isLoading: boolean; isError: boolean }, empty: string) => (
    <p className="py-4 text-center text-sm text-muted-foreground">{q.isLoading ? 'Loading...' : q.isError ? 'This could not be loaded.' : empty}</p>
  );

  return (
    <div className="grid gap-6 md:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><MessageSquare className="h-5 w-5" />Waiting for your answer</CardTitle>
          <CardDescription>Feedback you have been asked to give</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {(toAnswer.data || []).length === 0 ? note(toAnswer, 'Nobody has asked you for feedback.') : toAnswer.data!.map((r) => (
            <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3">
              <div>
                <p className="font-medium">{r.type === 'SELF' ? 'Yourself' : fullName(r.employee)}</p>
                <p className="text-sm text-muted-foreground">Due {formatDay(r.dueDate)}</p>
              </div>
              <Button size="sm" onClick={() => setAnswering(r)}>Provide Feedback</Button>
            </div>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Award className="h-5 w-5" />Feedback about you</CardTitle>
          <CardDescription>Newest first</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {(received.data || []).length === 0 ? note(received, 'No feedback yet.') : received.data!.map((f) => (
            <div key={f.id} className="space-y-2 rounded-lg border p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium">{f.type === 'SELF' ? 'Your own assessment' : f.from ? `${f.from.firstName} ${f.from.lastName}` : 'A colleague'}</span>
                <Stars rating={f.rating} />
              </div>
              <p className="whitespace-pre-wrap text-sm">{f.strengths}</p>
              {f.improvements && <p className="whitespace-pre-wrap text-sm text-muted-foreground">Could be better: {f.improvements}</p>}
              <p className="text-xs text-muted-foreground">{formatDate(f.submittedAt)}</p>
            </div>
          ))}
        </CardContent>
      </Card>

      {canAsk && (
        <Card className="md:col-span-2">
          <CardHeader className="border-b">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle>Feedback requests</CardTitle>
                <CardDescription>What has been asked about the people you look after</CardDescription>
              </div>
              <Button onClick={() => setAsking(true)}><Plus className="mr-2 h-4 w-4" />Ask for feedback</Button>
            </div>
          </CardHeader>
          <CardContent className="p-0">
            {(requests.data || []).length === 0 ? note(requests, 'No feedback has been requested yet.') : (
              <div className="overflow-x-auto">
                <table className="data-table">
                  <thead className="table-header"><tr><th>About</th><th>Kind</th><th>Asked</th><th>Due</th><th>Status</th><th /></tr></thead>
                  <tbody>
                    {requests.data!.map((r) => (
                      <tr key={r.id}>
                        <td className="font-medium">{fullName(r.employee)}</td>
                        <td>{TYPES[r.type] || r.type}</td>
                        <td>{fullName(r.responder)}</td>
                        <td>{formatDay(r.dueDate)}</td>
                        <td>{r.status === 'SUBMITTED' ? <Badge variant="success">Answered</Badge> : r.status === 'PENDING' ? <Badge variant="warning">Waiting</Badge> : <Badge variant="secondary">Withdrawn</Badge>}</td>
                        <td className="text-right">
                          {r.status === 'SUBMITTED' && <Button variant="outline" size="sm" onClick={() => setReading(r)}>Read</Button>}
                          {r.status === 'PENDING' && <Button variant="ghost" size="sm" disabled={withdraw.isPending} onClick={() => withdraw.mutate(r.id)}>Withdraw</Button>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      <AskDialog isOpen={asking} onClose={() => setAsking(false)} onDone={() => { setAsking(false); refresh(); }} />
      <AnswerDialog request={answering} onClose={() => setAnswering(null)} onDone={() => { setAnswering(null); refresh(); }} />
      <Dialog open={!!reading} onOpenChange={(o) => !o && setReading(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Feedback about {fullName(reading?.employee)}</DialogTitle>
            <DialogDescription>{reading && `${TYPES[reading.type]}: ${fullName(reading.responder)}`}</DialogDescription>
          </DialogHeader>
          {reading && (
            <div className="space-y-3 text-sm">
              <Stars rating={reading.rating || 0} />
              <p className="whitespace-pre-wrap">{reading.strengths}</p>
              {reading.improvements && <p className="whitespace-pre-wrap text-muted-foreground">Could be better: {reading.improvements}</p>}
            </div>
          )}
          <DialogFooter><Button onClick={() => setReading(null)}>Close</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
