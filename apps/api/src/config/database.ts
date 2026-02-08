import mongoose from 'mongoose';
import {
  Tenant,
  Role,
  User,
  Session,
  Department,
  Designation,
  Employee,
  LeaveType,
  LeaveRequest,
  LeaveBalance,
  AttendanceRecord,
  PayrollConfig,
  SalaryRecord,
  Payslip,
  AssetCategory,
  Asset,
  DocumentModel,
  Announcement,
  Holiday,
  Workflow,
  WorkflowApproval,
  Notification,
  AuditLog,
  ImportJob,
} from '@super-crm/database';

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb+srv://irfan:123456seven@cluster0.fvab2fw.mongodb.net/?appName=Cluster0';

let isConnected = false;

export async function connectDB(): Promise<typeof mongoose> {
  if (isConnected) {
    return mongoose;
  }

  try {
    const db = await mongoose.connect(MONGODB_URI);
    isConnected = true;
    console.log('✅ MongoDB connected successfully');
    return db;
  } catch (error) {
    console.error('❌ MongoDB connection error:', error);
    throw error;
  }
}

export async function disconnectDB(): Promise<void> {
  if (!isConnected) return;
  
  await mongoose.disconnect();
  isConnected = false;
  console.log('MongoDB disconnected');
}

// Export models for use in routes
export const db = {
  Tenant,
  tenant: Tenant,
  Role,
  role: Role,
  User,
  user: User,
  Session,
  session: Session,
  Department,
  department: Department,
  Designation,
  designation: Designation,
  Employee,
  employee: Employee,
  LeaveType,
  leaveType: LeaveType,
  LeaveRequest,
  leaveRequest: LeaveRequest,
  LeaveBalance,
  leaveBalance: LeaveBalance,
  AttendanceRecord,
  attendanceRecord: AttendanceRecord,
  PayrollConfig,
  payrollConfig: PayrollConfig,
  SalaryRecord,
  salaryRecord: SalaryRecord,
  Payslip,
  payslip: Payslip,
  AssetCategory,
  assetCategory: AssetCategory,
  Asset,
  asset: Asset,
  Document: DocumentModel,
  document: DocumentModel,
  Announcement,
  announcement: Announcement,
  Holiday,
  holiday: Holiday,
  Workflow,
  workflow: Workflow,
  WorkflowApproval,
  workflowApproval: WorkflowApproval,
  Notification,
  notification: Notification,
  AuditLog,
  auditLog: AuditLog,
  ImportJob,
  importJob: ImportJob,
};

// Pagination helper
export async function paginate<T>(
  model: mongoose.Model<T>,
  filter: mongoose.FilterQuery<T> = {},
  page: number = 1,
  limit: number = 20,
  sort: Record<string, 1 | -1> = { createdAt: -1 },
): Promise<{
  data: T[];
  meta: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
    hasNext: boolean;
    hasPrev: boolean;
  };
}> {
  const skip = (page - 1) * limit;

  const [data, total] = await Promise.all([
    model.find(filter).sort(sort).skip(skip).limit(limit).exec(),
    model.countDocuments(filter),
  ]);

  const totalPages = Math.ceil(total / limit);

  return {
    data,
    meta: {
      total,
      page,
      limit,
      totalPages,
      hasNext: page < totalPages,
      hasPrev: page > 1,
    },
  };
}

export { mongoose };

// Backward compatibility alias - routes should migrate to use `db` instead
export const prisma = db;
