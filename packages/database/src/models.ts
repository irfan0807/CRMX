import mongoose, { Schema, Model } from 'mongoose';
import type { Document as MongoDocument } from 'mongoose';

// Include virtuals (the `id` string and populated relations such as `department`
// or `approvals`) when documents are serialised with res.json() or toObject().
mongoose.set('toJSON', { virtuals: true });
mongoose.set('toObject', { virtuals: true });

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
export const DocumentCategory = ['PERSONAL', 'CONTRACT', 'CERTIFICATE', 'IDENTIFICATION', 'EDUCATION', 'MEDICAL', 'LEGAL', 'FINANCIAL', 'PERFORMANCE', 'TRAINING', 'OTHER'] as const;
export const DocumentStatus = ['ACTIVE', 'DELETED'] as const;
export const AssetStatus = ['AVAILABLE', 'ASSIGNED', 'IN_USE', 'MAINTENANCE', 'RETIRED', 'LOST', 'DAMAGED'] as const;
export const AnnouncementType = ['GENERAL', 'URGENT', 'EVENT', 'UPDATE', 'CELEBRATION', 'POLICY'] as const;
export const AnnouncementPriority = ['LOW', 'NORMAL', 'HIGH', 'URGENT'] as const;
export const HolidayType = ['PUBLIC', 'COMPANY', 'OPTIONAL', 'RESTRICTED', 'REGIONAL'] as const;
export const WorkflowStatus = ['PENDING', 'IN_PROGRESS', 'APPROVED', 'REJECTED', 'CANCELLED'] as const;
export const ImportStatus = ['PENDING', 'PROCESSING', 'COMPLETED', 'PARTIAL', 'FAILED', 'CANCELLED'] as const;

// ============================================================================
// INTERFACES
// ============================================================================
export interface ITenant extends MongoDocument {
  name: string;
  slug: string;
  domain?: string;
  logo?: string;
  settings: Record<string, any>;
  subscriptionTier: typeof SubscriptionTier[number];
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
  passwordChangedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
  deletedAt?: Date;
  // Populated relations (see virtuals on UserSchema)
  role?: IRole;
  tenant?: ITenant;
  employee?: IEmployee;
}

