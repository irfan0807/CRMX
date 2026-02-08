import mongoose, { Schema, Model } from 'mongoose';
import type { Document as MongoDocument } from 'mongoose';

// ============================================================================
// ENUMS
// ============================================================================
export const SubscriptionTier = ['STARTER', 'PROFESSIONAL', 'ENTERPRISE', 'UNLIMITED'] as const;
export const SubscriptionStatus = ['ACTIVE', 'PAST_DUE', 'CANCELLED', 'SUSPENDED'] as const;
export const UserStatus = ['ACTIVE', 'INACTIVE', 'SUSPENDED', 'PENDING'] as const;
export const Gender = ['MALE', 'FEMALE', 'OTHER', 'PREFER_NOT_TO_SAY'] as const;
export const MaritalStatus = ['SINGLE', 'MARRIED', 'DIVORCED', 'WIDOWED', 'DOMESTIC_PARTNER'] as const;
export const EmploymentType = ['FULL_TIME', 'PART_TIME', 'CONTRACT', 'INTERN', 'TEMPORARY', 'FREELANCE'] as const;
export const EmploymentStatus = ['ACTIVE', 'ON_LEAVE', 'PROBATION', 'NOTICE_PERIOD', 'TERMINATED', 'RESIGNED', 'RETIRED', 'DECEASED'] as const;
export const AttendanceStatus = ['PRESENT', 'ABSENT', 'HALF_DAY', 'LATE', 'EARLY_LEAVE', 'ON_LEAVE', 'HOLIDAY', 'WEEKEND', 'WORK_FROM_HOME'] as const;
export const AttendanceSource = ['MANUAL', 'BIOMETRIC', 'MOBILE_APP', 'WEB_PORTAL', 'INTEGRATION'] as const;
export const HalfDayType = ['FIRST_HALF', 'SECOND_HALF'] as const;
export const LeaveStatus = ['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED', 'REVOKED'] as const;
export const PayFrequency = ['WEEKLY', 'BI_WEEKLY', 'SEMI_MONTHLY', 'MONTHLY'] as const;
export const PayslipStatus = ['DRAFT', 'GENERATED', 'APPROVED', 'PAID', 'CANCELLED'] as const;
export const ReviewStatus = ['DRAFT', 'PENDING_REVIEW', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'] as const;
export const DocumentType = ['CONTRACT', 'ID_PROOF', 'ADDRESS_PROOF', 'EDUCATION', 'EXPERIENCE', 'POLICY', 'PAYSLIP', 'TAX', 'OTHER'] as const;
export const AssetStatus = ['AVAILABLE', 'ASSIGNED', 'MAINTENANCE', 'RETIRED', 'LOST', 'DAMAGED'] as const;
export const AnnouncementType = ['GENERAL', 'POLICY', 'EVENT', 'ALERT', 'UPDATE'] as const;
export const AnnouncementPriority = ['LOW', 'NORMAL', 'HIGH', 'URGENT'] as const;
export const HolidayType = ['PUBLIC', 'COMPANY', 'OPTIONAL', 'RESTRICTED'] as const;
export const WorkflowStatus = ['PENDING', 'IN_PROGRESS', 'APPROVED', 'REJECTED', 'CANCELLED'] as const;
export const ImportStatus = ['PENDING', 'PROCESSING', 'COMPLETED', 'FAILED', 'CANCELLED'] as const;

// ============================================================================
// INTERFACES
// ============================================================================
export interface ITenant extends MongoDocument {
  name: string;
  slug: string;
  domain?: string;
  logo?: string;
  settings: Record<string, any>;
  plan: typeof SubscriptionTier[number];
  subscriptionStatus: typeof SubscriptionStatus[number];
  maxEmployees: number;
  maxAdmins: number;
  billingEmail?: string;
  billingAddress?: Record<string, any>;
  stripeCustomerId?: string;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
  deletedAt?: Date;
}

export interface IRole extends MongoDocument {
  tenantId: mongoose.Types.ObjectId;
  name: string;
  description?: string;
  permissions: string[];
  isSystem: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface IUser extends MongoDocument {
  tenantId: mongoose.Types.ObjectId;
  email: string;
  passwordHash: string;
  firstName: string;
  lastName: string;
  avatar?: string;
  phone?: string;
  status: typeof UserStatus[number];
  emailVerified: boolean;
  emailVerifiedAt?: Date;
  mfaEnabled: boolean;
  mfaSecret?: string;
  resetToken?: string;
  resetTokenExpiry?: Date;
  employeeId?: mongoose.Types.ObjectId;
  roleId: mongoose.Types.ObjectId;
  mustChangePassword: boolean;
  lastLoginAt?: Date;
  lastLoginIp?: string;
  createdAt: Date;
  updatedAt: Date;
  deletedAt?: Date;
}

export interface ISession extends MongoDocument {
  userId: mongoose.Types.ObjectId;
  token: string;
  refreshToken?: string;
  userAgent?: string;
  ipAddress?: string;
  expiresAt: Date;
  createdAt: Date;
}

export interface IDepartment extends MongoDocument {
  tenantId: mongoose.Types.ObjectId;
  name: string;
  code: string;
  description?: string;
  parentId?: mongoose.Types.ObjectId;
  headId?: mongoose.Types.ObjectId;
  costCenter?: string;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface IDesignation extends MongoDocument {
  tenantId: mongoose.Types.ObjectId;
  name: string;
  title: string;
  code: string;
  level: number;
  description?: string;
  minSalary?: number;
  maxSalary?: number;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface IEmployee extends MongoDocument {
  tenantId: mongoose.Types.ObjectId;
  employeeNumber: string;
  firstName: string;
  lastName: string;
  middleName?: string;
  displayName?: string;
  email: string;
  personalEmail?: string;
  phone?: string;
  mobilePhone?: string;
  dateOfBirth?: Date;
  gender?: typeof Gender[number];
  maritalStatus?: typeof MaritalStatus[number];
  nationality?: string;
  bloodGroup?: string;
  departmentId: mongoose.Types.ObjectId;
  designationId?: mongoose.Types.ObjectId;
  managerId?: mongoose.Types.ObjectId;
  employmentType: typeof EmploymentType[number];
  status: typeof EmploymentStatus[number];
  hireDate: Date;
  probationEndDate?: Date;
  confirmationDate?: Date;
  terminationDate?: Date;
  lastWorkingDay?: Date;
  workLocationId?: mongoose.Types.ObjectId;
  remoteWork: boolean;
  currentAddress?: Record<string, any>;
  permanentAddress?: Record<string, any>;
  bankName?: string;
  bankAccountNumber?: string;
  bankRoutingNumber?: string;
  bankIban?: string;
  bankSwift?: string;
  taxId?: string;
  taxFilingStatus?: string;
  emergencyContact?: Record<string, any>;
  avatar?: string;
  bio?: string;
  customFields: Record<string, any>;
  tags: string[];
  sapEmployeeId?: string;
  externalIds: Record<string, any>;
  createdAt: Date;
  updatedAt: Date;
  deletedAt?: Date;
}

export interface ILeaveType extends MongoDocument {
  tenantId: mongoose.Types.ObjectId;
  name: string;
  code: string;
  description?: string;
  defaultDays: number;
  maxDays?: number;
  isPaid: boolean;
  requiresApproval: boolean;
  requiresDocument: boolean;
  minDaysNotice: number;
  maxConsecutive?: number;
  allowCarryForward: boolean;
  maxCarryForward?: number;
  allowEncashment: boolean;
  encashmentRate?: number;
  applicableGender?: typeof Gender[number];
  color: string;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface ILeaveRequest extends MongoDocument {
  tenantId: mongoose.Types.ObjectId;
  employeeId: mongoose.Types.ObjectId;
  leaveTypeId: mongoose.Types.ObjectId;
  startDate: Date;
  endDate: Date;
  isHalfDay: boolean;
  halfDayType?: typeof HalfDayType[number];
  totalDays: number;
  reason?: string;
  status: typeof LeaveStatus[number];
  approverId?: mongoose.Types.ObjectId;
  approverComment?: string;
  approvedAt?: Date;
  documents: string[];
  cancelReason?: string;
  cancelledAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface ILeaveBalance extends MongoDocument {
  tenantId: mongoose.Types.ObjectId;
  employeeId: mongoose.Types.ObjectId;
  leaveTypeId: mongoose.Types.ObjectId;
  year: number;
  allocated: number;
  used: number;
  pending: number;
  carryForward: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface IAttendanceRecord extends MongoDocument {
  tenantId: mongoose.Types.ObjectId;
  employeeId: mongoose.Types.ObjectId;
  date: Date;
  clockIn?: Date;
  clockOut?: Date;
  breakStart?: Date;
  breakEnd?: Date;
  totalBreak?: number;
  workHours?: number;
  overtime?: number;
  status: typeof AttendanceStatus[number];
  clockInLocation?: Record<string, any>;
  clockOutLocation?: Record<string, any>;
  source: typeof AttendanceSource[number];
  deviceId?: string;
  notes?: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface IPayrollConfig extends MongoDocument {
  tenantId: mongoose.Types.ObjectId;
  name?: string;
  country?: string;
  currency: string;
  payFrequency: typeof PayFrequency[number];
  payDay: number;
  overtimeMultiplier: number;
  workingDaysPerWeek: number;
  workingHoursPerDay: number;
  effectiveFrom: Date;
  effectiveTo?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface ISalaryRecord extends MongoDocument {
  tenantId: mongoose.Types.ObjectId;
  employeeId: mongoose.Types.ObjectId;
  basicSalary: number;
  currency: string;
  effectiveFrom: Date;
  effectiveTo?: Date;
  components: Record<string, any>[];
  createdAt: Date;
  updatedAt: Date;
}

export interface IPayslip extends MongoDocument {
  tenantId: mongoose.Types.ObjectId;
  employeeId: mongoose.Types.ObjectId;
  payPeriodStart: Date;
  payPeriodEnd: Date;
  basicSalary: number;
  grossSalary: number;
  netSalary: number;
  totalDeductions: number;
  earnings: Record<string, any>[];
  deductions: Record<string, any>[];
  status: typeof PayslipStatus[number];
  paidAt?: Date;
  paymentReference?: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface IAssetCategory extends MongoDocument {
  tenantId: mongoose.Types.ObjectId;
  name: string;
  code: string;
  description?: string;
  icon?: string;
  usefulLife?: number;
  depreciationRate?: number;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface IAsset extends MongoDocument {
  tenantId: mongoose.Types.ObjectId;
  categoryId: mongoose.Types.ObjectId;
  name: string;
  assetTag: string;
  serialNumber?: string;
  description?: string;
  purchaseDate?: Date;
  purchasePrice?: number;
  currentValue?: number;
  status: typeof AssetStatus[number];
  assignedToId?: mongoose.Types.ObjectId;
  assignedAt?: Date;
  location?: string;
  notes?: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface IDocument extends MongoDocument {
  tenantId: mongoose.Types.ObjectId;
  employeeId?: mongoose.Types.ObjectId;
  name: string;
  type: typeof DocumentType[number];
  fileUrl: string;
  fileSize?: number;
  mimeType?: string;
  description?: string;
  expiryDate?: Date;
  isVerified: boolean;
  verifiedAt?: Date;
  verifiedBy?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

export interface IAnnouncement extends MongoDocument {
  tenantId: mongoose.Types.ObjectId;
  title: string;
  content: string;
  type: typeof AnnouncementType[number];
  priority: typeof AnnouncementPriority[number];
  targetAudience: string;
  targetDepartments?: mongoose.Types.ObjectId[];
  authorId: mongoose.Types.ObjectId;
  publishAt?: Date;
  expiresAt?: Date;
  isActive: boolean;
  isPinned: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface IHoliday extends MongoDocument {
  tenantId: mongoose.Types.ObjectId;
  name: string;
  date: Date;
  type: typeof HolidayType[number];
  description?: string;
  isRecurring: boolean;
  applicableDepartments?: mongoose.Types.ObjectId[];
  createdAt: Date;
  updatedAt: Date;
}

export interface IWorkflow extends MongoDocument {
  tenantId: mongoose.Types.ObjectId;
  name: string;
  type: string;
  entityType: string;
  entityId: mongoose.Types.ObjectId;
  requesterId: mongoose.Types.ObjectId;
  currentStep: number;
  status: typeof WorkflowStatus[number];
  steps: Record<string, any>[];
  data: Record<string, any>;
  completedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface IAuditLog extends MongoDocument {
  tenantId: mongoose.Types.ObjectId;
  userId?: mongoose.Types.ObjectId;
  action: string;
  entityType: string;
  entityId?: string;
  oldValues?: Record<string, any>;
  newValues?: Record<string, any>;
  ipAddress?: string;
  userAgent?: string;
  metadata?: Record<string, any>;
  createdAt: Date;
}

export interface IImportJob extends MongoDocument {
  tenantId: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  type: string;
  fileName: string;
  fileUrl: string;
  status: typeof ImportStatus[number];
  totalRows: number;
  processedRows: number;
  successRows: number;
  failedRows: number;
  importErrors: Record<string, any>[];
  startedAt?: Date;
  completedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

// ============================================================================
// SCHEMAS
// ============================================================================

const TenantSchema = new Schema<ITenant>({
  name: { type: String, required: true },
  slug: { type: String, required: true, unique: true },
  domain: { type: String, unique: true, sparse: true },
  logo: String,
  settings: { type: Schema.Types.Mixed, default: {} },
  plan: { type: String, enum: SubscriptionTier, default: 'STARTER' },
  subscriptionStatus: { type: String, enum: SubscriptionStatus, default: 'ACTIVE' },
  maxEmployees: { type: Number, default: 50 },
  maxAdmins: { type: Number, default: 5 },
  billingEmail: String,
  billingAddress: Schema.Types.Mixed,
  stripeCustomerId: { type: String, unique: true, sparse: true },
  isActive: { type: Boolean, default: true },
  deletedAt: Date,
}, { timestamps: true });

const RoleSchema = new Schema<IRole>({
  tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
  name: { type: String, required: true },
  description: String,
  permissions: [{ type: String }],
  isSystem: { type: Boolean, default: false },
}, { timestamps: true });
RoleSchema.index({ tenantId: 1, name: 1 }, { unique: true });

const UserSchema = new Schema<IUser>({
  tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
  email: { type: String, required: true },
  passwordHash: { type: String, required: true },
  firstName: { type: String, required: true },
  lastName: { type: String, required: true },
  avatar: String,
  phone: String,
  status: { type: String, enum: UserStatus, default: 'ACTIVE' },
  emailVerified: { type: Boolean, default: false },
  emailVerifiedAt: Date,
  mfaEnabled: { type: Boolean, default: false },
  mfaSecret: String,
  resetToken: String,
  resetTokenExpiry: Date,
  employeeId: { type: Schema.Types.ObjectId, ref: 'Employee' },
  roleId: { type: Schema.Types.ObjectId, ref: 'Role', required: true },
  mustChangePassword: { type: Boolean, default: false },
  lastLoginAt: Date,
  lastLoginIp: String,
  deletedAt: Date,
}, { timestamps: true });
UserSchema.index({ tenantId: 1, email: 1 }, { unique: true });
UserSchema.index({ email: 1 });

const SessionSchema = new Schema<ISession>({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  token: { type: String, required: true, unique: true },
  refreshToken: { type: String, unique: true, sparse: true },
  userAgent: String,
  ipAddress: String,
  expiresAt: { type: Date, required: true },
}, { timestamps: true });

const DepartmentSchema = new Schema<IDepartment>({
  tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
  name: { type: String, required: true },
  code: { type: String, required: true },
  description: String,
  parentId: { type: Schema.Types.ObjectId, ref: 'Department' },
  headId: { type: Schema.Types.ObjectId, ref: 'Employee' },
  costCenter: String,
  isActive: { type: Boolean, default: true },
}, { timestamps: true });
DepartmentSchema.index({ tenantId: 1, code: 1 }, { unique: true });

const DesignationSchema = new Schema<IDesignation>({
  tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
  name: String,
  title: { type: String, required: true },
  code: { type: String, required: true },
  level: { type: Number, default: 1 },
  description: String,
  minSalary: Number,
  maxSalary: Number,
  isActive: { type: Boolean, default: true },
}, { timestamps: true });
DesignationSchema.index({ tenantId: 1, code: 1 }, { unique: true });

const EmployeeSchema = new Schema<IEmployee>({
  tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
  employeeNumber: { type: String, required: true },
  firstName: { type: String, required: true },
  lastName: { type: String, required: true },
  middleName: String,
  displayName: String,
  email: { type: String, required: true },
  personalEmail: String,
  phone: String,
  mobilePhone: String,
  dateOfBirth: Date,
  gender: { type: String, enum: Gender },
  maritalStatus: { type: String, enum: MaritalStatus },
  nationality: String,
  bloodGroup: String,
  departmentId: { type: Schema.Types.ObjectId, ref: 'Department', required: true },
  designationId: { type: Schema.Types.ObjectId, ref: 'Designation' },
  managerId: { type: Schema.Types.ObjectId, ref: 'Employee' },
  employmentType: { type: String, enum: EmploymentType, default: 'FULL_TIME' },
  status: { type: String, enum: EmploymentStatus, default: 'ACTIVE' },
  hireDate: { type: Date, required: true },
  probationEndDate: Date,
  confirmationDate: Date,
  terminationDate: Date,
  lastWorkingDay: Date,
  workLocationId: { type: Schema.Types.ObjectId, ref: 'WorkLocation' },
  remoteWork: { type: Boolean, default: false },
  currentAddress: Schema.Types.Mixed,
  permanentAddress: Schema.Types.Mixed,
  bankName: String,
  bankAccountNumber: String,
  bankRoutingNumber: String,
  bankIban: String,
  bankSwift: String,
  taxId: String,
  taxFilingStatus: String,
  emergencyContact: Schema.Types.Mixed,
  avatar: String,
  bio: String,
  customFields: { type: Schema.Types.Mixed, default: {} },
  tags: [{ type: String }],
  sapEmployeeId: String,
  externalIds: { type: Schema.Types.Mixed, default: {} },
  deletedAt: Date,
}, { timestamps: true });
EmployeeSchema.index({ tenantId: 1, employeeNumber: 1 }, { unique: true });
EmployeeSchema.index({ tenantId: 1, email: 1 }, { unique: true });
EmployeeSchema.index({ departmentId: 1 });
EmployeeSchema.index({ managerId: 1 });

const LeaveTypeSchema = new Schema<ILeaveType>({
  tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
  name: { type: String, required: true },
  code: { type: String, required: true },
  description: String,
  defaultDays: { type: Number, required: true },
  maxDays: Number,
  isPaid: { type: Boolean, default: true },
  requiresApproval: { type: Boolean, default: true },
  requiresDocument: { type: Boolean, default: false },
  minDaysNotice: { type: Number, default: 0 },
  maxConsecutive: Number,
  allowCarryForward: { type: Boolean, default: false },
  maxCarryForward: Number,
  allowEncashment: { type: Boolean, default: false },
  encashmentRate: Number,
  applicableGender: { type: String, enum: Gender },
  color: { type: String, default: '#3B82F6' },
  isActive: { type: Boolean, default: true },
}, { timestamps: true });
LeaveTypeSchema.index({ tenantId: 1, code: 1 }, { unique: true });

const LeaveRequestSchema = new Schema<ILeaveRequest>({
  tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
  employeeId: { type: Schema.Types.ObjectId, ref: 'Employee', required: true },
  leaveTypeId: { type: Schema.Types.ObjectId, ref: 'LeaveType', required: true },
  startDate: { type: Date, required: true },
  endDate: { type: Date, required: true },
  isHalfDay: { type: Boolean, default: false },
  halfDayType: { type: String, enum: HalfDayType },
  totalDays: { type: Number, required: true },
  reason: String,
  status: { type: String, enum: LeaveStatus, default: 'PENDING' },
  approverId: { type: Schema.Types.ObjectId, ref: 'User' },
  approverComment: String,
  approvedAt: Date,
  documents: [{ type: String }],
  cancelReason: String,
  cancelledAt: Date,
}, { timestamps: true });
LeaveRequestSchema.index({ tenantId: 1 });
LeaveRequestSchema.index({ employeeId: 1 });
LeaveRequestSchema.index({ status: 1 });

const LeaveBalanceSchema = new Schema<ILeaveBalance>({
  tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
  employeeId: { type: Schema.Types.ObjectId, ref: 'Employee', required: true },
  leaveTypeId: { type: Schema.Types.ObjectId, ref: 'LeaveType', required: true },
  year: { type: Number, required: true },
  allocated: { type: Number, required: true },
  used: { type: Number, default: 0 },
  pending: { type: Number, default: 0 },
  carryForward: { type: Number, default: 0 },
}, { timestamps: true });
LeaveBalanceSchema.index({ employeeId: 1, leaveTypeId: 1, year: 1 }, { unique: true });

const AttendanceRecordSchema = new Schema<IAttendanceRecord>({
  tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
  employeeId: { type: Schema.Types.ObjectId, ref: 'Employee', required: true },
  date: { type: Date, required: true },
  clockIn: Date,
  clockOut: Date,
  breakStart: Date,
  breakEnd: Date,
  totalBreak: Number,
  workHours: Number,
  overtime: Number,
  status: { type: String, enum: AttendanceStatus, default: 'PRESENT' },
  clockInLocation: Schema.Types.Mixed,
  clockOutLocation: Schema.Types.Mixed,
  source: { type: String, enum: AttendanceSource, default: 'MANUAL' },
  deviceId: String,
  notes: String,
}, { timestamps: true });
AttendanceRecordSchema.index({ employeeId: 1, date: 1 }, { unique: true });

const PayrollConfigSchema = new Schema<IPayrollConfig>({
  tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
  name: String,
  country: String,
  currency: { type: String, default: 'USD' },
  payFrequency: { type: String, enum: PayFrequency, default: 'MONTHLY' },
  payDay: { type: Number, default: 1 },
  overtimeMultiplier: { type: Number, default: 1.5 },
  workingDaysPerWeek: { type: Number, default: 5 },
  workingHoursPerDay: { type: Number, default: 8 },
  effectiveFrom: { type: Date, required: true },
  effectiveTo: Date,
}, { timestamps: true });

const SalaryRecordSchema = new Schema<ISalaryRecord>({
  tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
  employeeId: { type: Schema.Types.ObjectId, ref: 'Employee', required: true },
  basicSalary: { type: Number, required: true },
  currency: { type: String, default: 'USD' },
  effectiveFrom: { type: Date, required: true },
  effectiveTo: Date,
  components: [Schema.Types.Mixed],
}, { timestamps: true });

const PayslipSchema = new Schema<IPayslip>({
  tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
  employeeId: { type: Schema.Types.ObjectId, ref: 'Employee', required: true },
  payPeriodStart: { type: Date, required: true },
  payPeriodEnd: { type: Date, required: true },
  basicSalary: { type: Number, required: true },
  grossSalary: { type: Number, required: true },
  netSalary: { type: Number, required: true },
  totalDeductions: { type: Number, default: 0 },
  earnings: [Schema.Types.Mixed],
  deductions: [Schema.Types.Mixed],
  status: { type: String, enum: PayslipStatus, default: 'DRAFT' },
  paidAt: Date,
  paymentReference: String,
}, { timestamps: true });

const AssetCategorySchema = new Schema<IAssetCategory>({
  tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
  name: { type: String, required: true },
  code: { type: String, required: true },
  description: String,
  icon: String,
  usefulLife: Number,
  depreciationRate: Number,
  isActive: { type: Boolean, default: true },
}, { timestamps: true });
AssetCategorySchema.index({ tenantId: 1, code: 1 }, { unique: true });

const AssetSchema = new Schema<IAsset>({
  tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
  categoryId: { type: Schema.Types.ObjectId, ref: 'AssetCategory', required: true },
  name: { type: String, required: true },
  assetTag: { type: String, required: true },
  serialNumber: String,
  description: String,
  purchaseDate: Date,
  purchasePrice: Number,
  currentValue: Number,
  status: { type: String, enum: AssetStatus, default: 'AVAILABLE' },
  assignedToId: { type: Schema.Types.ObjectId, ref: 'Employee' },
  assignedAt: Date,
  location: String,
  notes: String,
}, { timestamps: true });
AssetSchema.index({ tenantId: 1, assetTag: 1 }, { unique: true });

const DocumentSchema = new Schema<IDocument>({
  tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
  employeeId: { type: Schema.Types.ObjectId, ref: 'Employee' },
  name: { type: String, required: true },
  type: { type: String, enum: DocumentType, default: 'OTHER' },
  fileUrl: { type: String, required: true },
  fileSize: Number,
  mimeType: String,
  description: String,
  expiryDate: Date,
  isVerified: { type: Boolean, default: false },
  verifiedAt: Date,
  verifiedBy: { type: Schema.Types.ObjectId, ref: 'User' },
}, { timestamps: true });

const AnnouncementSchema = new Schema<IAnnouncement>({
  tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
  title: { type: String, required: true },
  content: { type: String, required: true },
  type: { type: String, enum: AnnouncementType, default: 'GENERAL' },
  priority: { type: String, enum: AnnouncementPriority, default: 'NORMAL' },
  targetAudience: { type: String, default: 'ALL' },
  targetDepartments: [{ type: Schema.Types.ObjectId, ref: 'Department' }],
  authorId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  publishAt: Date,
  expiresAt: Date,
  isActive: { type: Boolean, default: true },
  isPinned: { type: Boolean, default: false },
}, { timestamps: true });

const HolidaySchema = new Schema<IHoliday>({
  tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
  name: { type: String, required: true },
  date: { type: Date, required: true },
  type: { type: String, enum: HolidayType, default: 'PUBLIC' },
  description: String,
  isRecurring: { type: Boolean, default: false },
  applicableDepartments: [{ type: Schema.Types.ObjectId, ref: 'Department' }],
}, { timestamps: true });

const WorkflowSchema = new Schema<IWorkflow>({
  tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
  name: { type: String, required: true },
  type: { type: String, required: true },
  entityType: { type: String, required: true },
  entityId: { type: Schema.Types.ObjectId, required: true },
  requesterId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  currentStep: { type: Number, default: 0 },
  status: { type: String, enum: WorkflowStatus, default: 'PENDING' },
  steps: [Schema.Types.Mixed],
  data: { type: Schema.Types.Mixed, default: {} },
  completedAt: Date,
}, { timestamps: true });

// ============================================================================
// WORKFLOW APPROVAL INTERFACES & SCHEMA
// ============================================================================
export interface IWorkflowApproval extends MongoDocument {
  tenantId: mongoose.Types.ObjectId;
  workflowId: mongoose.Types.ObjectId;
  stepOrder: number;
  approverId: mongoose.Types.ObjectId;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  comments?: string;
  approvedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const WorkflowApprovalSchema = new Schema<IWorkflowApproval>({
  tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
  workflowId: { type: Schema.Types.ObjectId, ref: 'Workflow', required: true },
  stepOrder: { type: Number, required: true },
  approverId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  status: { type: String, enum: ['PENDING', 'APPROVED', 'REJECTED'], default: 'PENDING' },
  comments: String,
  approvedAt: Date,
}, { timestamps: true });
WorkflowApprovalSchema.index({ workflowId: 1, stepOrder: 1 });

// ============================================================================
// NOTIFICATION INTERFACES & SCHEMA
// ============================================================================
export interface INotification extends MongoDocument {
  tenantId: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  type: string;
  title: string;
  message: string;
  data?: Record<string, any>;
  read: boolean;
  readAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const NotificationSchema = new Schema<INotification>({
  tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  type: { type: String, required: true },
  title: { type: String, required: true },
  message: { type: String, required: true },
  data: Schema.Types.Mixed,
  read: { type: Boolean, default: false },
  readAt: Date,
}, { timestamps: true });
NotificationSchema.index({ userId: 1, read: 1, createdAt: -1 });

const AuditLogSchema = new Schema<IAuditLog>({
  tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
  userId: { type: Schema.Types.ObjectId, ref: 'User' },
  action: { type: String, required: true },
  entityType: { type: String, required: true },
  entityId: String,
  oldValues: Schema.Types.Mixed,
  newValues: Schema.Types.Mixed,
  ipAddress: String,
  userAgent: String,
  metadata: Schema.Types.Mixed,
}, { timestamps: { createdAt: true, updatedAt: false } });
AuditLogSchema.index({ tenantId: 1, createdAt: -1 });

const ImportJobSchema = new Schema<IImportJob>({
  tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  type: { type: String, required: true },
  fileName: { type: String, required: true },
  fileUrl: { type: String, required: true },
  status: { type: String, enum: ImportStatus, default: 'PENDING' },
  totalRows: { type: Number, default: 0 },
  processedRows: { type: Number, default: 0 },
  successRows: { type: Number, default: 0 },
  failedRows: { type: Number, default: 0 },
  importErrors: [Schema.Types.Mixed],
  startedAt: Date,
  completedAt: Date,
}, { timestamps: true });

// ============================================================================
// MODELS
// ============================================================================
export const Tenant = mongoose.models.Tenant || mongoose.model<ITenant>('Tenant', TenantSchema);
export const Role = mongoose.models.Role || mongoose.model<IRole>('Role', RoleSchema);
export const User = mongoose.models.User || mongoose.model<IUser>('User', UserSchema);
export const Session = mongoose.models.Session || mongoose.model<ISession>('Session', SessionSchema);
export const Department = mongoose.models.Department || mongoose.model<IDepartment>('Department', DepartmentSchema);
export const Designation = mongoose.models.Designation || mongoose.model<IDesignation>('Designation', DesignationSchema);
export const Employee = mongoose.models.Employee || mongoose.model<IEmployee>('Employee', EmployeeSchema);
export const LeaveType = mongoose.models.LeaveType || mongoose.model<ILeaveType>('LeaveType', LeaveTypeSchema);
export const LeaveRequest = mongoose.models.LeaveRequest || mongoose.model<ILeaveRequest>('LeaveRequest', LeaveRequestSchema);
export const LeaveBalance = mongoose.models.LeaveBalance || mongoose.model<ILeaveBalance>('LeaveBalance', LeaveBalanceSchema);
export const AttendanceRecord = mongoose.models.AttendanceRecord || mongoose.model<IAttendanceRecord>('AttendanceRecord', AttendanceRecordSchema);
export const PayrollConfig = mongoose.models.PayrollConfig || mongoose.model<IPayrollConfig>('PayrollConfig', PayrollConfigSchema);
export const SalaryRecord = mongoose.models.SalaryRecord || mongoose.model<ISalaryRecord>('SalaryRecord', SalaryRecordSchema);
export const Payslip = mongoose.models.Payslip || mongoose.model<IPayslip>('Payslip', PayslipSchema);
export const AssetCategory = mongoose.models.AssetCategory || mongoose.model<IAssetCategory>('AssetCategory', AssetCategorySchema);
export const Asset = mongoose.models.Asset || mongoose.model<IAsset>('Asset', AssetSchema);
export const DocumentModel = mongoose.models.Document || mongoose.model<IDocument>('Document', DocumentSchema);
export const Announcement = mongoose.models.Announcement || mongoose.model<IAnnouncement>('Announcement', AnnouncementSchema);
export const Holiday = mongoose.models.Holiday || mongoose.model<IHoliday>('Holiday', HolidaySchema);
export const Workflow = mongoose.models.Workflow || mongoose.model<IWorkflow>('Workflow', WorkflowSchema);
export const WorkflowApproval = mongoose.models.WorkflowApproval || mongoose.model<IWorkflowApproval>('WorkflowApproval', WorkflowApprovalSchema);
export const Notification = mongoose.models.Notification || mongoose.model<INotification>('Notification', NotificationSchema);
export const AuditLog = mongoose.models.AuditLog || mongoose.model<IAuditLog>('AuditLog', AuditLogSchema);
export const ImportJob = mongoose.models.ImportJob || mongoose.model<IImportJob>('ImportJob', ImportJobSchema);
