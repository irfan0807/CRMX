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
 * /departments:
 *   get:
 *     tags: [Departments]
 *     summary: List all departments
 *     security:
 *       - bearerAuth: []
 */
router.get('/', (0, auth_1.requirePermissions)('departments:read'), (0, validate_1.validate)([
    (0, express_validator_1.query)('page').optional().isInt({ min: 1 }),
    (0, express_validator_1.query)('limit').optional().isInt({ min: 1, max: 100 }),
    (0, express_validator_1.query)('includeInactive').optional().isBoolean(),
]), async (req, res) => {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 50;
    const includeInactive = req.query.includeInactive === 'true';
    const where = {
        tenantId: req.user.tenantId,
    };
    if (!includeInactive) {
        where.isActive = true;
    }
    const result = await (0, database_1.paginate)(database_1.prisma.department, {
        where,
        orderBy: { name: 'asc' },
        include: {
            parent: { select: { id: true, name: true, code: true } },
            children: {
                where: includeInactive ? {} : { isActive: true },
                select: { id: true, name: true, code: true },
            },
            _count: {
                select: { employees: true },
            },
        },
    }, page, limit);
    res.json(result);
});
/**
 * @swagger
 * /departments/tree:
 *   get:
 *     tags: [Departments]
 *     summary: Get department hierarchy tree
 *     security:
 *       - bearerAuth: []
 */
router.get('/tree', (0, auth_1.requirePermissions)('departments:read'), async (req, res) => {
    const departments = await database_1.prisma.department.findMany({
        where: {
            tenantId: req.user.tenantId,
            isActive: true,
        },
        include: {
            _count: { select: { employees: true } },
        },
        orderBy: { name: 'asc' },
    });
    // Build tree structure
    const buildTree = (parentId) => {
        return departments
            .filter((d) => d.parentId === parentId)
            .map((d) => ({
            id: d.id,
            name: d.name,
            code: d.code,
            employeeCount: d._count.employees,
            children: buildTree(d.id),
        }));
    };
    const tree = buildTree(null);
    res.json(tree);
});
/**
 * @swagger
 * /departments/{id}:
 *   get:
 *     tags: [Departments]
 *     summary: Get department by ID
 *     security:
 *       - bearerAuth: []
 */
router.get('/:id', (0, auth_1.requirePermissions)('departments:read'), async (req, res) => {
    const department = await database_1.prisma.department.findFirst({
        where: {
            id: req.params.id,
            tenantId: req.user.tenantId,
        },
        include: {
            parent: true,
            children: { where: { isActive: true } },
            employees: {
                where: { deletedAt: null },
                select: {
                    id: true,
                    firstName: true,
                    lastName: true,
                    email: true,
                    designation: { select: { name: true } },
                    avatar: true,
                },
                take: 10,
            },
            _count: { select: { employees: true } },
        },
    });
    if (!department) {
        throw new errorHandler_1.NotFoundError('Department not found');
    }
    res.json(department);
});
/**
 * @swagger
 * /departments:
 *   post:
 *     tags: [Departments]
 *     summary: Create new department
 *     security:
 *       - bearerAuth: []
 */
router.post('/', (0, auth_1.requirePermissions)('departments:create'), (0, validate_1.validate)([
    (0, express_validator_1.body)('name').notEmpty().trim(),
    (0, express_validator_1.body)('code').notEmpty().trim(),
    (0, express_validator_1.body)('description').optional(),
    (0, express_validator_1.body)('parentId').optional(),
    (0, express_validator_1.body)('headId').optional(),
    (0, express_validator_1.body)('costCenter').optional(),
]), async (req, res) => {
    const { name, code, description, parentId, headId, costCenter } = req.body;
    // Check unique code
    const existing = await database_1.prisma.department.findFirst({
        where: {
            code,
            tenantId: req.user.tenantId,
        },
    });
    if (existing) {
        throw new errorHandler_1.BadRequestError('Department code already exists');
    }
    // Verify parent if provided
    if (parentId) {
        const parent = await database_1.prisma.department.findFirst({
            where: { id: parentId, tenantId: req.user.tenantId },
        });
        if (!parent) {
            throw new errorHandler_1.BadRequestError('Invalid parent department');
        }
    }
    const department = await database_1.prisma.department.create({
        data: {
            tenantId: req.user.tenantId,
            name,
            code,
            description,
            parentId,
            headId,
            costCenter,
            isActive: true,
        },
        include: {
            parent: { select: { id: true, name: true } },
        },
    });
    await database_1.prisma.auditLog.create({
        data: {
            tenantId: req.user.tenantId,
            userId: req.user.id,
            action: 'CREATE',
            entityType: 'department',
            entityId: department.id,
            newValues: { name, code },
        },
    });
    res.status(201).json(department);
});
/**
 * @swagger
 * /departments/{id}:
 *   put:
 *     tags: [Departments]
 *     summary: Update department
 *     security:
 *       - bearerAuth: []
 */