export interface ISession extends MongoDocument {
  userId: mongoose.Types.ObjectId;
  refreshToken?: string;
  isValid: boolean;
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
  parent?: IDepartment;
  children?: IDepartment[];
  employees?: IEmployee[];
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

export interface IPerformanceReview extends MongoDocument {
  tenantId: mongoose.Types.ObjectId;
  employeeId: mongoose.Types.ObjectId;
  reviewerId: mongoose.Types.ObjectId;
  reviewType: 'ANNUAL' | 'SEMI_ANNUAL' | 'QUARTERLY' | 'PROBATION' | 'PROJECT' | 'SPECIAL';
  reviewPeriod: string;
  dueDate: Date;
  status: 'PENDING' | 'IN_PROGRESS' | 'SUBMITTED' | 'ACKNOWLEDGED' | 'COMPLETED' | 'CANCELLED';
  goals: any[];
  competencies: any[];
  achievements?: string;
  areasOfImprovement?: string;
  managerComments?: string;
  overallRating?: number;
  recommendations?: string;
  employeeComments?: string;
  submittedAt?: Date;
  acknowledgedAt?: Date;
  completedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
  employee?: IEmployee;
  reviewer?: IEmployee;
}

export interface IIntegration extends MongoDocument {
  tenantId: mongoose.Types.ObjectId;
  type: 'SAP' | 'SALESFORCE' | 'QUICKBOOKS' | 'XERO' | 'SLACK' | 'TEAMS' | 'GOOGLE_WORKSPACE' | 'AZURE_AD' | 'CUSTOM_API';
  name: string;
  description?: string;
  credentials: Record<string, any>;
  settings: Record<string, any>;
  fieldMappings: Record<string, any>;
  syncFrequency: string;
  status: 'PENDING' | 'ACTIVE' | 'ERROR' | 'DISABLED';
  isActive: boolean;
  lastSyncAt?: Date;
  lastError?: string;
  createdAt: Date;
  updatedAt: Date;
  syncLogs?: ISyncLog[];
}

export interface ISyncLog extends MongoDocument {
  tenantId: mongoose.Types.ObjectId;
  integrationId: mongoose.Types.ObjectId;
  direction: 'PULL' | 'PUSH';
  status: 'IN_PROGRESS' | 'SUCCESS' | 'PARTIAL' | 'FAILED';
  startedAt: Date;
  completedAt?: Date;
  triggeredBy?: mongoose.Types.ObjectId;
  recordsProcessed: number;
  recordsCreated: number;
  recordsUpdated: number;
  recordsFailed: number;
  errorMessages?: string[];
  createdAt: Date;
  updatedAt: Date;
}

export interface IPolicy extends MongoDocument {
  tenantId: mongoose.Types.ObjectId;
  title: string;
  content: string;
  category: 'HR' | 'FINANCE' | 'IT' | 'OPERATIONS' | 'COMPLIANCE' | 'SAFETY' | 'GENERAL';
  version: string;
  effectiveDate: Date;
  attachments: any[];
  createdById: mongoose.Types.ObjectId;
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
  locationId?: string;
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
  /** India: income tax regime the employee chose for the year (NEW is the default). */
  taxRegime?: 'NEW' | 'OLD';
  /** India, old regime only: yearly declared deductions (80C excluding PF, and others such as 80D). */
  // rentPaidAnnual and rentCity feed the HRA exemption (old regime only)
  taxDeclarations?: { section80C?: number; otherDeductions?: number; rentPaidAnnual?: number; rentCity?: string };
  emergencyContact?: Record<string, any>;
  avatar?: string;
  bio?: string;
  customFields: Record<string, any>;
  tags: string[];
  sapEmployeeId?: string;
  externalId?: string;
  externalIds: Record<string, any>;
  createdAt: Date;
  updatedAt: Date;
  deletedAt?: Date;
  // Populated relations (see virtuals on EmployeeSchema)
  department?: IDepartment;
  designation?: IDesignation;
  manager?: IEmployee;
  directReports?: IEmployee[];
  salaryRecords?: any[];
  leaveBalances?: any[];
  user?: IUser;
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
  overtimeEnabled?: boolean;
  statutory?: Record<string, any>;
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
  status: 'ACTIVE' | 'SUPERSEDED';
  reason?: string;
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
  currency?: string;
  paidDays?: number;
  lossOfPayDays?: number;
  /** Income tax (TDS) taken in this payslip; also listed in deductions. */
  incomeTax?: number;
  createdAt: Date;
  updatedAt: Date;
}

/**
 * Salary and tax from earlier in the financial year that CRMX did not pay, such as months
 * paid by a company's old payroll system or a previous employer. Used to work out TDS.
 */
export interface ITaxOpening extends MongoDocument {
  tenantId: mongoose.Types.ObjectId;
  employeeId: mongoose.Types.ObjectId;
  financialYear: string; // e.g. 2026-27
  grossSalary: number;
  incomeTaxDeducted: number;
  professionalTax?: number;
  employeePf?: number;
  basicSalary?: number; // for the HRA exemption
  hraReceived?: number;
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
  manufacturer?: string;
  modelNumber?: string;
  warrantyExpiry?: Date;
  locationId?: string;
  specifications: Record<string, any>;
  condition?: string;
  assignmentHistory: any[];
  maintenanceHistory: any[];
  lastMaintenanceDate?: Date;
  retiredAt?: Date;
  retiredReason?: string;
  notes?: string;
  createdAt: Date;
  updatedAt: Date;
  category?: IAssetCategory;
  assignedTo?: IEmployee;
}

export interface IDocument extends MongoDocument {
  tenantId: mongoose.Types.ObjectId;
  employeeId?: mongoose.Types.ObjectId;
  name: string;
  description?: string;
  category: typeof DocumentCategory[number];
  fileName: string;
  fileType: string;
  fileSize?: number;
  filePath: string;
  fileUrl: string;
  entityType?: string;
  entityId?: string;
  expiryDate?: Date;
  isConfidential: boolean;
  tags: string[];
  uploadedById?: mongoose.Types.ObjectId;
  status: typeof DocumentStatus[number];
  isVerified: boolean;
  verifiedAt?: Date;
  verifiedBy?: mongoose.Types.ObjectId;
  deletedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
  employee?: IEmployee;
  uploadedBy?: IUser;
}

export interface IAnnouncement extends MongoDocument {
  tenantId: mongoose.Types.ObjectId;
  title: string;
  content: string;
  type: typeof AnnouncementType[number];
  priority: typeof AnnouncementPriority[number];
  targetAudience: string;
  targetDepartments?: mongoose.Types.ObjectId[];
  targetLocations?: string[];
  attachments?: any[];
  authorId: mongoose.Types.ObjectId;
  publishAt?: Date;
  expiresAt?: Date;
  isActive: boolean;
  isPinned: boolean;
  requireAcknowledgment: boolean;
  acknowledgments: Array<{ userId: string; acknowledgedAt: string }>;
  viewCount: number;
  deletedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
  author?: IUser;
}

export interface IHoliday extends MongoDocument {
  tenantId: mongoose.Types.ObjectId;
  name: string;
  date: Date;
  type: typeof HolidayType[number];
  description?: string;
  isRecurring: boolean;
  applicableDepartments?: mongoose.Types.ObjectId[];
  applicableLocations?: string[];
  createdAt: Date;
  updatedAt: Date;
}

export interface IWorkflow extends MongoDocument {
  tenantId: mongoose.Types.ObjectId;
  type: string;
  title: string;
  description?: string;
  entityType?: string;
  entityId?: string;
  data: Record<string, any>;
  initiatorId: mongoose.Types.ObjectId;
  status: typeof WorkflowStatus[number];
  currentStep: number;
  totalSteps: number;
  isSequential: boolean;
  completedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
  initiator?: IUser;
  approvals?: IWorkflowApproval[];
}

export interface IAuditLog extends MongoDocument {
  tenantId: mongoose.Types.ObjectId;
  userId?: mongoose.Types.ObjectId;
  action: string;
  entityType: string;
  entityId?: string;
  description?: string;
  oldValues?: Record<string, any>;
  newValues?: Record<string, any>;
  ipAddress?: string;
  userAgent?: string;
  metadata?: Record<string, any>;
  createdAt: Date;
  user?: IUser;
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

// ============================================================================
// AGGREGATE ID CASTING
// find() turns an id string into an ObjectId by itself; aggregate() does not,
// so a $match on tenantId: "<string>" quietly matches nothing. This plugin casts
// id strings in the $match stages at the start of every pipeline (before any
// stage that changes the shape of the documents).
// ============================================================================
const SHAPE_CHANGING = ['$group', '$project', '$lookup', '$unwind', '$replaceRoot', '$replaceWith', '$addFields', '$set', '$unset', '$bucket', '$bucketAuto', '$facet', '$graphLookup', '$unionWith', '$count', '$sortByCount'];
const toId = (v: any) => (typeof v === 'string' && mongoose.isValidObjectId(v) && /^[a-f0-9]{24}$/i.test(v) ? new mongoose.Types.ObjectId(v) : v);
function isIdPath(schema: Schema, path: string): boolean {
  const t: any = schema.path(path);
  if (!t) return path === '_id';
  if (t.instance === 'ObjectId' || t.instance === 'ObjectID') return true;
  return t.instance === 'Array' && (t.caster?.instance === 'ObjectId' || t.caster?.instance === 'ObjectID');
}
function castIdValue(v: any): any {
  if (Array.isArray(v)) return v.map(toId);
  if (v && typeof v === 'object' && !(v instanceof mongoose.Types.ObjectId) && !(v instanceof Date)) {
    const out: any = {};
    for (const [op, val] of Object.entries(v)) {
      out[op] = ['$in', '$nin', '$all'].includes(op) && Array.isArray(val) ? val.map(toId)
        : ['$eq', '$ne'].includes(op) ? toId(val)
        : op === '$not' ? castIdValue(val)
        : val;
    }
    return out;
  }
  return toId(v);
}
function castMatch(match: any, schema: Schema): any {
  if (!match || typeof match !== 'object') return match;
  const out: any = {};
  for (const [key, val] of Object.entries(match)) {
    if (['$and', '$or', '$nor'].includes(key) && Array.isArray(val)) out[key] = val.map((m) => castMatch(m, schema));
    else if (!key.startsWith('$') && isIdPath(schema, key)) out[key] = castIdValue(val);
    else out[key] = val;
  }
  return out;
}
export function aggregateIdCasting(schema: Schema) {
  schema.pre('aggregate', function () {
    const pipeline: any[] = (this as any).pipeline();
    for (const stage of pipeline) {
      if (Object.keys(stage).some((k) => SHAPE_CHANGING.includes(k))) break;
      if (stage.$match) stage.$match = castMatch(stage.$match, schema);
    }
  });
}
mongoose.plugin(aggregateIdCasting);

const TenantSchema = new Schema<ITenant>({
  name: { type: String, required: true },
  slug: { type: String, required: true, unique: true },
  domain: { type: String, unique: true, sparse: true },
  logo: String,
  settings: { type: Schema.Types.Mixed, default: {} },
  subscriptionTier: { type: String, enum: SubscriptionTier, default: 'STARTER' },
  subscriptionStatus: { type: String, enum: SubscriptionStatus, default: 'ACTIVE' },
  maxEmployees: { type: Number, default: 50 },
  maxAdmins: { type: Number, default: 5 },
  billingEmail: String,
  billingAddress: Schema.Types.Mixed,
  stripeCustomerId: { type: String, unique: true, sparse: true },
  isActive: { type: Boolean, default: true },
  deletedAt: Date,
}, { timestamps: true });
TenantSchema.virtual('users', { ref: 'User', localField: '_id', foreignField: 'tenantId' });
TenantSchema.virtual('employees', { ref: 'Employee', localField: '_id', foreignField: 'tenantId' });
TenantSchema.virtual('departments', { ref: 'Department', localField: '_id', foreignField: 'tenantId' });

const RoleSchema = new Schema<IRole>({
  tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
  name: { type: String, required: true },
  description: String,
  permissions: [{ type: String }],
  isSystem: { type: Boolean, default: false },
}, { timestamps: true });
RoleSchema.virtual('users', { ref: 'User', localField: '_id', foreignField: 'roleId' });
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
  passwordChangedAt: Date,
  deletedAt: Date,
}, { timestamps: true });
UserSchema.virtual('role', { ref: 'Role', localField: 'roleId', foreignField: '_id', justOne: true });
UserSchema.virtual('tenant', { ref: 'Tenant', localField: 'tenantId', foreignField: '_id', justOne: true });
UserSchema.virtual('employee', { ref: 'Employee', localField: 'employeeId', foreignField: '_id', justOne: true });
UserSchema.index({ tenantId: 1, email: 1 }, { unique: true });
UserSchema.index({ email: 1 });

