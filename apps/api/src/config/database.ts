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
  TaxOpening,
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
  AnalyticsSnapshot,
  FeedbackRequest,
  Goal,
  PerformanceReview,
} from '@super-crm/database';


let isConnected = false;

export async function connectDB(): Promise<typeof mongoose> {
  if (isConnected) {
    return mongoose;
  }

  try {
    const uri = process.env.MONGODB_URI;
    if (!uri) {
      throw new Error('Missing required environment variable: MONGODB_URI');
    }
    const db = await mongoose.connect(uri);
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
  TaxOpening,
  taxOpening: TaxOpening,
  AnalyticsSnapshot,
  FeedbackRequest,
  Goal,
  PerformanceReview,
};

// Pagination helper (Mongoose)
export interface PaginateOptions {
  sort?: Record<string, 1 | -1>;
  populate?: mongoose.PopulateOptions | string | Array<mongoose.PopulateOptions | string>;
  select?: string;
}

export async function paginate<T>(
  model: mongoose.Model<T>,
  filter: mongoose.FilterQuery<T> = {},
  page: number = 1,
  limit: number = 20,
  options: PaginateOptions = {},
): Promise<{
  data: any[];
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
  let query = model.find(filter).sort(options.sort ?? { createdAt: -1 }).skip(skip).limit(limit);
  if (options.select) query = query.select(options.select);
  if (options.populate) query = query.populate(options.populate as any);

  const [data, total] = await Promise.all([
    query.exec(),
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

