"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const express_validator_1 = require("express-validator");
const database_1 = require("../config/database");
const validate_1 = require("../middleware/validate");
const auth_1 = require("../middleware/auth");
const errorHandler_1 = require("../middleware/errorHandler");
const router = (0, express_1.Router)();
router.use(auth_1.authenticate);
/**
 * @swagger
 * /employees:
 *   get:
 *     tags: [Employees]
 *     summary: List all employees
 *     security:
 *       - bearerAuth: []
 */
router.get('/', (0, auth_1.requirePermissions)('employees:read'), (0, validate_1.validate)([
    (0, express_validator_1.query)('page').optional().isInt({ min: 1 }),
    (0, express_validator_1.query)('limit').optional().isInt({ min: 1, max: 100 }),
    (0, express_validator_1.query)('departmentId').optional(),
    (0, express_validator_1.query)('status').optional(),
    (0, express_validator_1.query)('search').optional(),
]), async (req, res) => {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 20;
    const { departmentId, status, search } = req.query;
    const where = {
        tenantId: req.user.tenantId,
        deletedAt: null,
    };
    if (departmentId)
        where.departmentId = departmentId;
    if (status)
        where.employmentStatus = status;
    if (search) {
        where.OR = [
            { firstName: { contains: search, mode: 'insensitive' } },
            { lastName: { contains: search, mode: 'insensitive' } },
            { email: { contains: search, mode: 'insensitive' } },
            { employeeNumber: { contains: search, mode: 'insensitive' } },
        ];
    }
    const result = await (0, database_1.paginate)(database_1.prisma.employee, {
        where,
        orderBy: { createdAt: 'desc' },
        include: {
            department: { select: { id: true, name: true, code: true } },
            designation: { select: { id: true, name: true } },
            manager: { select: { id: true, firstName: true, lastName: true } },
            workLocation: { select: { id: true, name: true } },
        },
    }, page, limit);
    res.json(result);
});
/**
 * @swagger
 * /employees/{id}:
 *   get:
 *     tags: [Employees]
 *     summary: Get employee by ID
 *     security:
 *       - bearerAuth: []
 */
router.get('/:id', (0, auth_1.requirePermissions)('employees:read'), async (req, res) => {
    const employee = await database_1.prisma.employee.findFirst({
        where: {
            id: req.params.id,
            tenantId: req.user.tenantId,
            deletedAt: null,
        },
        include: {
            department: true,
            designation: true,
            manager: { select: { id: true, firstName: true, lastName: true, email: true } },
            directReports: { select: { id: true, firstName: true, lastName: true, email: true } },
            workLocation: true,
            user: { select: { id: true, email: true, status: true, role: true } },
            salaryRecords: {
                where: { isCurrent: true },
                take: 1,
            },
            leaveBalances: {
                include: { leaveType: true },
            },
        },
    });
    if (!employee) {
        throw new errorHandler_1.NotFoundError('Employee not found');
    }
    res.json(employee);
});
/**
 * @swagger
 * /employees:
 *   post:
 *     tags: [Employees]
 *     summary: Create new employee
 *     security:
 *       - bearerAuth: []
 */
