import mongoose from 'mongoose';
import type { Document as MongoDocument } from 'mongoose';
export declare const SubscriptionTier: readonly ["STARTER", "PROFESSIONAL", "ENTERPRISE", "UNLIMITED"];
export declare const SubscriptionStatus: readonly ["ACTIVE", "PAST_DUE", "CANCELLED", "SUSPENDED"];
export declare const UserStatus: readonly ["ACTIVE", "INACTIVE", "SUSPENDED", "PENDING"];
export declare const Gender: readonly ["MALE", "FEMALE", "OTHER", "PREFER_NOT_TO_SAY"];
export declare const MaritalStatus: readonly ["SINGLE", "MARRIED", "DIVORCED", "WIDOWED", "DOMESTIC_PARTNER"];
export declare const EmploymentType: readonly ["FULL_TIME", "PART_TIME", "CONTRACT", "INTERN", "TEMPORARY", "FREELANCE"];
export declare const EmploymentStatus: readonly ["ACTIVE", "ON_LEAVE", "PROBATION", "NOTICE_PERIOD", "TERMINATED", "RESIGNED", "RETIRED", "DECEASED"];
export declare const AttendanceStatus: readonly ["PRESENT", "ABSENT", "HALF_DAY", "LATE", "EARLY_LEAVE", "ON_LEAVE", "HOLIDAY", "WEEKEND", "WORK_FROM_HOME"];
export declare const AttendanceSource: readonly ["MANUAL", "BIOMETRIC", "MOBILE_APP", "WEB_PORTAL", "INTEGRATION"];
export declare const HalfDayType: readonly ["FIRST_HALF", "SECOND_HALF"];
export declare const LeaveStatus: readonly ["PENDING", "APPROVED", "REJECTED", "CANCELLED", "REVOKED"];
export declare const PayFrequency: readonly ["WEEKLY", "BI_WEEKLY", "SEMI_MONTHLY", "MONTHLY"];
export declare const PayslipStatus: readonly ["DRAFT", "GENERATED", "APPROVED", "PAID", "CANCELLED"];
export declare const ReviewStatus: readonly ["DRAFT", "PENDING_REVIEW", "IN_PROGRESS", "COMPLETED", "CANCELLED"];
export declare const DocumentType: readonly ["CONTRACT", "ID_PROOF", "ADDRESS_PROOF", "EDUCATION", "EXPERIENCE", "POLICY", "PAYSLIP", "TAX", "OTHER"];
export declare const AssetStatus: readonly ["AVAILABLE", "ASSIGNED", "MAINTENANCE", "RETIRED", "LOST", "DAMAGED"];
export declare const AnnouncementType: readonly ["GENERAL", "POLICY", "EVENT", "ALERT", "UPDATE"];
export declare const AnnouncementPriority: readonly ["LOW", "NORMAL", "HIGH", "URGENT"];
export declare const HolidayType: readonly ["PUBLIC", "COMPANY", "OPTIONAL", "RESTRICTED"];
export declare const WorkflowStatus: readonly ["PENDING", "IN_PROGRESS", "APPROVED", "REJECTED", "CANCELLED"];
export declare const ImportStatus: readonly ["PENDING", "PROCESSING", "COMPLETED", "FAILED", "CANCELLED"];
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
export declare const Tenant: mongoose.Model<any, {}, {}, {}, any, any>;
export declare const Role: mongoose.Model<any, {}, {}, {}, any, any>;
export declare const User: mongoose.Model<any, {}, {}, {}, any, any>;
export declare const Session: mongoose.Model<any, {}, {}, {}, any, any>;
export declare const Department: mongoose.Model<any, {}, {}, {}, any, any>;
export declare const Designation: mongoose.Model<any, {}, {}, {}, any, any>;
export declare const Employee: mongoose.Model<any, {}, {}, {}, any, any>;
export declare const LeaveType: mongoose.Model<any, {}, {}, {}, any, any>;
export declare const LeaveRequest: mongoose.Model<any, {}, {}, {}, any, any>;
export declare const LeaveBalance: mongoose.Model<any, {}, {}, {}, any, any>;
export declare const AttendanceRecord: mongoose.Model<any, {}, {}, {}, any, any>;
export declare const PayrollConfig: mongoose.Model<any, {}, {}, {}, any, any>;
export declare const SalaryRecord: mongoose.Model<any, {}, {}, {}, any, any>;
export declare const Payslip: mongoose.Model<any, {}, {}, {}, any, any>;
export declare const AssetCategory: mongoose.Model<any, {}, {}, {}, any, any>;
export declare const Asset: mongoose.Model<any, {}, {}, {}, any, any>;
export declare const DocumentModel: mongoose.Model<any, {}, {}, {}, any, any>;
export declare const Announcement: mongoose.Model<any, {}, {}, {}, any, any>;
export declare const Holiday: mongoose.Model<any, {}, {}, {}, any, any>;
export declare const Workflow: mongoose.Model<any, {}, {}, {}, any, any>;
export declare const WorkflowApproval: mongoose.Model<any, {}, {}, {}, any, any>;
export declare const Notification: mongoose.Model<any, {}, {}, {}, any, any>;
export declare const AuditLog: mongoose.Model<any, {}, {}, {}, any, any>;
export declare const ImportJob: mongoose.Model<any, {}, {}, {}, any, any>;
