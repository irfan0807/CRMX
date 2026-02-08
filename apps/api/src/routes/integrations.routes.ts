import { Router } from 'express';
import { body, query } from 'express-validator';
import axios from 'axios';
import { prisma, paginate } from '../config/database';
import { validate } from '../middleware/validate';
import { authenticate, requirePermissions, AuthRequest } from '../middleware/auth';
import { NotFoundError, BadRequestError } from '../middleware/errorHandler';
import { logger } from '../utils/logger';

const router = Router();

router.use(authenticate);

/**
 * @swagger
 * /integrations:
 *   get:
 *     tags: [Integrations]
 *     summary: List integrations
 *     security:
 *       - bearerAuth: []
 */
router.get('/', requirePermissions('integrations:read'), async (req: AuthRequest, res) => {
  const integrations = await prisma.integration.findMany({
    where: { tenantId: req.user!.tenantId },
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      type: true,
      name: true,
      status: true,
      lastSyncAt: true,
      syncFrequency: true,
      isActive: true,
      createdAt: true,
      _count: { select: { syncLogs: true } },
    },
  });

  res.json(integrations);
});

/**
 * @swagger
 * /integrations/{id}:
 *   get:
 *     tags: [Integrations]
 *     summary: Get integration by ID
 *     security:
 *       - bearerAuth: []
 */
router.get('/:id', requirePermissions('integrations:read'), async (req: AuthRequest, res) => {
  const integration = await prisma.integration.findFirst({
    where: {
      id: req.params.id,
      tenantId: req.user!.tenantId,
    },
    include: {
      syncLogs: {
        orderBy: { createdAt: 'desc' },
        take: 10,
      },
    },
  });

  if (!integration) {
    throw new NotFoundError('Integration not found');
  }

  // Mask sensitive credentials
  const sanitized = {
    ...integration,
    credentials: Object.keys(integration.credentials as object).reduce(
      (acc, key) => ({ ...acc, [key]: '********' }),
      {},
    ),
  };

  res.json(sanitized);
});

/**
 * @swagger
 * /integrations:
 *   post:
 *     tags: [Integrations]
 *     summary: Create integration
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/',
  requirePermissions('integrations:manage'),
  validate([
    body('type').isIn(['SAP', 'QUICKBOOKS', 'XERO', 'SLACK', 'TEAMS', 'GOOGLE_WORKSPACE', 'AZURE_AD', 'CUSTOM_API']),
    body('name').notEmpty().trim(),
    body('credentials').isObject(),
  ]),
  async (req: AuthRequest, res) => {
    const {
      type,
      name,
      description,
      credentials,
      settings,
      syncFrequency,
      fieldMappings,
    } = req.body;

    // Check for existing integration of same type
    const existing = await prisma.integration.findFirst({
      where: {
        tenantId: req.user!.tenantId,
        type,
        isActive: true,
      },
    });

    if (existing) {
      throw new BadRequestError(`An active ${type} integration already exists`);
    }

    const integration = await prisma.integration.create({
      data: {
        tenantId: req.user!.tenantId,
        type,
        name,
        description,
        credentials,
        settings: settings || {},
        syncFrequency: syncFrequency || 'DAILY',
        fieldMappings: fieldMappings || {},
        status: 'PENDING',
        isActive: true,
      },
    });

    // Create audit log
    await prisma.auditLog.create({
      data: {
        tenantId: req.user!.tenantId,
        userId: req.user!.id,
        action: 'CREATE',
        entityType: 'integration',
        entityId: integration.id,
        newValues: { type, name },
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      },
    });

    res.status(201).json(integration);
  },
);

/**
 * @swagger
 * /integrations/{id}:
 *   put:
 *     tags: [Integrations]
 *     summary: Update integration
 *     security:
 *       - bearerAuth: []
 */
router.put(
  '/:id',
  requirePermissions('integrations:manage'),
  async (req: AuthRequest, res) => {
    const integration = await prisma.integration.findFirst({
      where: {
        id: req.params.id,
        tenantId: req.user!.tenantId,
      },
    });

    if (!integration) {
      throw new NotFoundError('Integration not found');
    }

    const { name, description, credentials, settings, syncFrequency, fieldMappings, isActive } = req.body;

    const updated = await prisma.integration.update({
      where: { id: req.params.id },
      data: {
        name,
        description,
        credentials: credentials || undefined,
        settings,
        syncFrequency,
        fieldMappings,
        isActive,
        updatedAt: new Date(),
      },
    });

    res.json(updated);
  },
);