const SessionSchema = new Schema<ISession>({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  refreshToken: { type: String, unique: true, sparse: true },
  isValid: { type: Boolean, default: true },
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
DepartmentSchema.virtual('head', { ref: 'Employee', localField: 'headId', foreignField: '_id', justOne: true });
DepartmentSchema.virtual('parent', { ref: 'Department', localField: 'parentId', foreignField: '_id', justOne: true });
DepartmentSchema.virtual('children', { ref: 'Department', localField: '_id', foreignField: 'parentId' });
DepartmentSchema.virtual('employees', { ref: 'Employee', localField: '_id', foreignField: 'departmentId' });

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
  locationId: String,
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
  taxRegime: { type: String, enum: ['NEW', 'OLD'], default: 'NEW' },
  taxDeclarations: { section80C: Number, otherDeductions: Number, rentPaidAnnual: Number, rentCity: String },
  emergencyContact: Schema.Types.Mixed,
  avatar: String,
  bio: String,
  customFields: { type: Schema.Types.Mixed, default: {} },
  tags: [{ type: String }],
  sapEmployeeId: String,
  externalId: { type: String, index: true },
  externalIds: { type: Schema.Types.Mixed, default: {} },
  deletedAt: Date,
}, { timestamps: true });
EmployeeSchema.virtual('department', { ref: 'Department', localField: 'departmentId', foreignField: '_id', justOne: true });
EmployeeSchema.virtual('designation', { ref: 'Designation', localField: 'designationId', foreignField: '_id', justOne: true });
EmployeeSchema.virtual('manager', { ref: 'Employee', localField: 'managerId', foreignField: '_id', justOne: true });
EmployeeSchema.virtual('user', { ref: 'User', localField: '_id', foreignField: 'employeeId', justOne: true });
EmployeeSchema.virtual('directReports', { ref: 'Employee', localField: '_id', foreignField: 'managerId' });
EmployeeSchema.virtual('salaryRecords', { ref: 'SalaryRecord', localField: '_id', foreignField: 'employeeId' });
EmployeeSchema.virtual('leaveBalances', { ref: 'LeaveBalance', localField: '_id', foreignField: 'employeeId' });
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
LeaveRequestSchema.virtual('employee', { ref: 'Employee', localField: 'employeeId', foreignField: '_id', justOne: true });
LeaveRequestSchema.virtual('leaveType', { ref: 'LeaveType', localField: 'leaveTypeId', foreignField: '_id', justOne: true });
LeaveRequestSchema.index({ tenantId: 1 });
LeaveRequestSchema.index({ employeeId: 1 });
LeaveRequestSchema.index({ status: 1 });
// Two identical submits (a double click) can't both be live.
LeaveRequestSchema.index(
  { employeeId: 1, leaveTypeId: 1, startDate: 1, endDate: 1 },
  { unique: true, partialFilterExpression: { status: { $in: ['PENDING', 'APPROVED'] } }, name: 'one_live_request_per_dates' },
);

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
LeaveBalanceSchema.virtual('leaveType', { ref: 'LeaveType', localField: 'leaveTypeId', foreignField: '_id', justOne: true });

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
  currency: { type: String, default: 'INR' },
  payFrequency: { type: String, enum: PayFrequency, default: 'MONTHLY' },
  payDay: { type: Number, default: 1 },
  overtimeMultiplier: { type: Number, default: 1.5 },
  overtimeEnabled: { type: Boolean, default: false },
  statutory: { type: Schema.Types.Mixed, default: {} },
  workingDaysPerWeek: { type: Number, default: 5 },
  workingHoursPerDay: { type: Number, default: 8 },
  effectiveFrom: { type: Date, required: true },
  effectiveTo: Date,
}, { timestamps: true });

