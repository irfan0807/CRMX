'use client';

import Link from 'next/link';
import { Header } from '@/components/layout/header';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { SUPPORT_EMAIL } from '@/lib/site';
import { useAuthStore } from '@/store/auth.store';

interface Topic { question: string; answer: string; href: string; link: string; permission?: string }

const TOPICS: Topic[] = [
  { question: 'How do I ask for leave?', answer: 'Press Apply Leave, choose the kind of leave and the dates, and submit. You can follow it under My History.', href: '/leaves', link: 'Open Leaves' },
  { question: 'How do I record my working day?', answer: 'Press Clock In when you start and Clock Out when you finish. My attendance shows past days.', href: '/attendance', link: 'Open Attendance' },
  { question: 'Where are my payslips?', answer: 'A payslip appears once it has been paid. You can download it as a PDF.', href: '/payroll', link: 'Open Payroll' },
  { question: 'How do I change my password or phone number?', answer: 'Both are in your profile. Changing your password signs you out on other devices.', href: '/profile', link: 'Open your profile' },
  { question: 'How do I approve leave?', answer: 'Pending requests have a tick and a cross. Rejecting asks for a reason, which the employee sees.', href: '/leaves', link: 'Open Leaves', permission: 'leaves:approve' },
  { question: 'How do I add many employees at once?', answer: 'Download a template, fill it in and upload it. You see the matches before anything is saved.', href: '/import', link: 'Open Import Data', permission: 'import:read' },
  { question: 'How do I run payroll?', answer: 'Choose the month and press Run payroll. It makes draft payslips, which are then approved and marked as paid.', href: '/payroll', link: 'Open Payroll', permission: 'payroll:manage' },
];

export default function HelpPage() {
  const { hasPermission } = useAuthStore();
  return (
    <div className="flex flex-col">
      <Header title="Help & Support" subtitle="Answers to common questions" />
      <div className="grid gap-4 p-4 md:grid-cols-2 md:p-6">
        {TOPICS.filter((t) => !t.permission || hasPermission(t.permission)).map((t) => (
          <Card key={t.question}>
            <CardHeader><CardTitle className="text-base">{t.question}</CardTitle></CardHeader>
            <CardContent className="space-y-2 text-sm">
              <p className="text-muted-foreground">{t.answer}</p>
              <Link href={t.href} className="text-primary hover:underline">{t.link}</Link>
            </CardContent>
          </Card>
        ))}
        <Card>
          <CardHeader><CardTitle className="text-base">Still stuck?</CardTitle></CardHeader>
          <CardContent className="text-sm text-muted-foreground">
            {SUPPORT_EMAIL ? (
              <p>Write to <a href={`mailto:${SUPPORT_EMAIL}`} className="text-primary hover:underline">{SUPPORT_EMAIL}</a>.</p>
            ) : (
              <p>Ask your HR team or your company&apos;s CRMX administrator. They can reset passwords and change what you can see.</p>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
