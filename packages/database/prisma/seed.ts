import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  console.log('🌱 Starting database seed...\n');

  // Create default tenant
  const tenant = await prisma.tenant.upsert({
    where: { domain: 'demo.crmx.com' },
    update: {},
    create: {
      name: 'Demo Company',
      domain: 'demo.crmx.com',
      settings: {
        theme: 'light',
        language: 'en',
        timezone: 'UTC',
        dateFormat: 'YYYY-MM-DD',
        currency: 'USD',
      },
      plan: 'ENTERPRISE',
      isActive: true,
    },
  });
  console.log('✅ Tenant created:', tenant.name);

  // Create roles
  const superAdminRole = await prisma.role.upsert({
    where: { id: 'super-admin-role' },
    update: {},
    create: {
      id: 'super-admin-role',
      tenantId: tenant.id,
      name: 'Super Admin',
      description: 'Full system access',
      permissions: [
        'users:read', 'users:write', 'users:delete',
        'employees:read', 'employees:write', 'employees:delete',
        'departments:read', 'departments:write', 'departments:delete',
        'attendance:read', 'attendance:write', 'attendance:approve',
        'leaves:read', 'leaves:write', 'leaves:approve', 'leaves:manage',
        'payroll:read', 'payroll:write', 'payroll:approve', 'payroll:process', 'payroll:manage',
        'performance:read', 'performance:write', 'performance:manage',
        'documents:read', 'documents:write', 'documents:manage',
        'assets:read', 'assets:write', 'assets:manage',
        'integrations:read', 'integrations:manage',
        'import:read', 'import:manage',
        'analytics:read', 'analytics:manage',
        'workflows:read', 'workflows:manage',
        'announcements:manage', 'policies:manage', 'holidays:manage',
        'audit:read',
        'tenants:read', 'tenants:manage',
      ],
      isSystem: true,
    },
  });

  const hrManagerRole = await prisma.role.upsert({
    where: { id: 'hr-manager-role' },
    update: {},
    create: {
      id: 'hr-manager-role',
      tenantId: tenant.id,
      name: 'HR Manager',
      description: 'HR department management',
      permissions: [
        'employees:read', 'employees:write',
        'departments:read', 'departments:write',
        'attendance:read', 'attendance:write', 'attendance:approve',
        'leaves:read', 'leaves:write', 'leaves:approve',
        'payroll:read', 'payroll:write',
        'performance:read', 'performance:write',
        'documents:read', 'documents:write',
        'assets:read',
        'analytics:read',
        'announcements:manage',
      ],
      isSystem: true,
    },
  });

  const employeeRole = await prisma.role.upsert({
    where: { id: 'employee-role' },
    update: {},
    create: {
      id: 'employee-role',
      tenantId: tenant.id,
      name: 'Employee',
      description: 'Basic employee access',
      permissions: [
        'employees:read',
        'attendance:read',
        'leaves:read', 'leaves:write',
        'documents:read',
        'performance:read',
      ],
      isSystem: true,
    },
  });
  console.log('✅ Roles created');

  // Create departments
  const hrDept = await prisma.department.upsert({
    where: { id: 'hr-department' },
    update: {},
    create: {
      id: 'hr-department',
      tenantId: tenant.id,
      name: 'Human Resources',
      code: 'HR',
      description: 'Human Resources Department',
      isActive: true,
    },
  });

  const itDept = await prisma.department.upsert({
    where: { id: 'it-department' },
    update: {},
    create: {
      id: 'it-department',
      tenantId: tenant.id,
      name: 'Information Technology',
      code: 'IT',
      description: 'IT Department',
      isActive: true,
    },
  });

  const salesDept = await prisma.department.upsert({
    where: { id: 'sales-department' },
    update: {},
    create: {
      id: 'sales-department',
      tenantId: tenant.id,
      name: 'Sales',
      code: 'SALES',
      description: 'Sales Department',
      isActive: true,
    },
  });

  const financeDept = await prisma.department.upsert({
    where: { id: 'finance-department' },
    update: {},
    create: {
      id: 'finance-department',
      tenantId: tenant.id,
      name: 'Finance',
      code: 'FIN',
      description: 'Finance Department',
      isActive: true,
    },
  });
  console.log('✅ Departments created');

  // Create designations
  const ceoDesig = await prisma.designation.upsert({
    where: { id: 'ceo-designation' },
    update: {},
    create: {
      id: 'ceo-designation',
      tenantId: tenant.id,
      title: 'Chief Executive Officer',
      code: 'CEO',
      level: 1,
      isActive: true,
    },
  });

  const ctoDesig = await prisma.designation.upsert({
    where: { id: 'cto-designation' },
    update: {},
    create: {
      id: 'cto-designation',
      tenantId: tenant.id,
      title: 'Chief Technology Officer',
      code: 'CTO',
      level: 2,
      isActive: true,
    },
  });

  const hrManagerDesig = await prisma.designation.upsert({
    where: { id: 'hr-manager-designation' },
    update: {},
    create: {
      id: 'hr-manager-designation',
      tenantId: tenant.id,
      title: 'HR Manager',
      code: 'HRM',
      level: 3,
      isActive: true,
    },
  });

  const developerDesig = await prisma.designation.upsert({
    where: { id: 'developer-designation' },
    update: {},
    create: {
      id: 'developer-designation',
      tenantId: tenant.id,
      title: 'Software Developer',
      code: 'DEV',
      level: 5,
      isActive: true,
    },
  });
  console.log('✅ Designations created');

  // Create leave types
  const leaveTypes = [
    { code: 'AL', name: 'Annual Leave', defaultDays: 20, isPaid: true },
    { code: 'SL', name: 'Sick Leave', defaultDays: 10, isPaid: true },
    { code: 'ML', name: 'Maternity Leave', defaultDays: 90, isPaid: true, applicableGender: 'FEMALE' },
    { code: 'PL', name: 'Paternity Leave', defaultDays: 14, isPaid: true, applicableGender: 'MALE' },
    { code: 'CL', name: 'Casual Leave', defaultDays: 5, isPaid: true },
    { code: 'UL', name: 'Unpaid Leave', defaultDays: 30, isPaid: false },
  ];

  for (const lt of leaveTypes) {
    await prisma.leaveType.upsert({
      where: { id: `lt-${lt.code}` },
      update: {},
      create: {
        id: `lt-${lt.code}`,
        tenantId: tenant.id,
        ...lt,
        requiresApproval: true,
        isActive: true,
      },
    });
  }
  console.log('✅ Leave types created');

  // Create asset categories
  const assetCategories = [
    { code: 'LAPTOP', name: 'Laptops', icon: '💻', usefulLife: 4 },
    { code: 'PHONE', name: 'Mobile Phones', icon: '📱', usefulLife: 3 },
    { code: 'MONITOR', name: 'Monitors', icon: '🖥️', usefulLife: 5 },
    { code: 'FURNITURE', name: 'Furniture', icon: '🪑', usefulLife: 10 },
    { code: 'VEHICLE', name: 'Vehicles', icon: '🚗', usefulLife: 5 },
  ];

  for (const cat of assetCategories) {
    await prisma.assetCategory.upsert({
      where: { id: `ac-${cat.code}` },
      update: {},
      create: {
        id: `ac-${cat.code}`,
        tenantId: tenant.id,
        ...cat,
        isActive: true,
      },
    });
  }
  console.log('✅ Asset categories created');

  // Hash password
  const passwordHash = await bcrypt.hash('Admin@123', 12);

  // Create admin employee
  const adminEmployee = await prisma.employee.upsert({
    where: { id: 'admin-employee' },
    update: {},
    create: {
      id: 'admin-employee',
      tenantId: tenant.id,
      firstName: 'System',
      lastName: 'Admin',
      email: 'admin@demo.crmx.com',
      employeeNumber: 'EMP001',
      departmentId: itDept.id,
      designationId: ceoDesig.id,
      hireDate: new Date('2020-01-01'),
      status: 'ACTIVE',
    },
  });

  // Create admin user
  const adminUser = await prisma.user.upsert({
    where: { email: 'admin@demo.crmx.com' },
    update: {},
    create: {
      tenantId: tenant.id,
      email: 'admin@demo.crmx.com',
      passwordHash,
      firstName: 'System',
      lastName: 'Admin',
      roleId: superAdminRole.id,
      employeeId: adminEmployee.id,
      status: 'ACTIVE',
      mustChangePassword: false,
    },
  });
  console.log('✅ Admin user created');
  console.log('   📧 Email: admin@demo.crmx.com');
  console.log('   🔑 Password: Admin@123');

  // Create sample employees
  const sampleEmployees = [
    {
      firstName: 'John',
      lastName: 'Doe',
      email: 'john.doe@demo.crmx.com',
      employeeNumber: 'EMP002',
      departmentId: itDept.id,
      designationId: developerDesig.id,
    },
    {
      firstName: 'Jane',
      lastName: 'Smith',
      email: 'jane.smith@demo.crmx.com',
      employeeNumber: 'EMP003',
      departmentId: hrDept.id,
      designationId: hrManagerDesig.id,
    },
    {
      firstName: 'Mike',
      lastName: 'Johnson',
      email: 'mike.johnson@demo.crmx.com',
      employeeNumber: 'EMP004',
      departmentId: salesDept.id,
      designationId: developerDesig.id,
    },
    {
      firstName: 'Sarah',
      lastName: 'Wilson',
      email: 'sarah.wilson@demo.crmx.com',
      employeeNumber: 'EMP005',
      departmentId: financeDept.id,
      designationId: developerDesig.id,
    },
  ];

  for (const emp of sampleEmployees) {
    const employee = await prisma.employee.upsert({
      where: { email: emp.email },
      update: {},
      create: {
        tenantId: tenant.id,
        ...emp,
        hireDate: new Date('2023-01-15'),
        status: 'ACTIVE',
      },
    });

    await prisma.user.upsert({
      where: { email: emp.email },
      update: {},
      create: {
        tenantId: tenant.id,
        email: emp.email,
        passwordHash,
        firstName: emp.firstName,
        lastName: emp.lastName,
        roleId: emp.departmentId === hrDept.id ? hrManagerRole.id : employeeRole.id,
        employeeId: employee.id,
        status: 'ACTIVE',
        mustChangePassword: true,
      },
    });
  }
  console.log('✅ Sample employees created');

  // Create payroll config
  await prisma.payrollConfig.upsert({
    where: { id: 'default-payroll-config' },
    update: {},
    create: {
      id: 'default-payroll-config',
      tenantId: tenant.id,
      payFrequency: 'MONTHLY',
      payDay: 25,
      currency: 'USD',
      overtimeMultiplier: 1.5,
      workingDaysPerWeek: 5,
      workingHoursPerDay: 8,
      effectiveFrom: new Date(),
    },
  });
  console.log('✅ Payroll config created');

  // Create sample holidays
  const holidays = [
    { name: "New Year's Day", date: new Date('2024-01-01'), type: 'PUBLIC' as const },
    { name: 'Independence Day', date: new Date('2024-07-04'), type: 'PUBLIC' as const },
    { name: 'Thanksgiving', date: new Date('2024-11-28'), type: 'PUBLIC' as const },
    { name: 'Christmas Day', date: new Date('2024-12-25'), type: 'PUBLIC' as const },
  ];

  for (const holiday of holidays) {
    await prisma.holiday.upsert({
      where: { id: `holiday-${holiday.name.replace(/\s+/g, '-').toLowerCase()}` },
      update: {},
      create: {
        id: `holiday-${holiday.name.replace(/\s+/g, '-').toLowerCase()}`,
        tenantId: tenant.id,
        ...holiday,
      },
    });
  }
  console.log('✅ Holidays created');

  // Create sample announcement
  await prisma.announcement.upsert({
    where: { id: 'welcome-announcement' },
    update: {},
    create: {
      id: 'welcome-announcement',
      tenantId: tenant.id,
      title: 'Welcome to Super CRM! 🎉',
      content: 'Welcome to your new company management platform. Explore all features and let us know if you need any help!',
      type: 'GENERAL',
      priority: 'NORMAL',
      targetAudience: 'ALL',
      authorId: adminUser.id,
      isActive: true,
      isPinned: true,
    },
  });
  console.log('✅ Welcome announcement created');

  console.log('\n🎉 Database seeding completed successfully!\n');
}

main()
  .catch((e) => {
    console.error('❌ Seeding failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