const SalaryRecordSchema = new Schema<ISalaryRecord>({
  tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
  employeeId: { type: Schema.Types.ObjectId, ref: 'Employee', required: true },
  basicSalary: { type: Number, required: true },
  currency: { type: String, default: 'INR' },
  effectiveFrom: { type: Date, required: true },
  effectiveTo: Date,
  status: { type: String, enum: ['ACTIVE', 'SUPERSEDED'], default: 'ACTIVE' },
  reason: String,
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
  currency: String,
  paidDays: Number,
  lossOfPayDays: Number,
  incomeTax: Number,
}, { timestamps: true });

const TaxOpeningSchema = new Schema<ITaxOpening>({
  tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
  employeeId: { type: Schema.Types.ObjectId, ref: 'Employee', required: true },
  financialYear: { type: String, required: true },
  grossSalary: { type: Number, default: 0, min: 0 },
  incomeTaxDeducted: { type: Number, default: 0, min: 0 },
  professionalTax: { type: Number, default: 0, min: 0 },
  employeePf: { type: Number, default: 0, min: 0 },
  basicSalary: { type: Number, default: 0, min: 0 },
  hraReceived: { type: Number, default: 0, min: 0 },
}, { timestamps: true });
TaxOpeningSchema.index({ tenantId: 1, employeeId: 1, financialYear: 1 }, { unique: true });

// One payslip per person per pay period.
PayslipSchema.index(
  { tenantId: 1, employeeId: 1, payPeriodStart: 1, payPeriodEnd: 1 },
  { unique: true, partialFilterExpression: { status: { $in: ['DRAFT', 'GENERATED', 'APPROVED', 'PAID'] } }, name: 'one_payslip_per_period' },
);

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
AssetCategorySchema.virtual('assets', { ref: 'Asset', localField: '_id', foreignField: 'categoryId' });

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
  manufacturer: String,
  modelNumber: String,
  warrantyExpiry: Date,
  locationId: String,
  specifications: { type: Schema.Types.Mixed, default: {} },
  condition: String,
  assignmentHistory: { type: Schema.Types.Mixed, default: [] },
  maintenanceHistory: { type: Schema.Types.Mixed, default: [] },
  lastMaintenanceDate: Date,
  retiredAt: Date,
  retiredReason: String,
  notes: String,
}, { timestamps: true });
AssetSchema.index({ tenantId: 1, assetTag: 1 }, { unique: true });
AssetSchema.virtual('category', { ref: 'AssetCategory', localField: 'categoryId', foreignField: '_id', justOne: true });
AssetSchema.virtual('assignedTo', { ref: 'Employee', localField: 'assignedToId', foreignField: '_id', justOne: true });

