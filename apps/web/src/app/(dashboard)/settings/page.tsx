'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, Globe, Shield, IndianRupee, Save, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Header } from '@/components/layout/header';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { payrollApi, tenantsApi } from '@/lib/api';
import { useAuthStore } from '@/store/auth.store';
import { apiError } from '@/lib/errors';

const TIME_ZONES = ['Asia/Kolkata', 'Asia/Dubai', 'Asia/Singapore', 'Europe/London', 'America/New_York', 'UTC'];
const INDIAN_STATES = [
  'Andhra Pradesh', 'Assam', 'Bihar', 'Chhattisgarh', 'Delhi', 'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh',
  'Jharkhand', 'Karnataka', 'Kerala', 'Madhya Pradesh', 'Maharashtra', 'Odisha', 'Punjab', 'Rajasthan',
  'Tamil Nadu', 'Telangana', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal',
];

type Company = {
  name: string;
  legalName: string;
  registrationNumber: string;
  gstin: string;
  pan: string;
  industry: string;
  website: string;
  phone: string;
  email: string;
  address: { line1: string; line2: string; city: string; state: string; country: string; postalCode: string };
};
type Regional = { timezone: string; dateFormat: string; timeFormat: string; fiscalYearStart: string };
type Payroll = {
  payFrequency: string;
  payDay: number;
  workingDaysPerWeek: number;
  workingHoursPerDay: number;
  overtimeEnabled: boolean;
  overtimeMultiplier: number;
  country: string;
  statutory: Record<string, any>;
};

const emptyCompany: Company = {
  name: '', legalName: '', registrationNumber: '', gstin: '', pan: '', industry: '', website: '', phone: '', email: '',
  address: { line1: '', line2: '', city: '', state: '', country: 'India', postalCode: '' },
};

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-2">
      <Label>{label}</Label>
      {children}
    </div>
  );
}

function Toggle({ label, hint, checked, onChange, disabled }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <label className="flex items-start justify-between gap-4 py-2 cursor-pointer">
      <span>
        <span className="block text-sm font-medium">{label}</span>
        {hint && <span className="block text-xs text-muted-foreground">{hint}</span>}
      </span>
      <input
        type="checkbox"
        className="mt-1 h-4 w-4 accent-primary"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
    </label>
  );
}

