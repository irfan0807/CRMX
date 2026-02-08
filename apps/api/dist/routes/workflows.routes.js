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
 * /workflows:
 *   get:
 *     tags: [Workflows]
 *     summary: List workflows
 *     security:
 *       - bearerAuth: []
 */
router.get('/', (0, auth_1.requirePermissions)('workflows:read'), (0, validate_1.validate)([
    (0, express_validator_1.query)('page').optional().isInt({ min: 1 }),
    (0, express_validator_1.query)('limit').optional().isInt({ min: 1, max: 100 }),
]), async (req, res) => {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 20;
    const { type, status, entityType } = req.query;
    const where = {
        tenantId: req.user.tenantId,
    };
    if (type)
        where.type = type;
    if (status)
        where.status = status;
    if (entityType)
        where.entityType = entityType;
    const result = await (0, database_1.paginate)(database_1.prisma.workflow, {
        where,
        orderBy: { createdAt: 'desc' },
        include: {
            initiator: {
                select: { id: true, firstName: true, lastName: true, email: true },
            },
            _count: { select: { approvals: true } },
        },
    }, page, limit);
    res.json(result);
});
/**
 * @swagger
 * /workflows/pending:
 *   get:
 *     tags: [Workflows]
 *     summary: Get workflows pending my approval
 *     security:
 *       - bearerAuth: []
 */
router.get('/pending', async (req, res) => {
    const pendingApprovals = await database_1.prisma.workflowApproval.findMany({
        where: {
            approverId: req.user.id,
            status: 'PENDING',
            workflow: {
                status: 'PENDING',
            },
        },
        include: {
            workflow: {
                include: {
                    initiator: {
                        select: { firstName: true, lastName: true, email: true },
                    },
                },
            },
        },
        orderBy: { createdAt: 'asc' },
    });
    res.json(pendingApprovals);
});
/**
 * @swagger
 * /workflows/my:
 *   get:
 *     tags: [Workflows]
 *     summary: Get workflows I initiated
 *     security:
 *       - bearerAuth: []
 */
router.get('/my', async (req, res) => {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 20;
    const result = await (0, database_1.paginate)(database_1.prisma.workflow, {
        where: { initiatorId: req.user.id },
        orderBy: { createdAt: 'desc' },
        include: {
            approvals: {
                include: {
                    approver: {
                        select: { firstName: true, lastName: true },
                    },
                },
                orderBy: { stepNumber: 'asc' },
            },
        },
    }, page, limit);
    res.json(result);
});
/**
 * @swagger
 * /workflows/{id}:
 *   get:
 *     tags: [Workflows]
 *     summary: Get workflow by ID
 *     security:
 *       - bearerAuth: []
 */
router.get('/:id', async (req, res) => {
    const workflow = await database_1.prisma.workflow.findFirst({
        where: {
            id: req.params.id,
            tenantId: req.user.tenantId,
        },
        include: {
            initiator: {
                select: { id: true, firstName: true, lastName: true, email: true },
            },
            approvals: {
                include: {
                    approver: {
                        select: { id: true, firstName: true, lastName: true, email: true },
                    },
                },
                orderBy: { stepNumber: 'asc' },
            },
        },
    });
    if (!workflow) {
        throw new errorHandler_1.NotFoundError('Workflow not found');
    }
    res.json(workflow);
});
/**
 * @swagger
 * /workflows:
 *   post:
 *     tags: [Workflows]
 *     summary: Create workflow
 *     security:
 *       - bearerAuth: []
 */