const DocumentSchema = new Schema<IDocument>({
  tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
  employeeId: { type: Schema.Types.ObjectId, ref: 'Employee' },
  name: { type: String, required: true },
  description: String,
  category: { type: String, enum: DocumentCategory, default: 'OTHER' },
  fileName: { type: String, required: true },
  fileType: { type: String, required: true },
  fileSize: Number,
  filePath: { type: String, required: true },
  fileUrl: { type: String, required: true },
  entityType: String,
  entityId: String,
  expiryDate: Date,
  isConfidential: { type: Boolean, default: false },
  tags: { type: [String], default: [] },
  uploadedById: { type: Schema.Types.ObjectId, ref: 'User' },
  status: { type: String, enum: DocumentStatus, default: 'ACTIVE' },
  isVerified: { type: Boolean, default: false },
  verifiedAt: Date,
  verifiedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  deletedAt: Date,
}, { timestamps: true });
DocumentSchema.index({ tenantId: 1, employeeId: 1 });
DocumentSchema.virtual('employee', { ref: 'Employee', localField: 'employeeId', foreignField: '_id', justOne: true });
DocumentSchema.virtual('uploadedBy', { ref: 'User', localField: 'uploadedById', foreignField: '_id', justOne: true });

const AnnouncementSchema = new Schema<IAnnouncement>({
  tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
  title: { type: String, required: true },
  content: { type: String, required: true },
  type: { type: String, enum: AnnouncementType, default: 'GENERAL' },
  priority: { type: String, enum: AnnouncementPriority, default: 'NORMAL' },
  targetAudience: { type: String, default: 'ALL' },
  targetDepartments: [{ type: Schema.Types.ObjectId, ref: 'Department' }],
  targetLocations: { type: [String], default: [] },
  attachments: { type: Schema.Types.Mixed, default: [] },
  authorId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  publishAt: Date,
  expiresAt: Date,
  isActive: { type: Boolean, default: true },
  isPinned: { type: Boolean, default: false },
  requireAcknowledgment: { type: Boolean, default: false },
  acknowledgments: { type: Schema.Types.Mixed, default: [] },
  viewCount: { type: Number, default: 0 },
  deletedAt: Date,
}, { timestamps: true });
AnnouncementSchema.virtual('author', { ref: 'User', localField: 'authorId', foreignField: '_id', justOne: true });

const HolidaySchema = new Schema<IHoliday>({
  tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
  name: { type: String, required: true },
  date: { type: Date, required: true },
  type: { type: String, enum: HolidayType, default: 'PUBLIC' },
  description: String,
  isRecurring: { type: Boolean, default: false },
  applicableDepartments: [{ type: Schema.Types.ObjectId, ref: 'Department' }],
  applicableLocations: { type: [String], default: [] },
}, { timestamps: true });

const WorkflowSchema = new Schema<IWorkflow>({
  tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
  type: { type: String, required: true },
  title: { type: String, required: true },
  description: String,
  entityType: String,
  entityId: String,
  data: { type: Schema.Types.Mixed, default: {} },
  initiatorId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  status: { type: String, enum: WorkflowStatus, default: 'PENDING' },
  currentStep: { type: Number, default: 1 },
  totalSteps: { type: Number, default: 1 },
  isSequential: { type: Boolean, default: true },
  completedAt: Date,
}, { timestamps: true });
WorkflowSchema.index({ tenantId: 1, status: 1 });
WorkflowSchema.virtual('initiator', { ref: 'User', localField: 'initiatorId', foreignField: '_id', justOne: true });
WorkflowSchema.virtual('approvals', { ref: 'WorkflowApproval', localField: '_id', foreignField: 'workflowId' });

// ============================================================================
// WORKFLOW APPROVAL INTERFACES & SCHEMA
// ============================================================================
export interface IWorkflowApproval extends MongoDocument {
  tenantId: mongoose.Types.ObjectId;
  workflowId: mongoose.Types.ObjectId;
  stepNumber: number;
  stepName?: string;
  approverId: mongoose.Types.ObjectId;
  status: 'PENDING' | 'WAITING' | 'APPROVED' | 'REJECTED' | 'CANCELLED';
  comment?: string;
  decidedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
  approver?: IUser;
  workflow?: IWorkflow;
}