router.post('/', (0, auth_1.requirePermissions)('employees:create'), (0, validate_1.validate)([
    (0, express_validator_1.body)('employeeNumber').notEmpty(),
    (0, express_validator_1.body)('firstName').notEmpty().trim(),
    (0, express_validator_1.body)('lastName').notEmpty().trim(),
    (0, express_validator_1.body)('email').isEmail().normalizeEmail(),
    (0, express_validator_1.body)('departmentId').notEmpty(),
    (0, express_validator_1.body)('hireDate').isISO8601(),
    (0, express_validator_1.body)('employmentType').optional().isIn(['FULL_TIME', 'PART_TIME', 'CONTRACT', 'INTERN', 'TEMPORARY', 'FREELANCE']),
]), async (req, res) => {
    const { employeeNumber, firstName, lastName, email, personalEmail, phone, mobilePhone, dateOfBirth, gender, maritalStatus, nationality, departmentId, designationId, managerId, employmentType, hireDate, probationEndDate, workLocationId, remoteWork, currentAddress, permanentAddress, bankName, bankAccountNumber, taxId, emergencyContact, customFields, tags, } = req.body;
    // Check unique constraints
    const existing = await database_1.prisma.employee.findFirst({
        where: {
            tenantId: req.user.tenantId,
            OR: [{ employeeNumber }, { email }],
        },
    });
    if (existing) {
        throw new errorHandler_1.BadRequestError(existing.employeeNumber === employeeNumber
            ? 'Employee number already exists'
            : 'Email already exists');
    }
    // Verify department
    const department = await database_1.prisma.department.findFirst({
        where: { id: departmentId, tenantId: req.user.tenantId },
    });
    if (!department) {
        throw new errorHandler_1.BadRequestError('Invalid department');
    }
    const employee = await database_1.prisma.employee.create({
        data: {
            tenantId: req.user.tenantId,
            employeeNumber,
            firstName,
            lastName,
            email,
            personalEmail,
            phone,
            mobilePhone,
            dateOfBirth: dateOfBirth ? new Date(dateOfBirth) : undefined,
            gender,
            maritalStatus,
            nationality,
            departmentId,
            designationId,
            managerId,
            employmentType: employmentType || 'FULL_TIME',
            employmentStatus: 'ACTIVE',
            hireDate: new Date(hireDate),
            probationEndDate: probationEndDate ? new Date(probationEndDate) : undefined,
            workLocationId,
            remoteWork: remoteWork || false,
            currentAddress,
            permanentAddress,
            bankName,
            bankAccountNumber,
            taxId,
            emergencyContact,
            customFields: customFields || {},
            tags: tags || [],
        },
        include: {
            department: true,
            designation: true,
            manager: { select: { id: true, firstName: true, lastName: true } },
        },
    });
    await database_1.prisma.auditLog.create({
        data: {
            tenantId: req.user.tenantId,
            userId: req.user.id,
            action: 'CREATE',
            entityType: 'employee',
            entityId: employee.id,
            newValues: { employeeNumber, firstName, lastName, email },
        },
    });
    res.status(201).json(employee);
});
/**
 * @swagger
 * /employees/{id}:
 *   put:
 *     tags: [Employees]
 *     summary: Update employee
 *     security:
 *       - bearerAuth: []
 */
router.put('/:id', (0, auth_1.requirePermissions)('employees:update'), async (req, res) => {
    const employee = await database_1.prisma.employee.findFirst({
        where: {
            id: req.params.id,
            tenantId: req.user.tenantId,
            deletedAt: null,
        },
    });
    if (!employee) {
        throw new errorHandler_1.NotFoundError('Employee not found');
    }
    const updateData = { ...req.body };
    delete updateData.employeeNumber; // Don't allow changing employee number
    delete updateData.tenantId;
    // Convert dates
    if (updateData.dateOfBirth)
        updateData.dateOfBirth = new Date(updateData.dateOfBirth);
    if (updateData.hireDate)
        updateData.hireDate = new Date(updateData.hireDate);
    if (updateData.probationEndDate)
        updateData.probationEndDate = new Date(updateData.probationEndDate);
    if (updateData.confirmationDate)
        updateData.confirmationDate = new Date(updateData.confirmationDate);
    if (updateData.terminationDate)
        updateData.terminationDate = new Date(updateData.terminationDate);
    const updated = await database_1.prisma.employee.update({
        where: { id: req.params.id },
        data: updateData,
        include: {
            department: true,
            designation: true,
            manager: { select: { id: true, firstName: true, lastName: true } },
        },
    });
    await database_1.prisma.auditLog.create({
        data: {
            tenantId: req.user.tenantId,
            userId: req.user.id,
            action: 'UPDATE',
            entityType: 'employee',
            entityId: updated.id,
            oldValues: employee,
            newValues: updateData,
        },
    });
    res.json(updated);
});
/**
 * @swagger
 * /employees/{id}:
 *   delete:
 *     tags: [Employees]
 *     summary: Delete employee (soft delete)
 *     security:
 *       - bearerAuth: []
 */
router.delete('/:id', (0, auth_1.requirePermissions)('employees:delete'), async (req, res) => {
    const employee = await database_1.prisma.employee.findFirst({
        where: {
            id: req.params.id,
            tenantId: req.user.tenantId,
            deletedAt: null,
        },
    });
    if (!employee) {
        throw new errorHandler_1.NotFoundError('Employee not found');
    }
    await database_1.prisma.employee.update({
        where: { id: req.params.id },
        data: { deletedAt: new Date() },
    });
    await database_1.prisma.auditLog.create({
        data: {
            tenantId: req.user.tenantId,
            userId: req.user.id,
            action: 'DELETE',
            entityType: 'employee',
            entityId: req.params.id,
        },
    });
    res.json({ message: 'Employee deleted successfully' });
});
/**
 * @swagger
 * /employees/{id}/documents:
 *   get:
 *     tags: [Employees]
 *     summary: Get employee documents
 *     security:
 *       - bearerAuth: []
 */
