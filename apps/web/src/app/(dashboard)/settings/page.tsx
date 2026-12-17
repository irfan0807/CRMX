'use client';

import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Settings,
  Building2,
  Globe,
  Bell,
  Shield,
  Palette,
  Mail,
  Database,
  Save,
  RefreshCw,
  Clock,
  IndianRupee,
  Calendar,
  Users,
  Key,
  Lock,
  Smartphone,
  Check,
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

export default function SettingsPage() {
  const queryClient = useQueryClient();
  const [isSaving, setIsSaving] = useState(false);

  // Company Settings State
  const [companySettings, setCompanySettings] = useState({
    name: 'ACME Corporation',
    legalName: 'ACME Corporation Ltd.',
    registrationNumber: 'REG-2024-12345',
    taxId: 'TAX-98765432',
    industry: 'technology',
    website: 'https://acme.example.com',
    phone: '+1 (555) 123-4567',
    email: 'contact@acme.example.com',
    address: '123 Business Street',
    city: 'San Francisco',
    state: 'California',
    country: 'United States',
    postalCode: '94105',
  });

  // System Settings State
  const [systemSettings, setSystemSettings] = useState({
    timezone: 'America/Los_Angeles',
    dateFormat: 'MM/DD/YYYY',
    timeFormat: '12h',
    currency: 'USD',
    language: 'en',
    fiscalYearStart: '01',
  });

  // Notification Settings State
  const [notificationSettings, setNotificationSettings] = useState({
    emailNotifications: true,
    pushNotifications: true,
    leaveRequests: true,
    payrollAlerts: true,
    systemAlerts: true,
    weeklyDigest: true,
  });

  // Security Settings State
  const [securitySettings, setSecuritySettings] = useState({
    twoFactorRequired: false,
    passwordExpiry: '90',
    minPasswordLength: '8',
    sessionTimeout: '30',
    ipWhitelist: '',
    loginAttempts: '5',
  });

  const handleSave = async () => {
    setIsSaving(true);
    // Simulate API call
    await new Promise((resolve) => setTimeout(resolve, 1000));
    setIsSaving(false);
    toast.success('Settings saved successfully');
  };

  return (
    <div className="flex flex-col">
      <Header
        title="Settings"
        subtitle="Configure system preferences and company details"
      />

      <div className="flex-1 p-6">
        <Tabs defaultValue="company" className="space-y-6">
          <TabsList>
            <TabsTrigger value="company">
              <Building2 className="h-4 w-4 mr-2" />
              Company
            </TabsTrigger>
            <TabsTrigger value="system">
              <Globe className="h-4 w-4 mr-2" />
              System
            </TabsTrigger>
            <TabsTrigger value="notifications">
              <Bell className="h-4 w-4 mr-2" />
              Notifications
            </TabsTrigger>
            <TabsTrigger value="security">
              <Shield className="h-4 w-4 mr-2" />
              Security
            </TabsTrigger>
            <TabsTrigger value="payroll">
              <IndianRupee className="h-4 w-4 mr-2" />
              Payroll
            </TabsTrigger>
          </TabsList>

          <TabsContent value="company">
            <div className="grid gap-6">
              <Card>
                <CardHeader>
                  <CardTitle>Company Information</CardTitle>
                  <CardDescription>
                    Basic information about your organization
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid grid-cols-2 gap-4">
                    <div className="grid gap-2">
                      <Label>Company Name</Label>
                      <Input
                        value={companySettings.name}
                        onChange={(e) =>
                          setCompanySettings({ ...companySettings, name: e.target.value })
                        }
                      />
                    </div>
                    <div className="grid gap-2">
                      <Label>Legal Name</Label>
                      <Input
                        value={companySettings.legalName}
                        onChange={(e) =>
                          setCompanySettings({ ...companySettings, legalName: e.target.value })
                        }
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="grid gap-2">
                      <Label>Registration Number</Label>
                      <Input
                        value={companySettings.registrationNumber}
                        onChange={(e) =>
                          setCompanySettings({ ...companySettings, registrationNumber: e.target.value })
                        }
                      />
                    </div>
                    <div className="grid gap-2">
                      <Label>Tax ID</Label>
                      <Input
                        value={companySettings.taxId}
                        onChange={(e) =>
                          setCompanySettings({ ...companySettings, taxId: e.target.value })
                        }
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="grid gap-2">
                      <Label>Industry</Label>
                      <Select
                        value={companySettings.industry}
                        onValueChange={(value) =>
                          setCompanySettings({ ...companySettings, industry: value })
                        }
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="technology">Technology</SelectItem>
                          <SelectItem value="finance">Finance</SelectItem>
                          <SelectItem value="healthcare">Healthcare</SelectItem>
                          <SelectItem value="manufacturing">Manufacturing</SelectItem>
                          <SelectItem value="retail">Retail</SelectItem>
                          <SelectItem value="other">Other</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="grid gap-2">
                      <Label>Website</Label>
                      <Input
                        value={companySettings.website}
                        onChange={(e) =>
                          setCompanySettings({ ...companySettings, website: e.target.value })
                        }
                      />
                    </div>
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Contact Information</CardTitle>
                  <CardDescription>
                    Company contact details and address
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid grid-cols-2 gap-4">
                    <div className="grid gap-2">
                      <Label>Phone</Label>
                      <Input
                        value={companySettings.phone}
                        onChange={(e) =>
                          setCompanySettings({ ...companySettings, phone: e.target.value })
                        }
                      />
                    </div>
                    <div className="grid gap-2">
                      <Label>Email</Label>
                      <Input
                        type="email"
                        value={companySettings.email}
                        onChange={(e) =>
                          setCompanySettings({ ...companySettings, email: e.target.value })
                        }
                      />
                    </div>
                  </div>
                  <div className="grid gap-2">
                    <Label>Address</Label>
                    <Input
                      value={companySettings.address}
                      onChange={(e) =>
                        setCompanySettings({ ...companySettings, address: e.target.value })
                      }
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="grid gap-2">
                      <Label>City</Label>
                      <Input
                        value={companySettings.city}
                        onChange={(e) =>
                          setCompanySettings({ ...companySettings, city: e.target.value })
                        }
                      />
                    </div>
                    <div className="grid gap-2">
                      <Label>State/Province</Label>
                      <Input
                        value={companySettings.state}
                        onChange={(e) =>
                          setCompanySettings({ ...companySettings, state: e.target.value })
                        }
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="grid gap-2">
                      <Label>Country</Label>
                      <Input
                        value={companySettings.country}
                        onChange={(e) =>
                          setCompanySettings({ ...companySettings, country: e.target.value })
                        }
                      />
                    </div>
                    <div className="grid gap-2">
                      <Label>Postal Code</Label>
                      <Input
                        value={companySettings.postalCode}
                        onChange={(e) =>
                          setCompanySettings({ ...companySettings, postalCode: e.target.value })
                        }
                      />
                    </div>
                  </div>
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          <TabsContent value="system">
            <Card>
              <CardHeader>
                <CardTitle>Regional Settings</CardTitle>
                <CardDescription>
                  Configure timezone, date format, and localization
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div className="grid gap-2">
                    <Label>Timezone</Label>
                    <Select
                      value={systemSettings.timezone}
                      onValueChange={(value) =>
                        setSystemSettings({ ...systemSettings, timezone: value })
                      }
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="America/New_York">Eastern Time (ET)</SelectItem>
                        <SelectItem value="America/Chicago">Central Time (CT)</SelectItem>
                        <SelectItem value="America/Denver">Mountain Time (MT)</SelectItem>
                        <SelectItem value="America/Los_Angeles">Pacific Time (PT)</SelectItem>
                        <SelectItem value="Europe/London">London (GMT)</SelectItem>
                        <SelectItem value="Europe/Paris">Paris (CET)</SelectItem>
                        <SelectItem value="Asia/Tokyo">Tokyo (JST)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="grid gap-2">
                    <Label>Language</Label>
                    <Select
                      value={systemSettings.language}
                      onValueChange={(value) =>
                        setSystemSettings({ ...systemSettings, language: value })
                      }
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="en">English</SelectItem>
                        <SelectItem value="es">Spanish</SelectItem>
                        <SelectItem value="fr">French</SelectItem>
                        <SelectItem value="de">German</SelectItem>
                        <SelectItem value="ja">Japanese</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div className="grid gap-2">
                    <Label>Date Format</Label>
                    <Select
                      value={systemSettings.dateFormat}
                      onValueChange={(value) =>
                        setSystemSettings({ ...systemSettings, dateFormat: value })
                      }
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="MM/DD/YYYY">MM/DD/YYYY</SelectItem>
                        <SelectItem value="DD/MM/YYYY">DD/MM/YYYY</SelectItem>
                        <SelectItem value="YYYY-MM-DD">YYYY-MM-DD</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="grid gap-2">
                    <Label>Time Format</Label>
                    <Select
                      value={systemSettings.timeFormat}
                      onValueChange={(value) =>
                        setSystemSettings({ ...systemSettings, timeFormat: value })
                      }
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="12h">12 Hour (AM/PM)</SelectItem>
                        <SelectItem value="24h">24 Hour</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div className="grid gap-2">
                    <Label>Currency</Label>
                    <Select
                      value={systemSettings.currency}
                      onValueChange={(value) =>
                        setSystemSettings({ ...systemSettings, currency: value })
                      }
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="USD">USD ($)</SelectItem>
                        <SelectItem value="EUR">EUR (€)</SelectItem>
                        <SelectItem value="GBP">GBP (£)</SelectItem>
                        <SelectItem value="JPY">JPY (¥)</SelectItem>
                        <SelectItem value="INR">INR (₹)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="grid gap-2">
                    <Label>Fiscal Year Start</Label>
                    <Select
                      value={systemSettings.fiscalYearStart}
                      onValueChange={(value) =>
                        setSystemSettings({ ...systemSettings, fiscalYearStart: value })
                      }
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="01">January</SelectItem>
                        <SelectItem value="04">April</SelectItem>
                        <SelectItem value="07">July</SelectItem>
                        <SelectItem value="10">October</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="notifications">
            <Card>
              <CardHeader>
                <CardTitle>Notification Preferences</CardTitle>
                <CardDescription>
                  Configure how you receive notifications
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <div className="space-y-0.5">
                      <Label>Email Notifications</Label>
                      <p className="text-sm text-muted-foreground">
                        Receive notifications via email
                      </p>
                    </div>
                    <Button
                      variant={notificationSettings.emailNotifications ? 'default' : 'outline'}
                      size="sm"
                      onClick={() =>
                        setNotificationSettings({
                          ...notificationSettings,
                          emailNotifications: !notificationSettings.emailNotifications,
                        })
                      }
                    >
                      {notificationSettings.emailNotifications ? (
                        <>
                          <Check className="h-4 w-4 mr-2" /> Enabled
                        </>
                      ) : (
                        'Disabled'
                      )}
                    </Button>
                  </div>

                  <div className="flex items-center justify-between">
                    <div className="space-y-0.5">
                      <Label>Push Notifications</Label>
                      <p className="text-sm text-muted-foreground">
                        Receive push notifications in browser
                      </p>
                    </div>
                    <Button
                      variant={notificationSettings.pushNotifications ? 'default' : 'outline'}
                      size="sm"
                      onClick={() =>
                        setNotificationSettings({
                          ...notificationSettings,
                          pushNotifications: !notificationSettings.pushNotifications,
                        })
                      }
                    >
                      {notificationSettings.pushNotifications ? (
                        <>
                          <Check className="h-4 w-4 mr-2" /> Enabled
                        </>
                      ) : (
                        'Disabled'
                      )}
                    </Button>
                  </div>

                  <div className="flex items-center justify-between">
                    <div className="space-y-0.5">
                      <Label>Leave Requests</Label>
                      <p className="text-sm text-muted-foreground">
                        Notifications for leave request approvals
                      </p>
                    </div>
                    <Button
                      variant={notificationSettings.leaveRequests ? 'default' : 'outline'}
                      size="sm"
                      onClick={() =>
                        setNotificationSettings({
                          ...notificationSettings,
                          leaveRequests: !notificationSettings.leaveRequests,
                        })
                      }
                    >
                      {notificationSettings.leaveRequests ? (
                        <>
                          <Check className="h-4 w-4 mr-2" /> Enabled
                        </>
                      ) : (
                        'Disabled'
                      )}
                    </Button>
                  </div>

                  <div className="flex items-center justify-between">
                    <div className="space-y-0.5">
                      <Label>Payroll Alerts</Label>
                      <p className="text-sm text-muted-foreground">
                        Notifications for payroll processing
                      </p>
                    </div>
                    <Button
                      variant={notificationSettings.payrollAlerts ? 'default' : 'outline'}
                      size="sm"
                      onClick={() =>
                        setNotificationSettings({
                          ...notificationSettings,
                          payrollAlerts: !notificationSettings.payrollAlerts,
                        })
                      }
                    >
                      {notificationSettings.payrollAlerts ? (
                        <>
                          <Check className="h-4 w-4 mr-2" /> Enabled
                        </>
                      ) : (
                        'Disabled'
                      )}
                    </Button>
                  </div>

                  <div className="flex items-center justify-between">
                    <div className="space-y-0.5">
                      <Label>Weekly Digest</Label>
                      <p className="text-sm text-muted-foreground">
                        Receive weekly summary email
                      </p>
                    </div>
                    <Button
                      variant={notificationSettings.weeklyDigest ? 'default' : 'outline'}
                      size="sm"
                      onClick={() =>
                        setNotificationSettings({
                          ...notificationSettings,
                          weeklyDigest: !notificationSettings.weeklyDigest,
                        })
                      }
                    >
                      {notificationSettings.weeklyDigest ? (
                        <>
                          <Check className="h-4 w-4 mr-2" /> Enabled
                        </>
                      ) : (
                        'Disabled'
                      )}
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="security">
            <Card>
              <CardHeader>
                <CardTitle>Security Settings</CardTitle>
                <CardDescription>
                  Configure security policies and access controls
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div className="grid gap-2">
                    <Label>Password Expiry (days)</Label>
                    <Select
                      value={securitySettings.passwordExpiry}
                      onValueChange={(value) =>
                        setSecuritySettings({ ...securitySettings, passwordExpiry: value })
                      }
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="30">30 days</SelectItem>
                        <SelectItem value="60">60 days</SelectItem>
                        <SelectItem value="90">90 days</SelectItem>
                        <SelectItem value="never">Never</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="grid gap-2">
                    <Label>Minimum Password Length</Label>
                    <Select
                      value={securitySettings.minPasswordLength}
                      onValueChange={(value) =>
                        setSecuritySettings({ ...securitySettings, minPasswordLength: value })
                      }
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="6">6 characters</SelectItem>
                        <SelectItem value="8">8 characters</SelectItem>
                        <SelectItem value="10">10 characters</SelectItem>
                        <SelectItem value="12">12 characters</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div className="grid gap-2">
                    <Label>Session Timeout (minutes)</Label>
                    <Select
                      value={securitySettings.sessionTimeout}
                      onValueChange={(value) =>
                        setSecuritySettings({ ...securitySettings, sessionTimeout: value })
                      }
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="15">15 minutes</SelectItem>
                        <SelectItem value="30">30 minutes</SelectItem>
                        <SelectItem value="60">1 hour</SelectItem>
                        <SelectItem value="120">2 hours</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="grid gap-2">
                    <Label>Max Login Attempts</Label>
                    <Select
                      value={securitySettings.loginAttempts}
                      onValueChange={(value) =>
                        setSecuritySettings({ ...securitySettings, loginAttempts: value })
                      }
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="3">3 attempts</SelectItem>
                        <SelectItem value="5">5 attempts</SelectItem>
                        <SelectItem value="10">10 attempts</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <div className="flex items-center justify-between p-4 bg-muted/50 rounded-lg">
                  <div className="space-y-0.5">
                    <Label>Two-Factor Authentication</Label>
                    <p className="text-sm text-muted-foreground">
                      Require 2FA for all users
                    </p>
                  </div>
                  <Button
                    variant={securitySettings.twoFactorRequired ? 'default' : 'outline'}
                    size="sm"
                    onClick={() =>
                      setSecuritySettings({
                        ...securitySettings,
                        twoFactorRequired: !securitySettings.twoFactorRequired,
                      })
                    }
                  >
                    {securitySettings.twoFactorRequired ? (
                      <>
                        <Lock className="h-4 w-4 mr-2" /> Required
                      </>
                    ) : (
                      'Optional'
                    )}
                  </Button>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="payroll">
            <Card>
              <CardHeader>
                <CardTitle>Payroll Configuration</CardTitle>
                <CardDescription>
                  Configure payroll processing settings
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div className="grid gap-2">
                    <Label>Pay Frequency</Label>
                    <Select defaultValue="monthly">
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="weekly">Weekly</SelectItem>
                        <SelectItem value="biweekly">Bi-weekly</SelectItem>
                        <SelectItem value="semimonthly">Semi-monthly</SelectItem>
                        <SelectItem value="monthly">Monthly</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="grid gap-2">
                    <Label>Pay Day</Label>
                    <Select defaultValue="last">
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="1">1st of month</SelectItem>
                        <SelectItem value="15">15th of month</SelectItem>
                        <SelectItem value="last">Last day of month</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div className="grid gap-2">
                    <Label>Default Work Hours/Day</Label>
                    <Input type="number" defaultValue="8" />
                  </div>
                  <div className="grid gap-2">
                    <Label>Overtime Rate Multiplier</Label>
                    <Input type="number" step="0.1" defaultValue="1.5" />
                  </div>
                </div>
                <div className="grid gap-2">
                  <Label>Tax Calculation Method</Label>
                  <Select defaultValue="progressive">
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="flat">Flat Rate</SelectItem>
                      <SelectItem value="progressive">Progressive</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          {/* Save Button */}
          <div className="flex justify-end">
            <Button onClick={handleSave} disabled={isSaving}>
              {isSaving ? (
                <>
                  <RefreshCw className="h-4 w-4 mr-2 animate-spin" />
                  Saving...
                </>
              ) : (
                <>
                  <Save className="h-4 w-4 mr-2" />
                  Save Changes
                </>
              )}
            </Button>
          </div>
        </Tabs>
      </div>
    </div>
  );
}