const WorkflowApprovalSchema = new Schema<IWorkflowApproval>({
  tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
  workflowId: { type: Schema.Types.ObjectId, ref: 'Workflow', required: true },
  stepNumber: { type: Number, required: true },
  stepName: String,
  approverId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  status: { type: String, enum: ['PENDING', 'WAITING', 'APPROVED', 'REJECTED', 'CANCELLED'], default: 'PENDING' },
  comment: String,
  decidedAt: Date,
}, { timestamps: true });
WorkflowApprovalSchema.index({ workflowId: 1, stepNumber: 1 });
WorkflowApprovalSchema.virtual('approver', { ref: 'User', localField: 'approverId', foreignField: '_id', justOne: true });
WorkflowApprovalSchema.virtual('workflow', { ref: 'Workflow', localField: 'workflowId', foreignField: '_id', justOne: true });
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
  description: String,
  oldValues: Schema.Types.Mixed,
  newValues: Schema.Types.Mixed,
  ipAddress: String,
  userAgent: String,
  metadata: Schema.Types.Mixed,
}, { timestamps: { createdAt: true, updatedAt: false } });
// The log records that a bank, tax or sign-in detail changed, never the detail itself. Values are
// removed as an entry is saved, and again when one is read, for entries written before this rule.
const NEVER_LOGGED = new Set([
  'bankAccountNumber', 'bankRoutingNumber', 'bankIban', 'bankSwift', 'taxId', 'pan',
  'passwordHash', 'password', 'resetToken', 'mfaSecret', 'refreshToken', 'credentials',
]);
export const HIDDEN_VALUE = '[hidden]';
export function withoutSecrets(value: any): any {
  if (Array.isArray(value)) return value.map(withoutSecrets);
  if (!value || typeof value !== 'object') return value;
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) return value; // dates, ids
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(value)) {
    out[k] = NEVER_LOGGED.has(k) ? (v === null || v === undefined || v === '' ? v : HIDDEN_VALUE) : withoutSecrets(v);
  }
  return out;
}
AuditLogSchema.pre('save', function () {
  if (this.oldValues) this.oldValues = withoutSecrets(this.oldValues);
  if (this.newValues) this.newValues = withoutSecrets(this.newValues);
});
AuditLogSchema.set('toJSON', {
  virtuals: true,
  transform: (_doc, out: any) => {
    if (out.oldValues) out.oldValues = withoutSecrets(out.oldValues);
    if (out.newValues) out.newValues = withoutSecrets(out.newValues);
    return out;
  },
});
AuditLogSchema.index({ tenantId: 1, createdAt: -1 });
AuditLogSchema.virtual('user', { ref: 'User', localField: 'userId', foreignField: '_id', justOne: true });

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
const PerformanceReviewSchema = new Schema<IPerformanceReview>({
  tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
  employeeId: { type: Schema.Types.ObjectId, ref: 'Employee', required: true },
  reviewerId: { type: Schema.Types.ObjectId, ref: 'Employee', required: true },
  reviewType: { type: String, enum: ['ANNUAL', 'SEMI_ANNUAL', 'QUARTERLY', 'PROBATION', 'PROJECT', 'SPECIAL'], required: true },
  reviewPeriod: { type: String, required: true },
  dueDate: { type: Date, required: true },
  status: { type: String, enum: ['PENDING', 'IN_PROGRESS', 'SUBMITTED', 'ACKNOWLEDGED', 'COMPLETED', 'CANCELLED'], default: 'PENDING' },
  goals: { type: Schema.Types.Mixed, default: [] },
  competencies: { type: Schema.Types.Mixed, default: [] },
  achievements: String,
  areasOfImprovement: String,
  managerComments: String,
  overallRating: Number,
  recommendations: String,
  employeeComments: String,
  submittedAt: Date,
  acknowledgedAt: Date,
  completedAt: Date,
}, { timestamps: true });
PerformanceReviewSchema.index({ tenantId: 1, employeeId: 1, reviewPeriod: 1 });
PerformanceReviewSchema.virtual('employee', { ref: 'Employee', localField: 'employeeId', foreignField: '_id', justOne: true });
PerformanceReviewSchema.virtual('reviewer', { ref: 'Employee', localField: 'reviewerId', foreignField: '_id', justOne: true });

const IntegrationSchema = new Schema<IIntegration>({
  tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
  type: { type: String, enum: ['SAP', 'SALESFORCE', 'QUICKBOOKS', 'XERO', 'SLACK', 'TEAMS', 'GOOGLE_WORKSPACE', 'AZURE_AD', 'CUSTOM_API'], required: true },
  name: { type: String, required: true },
  description: String,
  credentials: { type: Schema.Types.Mixed, default: {} },
  settings: { type: Schema.Types.Mixed, default: {} },
  fieldMappings: { type: Schema.Types.Mixed, default: {} },
  syncFrequency: { type: String, default: 'DAILY' },
  status: { type: String, enum: ['PENDING', 'ACTIVE', 'ERROR', 'DISABLED'], default: 'PENDING' },
  isActive: { type: Boolean, default: true },
  lastSyncAt: Date,
  lastError: String,
}, { timestamps: true });
IntegrationSchema.index({ tenantId: 1, type: 1 });
IntegrationSchema.virtual('syncLogs', { ref: 'SyncLog', localField: '_id', foreignField: 'integrationId' });

const SyncLogSchema = new Schema<ISyncLog>({
  tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
  integrationId: { type: Schema.Types.ObjectId, ref: 'Integration', required: true },
  direction: { type: String, enum: ['PULL', 'PUSH'], default: 'PULL' },
  status: { type: String, enum: ['IN_PROGRESS', 'SUCCESS', 'PARTIAL', 'FAILED'], default: 'IN_PROGRESS' },
  startedAt: { type: Date, default: Date.now },
  completedAt: Date,
  triggeredBy: { type: Schema.Types.ObjectId, ref: 'User' },
  recordsProcessed: { type: Number, default: 0 },
  recordsCreated: { type: Number, default: 0 },
  recordsUpdated: { type: Number, default: 0 },
  recordsFailed: { type: Number, default: 0 },
  errorMessages: [String],
}, { timestamps: true });
SyncLogSchema.index({ integrationId: 1, createdAt: -1 });