/**
 * @swagger
 * /integrations/{id}/test:
 *   post:
 *     tags: [Integrations]
 *     summary: Test integration connection
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/:id/test',
  requirePermissions('integrations:manage'),
  async (req: AuthRequest, res) => {
    const integration = await prisma.integration.findFirst({
      where: {
        id: req.params.id,
        tenantId: req.user!.tenantId,
      },
    });

    if (!integration) {
      throw new NotFoundError('Integration not found');
    }

    let success = false;
    let message = '';
    const credentials = integration.credentials as Record<string, any>;

    try {
      switch (integration.type) {
        case 'SAP':
          // Test SAP connection
          const sapResponse = await axios.get(`${credentials.baseUrl}/sap/opu/odata/sap/API_BUSINESS_PARTNER`, {
            auth: {
              username: credentials.username,
              password: credentials.password,
            },
            timeout: 10000,
          });
          success = sapResponse.status === 200;
          message = 'SAP connection successful';
          break;

        case 'SLACK':
          // Test Slack connection
          const slackResponse = await axios.post(
            'https://slack.com/api/auth.test',
            {},
            {
              headers: { Authorization: `Bearer ${credentials.botToken}` },
            },
          );
          success = slackResponse.data.ok;
          message = success ? 'Slack connection successful' : slackResponse.data.error;
          break;

        case 'QUICKBOOKS':
        case 'XERO':
          // These require OAuth - just check if tokens exist
          success = !!credentials.accessToken;
          message = success ? 'OAuth tokens present' : 'OAuth tokens missing';
          break;

        case 'CUSTOM_API':
          // Test custom API endpoint
          const customResponse = await axios.get(credentials.testEndpoint || credentials.baseUrl, {
            headers: credentials.headers || {},
            timeout: 10000,
          });
          success = customResponse.status >= 200 && customResponse.status < 300;
          message = 'API connection successful';
          break;

        default:
          message = 'Connection test not implemented for this integration type';
      }
    } catch (error: any) {
      success = false;
      message = error.message || 'Connection test failed';
      logger.error('Integration test failed', { integrationId: integration.id, error: error.message });
    }

    // Update integration status
    await prisma.integration.update({
      where: { id: integration.id },
      data: {
        status: success ? 'ACTIVE' : 'ERROR',
        lastError: success ? null : message,
      },
    });

    res.json({ success, message });
  },
);

/**
 * @swagger
 * /integrations/{id}/sync:
 *   post:
 *     tags: [Integrations]
 *     summary: Trigger integration sync
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/:id/sync',
  requirePermissions('integrations:manage'),
  async (req: AuthRequest, res) => {
    const integration = await prisma.integration.findFirst({
      where: {
        id: req.params.id,
        tenantId: req.user!.tenantId,
        isActive: true,
      },
    });

    if (!integration) {
      throw new NotFoundError('Integration not found or inactive');
    }

    const { entities, direction } = req.body;

    // Create sync log
    const syncLog = await prisma.syncLog.create({
      data: {
        tenantId: req.user!.tenantId,
        integrationId: integration.id,
        direction: direction || 'PULL',
        status: 'IN_PROGRESS',
        startedAt: new Date(),
        triggeredBy: req.user!.id,
      },
    });

    // Start sync process asynchronously
    processSyncAsync(integration, syncLog.id, entities, req.user!.tenantId);

    res.json({
      message: 'Sync started',
      syncLogId: syncLog.id,
    });
  },
);

// Async sync processor
async function processSyncAsync(
  integration: any,
  syncLogId: string,
  entities: string[],
  tenantId: string,
) {
  let recordsProcessed = 0;
  let recordsCreated = 0;
  let recordsUpdated = 0;
  let recordsFailed = 0;
  const errors: string[] = [];

  try {
    const credentials = integration.credentials as Record<string, any>;
    const fieldMappings = integration.fieldMappings as Record<string, Record<string, string>>;

    switch (integration.type) {
      case 'SAP':
        // Sync employees from SAP
        if (!entities || entities.includes('employees')) {
          try {
            const response = await axios.get(`${credentials.baseUrl}/sap/opu/odata/sap/API_BUSINESS_PARTNER`, {
              auth: {
                username: credentials.username,
                password: credentials.password,
              },
              params: {
                $filter: "BusinessPartnerCategory eq '1'", // Employees
                $top: 1000,
              },
            });

            const sapEmployees = response.data.d?.results || [];

            for (const sapEmp of sapEmployees) {
              recordsProcessed++;
              try {
                const employeeData = mapFields(sapEmp, fieldMappings.employees || {});
                
                const existing = await prisma.employee.findFirst({
                  where: {
                    tenantId,
                    OR: [
                      { externalId: sapEmp.BusinessPartner },
                      { email: employeeData.email },
                    ],
                  },
                });

                if (existing) {
                  await prisma.employee.update({
                    where: { id: existing.id },
                    data: employeeData,
                  });
                  recordsUpdated++;
                } else {
                  await prisma.employee.create({
                    data: {
                      ...employeeData,
                      tenantId,
                      externalId: sapEmp.BusinessPartner,
                    },
                  });
                  recordsCreated++;
                }
              } catch (error: any) {
                recordsFailed++;
                errors.push(`Employee ${sapEmp.BusinessPartner}: ${error.message}`);
              }
            }
          } catch (error: any) {
            errors.push(`SAP Employee sync failed: ${error.message}`);
          }
        }
        break;

      case 'CUSTOM_API':
        // Generic API sync
        if (credentials.syncEndpoints) {
          for (const endpoint of credentials.syncEndpoints) {
            try {
              const response = await axios.get(`${credentials.baseUrl}${endpoint.path}`, {
                headers: credentials.headers || {},
              });

              const records = response.data.data || response.data || [];
              for (const record of records) {
                recordsProcessed++;
                // Process based on entity type defined in endpoint
                logger.info('Processing custom API record', { endpoint: endpoint.path, record });
              }
            } catch (error: any) {
              errors.push(`Endpoint ${endpoint.path}: ${error.message}`);
            }
          }
        }
        break;
    }

    // Update sync log
    await prisma.syncLog.update({
      where: { id: syncLogId },
      data: {
        status: recordsFailed > 0 ? 'PARTIAL' : 'SUCCESS',
        completedAt: new Date(),
        recordsProcessed,
        recordsCreated,
        recordsUpdated,
        recordsFailed,
        errors: errors.length > 0 ? errors : undefined,
      },
    });

    // Update integration last sync
    await prisma.integration.update({
      where: { id: integration.id },
      data: {
        lastSyncAt: new Date(),
        status: 'ACTIVE',
      },
    });
  } catch (error: any) {
    logger.error('Sync process failed', { integrationId: integration.id, error: error.message });

    await prisma.syncLog.update({
      where: { id: syncLogId },
      data: {
        status: 'FAILED',
        completedAt: new Date(),
        recordsProcessed,
        recordsCreated,
        recordsUpdated,
        recordsFailed,
        errors: [error.message, ...errors],
      },
    });

    await prisma.integration.update({
      where: { id: integration.id },
      data: {
        status: 'ERROR',
        lastError: error.message,
      },
    });
  }
}

// Field mapping helper
function mapFields(source: Record<string, any>, mappings: Record<string, string>): Record<string, any> {
  const result: Record<string, any> = {};
  for (const [targetField, sourceField] of Object.entries(mappings)) {
    if (source[sourceField] !== undefined) {
      result[targetField] = source[sourceField];
    }
  }
  return result;
}

/**
 * @swagger
 * /integrations/{id}/logs:
 *   get:
 *     tags: [Integrations]
 *     summary: Get sync logs
 *     security:
 *       - bearerAuth: []
 */