router.post('/', (0, validate_1.validate)([
    (0, express_validator_1.body)('type').isIn([
        'LEAVE_REQUEST',
        'EXPENSE_CLAIM',
        'SALARY_CHANGE',
        'PROMOTION',
        'TRANSFER',
        'RESIGNATION',
        'TERMINATION',
        'ASSET_REQUEST',
        'DOCUMENT_APPROVAL',
        'CUSTOM',
    ]),
    (0, express_validator_1.body)('title').notEmpty().trim(),
    (0, express_validator_1.body)('approvers').isArray({ min: 1 }),
]), async (req, res) => {
    const { type, title, description, entityType, entityId, data, approvers, isSequential, } = req.body;
    // Create workflow
    const workflow = await database_1.prisma.workflow.create({
        data: {
            tenantId: req.user.tenantId,
            type,
            title,
            description,
            entityType,
            entityId,
            data: data || {},
            status: 'PENDING',
            currentStep: 1,
            totalSteps: approvers.length,
            initiatorId: req.user.id,
            isSequential: isSequential ?? true,
        },
    });
    // Create approval steps
    for (let i = 0; i < approvers.length; i++) {
        await database_1.prisma.workflowApproval.create({
            data: {
                tenantId: req.user.tenantId,
                workflowId: workflow.id,
                approverId: approvers[i].userId,
                stepNumber: i + 1,
                stepName: approvers[i].stepName || `Step ${i + 1}`,
                status: i === 0 || !isSequential ? 'PENDING' : 'WAITING',
            },
        });
        // Notify first approver (or all if not sequential)
        if (i === 0 || !isSequential) {
            await database_1.prisma.notification.create({
                data: {
                    tenantId: req.user.tenantId,
                    userId: approvers[i].userId,
                    type: 'WORKFLOW_PENDING',
                    title: 'Approval Required',
                    message: `You have a pending approval: ${title}`,
                    entityType: 'workflow',
                    entityId: workflow.id,
                    channels: ['in_app', 'email'],
                },
            });
        }
    }
    const result = await database_1.prisma.workflow.findUnique({
        where: { id: workflow.id },
        include: {
            approvals: {
                include: {
                    approver: {
                        select: { firstName: true, lastName: true },
                    },
                },
                orderBy: { stepNumber: 'asc' },
            },
        },
    });
    res.status(201).json(result);
});
/**
 * @swagger
 * /workflows/{id}/approve:
 *   post:
 *     tags: [Workflows]
 *     summary: Approve workflow step
 *     security:
 *       - bearerAuth: []
 */
router.post('/:id/approve', (0, validate_1.validate)([(0, express_validator_1.body)('comment').optional()]), async (req, res) => {
    const workflow = await database_1.prisma.workflow.findFirst({
        where: {
            id: req.params.id,
            tenantId: req.user.tenantId,
            status: 'PENDING',
        },
        include: {
            approvals: {
                orderBy: { stepNumber: 'asc' },
            },
        },
    });
    if (!workflow) {
        throw new errorHandler_1.NotFoundError('Workflow not found or already completed');
    }
    // Find pending approval for this user
    const pendingApproval = workflow.approvals.find((a) => a.approverId === req.user.id && a.status === 'PENDING');
    if (!pendingApproval) {
        throw new errorHandler_1.BadRequestError('No pending approval found for this user');
    }
    // Update approval
    await database_1.prisma.workflowApproval.update({
        where: { id: pendingApproval.id },
        data: {
            status: 'APPROVED',
            comment: req.body.comment,
            decidedAt: new Date(),
        },
    });
    // Check if all approvals are complete
    const remainingApprovals = workflow.approvals.filter((a) => a.id !== pendingApproval.id && a.status !== 'APPROVED');
    if (remainingApprovals.length === 0) {
        // Workflow complete
        await database_1.prisma.workflow.update({
            where: { id: workflow.id },
            data: {
                status: 'APPROVED',
                completedAt: new Date(),
            },
        });
        // Notify initiator
        await database_1.prisma.notification.create({
            data: {
                tenantId: req.user.tenantId,
                userId: workflow.initiatorId,
                type: 'WORKFLOW_APPROVED',
                title: 'Workflow Approved',
                message: `Your request "${workflow.title}" has been fully approved`,
                entityType: 'workflow',
                entityId: workflow.id,
                channels: ['in_app', 'email'],
            },
        });
        // Execute workflow action based on type
        await executeWorkflowAction(workflow);
    }
    else if (workflow.isSequential) {
        // Move to next step
        const nextApproval = remainingApprovals.find((a) => a.status === 'WAITING');
        if (nextApproval) {
            await database_1.prisma.workflowApproval.update({
                where: { id: nextApproval.id },
                data: { status: 'PENDING' },
            });
            await database_1.prisma.workflow.update({
                where: { id: workflow.id },
                data: { currentStep: nextApproval.stepNumber },
            });
            // Notify next approver
            await database_1.prisma.notification.create({
                data: {
                    tenantId: req.user.tenantId,
                    userId: nextApproval.approverId,
                    type: 'WORKFLOW_PENDING',
                    title: 'Approval Required',
                    message: `You have a pending approval: ${workflow.title}`,
                    entityType: 'workflow',
                    entityId: workflow.id,
                    channels: ['in_app', 'email'],
                },
            });
        }
    }
    const updated = await database_1.prisma.workflow.findUnique({
        where: { id: workflow.id },
        include: {
            approvals: {
                include: {
                    approver: {
                        select: { firstName: true, lastName: true },
                    },
                },
                orderBy: { stepNumber: 'asc' },
            },
        },
    });
    res.json(updated);
});
/**
 * @swagger
 * /workflows/{id}/reject:
 *   post:
 *     tags: [Workflows]
 *     summary: Reject workflow
 *     security:
 *       - bearerAuth: []
 */