const PolicySchema = new Schema<IPolicy>({
  tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
  title: { type: String, required: true },
  content: { type: String, required: true },
  category: { type: String, enum: ['HR', 'FINANCE', 'IT', 'OPERATIONS', 'COMPLIANCE', 'SAFETY', 'GENERAL'], default: 'GENERAL' },
  version: { type: String, default: '1.0' },
  effectiveDate: { type: Date, default: Date.now },
  attachments: { type: Schema.Types.Mixed, default: [] },
  createdById: { type: Schema.Types.ObjectId, ref: 'User' },
  isActive: { type: Boolean, default: true },
}, { timestamps: true });
PolicySchema.index({ tenantId: 1, category: 1 });

/** A company's key figures on the day they were taken, kept so they can be compared later. */
export interface IAnalyticsSnapshot extends MongoDocument {
  tenantId: mongoose.Types.ObjectId;
  period: string; // YYYY-MM
  metrics: Record<string, any>;
  createdById?: mongoose.Types.ObjectId;
  createdAt: Date;
}
const AnalyticsSnapshotSchema = new Schema<IAnalyticsSnapshot>({
  tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
  period: { type: String, required: true },
  metrics: { type: Schema.Types.Mixed, default: {} },
  createdById: { type: Schema.Types.ObjectId, ref: 'User' },
}, { timestamps: { createdAt: true, updatedAt: false } });
AnalyticsSnapshotSchema.index({ tenantId: 1, createdAt: -1 });

/**
 * 360-degree feedback: someone is asked what it is like to work with a colleague (or to assess
 * themselves), and answers with a rating and comments.
 */
export const FeedbackType = ['PEER', 'SELF', 'MANAGER', 'UPWARD'] as const;
export interface IFeedbackRequest extends MongoDocument {
  tenantId: mongoose.Types.ObjectId;
  employeeId: mongoose.Types.ObjectId; // who it is about
  responderId: mongoose.Types.ObjectId; // who is asked
  type: typeof FeedbackType[number];
  dueDate: Date;
  question?: string;
  status: 'PENDING' | 'SUBMITTED' | 'CANCELLED';
  rating?: number;
  strengths?: string;
  improvements?: string;
  requestedById: mongoose.Types.ObjectId;
  submittedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}
const FeedbackRequestSchema = new Schema<IFeedbackRequest>({
  tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
  employeeId: { type: Schema.Types.ObjectId, ref: 'Employee', required: true },
  responderId: { type: Schema.Types.ObjectId, ref: 'Employee', required: true },
  type: { type: String, enum: FeedbackType, required: true },
  dueDate: { type: Date, required: true },
  question: String,
  status: { type: String, enum: ['PENDING', 'SUBMITTED', 'CANCELLED'], default: 'PENDING' },
  rating: Number,
  strengths: String,
  improvements: String,
  requestedById: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  submittedAt: Date,
}, { timestamps: true });
FeedbackRequestSchema.index({ tenantId: 1, responderId: 1, status: 1 });
FeedbackRequestSchema.index({ tenantId: 1, employeeId: 1 });
FeedbackRequestSchema.virtual('employee', { ref: 'Employee', localField: 'employeeId', foreignField: '_id', justOne: true });
FeedbackRequestSchema.virtual('responder', { ref: 'Employee', localField: 'responderId', foreignField: '_id', justOne: true });

/** An objective set for one person, tracked on its own between reviews. */
export const GoalPriority = ['LOW', 'MEDIUM', 'HIGH'] as const;
export const GoalStatus = ['NOT_STARTED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'] as const;
export interface IGoal extends MongoDocument {
  tenantId: mongoose.Types.ObjectId;
  employeeId: mongoose.Types.ObjectId;
  title: string;
  description?: string;
  dueDate: Date;
  priority: typeof GoalPriority[number];
  status: typeof GoalStatus[number];
  progress: number;
  completedAt?: Date | null;
  createdById: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}
const GoalSchema = new Schema<IGoal>({
  tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
  employeeId: { type: Schema.Types.ObjectId, ref: 'Employee', required: true },
  title: { type: String, required: true },
  description: String,
  dueDate: { type: Date, required: true },
  priority: { type: String, enum: GoalPriority, default: 'MEDIUM' },
  status: { type: String, enum: GoalStatus, default: 'NOT_STARTED' },
  progress: { type: Number, default: 0, min: 0, max: 100 },
  completedAt: Date,
  createdById: { type: Schema.Types.ObjectId, ref: 'User', required: true },
}, { timestamps: true });
GoalSchema.index({ tenantId: 1, employeeId: 1, dueDate: 1 });
GoalSchema.virtual('employee', { ref: 'Employee', localField: 'employeeId', foreignField: '_id', justOne: true });

