'use client';

import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  User,
  Mail,
  Phone,
  Building2,
  Calendar,
  MapPin,
  Edit,
  Camera,
  Shield,
  Key,
  Bell,
  Save,
  RefreshCw,
  Check,
  AlertTriangle,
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
import { useAuthStore } from '@/store/auth.store';
import { formatDate } from '@/lib/utils';

export default function ProfilePage() {
  const queryClient = useQueryClient();
  const { user, updateProfile } = useAuthStore();
  const [isEditing, setIsEditing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isPasswordDialogOpen, setIsPasswordDialogOpen] = useState(false);

  // Profile form state
  const [profileData, setProfileData] = useState({
    firstName: user?.firstName || 'John',
    lastName: user?.lastName || 'Smith',
    email: user?.email || 'john.smith@company.com',
    phone: '+1 (555) 123-4567',
    dateOfBirth: '1990-05-15',
    address: '123 Main Street, Apt 4B',
    city: 'San Francisco',
    state: 'California',
    country: 'United States',
    emergencyContact: 'Jane Smith',
    emergencyPhone: '+1 (555) 987-6543',
  });

  // Password form state
  const [passwordData, setPasswordData] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  });

  const handleSaveProfile = async () => {
    setIsSaving(true);
    // Simulate API call
    await new Promise((resolve) => setTimeout(resolve, 1000));
    setIsSaving(false);
    setIsEditing(false);
    toast.success('Profile updated successfully');
  };

  const handleChangePassword = async () => {
    if (passwordData.newPassword !== passwordData.confirmPassword) {
      toast.error('Passwords do not match');
      return;
    }
    if (passwordData.newPassword.length < 8) {
      toast.error('Password must be at least 8 characters');
      return;
    }
    // Simulate API call
    await new Promise((resolve) => setTimeout(resolve, 1000));
    setIsPasswordDialogOpen(false);
    setPasswordData({ currentPassword: '', newPassword: '', confirmPassword: '' });
    toast.success('Password changed successfully');
  };

  return (
    <div className="flex flex-col">
      <Header
        title="My Profile"
        subtitle="View and manage your personal information"
      />

      <div className="flex-1 p-6">
        <div className="grid gap-6 lg:grid-cols-3">
          {/* Profile Card */}
          <div className="lg:col-span-1">
            <Card>
              <CardContent className="pt-6">
                <div className="text-center">
                  <div className="relative inline-block">
                    <div className="w-32 h-32 bg-gradient-to-br from-primary to-primary/60 rounded-full flex items-center justify-center mx-auto mb-4 text-white text-4xl font-bold">
                      {profileData.firstName[0]}
                      {profileData.lastName[0]}
                    </div>
                    <button className="absolute bottom-4 right-0 p-2 bg-background border rounded-full hover:bg-muted">
                      <Camera className="h-4 w-4" />
                    </button>
                  </div>
                  <h2 className="text-xl font-semibold">
                    {profileData.firstName} {profileData.lastName}
                  </h2>
                  <p className="text-muted-foreground">Senior Software Engineer</p>
                  <Badge variant="success" className="mt-2">
                    Active
                  </Badge>
                </div>

                <div className="mt-6 space-y-4">
                  <div className="flex items-center gap-3 text-sm">
                    <Mail className="h-4 w-4 text-muted-foreground" />
                    <span>{profileData.email}</span>
                  </div>
                  <div className="flex items-center gap-3 text-sm">
                    <Phone className="h-4 w-4 text-muted-foreground" />
                    <span>{profileData.phone}</span>
                  </div>
                  <div className="flex items-center gap-3 text-sm">
                    <Building2 className="h-4 w-4 text-muted-foreground" />
                    <span>Engineering Department</span>
                  </div>
                  <div className="flex items-center gap-3 text-sm">
                    <Calendar className="h-4 w-4 text-muted-foreground" />
                    <span>Joined Jan 15, 2022</span>
                  </div>
                  <div className="flex items-center gap-3 text-sm">
                    <MapPin className="h-4 w-4 text-muted-foreground" />
                    <span>{profileData.city}, {profileData.state}</span>
                  </div>
                </div>

                <div className="mt-6 pt-6 border-t">
                  <h4 className="text-sm font-medium mb-3">Quick Stats</h4>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="text-center p-3 bg-muted/50 rounded-lg">
                      <p className="text-2xl font-bold">12</p>
                      <p className="text-xs text-muted-foreground">Leave Days</p>
                    </div>
                    <div className="text-center p-3 bg-muted/50 rounded-lg">
                      <p className="text-2xl font-bold">98%</p>
                      <p className="text-xs text-muted-foreground">Attendance</p>
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Profile Details */}
          <div className="lg:col-span-2">
            <Tabs defaultValue="personal">
              <TabsList>
                <TabsTrigger value="personal">Personal Info</TabsTrigger>
                <TabsTrigger value="security">Security</TabsTrigger>
                <TabsTrigger value="notifications">Notifications</TabsTrigger>
              </TabsList>

              <TabsContent value="personal" className="mt-6 space-y-6">
                <Card>
                  <CardHeader>
                    <div className="flex items-center justify-between">
                      <div>
                        <CardTitle>Personal Information</CardTitle>
                        <CardDescription>
                          Your personal details and contact information
                        </CardDescription>
                      </div>
                      {!isEditing ? (
                        <Button variant="outline" onClick={() => setIsEditing(true)}>
                          <Edit className="h-4 w-4 mr-2" />
                          Edit
                        </Button>
                      ) : (
                        <div className="flex gap-2">
                          <Button variant="outline" onClick={() => setIsEditing(false)}>
                            Cancel
                          </Button>
                          <Button onClick={handleSaveProfile} disabled={isSaving}>
                            {isSaving ? (
                              <>
                                <RefreshCw className="h-4 w-4 mr-2 animate-spin" />
                                Saving...
                              </>
                            ) : (
                              <>
                                <Save className="h-4 w-4 mr-2" />
                                Save
                              </>
                            )}
                          </Button>
                        </div>
                      )}
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="grid grid-cols-2 gap-4">
                      <div className="grid gap-2">
                        <Label>First Name</Label>
                        <Input
                          value={profileData.firstName}
                          onChange={(e) =>
                            setProfileData({ ...profileData, firstName: e.target.value })
                          }
                          disabled={!isEditing}
                        />
                      </div>
                      <div className="grid gap-2">
                        <Label>Last Name</Label>
                        <Input
                          value={profileData.lastName}
                          onChange={(e) =>
                            setProfileData({ ...profileData, lastName: e.target.value })
                          }
                          disabled={!isEditing}
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                      <div className="grid gap-2">
                        <Label>Email</Label>
                        <Input
                          type="email"
                          value={profileData.email}
                          disabled
                        />
                        <p className="text-xs text-muted-foreground">
                          Contact admin to change email
                        </p>
                      </div>
                      <div className="grid gap-2">
                        <Label>Phone</Label>
                        <Input
                          value={profileData.phone}
                          onChange={(e) =>
                            setProfileData({ ...profileData, phone: e.target.value })
                          }
                          disabled={!isEditing}
                        />
                      </div>
                    </div>
                    <div className="grid gap-2">
                      <Label>Date of Birth</Label>
                      <Input
                        type="date"
                        value={profileData.dateOfBirth}
                        onChange={(e) =>
                          setProfileData({ ...profileData, dateOfBirth: e.target.value })
                        }
                        disabled={!isEditing}
                      />
                    </div>
                    <div className="grid gap-2">
                      <Label>Address</Label>
                      <Input
                        value={profileData.address}
                        onChange={(e) =>
                          setProfileData({ ...profileData, address: e.target.value })
                        }
                        disabled={!isEditing}
                      />
                    </div>
                    <div className="grid grid-cols-3 gap-4">
                      <div className="grid gap-2">
                        <Label>City</Label>
                        <Input
                          value={profileData.city}
                          onChange={(e) =>
                            setProfileData({ ...profileData, city: e.target.value })
                          }
                          disabled={!isEditing}
                        />
                      </div>
                      <div className="grid gap-2">
                        <Label>State</Label>
                        <Input
                          value={profileData.state}
                          onChange={(e) =>
                            setProfileData({ ...profileData, state: e.target.value })
                          }
                          disabled={!isEditing}
                        />
                      </div>
                      <div className="grid gap-2">
                        <Label>Country</Label>
                        <Input
                          value={profileData.country}
                          onChange={(e) =>
                            setProfileData({ ...profileData, country: e.target.value })
                          }
                          disabled={!isEditing}
                        />
                      </div>
                    </div>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>Emergency Contact</CardTitle>
                    <CardDescription>
                      Contact person in case of emergency
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="grid grid-cols-2 gap-4">
                      <div className="grid gap-2">
                        <Label>Contact Name</Label>
                        <Input
                          value={profileData.emergencyContact}
                          onChange={(e) =>
                            setProfileData({ ...profileData, emergencyContact: e.target.value })
                          }
                          disabled={!isEditing}
                        />
                      </div>
                      <div className="grid gap-2">
                        <Label>Contact Phone</Label>
                        <Input
                          value={profileData.emergencyPhone}
                          onChange={(e) =>
                            setProfileData({ ...profileData, emergencyPhone: e.target.value })
                          }
                          disabled={!isEditing}
                        />
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </TabsContent>

              <TabsContent value="security" className="mt-6 space-y-6">
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <Shield className="h-5 w-5" />
                      Account Security
                    </CardTitle>
                    <CardDescription>
                      Manage your password and security settings
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="flex items-center justify-between p-4 bg-muted/50 rounded-lg">
                      <div className="flex items-center gap-3">
                        <Key className="h-5 w-5 text-muted-foreground" />
                        <div>
                          <p className="font-medium">Password</p>
                          <p className="text-sm text-muted-foreground">
                            Last changed 30 days ago
                          </p>
                        </div>
                      </div>
                      <Dialog open={isPasswordDialogOpen} onOpenChange={setIsPasswordDialogOpen}>
                        <DialogTrigger asChild>
                          <Button variant="outline">Change Password</Button>
                        </DialogTrigger>
                        <DialogContent>
                          <DialogHeader>
                            <DialogTitle>Change Password</DialogTitle>
                            <DialogDescription>
                              Enter your current password and a new password
                            </DialogDescription>
                          </DialogHeader>
                          <div className="grid gap-4 py-4">
                            <div className="grid gap-2">
                              <Label>Current Password</Label>
                              <Input
                                type="password"
                                value={passwordData.currentPassword}
                                onChange={(e) =>
                                  setPasswordData({ ...passwordData, currentPassword: e.target.value })
                                }
                              />
                            </div>
                            <div className="grid gap-2">
                              <Label>New Password</Label>
                              <Input
                                type="password"
                                value={passwordData.newPassword}
                                onChange={(e) =>
                                  setPasswordData({ ...passwordData, newPassword: e.target.value })
                                }
                              />
                            </div>
                            <div className="grid gap-2">
                              <Label>Confirm New Password</Label>
                              <Input
                                type="password"
                                value={passwordData.confirmPassword}
                                onChange={(e) =>
                                  setPasswordData({ ...passwordData, confirmPassword: e.target.value })
                                }
                              />
                            </div>
                          </div>
                          <DialogFooter>
                            <Button variant="outline" onClick={() => setIsPasswordDialogOpen(false)}>
                              Cancel
                            </Button>
                            <Button onClick={handleChangePassword}>Change Password</Button>
                          </DialogFooter>
                        </DialogContent>
                      </Dialog>
                    </div>

                    <div className="flex items-center justify-between p-4 bg-muted/50 rounded-lg">
                      <div className="flex items-center gap-3">
                        <Shield className="h-5 w-5 text-muted-foreground" />
                        <div>
                          <p className="font-medium">Two-Factor Authentication</p>
                          <p className="text-sm text-muted-foreground">
                            Add an extra layer of security
                          </p>
                        </div>
                      </div>
                      <Badge variant="secondary">Not Enabled</Badge>
                    </div>

                    <div className="p-4 border rounded-lg">
                      <h4 className="font-medium mb-3">Recent Sessions</h4>
                      <div className="space-y-3">
                        {[
                          { device: 'Chrome on macOS', location: 'San Francisco, CA', time: '2 hours ago', current: true },
                          { device: 'Safari on iPhone', location: 'San Francisco, CA', time: 'Yesterday', current: false },
                          { device: 'Firefox on Windows', location: 'New York, NY', time: '3 days ago', current: false },
                        ].map((session, index) => (
                          <div
                            key={index}
                            className="flex items-center justify-between p-3 bg-muted/30 rounded"
                          >
                            <div>
                              <p className="text-sm font-medium flex items-center gap-2">
                                {session.device}
                                {session.current && (
                                  <Badge variant="success" className="text-xs">Current</Badge>
                                )}
                              </p>
                              <p className="text-xs text-muted-foreground">
                                {session.location} • {session.time}
                              </p>
                            </div>
                            {!session.current && (
                              <Button variant="ghost" size="sm" className="text-red-600">
                                Revoke
                              </Button>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </TabsContent>

              <TabsContent value="notifications" className="mt-6">
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <Bell className="h-5 w-5" />
                      Notification Preferences
                    </CardTitle>
                    <CardDescription>
                      Choose how you want to be notified
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    {[
                      { title: 'Email Notifications', description: 'Receive updates via email', enabled: true },
                      { title: 'Leave Approvals', description: 'When your leave request is approved/rejected', enabled: true },
                      { title: 'Payroll Updates', description: 'When payslip is available', enabled: true },
                      { title: 'Announcements', description: 'Company-wide announcements', enabled: true },
                      { title: 'Task Reminders', description: 'Reminders for pending tasks', enabled: false },
                      { title: 'Birthday Notifications', description: 'Team member birthdays', enabled: false },
                    ].map((notification, index) => (
                      <div
                        key={index}
                        className="flex items-center justify-between p-4 bg-muted/50 rounded-lg"
                      >
                        <div>
                          <p className="font-medium">{notification.title}</p>
                          <p className="text-sm text-muted-foreground">
                            {notification.description}
                          </p>
                        </div>
                        <Button
                          variant={notification.enabled ? 'default' : 'outline'}
                          size="sm"
                        >
                          {notification.enabled ? (
                            <>
                              <Check className="h-4 w-4 mr-2" /> Enabled
                            </>
                          ) : (
                            'Disabled'
                          )}
                        </Button>
                      </div>
                    ))}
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
