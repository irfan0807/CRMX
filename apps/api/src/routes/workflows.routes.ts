import { Router } from 'express';
import { body, query } from 'express-validator';
import { Workflow, WorkflowApproval, Notification } from '@super-crm/database';
import { paginate } from '../config/database';
import { validate } from '../middleware/validate';
import { authenticate, requirePermissions, hasPermission, AuthRequest } from '../middleware/auth';
import { NotFoundError, BadRequestError, ConflictError } from '../middleware/errorHandler';
import { assertWorkflowAllowed, assertApprovalsCount, runWorkflowAction } from '../services/workflow-actions';

const router: ReturnType<typeof Router> = Router();

router.use(authenticate);

const APPROVAL_TIMELINE = {
  path: 'approvals',
  options: { sort: { stepNumber: 1 } },
  populate: { path: 'approver', select: 'firstName lastName email' },
};

/**
 * @swagger
 * /workflows:
 *   get:
 *     tags: [Workflows]
 *     summary: List workflows
 *     security:
 *       - bearerAuth: []
 */
router.get(
  '/',
  requirePermissions('workflows:read'),
  validate([
    query('page').optional().isInt({ min: 1 }),
    query('limit').optional().isInt({ min: 1, max: 100 }),
  ]),
  async (req: AuthRequest, res) => {
    const page = parseInt(req.query.page as string) || 1;
    const limit = parseInt(req.query.limit as string) || 20;
    const { type, status, entityType } = req.query;

    const where: Record<string, any> = {
      tenantId: req.user!.tenantId,
    };

    if (type) where.type = type;
    if (status) where.status = status;
    if (entityType) where.entityType = entityType;

    const result = await paginate(Workflow, where, page, limit, {
      sort: { createdAt: -1 },
      populate: [
        { path: 'initiator', select: 'firstName lastName email' },
        { path: 'approvals', select: '_id' },
      ],
    });

    res.json(result);
  },
);

/**
 * @swagger
 * /workflows/pending:
 *   get:
 *     tags: [Workflows]
 *     summary: Get workflows pending my approval
 *     security:
 *       - bearerAuth: []
 */