export const Goal: Model<IGoal> = (mongoose.models.Goal as Model<IGoal>) || mongoose.model<IGoal>('Goal', GoalSchema);
export const AnalyticsSnapshot: Model<IAnalyticsSnapshot> = (mongoose.models.AnalyticsSnapshot as Model<IAnalyticsSnapshot>) || mongoose.model<IAnalyticsSnapshot>('AnalyticsSnapshot', AnalyticsSnapshotSchema);
export const FeedbackRequest: Model<IFeedbackRequest> = (mongoose.models.FeedbackRequest as Model<IFeedbackRequest>) || mongoose.model<IFeedbackRequest>('FeedbackRequest', FeedbackRequestSchema);
export const Tenant: Model<ITenant> = (mongoose.models.Tenant as Model<ITenant>) || mongoose.model<ITenant>('Tenant', TenantSchema);
export const Role: Model<IRole> = (mongoose.models.Role as Model<IRole>) || mongoose.model<IRole>('Role', RoleSchema);
export const User: Model<IUser> = (mongoose.models.User as Model<IUser>) || mongoose.model<IUser>('User', UserSchema);
export const Session: Model<ISession> = (mongoose.models.Session as Model<ISession>) || mongoose.model<ISession>('Session', SessionSchema);
export const Department: Model<IDepartment> = (mongoose.models.Department as Model<IDepartment>) || mongoose.model<IDepartment>('Department', DepartmentSchema);
export const Designation: Model<IDesignation> = (mongoose.models.Designation as Model<IDesignation>) || mongoose.model<IDesignation>('Designation', DesignationSchema);
export const Employee: Model<IEmployee> = (mongoose.models.Employee as Model<IEmployee>) || mongoose.model<IEmployee>('Employee', EmployeeSchema);
export const LeaveType: Model<ILeaveType> = (mongoose.models.LeaveType as Model<ILeaveType>) || mongoose.model<ILeaveType>('LeaveType', LeaveTypeSchema);
export const LeaveRequest: Model<ILeaveRequest> = (mongoose.models.LeaveRequest as Model<ILeaveRequest>) || mongoose.model<ILeaveRequest>('LeaveRequest', LeaveRequestSchema);
export const LeaveBalance: Model<ILeaveBalance> = (mongoose.models.LeaveBalance as Model<ILeaveBalance>) || mongoose.model<ILeaveBalance>('LeaveBalance', LeaveBalanceSchema);
export const AttendanceRecord: Model<IAttendanceRecord> = (mongoose.models.AttendanceRecord as Model<IAttendanceRecord>) || mongoose.model<IAttendanceRecord>('AttendanceRecord', AttendanceRecordSchema);
export const PayrollConfig: Model<IPayrollConfig> = (mongoose.models.PayrollConfig as Model<IPayrollConfig>) || mongoose.model<IPayrollConfig>('PayrollConfig', PayrollConfigSchema);
export const SalaryRecord: Model<ISalaryRecord> = (mongoose.models.SalaryRecord as Model<ISalaryRecord>) || mongoose.model<ISalaryRecord>('SalaryRecord', SalaryRecordSchema);
export const Payslip: Model<IPayslip> = (mongoose.models.Payslip as Model<IPayslip>) || mongoose.model<IPayslip>('Payslip', PayslipSchema);
export const AssetCategory: Model<IAssetCategory> = (mongoose.models.AssetCategory as Model<IAssetCategory>) || mongoose.model<IAssetCategory>('AssetCategory', AssetCategorySchema);
export const Asset: Model<IAsset> = (mongoose.models.Asset as Model<IAsset>) || mongoose.model<IAsset>('Asset', AssetSchema);
export const DocumentModel: Model<IDocument> = (mongoose.models.Document as Model<IDocument>) || mongoose.model<IDocument>('Document', DocumentSchema);
export const Announcement: Model<IAnnouncement> = (mongoose.models.Announcement as Model<IAnnouncement>) || mongoose.model<IAnnouncement>('Announcement', AnnouncementSchema);
export const Holiday: Model<IHoliday> = (mongoose.models.Holiday as Model<IHoliday>) || mongoose.model<IHoliday>('Holiday', HolidaySchema);
export const Workflow: Model<IWorkflow> = (mongoose.models.Workflow as Model<IWorkflow>) || mongoose.model<IWorkflow>('Workflow', WorkflowSchema);
export const WorkflowApproval: Model<IWorkflowApproval> = (mongoose.models.WorkflowApproval as Model<IWorkflowApproval>) || mongoose.model<IWorkflowApproval>('WorkflowApproval', WorkflowApprovalSchema);
export const Notification: Model<INotification> = (mongoose.models.Notification as Model<INotification>) || mongoose.model<INotification>('Notification', NotificationSchema);
export const AuditLog: Model<IAuditLog> = (mongoose.models.AuditLog as Model<IAuditLog>) || mongoose.model<IAuditLog>('AuditLog', AuditLogSchema);
export const ImportJob: Model<IImportJob> = (mongoose.models.ImportJob as Model<IImportJob>) || mongoose.model<IImportJob>('ImportJob', ImportJobSchema);
export const PerformanceReview: Model<IPerformanceReview> = (mongoose.models.PerformanceReview as Model<IPerformanceReview>) || mongoose.model<IPerformanceReview>('PerformanceReview', PerformanceReviewSchema);
export const Integration: Model<IIntegration> = (mongoose.models.Integration as Model<IIntegration>) || mongoose.model<IIntegration>('Integration', IntegrationSchema);
export const SyncLog: Model<ISyncLog> = (mongoose.models.SyncLog as Model<ISyncLog>) || mongoose.model<ISyncLog>('SyncLog', SyncLogSchema);
export const TaxOpening: Model<ITaxOpening> = (mongoose.models.TaxOpening as Model<ITaxOpening>) || mongoose.model<ITaxOpening>('TaxOpening', TaxOpeningSchema);
export const Policy: Model<IPolicy> = (mongoose.models.Policy as Model<IPolicy>) || mongoose.model<IPolicy>('Policy', PolicySchema);