router.get(
  '/:id/logs',
  requirePermissions('integrations:read'),
  validate([
    query('page').optional().isInt({ min: 1 }),
    query('limit').optional().isInt({ min: 1, max: 100 }),
  ]),
  async (req: AuthRequest, res) => {
    const page = parseInt(req.query.page as string) || 1;
    const limit = parseInt(req.query.limit as string) || 20;

    const result = await paginate(
      prisma.syncLog,
      {
        where: {
          integrationId: req.params.id,
          tenantId: req.user!.tenantId,
        },
        orderBy: { createdAt: 'desc' },
      },
      page,
      limit,
    );

    res.json(result);
  },
);

/**
 * @swagger
 * /integrations/{id}:
 *   delete:
 *     tags: [Integrations]
 *     summary: Delete integration
 *     security:
 *       - bearerAuth: []
 */
router.delete(
  '/:id',
  requirePermissions('integrations:manage'),
  async (req: AuthRequest, res) => {
    const integration = await prisma.integration.findFirst({
      where: {
        id: req.params.id,
        tenantId: req.user!.tenantId,
      },
    });

    if (!integration) {
      throw new NotFoundError('Integration not found');
    }

    // Soft delete
    await prisma.integration.update({
      where: { id: req.params.id },
      data: {
        isActive: false,
        status: 'DISABLED',
      },
    });

    res.json({ message: 'Integration disabled successfully' });
  },
);

export default router;