router.post('/:id/reject', (0, validate_1.validate)([(0, express_validator_1.body)('comment').notEmpty()]), async (req, res) => {
    const workflow = await database_1.prisma.workflow.findFirst({
        where: {
            id: req.params.id,
            tenantId: req.user.tenantId,
            status: 'PENDING',
        },
        include: {
            approvals: true,
        },
    });
    if (!workflow) {
        throw new errorHandler_1.NotFoundError('Workflow not found or already completed');
    }
    // Find pending approval for this user
    const pendingApproval = workflow.approvals.find((a) => a.approverId === req.user.id && a.status === 'PENDING');
    if (!pendingApproval) {
        throw new errorHandler_1.BadRequestError('No pending approval found for this user');
    }
    // Update approval
    await database_1.prisma.workflowApproval.update({
        where: { id: pendingApproval.id },
        data: {
            status: 'REJECTED',
            comment: req.body.comment,
            decidedAt: new Date(),
        },
    });
    // Reject entire workflow
    await database_1.prisma.workflow.update({
        where: { id: workflow.id },
        data: {
            status: 'REJECTED',
            completedAt: new Date(),
        },
    });
    // Cancel remaining approvals
    await database_1.prisma.workflowApproval.updateMany({
        where: {
            workflowId: workflow.id,
            status: { in: ['PENDING', 'WAITING'] },
        },
        data: { status: 'CANCELLED' },
    });
    // Notify initiator
    await database_1.prisma.notification.create({
        data: {
            tenantId: req.user.tenantId,
            userId: workflow.initiatorId,
            type: 'WORKFLOW_REJECTED',
            title: 'Workflow Rejected',
            message: `Your request "${workflow.title}" has been rejected: ${req.body.comment}`,
            entityType: 'workflow',
            entityId: workflow.id,
            channels: ['in_app', 'email'],
        },
    });
    const updated = await database_1.prisma.workflow.findUnique({
        where: { id: workflow.id },
        include: {
            approvals: {
                include: {
                    approver: {
                        select: { firstName: true, lastName: true },
                    },
                },
                orderBy: { stepNumber: 'asc' },
            },
        },
    });
    res.json(updated);
});
/**
 * @swagger
 * /workflows/{id}/cancel:
 *   post:
 *     tags: [Workflows]
 *     summary: Cancel workflow
 *     security:
 *       - bearerAuth: []
 */
router.post('/:id/cancel', async (req, res) => {
    const workflow = await database_1.prisma.workflow.findFirst({
        where: {
            id: req.params.id,
            tenantId: req.user.tenantId,
            status: 'PENDING',
            initiatorId: req.user.id,
        },
    });
    if (!workflow) {
        throw new errorHandler_1.NotFoundError('Workflow not found or cannot be cancelled');
    }
    await database_1.prisma.workflow.update({
        where: { id: workflow.id },
        data: {
            status: 'CANCELLED',
            completedAt: new Date(),
        },
    });
    await database_1.prisma.workflowApproval.updateMany({
        where: { workflowId: workflow.id },
        data: { status: 'CANCELLED' },
    });
    res.json({ message: 'Workflow cancelled successfully' });
});
// Helper function to execute workflow actions
async function executeWorkflowAction(workflow) {
    const data = workflow.data;
    switch (workflow.type) {
        case 'LEAVE_REQUEST':
            if (workflow.entityId) {
                await database_1.prisma.leaveRequest.update({
                    where: { id: workflow.entityId },
                    data: { status: 'APPROVED' },
                });
            }
            break;
        case 'SALARY_CHANGE':
            if (data.employeeId && data.newSalary) {
                await database_1.prisma.salaryRecord.updateMany({
                    where: {
                        employeeId: data.employeeId,
                        status: 'ACTIVE',
                    },
                    data: { status: 'SUPERSEDED' },
                });
                await database_1.prisma.salaryRecord.create({
                    data: {
                        tenantId: workflow.tenantId,
                        employeeId: data.employeeId,
                        basicSalary: data.newSalary,
                        effectiveFrom: new Date(),
                        status: 'ACTIVE',
                        reason: `Approved via workflow: ${workflow.title}`,
                    },
                });
            }
            break;
        case 'ASSET_REQUEST':
            if (data.assetId && data.employeeId) {
                await database_1.prisma.asset.update({
                    where: { id: data.assetId },
                    data: {
                        assignedToId: data.employeeId,
                        assignedAt: new Date(),
                        status: 'ASSIGNED',
                    },
                });
            }
            break;
        // Add more workflow actions as needed
    }
}
exports.default = router;
//# sourceMappingURL=workflows.routes.js.map