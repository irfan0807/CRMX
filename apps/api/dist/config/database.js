"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.prisma = exports.mongoose = exports.db = void 0;
exports.connectDB = connectDB;
exports.disconnectDB = disconnectDB;
exports.paginate = paginate;
const mongoose_1 = __importDefault(require("mongoose"));
exports.mongoose = mongoose_1.default;
const database_1 = require("@super-crm/database");
const MONGODB_URI = process.env.MONGODB_URI || 'mongodb+srv://irfan:123456seven@cluster0.fvab2fw.mongodb.net/?appName=Cluster0';
let isConnected = false;
async function connectDB() {
    if (isConnected) {
        return mongoose_1.default;
    }
    try {
        const db = await mongoose_1.default.connect(MONGODB_URI);
        isConnected = true;
        console.log('✅ MongoDB connected successfully');
        return db;
    }
    catch (error) {
        console.error('❌ MongoDB connection error:', error);
        throw error;
    }
}
async function disconnectDB() {
    if (!isConnected)
        return;
    await mongoose_1.default.disconnect();
    isConnected = false;
    console.log('MongoDB disconnected');
}
// Export models for use in routes
exports.db = {
    Tenant: database_1.Tenant,
    tenant: database_1.Tenant,
    Role: database_1.Role,
    role: database_1.Role,
    User: database_1.User,
    user: database_1.User,
    Session: database_1.Session,
    session: database_1.Session,
    Department: database_1.Department,
    department: database_1.Department,
    Designation: database_1.Designation,
    designation: database_1.Designation,
    Employee: database_1.Employee,
    employee: database_1.Employee,
    LeaveType: database_1.LeaveType,
    leaveType: database_1.LeaveType,
    LeaveRequest: database_1.LeaveRequest,
    leaveRequest: database_1.LeaveRequest,
    LeaveBalance: database_1.LeaveBalance,
    leaveBalance: database_1.LeaveBalance,
    AttendanceRecord: database_1.AttendanceRecord,
    attendanceRecord: database_1.AttendanceRecord,
    PayrollConfig: database_1.PayrollConfig,
    payrollConfig: database_1.PayrollConfig,
    SalaryRecord: database_1.SalaryRecord,
    salaryRecord: database_1.SalaryRecord,
    Payslip: database_1.Payslip,
    payslip: database_1.Payslip,
    AssetCategory: database_1.AssetCategory,
    assetCategory: database_1.AssetCategory,
    Asset: database_1.Asset,
    asset: database_1.Asset,
    Document: database_1.DocumentModel,
    document: database_1.DocumentModel,
    Announcement: database_1.Announcement,
    announcement: database_1.Announcement,
    Holiday: database_1.Holiday,
    holiday: database_1.Holiday,
    Workflow: database_1.Workflow,
    workflow: database_1.Workflow,
    WorkflowApproval: database_1.WorkflowApproval,
    workflowApproval: database_1.WorkflowApproval,
    Notification: database_1.Notification,
    notification: database_1.Notification,
    AuditLog: database_1.AuditLog,
    auditLog: database_1.AuditLog,
    ImportJob: database_1.ImportJob,
    importJob: database_1.ImportJob,
};
// Pagination helper
async function paginate(model, filter = {}, page = 1, limit = 20, sort = { createdAt: -1 }) {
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
// Backward compatibility alias - routes should migrate to use `db` instead
exports.prisma = exports.db;
//# sourceMappingURL=database.js.map