router.get('/:id/documents', (0, auth_1.requirePermissions)('employees:read'), async (req, res) => {
    const documents = await database_1.prisma.document.findMany({
        where: {
            employeeId: req.params.id,
            tenantId: req.user.tenantId,
            deletedAt: null,
        },
        orderBy: { createdAt: 'desc' },
    });
    res.json(documents);
});
/**
 * @swagger
 * /employees/{id}/salary-history:
 *   get:
 *     tags: [Employees]
 *     summary: Get employee salary history
 *     security:
 *       - bearerAuth: []
 */
router.get('/:id/salary-history', (0, auth_1.requirePermissions)('payroll:read'), async (req, res) => {
    const salaryRecords = await database_1.prisma.salaryRecord.findMany({
        where: {
            employeeId: req.params.id,
            tenantId: req.user.tenantId,
        },
        orderBy: { effectiveFrom: 'desc' },
    });
    res.json(salaryRecords);
});
/**
 * @swagger
 * /employees/{id}/leave-balances:
 *   get:
 *     tags: [Employees]
 *     summary: Get employee leave balances
 *     security:
 *       - bearerAuth: []
 */
router.get('/:id/leave-balances', (0, auth_1.requirePermissions)('leaves:read'), async (req, res) => {
    const year = parseInt(req.query.year) || new Date().getFullYear();
    const balances = await database_1.prisma.leaveBalance.findMany({
        where: {
            employeeId: req.params.id,
            tenantId: req.user.tenantId,
            year,
        },
        include: { leaveType: true },
    });
    res.json(balances);
});
/**
 * @swagger
 * /employees/{id}/org-chart:
 *   get:
 *     tags: [Employees]
 *     summary: Get employee org chart (direct reports)
 *     security:
 *       - bearerAuth: []
 */
router.get('/:id/org-chart', (0, auth_1.requirePermissions)('employees:read'), async (req, res) => {
    const employee = await database_1.prisma.employee.findFirst({
        where: {
            id: req.params.id,
            tenantId: req.user.tenantId,
            deletedAt: null,
        },
        include: {
            department: true,
            designation: true,
            manager: {
                select: {
                    id: true,
                    firstName: true,
                    lastName: true,
                    designation: { select: { name: true } },
                    avatar: true,
                },
            },
            directReports: {
                where: { deletedAt: null },
                select: {
                    id: true,
                    firstName: true,
                    lastName: true,
                    designation: { select: { name: true } },
                    avatar: true,
                    directReports: {
                        where: { deletedAt: null },
                        select: {
                            id: true,
                            firstName: true,
                            lastName: true,
                        },
                    },
                },
            },
        },
    });
    if (!employee) {
        throw new errorHandler_1.NotFoundError('Employee not found');
    }
    res.json(employee);
});
/**
 * @swagger
 * /employees/stats:
 *   get:
 *     tags: [Employees]
 *     summary: Get employee statistics
 *     security:
 *       - bearerAuth: []
 */
router.get('/stats/overview', (0, auth_1.requirePermissions)('employees:read'), async (req, res) => {
    const tenantId = req.user.tenantId;
    const [totalEmployees, activeEmployees, onLeaveEmployees, newHiresThisMonth, byDepartment, byEmploymentType, byStatus,] = await Promise.all([
        database_1.prisma.employee.count({ where: { tenantId, deletedAt: null } }),
        database_1.prisma.employee.count({ where: { tenantId, employmentStatus: 'ACTIVE', deletedAt: null } }),
        database_1.prisma.employee.count({ where: { tenantId, employmentStatus: 'ON_LEAVE', deletedAt: null } }),
        database_1.prisma.employee.count({
            where: {
                tenantId,
                deletedAt: null,
                hireDate: {
                    gte: new Date(new Date().getFullYear(), new Date().getMonth(), 1),
                },
            },
        }),
        database_1.prisma.employee.groupBy({
            by: ['departmentId'],
            where: { tenantId, deletedAt: null },
            _count: true,
        }),
        database_1.prisma.employee.groupBy({
            by: ['employmentType'],
            where: { tenantId, deletedAt: null },
            _count: true,
        }),
        database_1.prisma.employee.groupBy({
            by: ['employmentStatus'],
            where: { tenantId, deletedAt: null },
            _count: true,
        }),
    ]);
    res.json({
        totalEmployees,
        activeEmployees,
        onLeaveEmployees,
        newHiresThisMonth,
        byDepartment,
        byEmploymentType,
        byStatus,
    });
});
exports.default = router;
//# sourceMappingURL=employees.routes.js.map