router.get('/pending', async (req: AuthRequest, res) => {
  const pendingWorkflowIds = await Workflow.find({
    tenantId: req.user!.tenantId,
    status: 'PENDING',
  }).distinct('_id');

  const pendingApprovals = await WorkflowApproval.find({
    tenantId: req.user!.tenantId,
    approverId: req.user!.id,
    status: 'PENDING',
    workflowId: { $in: pendingWorkflowIds },
  })
    .populate({
      path: 'workflow',
      populate: { path: 'initiator', select: 'firstName lastName email' },
    })
    .sort({ createdAt: 1 });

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
router.get('/my', async (req: AuthRequest, res) => {
  const page = parseInt(req.query.page as string) || 1;
  const limit = parseInt(req.query.limit as string) || 20;

  const result = await paginate(
    Workflow,
    { tenantId: req.user!.tenantId, initiatorId: req.user!.id },
    page,
    limit,
    {
      sort: { createdAt: -1 },
      populate: {
        path: 'approvals',
        options: { sort: { stepNumber: 1 } },
        populate: { path: 'approver', select: 'firstName lastName' },
      },
    },
  );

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
router.get('/:id', async (req: AuthRequest, res) => {
  const workflow = await Workflow.findOne({
    _id: req.params.id,
    tenantId: req.user!.tenantId,
  })
    .populate({ path: 'initiator', select: 'firstName lastName email' })
    .populate(APPROVAL_TIMELINE);

  // Requests can hold pay and leave details: only the people in them, and whoever oversees workflows, see them.
  const involved = workflow && (String(workflow.initiatorId) === req.user!.id
    || (workflow.approvals || []).some((a) => String(a.approverId) === req.user!.id)
    || hasPermission(req, 'workflows:read'));
  if (!workflow || !involved) {
    throw new NotFoundError('Workflow not found');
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
router.post(
  '/',
  validate([
    body('type').isIn([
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
    body('title').notEmpty().trim(),
    body('approvers').isArray({ min: 1, max: 20 }),
    body('approvers.*.userId').isMongoId(),
    body('entityId').optional({ values: 'null' }).isString(),
    body('data').optional({ values: 'null' }).isObject(),
  ]),
  async (req: AuthRequest, res) => {
    const {
      type,
      title,
      description,
      entityType,
      entityId,
      data,
      approvers,
      isSequential,
    } = req.body;

    const sequential = isSequential ?? true;

    await assertWorkflowAllowed(
      { type, title, tenantId: req.user!.tenantId, initiatorId: req.user!.id, entityId, data },
      approvers.map((a: any) => String(a.userId)),
      { id: req.user!.id, employeeId: req.user!.employeeId, permissions: req.user!.role.permissions },
    );

    const workflow = await Workflow.create({
      tenantId: req.user!.tenantId,
      type,
      title,
      description,
      entityType,
      entityId,
      data: data || {},
      status: 'PENDING',
      currentStep: 1,
      totalSteps: approvers.length,
      initiatorId: req.user!.id,
      isSequential: sequential,
    });

    for (let i = 0; i < approvers.length; i++) {
      const isFirstOrParallel = i === 0 || !sequential;

      await WorkflowApproval.create({
        tenantId: req.user!.tenantId,
        workflowId: workflow._id,
        approverId: approvers[i].userId,
        stepNumber: i + 1,
        stepName: approvers[i].stepName || `Step ${i + 1}`,
        status: isFirstOrParallel ? 'PENDING' : 'WAITING',
      });

      // Notify first approver (or all if not sequential)
      if (isFirstOrParallel) {
        await Notification.create({
          tenantId: req.user!.tenantId,
          userId: approvers[i].userId,
          type: 'WORKFLOW_PENDING',
          title: 'Approval Required',
          message: `You have a pending approval: ${title}`,
          data: {
            entityType: 'workflow',
            entityId: workflow._id,
            channels: ['in_app', 'email'],
          },
        });
      }
    }

    const result = await Workflow.findById(workflow._id).populate(APPROVAL_TIMELINE);

    res.status(201).json(result);
  },
);

/**
 * @swagger
 * /workflows/{id}/approve:
 *   post:
 *     tags: [Workflows]
 *     summary: Approve workflow step
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/:id/approve',
  validate([body('comment').optional()]),
  async (req: AuthRequest, res) => {
    const workflow = await Workflow.findOne({
      _id: req.params.id,
      tenantId: req.user!.tenantId,
      status: 'PENDING',
    });

    if (!workflow) {
      throw new NotFoundError('Workflow not found or already completed');
    }

    const approvals = await WorkflowApproval.find({ workflowId: workflow._id }).sort({ stepNumber: 1 });

    // Find pending approval for this user
    const pendingApproval = approvals.find(
      (a) => String(a.approverId) === req.user!.id && a.status === 'PENDING',
    );

    if (!pendingApproval) {
      throw new BadRequestError('No pending approval found for this user');
    }

    const remainingApprovals = approvals.filter(
      (a) => String(a._id) !== String(pendingApproval._id) && a.status !== 'APPROVED',
    );
    const last = remainingApprovals.length === 0;
    if (last) {
      const approvedBy = approvals.filter((a) => a.status === 'APPROVED').map((a) => String(a.approverId));
      await assertApprovalsCount(workflow.toObject(), [...approvedBy, req.user!.id]);
    }

    // Recorded once, even when Approve is pressed twice.
    const recorded = await WorkflowApproval.updateOne(
      { _id: pendingApproval._id, status: 'PENDING' },
      { status: 'APPROVED', comment: req.body.comment, decidedAt: new Date() },
    );
    if (!recorded.modifiedCount) throw new ConflictError('This step was already decided');

    if (last) {
      const finished = await Workflow.updateOne(
        { _id: workflow._id, status: 'PENDING' },
        { status: 'APPROVED', completedAt: new Date() },
      );
      if (!finished.modifiedCount) throw new ConflictError('This request was already decided');
      try {
        await runWorkflowAction(workflow.toObject(), req.user!.id, req.body.comment);
      } catch (error) {
        // The change could not be made, so the request goes back to waiting for this approval.
        await Workflow.updateOne({ _id: workflow._id }, { status: 'PENDING', $unset: { completedAt: 1 } });
        await WorkflowApproval.updateOne({ _id: pendingApproval._id }, { status: 'PENDING', $unset: { decidedAt: 1, comment: 1 } });
        throw error;
      }

      await Notification.create({
        tenantId: req.user!.tenantId,
        userId: workflow.initiatorId,
        type: 'WORKFLOW_APPROVED',
        title: 'Workflow Approved',
        message: `Your request "${workflow.title}" has been fully approved`,
        data: {
          entityType: 'workflow',
          entityId: workflow._id,
          channels: ['in_app', 'email'],
        },
      });
    } else if (workflow.isSequential) {
      // Move to next step
      const nextApproval = remainingApprovals.find((a) => a.status === 'WAITING');
      if (nextApproval) {
        await WorkflowApproval.updateOne({ _id: nextApproval._id }, { status: 'PENDING' });

        await Workflow.updateOne({ _id: workflow._id }, { currentStep: nextApproval.stepNumber });

        await Notification.create({
          tenantId: req.user!.tenantId,
          userId: nextApproval.approverId,
          type: 'WORKFLOW_PENDING',
          title: 'Approval Required',
          message: `You have a pending approval: ${workflow.title}`,
          data: {
            entityType: 'workflow',
            entityId: workflow._id,
            channels: ['in_app', 'email'],
          },
        });
      }
    }

    const updated = await Workflow.findById(workflow._id).populate(APPROVAL_TIMELINE);

    res.json(updated);
  },
);

/**
 * @swagger
 * /workflows/{id}/reject:
 *   post:
 *     tags: [Workflows]
 *     summary: Reject workflow
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/:id/reject',
  validate([body('comment').notEmpty()]),
  async (req: AuthRequest, res) => {
    const workflow = await Workflow.findOne({
      _id: req.params.id,
      tenantId: req.user!.tenantId,
      status: 'PENDING',
    });

    if (!workflow) {
      throw new NotFoundError('Workflow not found or already completed');
    }

    const approvals = await WorkflowApproval.find({ workflowId: workflow._id });

    const pendingApproval = approvals.find(
      (a) => String(a.approverId) === req.user!.id && a.status === 'PENDING',
    );

    if (!pendingApproval) {
      throw new BadRequestError('No pending approval found for this user');
    }

    await WorkflowApproval.updateOne(
      { _id: pendingApproval._id },
      { status: 'REJECTED', comment: req.body.comment, decidedAt: new Date() },
    );

    await Workflow.updateOne(
      { _id: workflow._id },
      { status: 'REJECTED', completedAt: new Date() },
    );

    // Cancel remaining approvals
    await WorkflowApproval.updateMany(
      { workflowId: workflow._id, status: { $in: ['PENDING', 'WAITING'] } },
      { status: 'CANCELLED' },
    );

    await Notification.create({
      tenantId: req.user!.tenantId,
      userId: workflow.initiatorId,
      type: 'WORKFLOW_REJECTED',
      title: 'Workflow Rejected',
      message: `Your request "${workflow.title}" has been rejected: ${req.body.comment}`,
      data: {
        entityType: 'workflow',
        entityId: workflow._id,
        channels: ['in_app', 'email'],
      },
    });

    const updated = await Workflow.findById(workflow._id).populate(APPROVAL_TIMELINE);

    res.json(updated);
  },
);

/**
 * @swagger
 * /workflows/{id}/cancel:
 *   post:
 *     tags: [Workflows]
 *     summary: Cancel workflow
 *     security:
 *       - bearerAuth: []
 */
router.post('/:id/cancel', async (req: AuthRequest, res) => {
  const workflow = await Workflow.findOne({
    _id: req.params.id,
    tenantId: req.user!.tenantId,
    status: 'PENDING',
    initiatorId: req.user!.id,
  });

  if (!workflow) {
    throw new NotFoundError('Workflow not found or cannot be cancelled');
  }

  await Workflow.updateOne(
    { _id: workflow._id },
    { status: 'CANCELLED', completedAt: new Date() },
  );

  await WorkflowApproval.updateMany({ workflowId: workflow._id }, { status: 'CANCELLED' });

  res.json({ message: 'Workflow cancelled successfully' });
});

export default router;
