import bcrypt from 'bcryptjs';
import { connectDB, disconnectDB } from './connection';
import {
  Tenant,
  Role,
  User,
  Department,
  Designation,
  Employee,
  LeaveType,
  AssetCategory,
  PayrollConfig,
  Holiday,
  Announcement,
} from './models';

async function main() {
  // The demo seed makes a well-known admin password; it must never run on a customer server.
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Refusing to seed demo data with NODE_ENV=production. Use the API create-platform-owner script.');
  }
  console.log('🌱 Starting database seed...\n');

  await connectDB();

  // Create default tenant
  let tenant = await Tenant.findOne({ domain: 'demo.crmx.com' });
  if (!tenant) {
    tenant = await Tenant.create({
      name: 'Demo Company',
      slug: 'demo-company',
      domain: 'demo.crmx.com',
      settings: {
        theme: 'light',
        language: 'en',
        timezone: 'Asia/Kolkata',
        dateFormat: 'DD-MM-YYYY',
        currency: 'INR',
      },
      plan: 'ENTERPRISE',
      isActive: true,
    });
  }
  console.log('✅ Tenant created:', tenant.name);

  // Create roles
  const superAdminRole = await Role.findOneAndUpdate(
    { tenantId: tenant._id, name: 'Super Admin' },
    {
      tenantId: tenant._id,
      name: 'Super Admin',
      description: 'Full system access',
      permissions: [
        'users:read', 'users:write', 'users:delete',
        'roles:read', 'roles:write', 'roles:delete',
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
    { upsert: true, new: true }
  );

  const hrManagerRole = await Role.findOneAndUpdate(
    { tenantId: tenant._id, name: 'HR Manager' },
    {
      tenantId: tenant._id,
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
    { upsert: true, new: true }
  );

  const employeeRole = await Role.findOneAndUpdate(
    { tenantId: tenant._id, name: 'Employee' },
    {
      tenantId: tenant._id,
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
    { upsert: true, new: true }
  );
  console.log('✅ Roles created');

  // Create departments
  const hrDept = await Department.findOneAndUpdate(
    { tenantId: tenant._id, code: 'HR' },
    {
      tenantId: tenant._id,
      name: 'Human Resources',
      code: 'HR',
      description: 'Human Resources Department',
      isActive: true,
    },
    { upsert: true, new: true }
  );

  const itDept = await Department.findOneAndUpdate(
    { tenantId: tenant._id, code: 'IT' },
    {
      tenantId: tenant._id,
      name: 'Information Technology',
      code: 'IT',
      description: 'IT Department',
      isActive: true,
    },
    { upsert: true, new: true }
  );

  const salesDept = await Department.findOneAndUpdate(
    { tenantId: tenant._id, code: 'SALES' },
    {
      tenantId: tenant._id,
      name: 'Sales',
      code: 'SALES',
      description: 'Sales Department',
      isActive: true,
    },
    { upsert: true, new: true }
  );

  const financeDept = await Department.findOneAndUpdate(
    { tenantId: tenant._id, code: 'FIN' },
    {
      tenantId: tenant._id,
      name: 'Finance',
      code: 'FIN',
      description: 'Finance Department',
      isActive: true,
    },
    { upsert: true, new: true }
  );
  console.log('✅ Departments created');

  // Create designations
  const ceoDesig = await Designation.findOneAndUpdate(
    { tenantId: tenant._id, code: 'CEO' },
    {
      tenantId: tenant._id,
      title: 'Chief Executive Officer',
      code: 'CEO',
      level: 1,
      isActive: true,
    },
    { upsert: true, new: true }
  );

  const ctoDesig = await Designation.findOneAndUpdate(
    { tenantId: tenant._id, code: 'CTO' },
    {
      tenantId: tenant._id,
      title: 'Chief Technology Officer',
      code: 'CTO',
      level: 2,
      isActive: true,
    },
    { upsert: true, new: true }
  );

  const hrManagerDesig = await Designation.findOneAndUpdate(
    { tenantId: tenant._id, code: 'HRM' },
    {
      tenantId: tenant._id,
      title: 'HR Manager',
      code: 'HRM',
      level: 3,
      isActive: true,
    },
    { upsert: true, new: true }
  );

  const developerDesig = await Designation.findOneAndUpdate(
    { tenantId: tenant._id, code: 'DEV' },
    {
      tenantId: tenant._id,
      title: 'Software Developer',
      code: 'DEV',
      level: 5,
      isActive: true,
    },
    { upsert: true, new: true }
  );
  console.log('✅ Designations created');

  // Create leave types
  const leaveTypes = [
    { code: 'AL', name: 'Annual Leave', defaultDays: 20, isPaid: true },
    { code: 'SL', name: 'Sick Leave', defaultDays: 10, isPaid: true },
    { code: 'ML', name: 'Maternity Leave', defaultDays: 90, isPaid: true, applicableGender: 'FEMALE' as const },
    { code: 'PL', name: 'Paternity Leave', defaultDays: 14, isPaid: true, applicableGender: 'MALE' as const },
    { code: 'CL', name: 'Casual Leave', defaultDays: 5, isPaid: true },
    { code: 'UL', name: 'Unpaid Leave', defaultDays: 30, isPaid: false },
  ];

  for (const lt of leaveTypes) {
    await LeaveType.findOneAndUpdate(
      { tenantId: tenant._id, code: lt.code },
      {
        tenantId: tenant._id,
        ...lt,
        requiresApproval: true,
        isActive: true,
      },
      { upsert: true }
    );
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
    await AssetCategory.findOneAndUpdate(
      { tenantId: tenant._id, code: cat.code },
      {
        tenantId: tenant._id,
        ...cat,
        isActive: true,
      },
      { upsert: true }
    );
  }
  console.log('✅ Asset categories created');

  // Hash password
  // Local demo only. CI passes its own random SEED_ADMIN_PASSWORD.
  const adminPassword = process.env.SEED_ADMIN_PASSWORD || 'Admin@123';
  const passwordHash = await bcrypt.hash(adminPassword, 12);

  // Create admin employee
  let adminEmployee = await Employee.findOne({ tenantId: tenant._id, email: 'admin@demo.crmx.com' });
  if (!adminEmployee) {
    adminEmployee = await Employee.create({
      tenantId: tenant._id,
      firstName: 'System',
      lastName: 'Admin',
      email: 'admin@demo.crmx.com',
      employeeNumber: 'EMP001',
      departmentId: itDept._id,
      designationId: ceoDesig._id,
      hireDate: new Date('2020-01-01'),
      status: 'ACTIVE',
    });
  }

  // Create admin user
  let adminUser = await User.findOne({ tenantId: tenant._id, email: 'admin@demo.crmx.com' });
  if (!adminUser) {
    adminUser = await User.create({
      tenantId: tenant._id,
      email: 'admin@demo.crmx.com',
      passwordHash,
      firstName: 'System',
      lastName: 'Admin',
      roleId: superAdminRole!._id,
      employeeId: adminEmployee._id,
      status: 'ACTIVE',
      mustChangePassword: false,
    });
  }
  console.log('✅ Admin user created');
  console.log('   📧 Email: admin@demo.crmx.com');
  console.log(process.env.SEED_ADMIN_PASSWORD ? '   🔑 Password: from SEED_ADMIN_PASSWORD' : '   🔑 Password: Admin@123');

  // Create sample employees
  const sampleEmployees = [
    {
      firstName: 'John',
      lastName: 'Doe',
      email: 'john.doe@demo.crmx.com',
      employeeNumber: 'EMP002',
      departmentId: itDept._id,
      designationId: developerDesig._id,
    },
    {
      firstName: 'Jane',
      lastName: 'Smith',
      email: 'jane.smith@demo.crmx.com',
      employeeNumber: 'EMP003',
      departmentId: hrDept._id,
      designationId: hrManagerDesig._id,
    },
    {
      firstName: 'Mike',
      lastName: 'Johnson',
      email: 'mike.johnson@demo.crmx.com',
      employeeNumber: 'EMP004',
      departmentId: salesDept._id,
      designationId: developerDesig._id,
    },
    {
      firstName: 'Sarah',
      lastName: 'Wilson',
      email: 'sarah.wilson@demo.crmx.com',
      employeeNumber: 'EMP005',
      departmentId: financeDept._id,
      designationId: developerDesig._id,
    },
  ];

  for (const emp of sampleEmployees) {
    let employee = await Employee.findOne({ tenantId: tenant._id, email: emp.email });
    if (!employee) {
      employee = await Employee.create({
        tenantId: tenant._id,
        ...emp,
        hireDate: new Date('2023-01-15'),
        status: 'ACTIVE',
      });
    }

    const existingUser = await User.findOne({ tenantId: tenant._id, email: emp.email });
    if (!existingUser) {
      await User.create({
        tenantId: tenant._id,
        email: emp.email,
        passwordHash,
        firstName: emp.firstName,
        lastName: emp.lastName,
        roleId: emp.departmentId.equals(hrDept._id) ? hrManagerRole!._id : employeeRole!._id,
        employeeId: employee._id,
        status: 'ACTIVE',
        mustChangePassword: true,
      });
    }
  }
  console.log('✅ Sample employees created');

  // Create payroll config
  await PayrollConfig.findOneAndUpdate(
    { tenantId: tenant._id },
    {
      tenantId: tenant._id,
      payFrequency: 'MONTHLY',
      payDay: 25,
      currency: 'INR',
      overtimeMultiplier: 1.5,
      workingDaysPerWeek: 5,
      workingHoursPerDay: 8,
      effectiveFrom: new Date(),
    },
    { upsert: true }
  );
  console.log('✅ Payroll config created');

  // Create sample holidays
  const holidays = [
    { name: "New Year's Day", date: new Date('2024-01-01'), type: 'PUBLIC' as const },
    { name: 'Independence Day', date: new Date('2024-07-04'), type: 'PUBLIC' as const },
    { name: 'Thanksgiving', date: new Date('2024-11-28'), type: 'PUBLIC' as const },
    { name: 'Christmas Day', date: new Date('2024-12-25'), type: 'PUBLIC' as const },
  ];

  for (const holiday of holidays) {
    await Holiday.findOneAndUpdate(
      { tenantId: tenant._id, name: holiday.name },
      {
        tenantId: tenant._id,
        ...holiday,
      },
      { upsert: true }
    );
  }
  console.log('✅ Holidays created');

  // Create sample announcement
  await Announcement.findOneAndUpdate(
    { tenantId: tenant._id, title: 'Welcome to Super CRM! 🎉' },
    {
      tenantId: tenant._id,
      title: 'Welcome to Super CRM! 🎉',
      content: 'Welcome to your new company management platform. Explore all features and let us know if you need any help!',
      type: 'GENERAL',
      priority: 'NORMAL',
      targetAudience: 'ALL',
      authorId: adminUser!._id,
      isActive: true,
      isPinned: true,
    },
    { upsert: true }
  );
  console.log('✅ Welcome announcement created');

  console.log('\n🎉 Database seeding completed successfully!\n');
}

main()
  .catch((e) => {
    console.error('❌ Seeding failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await disconnectDB();
  });