export default function SettingsPage() {
  const queryClient = useQueryClient();
  const { hasPermission } = useAuthStore();
  const canEditCompany = hasPermission('settings:update');
  const canReadPayroll = hasPermission('payroll:read');
  const canEditPayroll = hasPermission('payroll:manage');

  const { data: tenantData, isLoading } = useQuery({ queryKey: ['tenant-current'], queryFn: () => tenantsApi.getCurrent() });
  const { data: payrollData } = useQuery({ queryKey: ['payroll-config'], queryFn: () => payrollApi.getConfig(), enabled: canReadPayroll });

  const [company, setCompany] = useState<Company>(emptyCompany);
  const [regional, setRegional] = useState<Regional>({ timezone: 'Asia/Kolkata', dateFormat: 'DD-MM-YYYY', timeFormat: '12h', fiscalYearStart: '04' });
  const [payroll, setPayroll] = useState<Payroll | null>(null);

  useEffect(() => {
    const t = tenantData?.data;
    if (!t) return;
    const s = t.settings || {};
    setCompany({
      name: t.name || '',
      legalName: s.legalName || '',
      registrationNumber: s.registrationNumber || '',
      gstin: s.gstin || '',
      pan: s.pan || '',
      industry: s.industry || '',
      website: s.website || '',
      phone: s.phone || '',
      email: s.email || '',
      address: { ...emptyCompany.address, ...(s.address || {}) },
    });
    setRegional({
      timezone: s.timezone || 'Asia/Kolkata',
      dateFormat: s.dateFormat || 'DD-MM-YYYY',
      timeFormat: s.timeFormat || '12h',
      fiscalYearStart: s.fiscalYearStart || '04',
    });
  }, [tenantData]);

  useEffect(() => {
    const c = payrollData?.data;
    if (!c) return;
    setPayroll({
      payFrequency: c.payFrequency || 'MONTHLY',
      payDay: c.payDay || 25,
      workingDaysPerWeek: c.workingDaysPerWeek || 5,
      workingHoursPerDay: c.workingHoursPerDay || 8,
      overtimeEnabled: !!c.overtimeEnabled,
      overtimeMultiplier: c.overtimeMultiplier || 1.5,
      country: c.country || 'IN',
      statutory: c.statutory || {},
    });
  }, [payrollData]);

  const saveCompany = useMutation({
    mutationFn: () => tenantsApi.updateCurrentSettings({ ...company, ...regional }),
    onSuccess: () => {
      toast.success('Company settings saved');
      queryClient.invalidateQueries({ queryKey: ['tenant-current'] });
    },
    onError: (err) => toast.error(apiError(err, 'Settings could not be saved')),
  });

  const savePayroll = useMutation({
    mutationFn: () => payrollApi.updateConfig({ ...payroll!, currency: 'INR' }),
    onSuccess: () => {
      toast.success('Payroll settings saved');
      queryClient.invalidateQueries({ queryKey: ['payroll-config'] });
    },
    onError: (err) => toast.error(apiError(err, 'Payroll settings could not be saved')),
  });

  const setAddr = (k: keyof Company['address'], v: string) => setCompany((c) => ({ ...c, address: { ...c.address, [k]: v } }));
  const setStat = (k: string, v: unknown) => setPayroll((p) => (p ? { ...p, statutory: { ...p.statutory, [k]: v } } : p));
  const statutoryOn = payroll?.statutory?.enabled !== false;

  const SaveBar = ({ onSave, pending, disabled }: { onSave: () => void; pending: boolean; disabled?: boolean }) => (
    <div className="flex justify-end">
      <Button onClick={onSave} disabled={pending || disabled}>
        {pending ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Save className="h-4 w-4 mr-2" />}
        Save changes
      </Button>
    </div>
  );

  if (!canEditCompany && !canReadPayroll) {
    return (
      <div className="flex flex-col">
        <Header title="Settings" />
        <p className="p-6 text-muted-foreground">
          Company settings are for administrators. Your own details and password are in{' '}
          <Link href="/profile" className="text-primary hover:underline">your profile</Link>.
        </p>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="flex justify-center py-24">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="flex flex-col">
      <Header title="Settings" subtitle="Company details, regional preferences and payroll" />

      <div className="flex-1 p-4 md:p-6">
        <Tabs defaultValue="company" className="space-y-6">
          <TabsList className="w-full md:w-auto overflow-x-auto justify-start">
            <TabsTrigger value="company">
              <Building2 className="h-4 w-4 mr-2" />
              Company
            </TabsTrigger>
            <TabsTrigger value="regional">
              <Globe className="h-4 w-4 mr-2" />
              Regional
            </TabsTrigger>
            {canReadPayroll && (
              <TabsTrigger value="payroll">
                <IndianRupee className="h-4 w-4 mr-2" />
                Payroll
              </TabsTrigger>
            )}
            <TabsTrigger value="security">
              <Shield className="h-4 w-4 mr-2" />
              Security
            </TabsTrigger>
          </TabsList>

          <TabsContent value="company" className="space-y-6">
            <fieldset disabled={!canEditCompany} className="space-y-6">
              <Card>
                <CardHeader>
                  <CardTitle>Company information</CardTitle>
                  <CardDescription>Shown on payslips and letters</CardDescription>
                </CardHeader>
                <CardContent className="grid gap-4 md:grid-cols-2">
                  <Field label="Company name">
                    <Input value={company.name} onChange={(e) => setCompany({ ...company, name: e.target.value })} />
                  </Field>
                  <Field label="Legal name">
                    <Input value={company.legalName} onChange={(e) => setCompany({ ...company, legalName: e.target.value })} />
                  </Field>
                  <Field label="CIN / registration number">
                    <Input value={company.registrationNumber} onChange={(e) => setCompany({ ...company, registrationNumber: e.target.value })} />
                  </Field>
                  <Field label="GSTIN">
                    <Input value={company.gstin} maxLength={15} onChange={(e) => setCompany({ ...company, gstin: e.target.value.toUpperCase() })} />
                  </Field>
                  <Field label="Company PAN">
                    <Input value={company.pan} maxLength={10} onChange={(e) => setCompany({ ...company, pan: e.target.value.toUpperCase() })} />
                  </Field>
                  <Field label="Industry">
                    <Input value={company.industry} onChange={(e) => setCompany({ ...company, industry: e.target.value })} />
                  </Field>
                  <Field label="Website">
                    <Input value={company.website} placeholder="https://" onChange={(e) => setCompany({ ...company, website: e.target.value })} />
                  </Field>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Contact and address</CardTitle>
                </CardHeader>
                <CardContent className="grid gap-4 md:grid-cols-2">
                  <Field label="Phone">
                    <Input value={company.phone} onChange={(e) => setCompany({ ...company, phone: e.target.value })} />
                  </Field>
                  <Field label="Email">
                    <Input type="email" value={company.email} onChange={(e) => setCompany({ ...company, email: e.target.value })} />
                  </Field>
                  <Field label="Address line 1">
                    <Input value={company.address.line1} onChange={(e) => setAddr('line1', e.target.value)} />
                  </Field>
                  <Field label="Address line 2">
                    <Input value={company.address.line2} onChange={(e) => setAddr('line2', e.target.value)} />
                  </Field>
                  <Field label="City">
                    <Input value={company.address.city} onChange={(e) => setAddr('city', e.target.value)} />
                  </Field>
                  <Field label="State">
                    <Select value={company.address.state || undefined} onValueChange={(v) => setAddr('state', v)}>
                      <SelectTrigger>
                        <SelectValue placeholder="Choose state" />
                      </SelectTrigger>
                      <SelectContent>
                        {INDIAN_STATES.map((s) => (
                          <SelectItem key={s} value={s}>
                            {s}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </Field>
                  <Field label="PIN code">
                    <Input value={company.address.postalCode} maxLength={6} inputMode="numeric" onChange={(e) => setAddr('postalCode', e.target.value)} />
                  </Field>
                  <Field label="Country">
                    <Input value={company.address.country} onChange={(e) => setAddr('country', e.target.value)} />
                  </Field>
                </CardContent>
              </Card>
            </fieldset>
            {canEditCompany ? (
              <SaveBar onSave={() => saveCompany.mutate()} pending={saveCompany.isPending} disabled={company.name.trim().length < 2} />
            ) : (
              <p className="text-sm text-muted-foreground">Only an administrator can change company details.</p>
            )}
          </TabsContent>

          <TabsContent value="regional" className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle>Regional settings</CardTitle>
                <CardDescription>Attendance times and dates use these. Money is always shown in rupees.</CardDescription>
              </CardHeader>
              <CardContent className="grid gap-4 md:grid-cols-2">
                <Field label="Time zone">
                  <Select value={regional.timezone} onValueChange={(v) => setRegional({ ...regional, timezone: v })} disabled={!canEditCompany}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {TIME_ZONES.map((z) => (
                        <SelectItem key={z} value={z}>
                          {z === 'Asia/Kolkata' ? 'India (Asia/Kolkata)' : z}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
                <Field label="Date format">
                  <Select value={regional.dateFormat} onValueChange={(v) => setRegional({ ...regional, dateFormat: v })} disabled={!canEditCompany}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="DD-MM-YYYY">DD-MM-YYYY</SelectItem>
                      <SelectItem value="DD/MM/YYYY">DD/MM/YYYY</SelectItem>
                      <SelectItem value="YYYY-MM-DD">YYYY-MM-DD</SelectItem>
                    </SelectContent>
                  </Select>
                </Field>
                <Field label="Time format">
                  <Select value={regional.timeFormat} onValueChange={(v) => setRegional({ ...regional, timeFormat: v })} disabled={!canEditCompany}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="12h">12-hour</SelectItem>
                      <SelectItem value="24h">24-hour</SelectItem>
                    </SelectContent>
                  </Select>
                </Field>
                <Field label="Financial year starts">
                  <Select value={regional.fiscalYearStart} onValueChange={(v) => setRegional({ ...regional, fiscalYearStart: v })} disabled={!canEditCompany}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="04">April (India)</SelectItem>
                      <SelectItem value="01">January</SelectItem>
                    </SelectContent>
                  </Select>
                </Field>
              </CardContent>
            </Card>
            {canEditCompany && <SaveBar onSave={() => saveCompany.mutate()} pending={saveCompany.isPending} />}
          </TabsContent>

          {canReadPayroll && (
            <TabsContent value="payroll" className="space-y-6">
              {!payroll ? (
                <div className="flex justify-center py-12">
                  <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                </div>
              ) : (
                <fieldset disabled={!canEditPayroll} className="space-y-6">
                  <Card>
                    <CardHeader>
                      <CardTitle>Pay schedule</CardTitle>
                    </CardHeader>
                    <CardContent className="grid gap-4 md:grid-cols-2">
                      <Field label="Pay frequency">
                        <Select value={payroll.payFrequency} onValueChange={(v) => setPayroll({ ...payroll, payFrequency: v })} disabled={!canEditPayroll}>
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="MONTHLY">Monthly</SelectItem>
                            <SelectItem value="SEMI_MONTHLY">Twice a month</SelectItem>
                            <SelectItem value="BIWEEKLY">Every two weeks</SelectItem>
                            <SelectItem value="WEEKLY">Weekly</SelectItem>
                          </SelectContent>
                        </Select>
                      </Field>
                      <Field label="Pay day (day of month)">
                        <Input type="number" min={1} max={31} value={payroll.payDay} onChange={(e) => setPayroll({ ...payroll, payDay: Math.min(31, Math.max(1, Number(e.target.value) || 1)) })} />
                      </Field>
                      <Field label="Working days a week">
                        <Input type="number" min={1} max={7} value={payroll.workingDaysPerWeek} onChange={(e) => setPayroll({ ...payroll, workingDaysPerWeek: Number(e.target.value) || 5 })} />
                      </Field>
                      <Field label="Working hours a day">
                        <Input type="number" min={1} max={24} value={payroll.workingHoursPerDay} onChange={(e) => setPayroll({ ...payroll, workingHoursPerDay: Number(e.target.value) || 8 })} />
                      </Field>
                      <div className="md:col-span-2">
                        <Toggle label="Pay overtime" checked={payroll.overtimeEnabled} onChange={(v) => setPayroll({ ...payroll, overtimeEnabled: v })} disabled={!canEditPayroll} />
                      </div>
                      {payroll.overtimeEnabled && (
                        <Field label="Overtime rate (times hourly pay)">
                          <Input type="number" step="0.25" min={1} max={4} value={payroll.overtimeMultiplier} onChange={(e) => setPayroll({ ...payroll, overtimeMultiplier: Number(e.target.value) || 1.5 })} />
                        </Field>
                      )}
                    </CardContent>
                  </Card>

                  <Card>
                    <CardHeader>
                      <CardTitle>Statutory deductions</CardTitle>
                      <CardDescription>Applied when the payroll country is India</CardDescription>
                    </CardHeader>
                    <CardContent className="divide-y">
                      <Toggle
                        label="Payroll country is India"
                        checked={payroll.country === 'IN'}
                        onChange={(v) => setPayroll({ ...payroll, country: v ? 'IN' : '' })}
                        disabled={!canEditPayroll}
                      />
                      <Toggle label="Deduct PF and ESI" hint="PF at 12% of basic up to the wage ceiling; ESI for lower salaries" checked={statutoryOn} onChange={(v) => setStat('enabled', v)} disabled={!canEditPayroll || payroll.country !== 'IN'} />
                      <Toggle label="Deduct professional tax" hint="By the state slab" checked={statutoryOn && payroll.statutory.professionalTax !== false} onChange={(v) => setStat('professionalTax', v)} disabled={!canEditPayroll || !statutoryOn || payroll.country !== 'IN'} />
                      <Toggle label="Deduct income tax (TDS)" hint="Worked out for each employee's chosen regime, new or old" checked={statutoryOn && payroll.statutory.tds !== false} onChange={(v) => setStat('tds', v)} disabled={!canEditPayroll || !statutoryOn || payroll.country !== 'IN'} />
                    </CardContent>
                  </Card>
                </fieldset>
              )}
              {canEditPayroll && payroll && <SaveBar onSave={() => savePayroll.mutate()} pending={savePayroll.isPending} />}
            </TabsContent>
          )}

          <TabsContent value="security">
            <Card>
              <CardHeader>
                <CardTitle>How sign-in is protected</CardTitle>
                <CardDescription>These apply to everyone in the company</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                <p>Passwords need at least 8 characters, with upper and lower case letters, a number and a symbol. They are stored only as a one-way hash.</p>
                <p>Repeated wrong passwords from one place are slowed down to stop guessing.</p>
                <p>People who leave the company lose access the moment their record is closed.</p>
                <p>Each company's data is kept apart from every other company on CRMX.</p>
                <p className="text-muted-foreground">Each person can change their own password from their profile.</p>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}
