'use client';

import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Mail, Phone, Building2, Calendar, MapPin, Edit, Key, Save, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Header } from '@/components/layout/header';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { authApi, leavesApi } from '@/lib/api';
import { useAuthStore } from '@/store/auth.store';
import { formatDate } from '@/lib/utils';

const PASSWORD_RULE = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/;

type Form = {
  firstName: string;
  lastName: string;
  phone: string;
  address: { line1: string; line2: string; city: string; state: string; country: string; postalCode: string };
  emergencyContact: { name: string; phone: string; relation: string };
};

const emptyForm: Form = {
  firstName: '',
  lastName: '',
  phone: '',
  address: { line1: '', line2: '', city: '', state: '', country: 'India', postalCode: '' },
  emergencyContact: { name: '', phone: '', relation: '' },
};

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-2">
      <Label>{label}</Label>
      {children}
    </div>
  );
}

export default function ProfilePage() {
  const queryClient = useQueryClient();
  const { user, setUser } = useAuthStore();
  const [isEditing, setIsEditing] = useState(false);
  const [form, setForm] = useState<Form>(emptyForm);
  const [passwords, setPasswords] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });

  const { data: meData, isLoading } = useQuery({ queryKey: ['me'], queryFn: () => authApi.getProfile() });
  const me = meData?.data;
  const employee = me?.employee;

  const { data: balanceData } = useQuery({
    queryKey: ['leave-balances-mine'],
    queryFn: () => leavesApi.getBalances(),
    enabled: !!employee,
  });
  const balances: any[] = Array.isArray(balanceData?.data) ? balanceData!.data : [];
  const leaveLeft = balances.reduce(
    (sum, b) => sum + Number(b.allocated || 0) + Number(b.carryForward || 0) - Number(b.used || 0) - Number(b.pending || 0),
    0,
  );

  const resetForm = () => {
    if (!me) return;
    setForm({
      firstName: me.firstName || '',
      lastName: me.lastName || '',
      phone: me.phone || employee?.mobilePhone || '',
      address: { ...emptyForm.address, ...(employee?.currentAddress || {}) },
      emergencyContact: { ...emptyForm.emergencyContact, ...(employee?.emergencyContact || {}) },
    });
  };
  useEffect(resetForm, [meData]); // eslint-disable-line react-hooks/exhaustive-deps

  const saveProfile = useMutation({
    mutationFn: () =>
      authApi.updateProfile({
        firstName: form.firstName.trim(),
        lastName: form.lastName.trim(),
        phone: form.phone.trim(),
        ...(employee ? { address: form.address, emergencyContact: form.emergencyContact } : {}),
      }),
    onSuccess: () => {
      toast.success('Your details are saved');
      setIsEditing(false);
      if (user) setUser({ ...user, firstName: form.firstName.trim(), lastName: form.lastName.trim() });
      queryClient.invalidateQueries({ queryKey: ['me'] });
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Your details could not be saved'),
  });

  const changePassword = useMutation({
    mutationFn: () => authApi.changePassword(passwords.currentPassword, passwords.newPassword),
    onSuccess: (res) => {
      const { accessToken, refreshToken } = (res?.data || {}) as { accessToken?: string; refreshToken?: string };
      if (accessToken && refreshToken) {
        localStorage.setItem('accessToken', accessToken);
        localStorage.setItem('refreshToken', refreshToken);
        useAuthStore.setState({ accessToken, refreshToken });
      }
      toast.success('Password changed. Other devices are signed out.');
      setPasswords({ currentPassword: '', newPassword: '', confirmPassword: '' });
    },
    onError: (err: any) =>
      toast.error(err?.response?.status === 401 || err?.response?.status === 400 ? 'Your current password is not right' : err?.response?.data?.message || 'The password could not be changed'),
  });

  const submitPassword = () => {
    if (passwords.newPassword !== passwords.confirmPassword) return toast.error('The new passwords do not match');
    if (!PASSWORD_RULE.test(passwords.newPassword)) {
      return toast.error('Use at least 8 characters with upper and lower case letters, a number and a symbol');
    }
    changePassword.mutate();
  };

  const setAddr = (k: keyof Form['address'], v: string) => setForm((f) => ({ ...f, address: { ...f.address, [k]: v } }));
  const setContact = (k: keyof Form['emergencyContact'], v: string) =>
    setForm((f) => ({ ...f, emergencyContact: { ...f.emergencyContact, [k]: v } }));

  if (isLoading || !me) {
    return (
      <div className="flex justify-center py-24">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  const initials = `${(me.firstName || '?')[0]}${(me.lastName || '')[0] || ''}`.toUpperCase();
  const place = [employee?.currentAddress?.city, employee?.currentAddress?.state].filter(Boolean).join(', ');

  return (
    <div className="flex flex-col">
      <Header title="My profile" subtitle="Your details and password" />

      <div className="flex-1 p-4 md:p-6">
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="lg:col-span-1">
            <Card>
              <CardContent className="pt-6">
                <div className="text-center">
                  <div className="w-24 h-24 md:w-32 md:h-32 bg-gradient-to-br from-primary to-primary/60 rounded-full flex items-center justify-center mx-auto mb-4 text-white text-3xl md:text-4xl font-bold">
                    {initials}
                  </div>
                  <h2 className="text-xl font-semibold">
                    {me.firstName} {me.lastName}
                  </h2>
                  <p className="text-muted-foreground">{employee?.designation?.title || me.role?.name}</p>
                  {employee?.status && (
                    <Badge variant={employee.status === 'ACTIVE' ? 'success' : 'secondary'} className="mt-2">
                      {employee.status.charAt(0) + employee.status.slice(1).toLowerCase().replace(/_/g, ' ')}
                    </Badge>
                  )}
                </div>

                <div className="mt-6 space-y-4 text-sm">
                  <div className="flex items-center gap-3 break-all">
                    <Mail className="h-4 w-4 shrink-0 text-muted-foreground" />
                    <span>{me.email}</span>
                  </div>
                  {(me.phone || employee?.mobilePhone) && (
                    <div className="flex items-center gap-3">
                      <Phone className="h-4 w-4 text-muted-foreground" />
                      <span>{me.phone || employee?.mobilePhone}</span>
                    </div>
                  )}
                  {employee?.department?.name && (
                    <div className="flex items-center gap-3">
                      <Building2 className="h-4 w-4 text-muted-foreground" />
                      <span>{employee.department.name}</span>
                    </div>
                  )}
                  {employee?.hireDate && (
                    <div className="flex items-center gap-3">
                      <Calendar className="h-4 w-4 text-muted-foreground" />
                      <span>Joined {formatDate(employee.hireDate)}</span>
                    </div>
                  )}
                  {place && (
                    <div className="flex items-center gap-3">
                      <MapPin className="h-4 w-4 text-muted-foreground" />
                      <span>{place}</span>
                    </div>
                  )}
                </div>

                {employee && (
                  <div className="mt-6 pt-6 border-t">
                    <div className="text-center p-3 bg-muted/50 rounded-lg">
                      <p className="text-2xl font-bold">{Math.max(0, Math.round(leaveLeft * 10) / 10)}</p>
                      <p className="text-xs text-muted-foreground">Leave days left this year</p>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          <div className="lg:col-span-2">
            <Tabs defaultValue="personal">
              <TabsList>
                <TabsTrigger value="personal">My details</TabsTrigger>
                <TabsTrigger value="security">Password</TabsTrigger>
              </TabsList>

              <TabsContent value="personal" className="mt-6 space-y-6">
                <Card>
                  <CardHeader>
                    <div className="flex items-center justify-between gap-4">
                      <div>
                        <CardTitle>Personal information</CardTitle>
                        <CardDescription>Your email, job and pay details are kept by HR</CardDescription>
                      </div>
                      {isEditing ? (
                        <div className="flex gap-2">
                          <Button
                            variant="outline"
                            onClick={() => {
                              resetForm();
                              setIsEditing(false);
                            }}
                          >
                            Cancel
                          </Button>
                          <Button onClick={() => saveProfile.mutate()} disabled={saveProfile.isPending || !form.firstName.trim() || !form.lastName.trim()}>
                            {saveProfile.isPending ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Save className="h-4 w-4 mr-2" />}
                            Save
                          </Button>
                        </div>
                      ) : (
                        <Button variant="outline" onClick={() => setIsEditing(true)}>
                          <Edit className="h-4 w-4 mr-2" />
                          Edit
                        </Button>
                      )}
                    </div>
                  </CardHeader>
                  <CardContent>
                    <fieldset disabled={!isEditing} className="grid gap-4 md:grid-cols-2">
                      <Field label="First name">
                        <Input value={form.firstName} onChange={(e) => setForm({ ...form, firstName: e.target.value })} />
                      </Field>
                      <Field label="Last name">
                        <Input value={form.lastName} onChange={(e) => setForm({ ...form, lastName: e.target.value })} />
                      </Field>
                      <Field label="Email">
                        <Input value={me.email} disabled />
                      </Field>
                      <Field label="Mobile">
                        <Input value={form.phone} inputMode="tel" onChange={(e) => setForm({ ...form, phone: e.target.value })} />
                      </Field>
                      {employee?.dateOfBirth && (
                        <Field label="Date of birth">
                          <Input value={formatDate(employee.dateOfBirth)} disabled />
                        </Field>
                      )}
                    </fieldset>
                  </CardContent>
                </Card>

                {employee && (
                  <>
                    <Card>
                      <CardHeader>
                        <CardTitle>Current address</CardTitle>
                      </CardHeader>
                      <CardContent>
                        <fieldset disabled={!isEditing} className="grid gap-4 md:grid-cols-2">
                          <Field label="Address line 1">
                            <Input value={form.address.line1} onChange={(e) => setAddr('line1', e.target.value)} />
                          </Field>
                          <Field label="Address line 2">
                            <Input value={form.address.line2} onChange={(e) => setAddr('line2', e.target.value)} />
                          </Field>
                          <Field label="City">
                            <Input value={form.address.city} onChange={(e) => setAddr('city', e.target.value)} />
                          </Field>
                          <Field label="State">
                            <Input value={form.address.state} onChange={(e) => setAddr('state', e.target.value)} />
                          </Field>
                          <Field label="PIN code">
                            <Input value={form.address.postalCode} maxLength={6} inputMode="numeric" onChange={(e) => setAddr('postalCode', e.target.value)} />
                          </Field>
                          <Field label="Country">
                            <Input value={form.address.country} onChange={(e) => setAddr('country', e.target.value)} />
                          </Field>
                        </fieldset>
                      </CardContent>
                    </Card>

                    <Card>
                      <CardHeader>
                        <CardTitle>Emergency contact</CardTitle>
                      </CardHeader>
                      <CardContent>
                        <fieldset disabled={!isEditing} className="grid gap-4 md:grid-cols-3">
                          <Field label="Name">
                            <Input value={form.emergencyContact.name} onChange={(e) => setContact('name', e.target.value)} />
                          </Field>
                          <Field label="Relation">
                            <Input value={form.emergencyContact.relation} onChange={(e) => setContact('relation', e.target.value)} />
                          </Field>
                          <Field label="Phone">
                            <Input value={form.emergencyContact.phone} inputMode="tel" onChange={(e) => setContact('phone', e.target.value)} />
                          </Field>
                        </fieldset>
                      </CardContent>
                    </Card>
                  </>
                )}
              </TabsContent>

              <TabsContent value="security" className="mt-6">
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <Key className="h-4 w-4" /> Change password
                    </CardTitle>
                    <CardDescription>At least 8 characters, with upper and lower case letters, a number and a symbol</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4 max-w-md">
                    <Field label="Current password">
                      <Input type="password" autoComplete="current-password" value={passwords.currentPassword} onChange={(e) => setPasswords({ ...passwords, currentPassword: e.target.value })} />
                    </Field>
                    <Field label="New password">
                      <Input type="password" autoComplete="new-password" value={passwords.newPassword} onChange={(e) => setPasswords({ ...passwords, newPassword: e.target.value })} />
                    </Field>
                    <Field label="Confirm new password">
                      <Input type="password" autoComplete="new-password" value={passwords.confirmPassword} onChange={(e) => setPasswords({ ...passwords, confirmPassword: e.target.value })} />
                    </Field>
                    <Button
                      onClick={submitPassword}
                      disabled={changePassword.isPending || !passwords.currentPassword || !passwords.newPassword}
                    >
                      {changePassword.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                      Change password
                    </Button>
                  </CardContent>
                </Card>
              </TabsContent>
            </Tabs>
          </div>
        </div>
      </div>
    </div>
  );
}