router.put('/:id', (0, auth_1.requirePermissions)('departments:update'), (0, validate_1.validate)([
    (0, express_validator_1.body)('name').optional().trim(),
    (0, express_validator_1.body)('description').optional(),
    (0, express_validator_1.body)('parentId').optional(),
    (0, express_validator_1.body)('headId').optional(),
    (0, express_validator_1.body)('costCenter').optional(),
    (0, express_validator_1.body)('isActive').optional().isBoolean(),
]), async (req, res) => {
    const department = await database_1.prisma.department.findFirst({
        where: {
            id: req.params.id,
            tenantId: req.user.tenantId,
        },
    });
    if (!department) {
        throw new errorHandler_1.NotFoundError('Department not found');
    }
    // Prevent circular parent reference
    if (req.body.parentId === req.params.id) {
        throw new errorHandler_1.BadRequestError('Department cannot be its own parent');
    }
    const updateData = { ...req.body };
    delete updateData.code; // Don't allow code change
    delete updateData.tenantId;
    const updated = await database_1.prisma.department.update({
        where: { id: req.params.id },
        data: updateData,
        include: {
            parent: { select: { id: true, name: true } },
            _count: { select: { employees: true } },
        },
    });
    await database_1.prisma.auditLog.create({
        data: {
            tenantId: req.user.tenantId,
            userId: req.user.id,
            action: 'UPDATE',
            entityType: 'department',
            entityId: updated.id,
            oldValues: department,
            newValues: updateData,
        },
    });
    res.json(updated);
});
/**
 * @swagger
 * /departments/{id}:
 *   delete:
 *     tags: [Departments]
 *     summary: Delete department
 *     security:
 *       - bearerAuth: []
 */
router.delete('/:id', (0, auth_1.requirePermissions)('departments:delete'), async (req, res) => {
    const department = await database_1.prisma.department.findFirst({
        where: {
            id: req.params.id,
            tenantId: req.user.tenantId,
        },
        include: {
            _count: { select: { employees: true, children: true } },
        },
    });
    if (!department) {
        throw new errorHandler_1.NotFoundError('Department not found');
    }
    if (department._count.employees > 0) {
        throw new errorHandler_1.BadRequestError('Cannot delete department with employees');
    }
    if (department._count.children > 0) {
        throw new errorHandler_1.BadRequestError('Cannot delete department with sub-departments');
    }
    await database_1.prisma.department.delete({
        where: { id: req.params.id },
    });
    await database_1.prisma.auditLog.create({
        data: {
            tenantId: req.user.tenantId,
            userId: req.user.id,
            action: 'DELETE',
            entityType: 'department',
            entityId: req.params.id,
        },
    });
    res.json({ message: 'Department deleted successfully' });
});
/**
 * @swagger
 * /departments/{id}/employees:
 *   get:
 *     tags: [Departments]
 *     summary: Get department employees
 *     security:
 *       - bearerAuth: []
 */
router.get('/:id/employees', (0, auth_1.requirePermissions)('departments:read'), async (req, res) => {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 20;
    const result = await (0, database_1.paginate)(database_1.prisma.employee, {
        where: {
            departmentId: req.params.id,
            tenantId: req.user.tenantId,
            deletedAt: null,
        },
        orderBy: { firstName: 'asc' },
        include: {
            designation: { select: { id: true, name: true } },
            manager: { select: { id: true, firstName: true, lastName: true } },
        },
    }, page, limit);
    res.json(result);
});
exports.default = router;
//# sourceMappingURL=departments.routes.js.map