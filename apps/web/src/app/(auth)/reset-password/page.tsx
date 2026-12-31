'use client';

import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { toast } from 'sonner';
import { Loader2 } from 'lucide-react';
import { authApi } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';

const PASSWORD_RULE = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/;

function ResetForm() {
  const router = useRouter();
  const token = useSearchParams().get('token') || '';
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  if (!token) {
    return (
      <CardContent className="space-y-4 text-center">
        <p className="text-sm">This reset link is incomplete. Open the link from your email again, or ask for a new one.</p>
        <Button asChild className="w-full"><Link href="/forgot-password">Ask for a new link</Link></Button>
      </CardContent>
    );
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!PASSWORD_RULE.test(password)) return setError('Use at least 8 characters with upper and lower case letters, a number and a symbol');
    if (password !== confirm) return setError('The two passwords do not match');
    setSaving(true);
    try {
      await authApi.resetPassword(token, password);
      toast.success('Password changed. Sign in with your new password.');
      router.push('/login');
    } catch (err: any) {
      setError(
        err?.response?.status === 400
          ? 'This link has expired or was already used. Ask for a new one.'
          : 'The password could not be changed. Try again in a moment.',
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit}>
      <CardContent className="space-y-4">
        {error && <div className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">{error}</div>}
        <div className="space-y-2">
          <Label htmlFor="password">New password</Label>
          <Input id="password" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          <p className="text-xs text-muted-foreground">At least 8 characters, with upper and lower case letters, a number and a symbol.</p>
        </div>
        <div className="space-y-2">
          <Label htmlFor="confirm">Type it again</Label>
          <Input id="confirm" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        </div>
      </CardContent>
      <CardFooter className="flex flex-col gap-4">
        <Button type="submit" className="w-full" disabled={saving}>
          {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          Set new password
        </Button>
        <Link href="/forgot-password" className="text-sm text-primary hover:underline">Ask for a new link</Link>
      </CardFooter>
    </form>
  );
}

export default function ResetPasswordPage() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-muted/30 p-4">
      <Card className="w-full max-w-md">
        <CardHeader className="text-center">
          <CardTitle className="text-2xl">Set a new password</CardTitle>
          <CardDescription>Your other devices will be signed out.</CardDescription>
        </CardHeader>
        <Suspense fallback={<CardContent><Loader2 className="mx-auto h-5 w-5 animate-spin" /></CardContent>}>
          <ResetForm />
        </Suspense>
      </Card>
    </div>
  );
}
