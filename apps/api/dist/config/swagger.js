"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.swaggerSpec = void 0;
const swagger_jsdoc_1 = __importDefault(require("swagger-jsdoc"));
const options = {
    definition: {
        openapi: '3.0.0',
        info: {
            title: 'Super CRM API',
            version: '1.0.0',
            description: 'Enterprise HR & Payroll Management Platform API',
            contact: {
                name: 'API Support',
                email: 'support@supercrm.com',
            },
        },
        servers: [
            {
                url: 'http://localhost:4000/api/v1',
                description: 'Development server',
            },
            {
                url: 'https://api.supercrm.com/api/v1',
                description: 'Production server',
            },
        ],
        components: {
            securitySchemes: {
                bearerAuth: {
                    type: 'http',
                    scheme: 'bearer',
                    bearerFormat: 'JWT',
                },
                tenantId: {
                    type: 'apiKey',
                    in: 'header',
                    name: 'X-Tenant-ID',
                },
            },
            schemas: {
                Error: {
                    type: 'object',
                    properties: {
                        error: { type: 'string' },
                        message: { type: 'string' },
                        statusCode: { type: 'number' },
                    },
                },
                Pagination: {
                    type: 'object',
                    properties: {
                        total: { type: 'number' },
                        page: { type: 'number' },
                        limit: { type: 'number' },
                        totalPages: { type: 'number' },
                        hasNext: { type: 'boolean' },
                        hasPrev: { type: 'boolean' },
                    },
                },
                Employee: {
                    type: 'object',
                    properties: {
                        id: { type: 'string' },
                        employeeNumber: { type: 'string' },
                        firstName: { type: 'string' },
                        lastName: { type: 'string' },
                        email: { type: 'string' },
                        departmentId: { type: 'string' },
                        designationId: { type: 'string' },
                        employmentType: { type: 'string', enum: ['FULL_TIME', 'PART_TIME', 'CONTRACT', 'INTERN', 'TEMPORARY', 'FREELANCE'] },
                        employmentStatus: { type: 'string', enum: ['ACTIVE', 'ON_LEAVE', 'PROBATION', 'NOTICE_PERIOD', 'TERMINATED', 'RESIGNED', 'RETIRED'] },
                        hireDate: { type: 'string', format: 'date' },
                    },
                },
                Department: {
                    type: 'object',
                    properties: {
                        id: { type: 'string' },
                        name: { type: 'string' },
                        code: { type: 'string' },
                        parentId: { type: 'string' },
                        headId: { type: 'string' },
                    },
                },
                LeaveRequest: {
                    type: 'object',
                    properties: {
                        id: { type: 'string' },
                        employeeId: { type: 'string' },
                        leaveTypeId: { type: 'string' },
                        startDate: { type: 'string', format: 'date' },
                        endDate: { type: 'string', format: 'date' },
                        totalDays: { type: 'number' },
                        status: { type: 'string', enum: ['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED'] },
                        reason: { type: 'string' },
                    },
                },
                Payslip: {
                    type: 'object',
                    properties: {
                        id: { type: 'string' },
                        employeeId: { type: 'string' },
                        periodStart: { type: 'string', format: 'date' },
                        periodEnd: { type: 'string', format: 'date' },
                        baseSalary: { type: 'number' },
                        grossEarnings: { type: 'number' },
                        totalDeductions: { type: 'number' },
                        totalTaxes: { type: 'number' },
                        netPay: { type: 'number' },
                    },
                },
            },
        },
        tags: [
            { name: 'Auth', description: 'Authentication & Authorization' },
            { name: 'Users', description: 'User Management' },
            { name: 'Tenants', description: 'Tenant/Company Management' },
            { name: 'Employees', description: 'Employee Management' },
            { name: 'Departments', description: 'Department Management' },
            { name: 'Attendance', description: 'Attendance & Time Tracking' },
            { name: 'Leaves', description: 'Leave Management' },
            { name: 'Payroll', description: 'Payroll & Payslips' },
            { name: 'Performance', description: 'Performance Reviews' },
            { name: 'Documents', description: 'Document Management' },
            { name: 'Assets', description: 'Asset Management' },
            { name: 'Integrations', description: 'SAP & External Integrations' },
            { name: 'Import', description: 'Excel/CSV Data Import' },
            { name: 'Analytics', description: 'AI & Analytics' },
            { name: 'Workflows', description: 'Approval Workflows' },
            { name: 'Announcements', description: 'Company Announcements' },
            { name: 'Audit', description: 'Audit Logs' },
        ],
    },
    apis: ['./src/routes/*.ts'],
};
exports.swaggerSpec = (0, swagger_jsdoc_1.default)(options);
//# sourceMappingURL=swagger.js.map