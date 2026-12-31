import 'dotenv/config';
import 'express-async-errors';
import express from 'express';
import jwt from 'jsonwebtoken';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import swaggerUi from 'swagger-ui-express';

import { config } from './config';
import { errorHandler } from './middleware/errorHandler';
import { requestLogger } from './middleware/requestLogger';
import { swaggerSpec } from './config/swagger';

// Route imports
import authRoutes from './routes/auth.routes';
import userRoutes from './routes/users.routes';
import tenantRoutes from './routes/tenants.routes';
import employeeRoutes from './routes/employees.routes';
import departmentRoutes from './routes/departments.routes';
import attendanceRoutes from './routes/attendance.routes';
import leaveRoutes from './routes/leaves.routes';
import payrollRoutes from './routes/payroll.routes';
import performanceRoutes from './routes/performance.routes';
import documentRoutes from './routes/documents.routes';
import assetRoutes from './routes/assets.routes';
import integrationRoutes from './routes/integrations.routes';
import importRoutes from './routes/import.routes';
import analyticsRoutes from './routes/analytics.routes';
import workflowRoutes from './routes/workflows.routes';
import announcementRoutes from './routes/announcements.routes';
import auditRoutes from './routes/audit.routes';
import aiRoutes from './routes/ai.routes';

const app: ReturnType<typeof express> = express();

// The visitor's address, used by the sign-in limits, is read from X-Forwarded-For only when TRUST_PROXY
// says a proxy sits in front. Otherwise anyone could write that header and dodge the limits.
app.set('trust proxy', config.trustProxy);

// Security middleware
app.use(helmet());
app.use(cors({
  origin: config.corsOrigins,
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Tenant-ID'],
}));

// Request logging (before rate limiting, so rejected requests are logged too)
app.use(requestLogger);

// Rate limiting. The general limit is generous so normal browsing never hits it;
// sign-in and sign-up get a much stricter limit against password guessing.
const limiterOptions = {
  windowMs: 15 * 60 * 1000, // 15 minutes
  skip: () => config.nodeEnv === 'test',
  message: { error: 'Too many requests, please try again later.' },
  standardHeaders: true,
  legacyHeaders: false,
};
// Sign-in limits count failed attempts only, so a whole office signing in from one shared
// internet address at 9:30 is never blocked. Two limits: wrong passwords for one account
// from one address (guessing one password), and wrong passwords from one address across
// all accounts (trying many accounts).
const loginKey = (req: express.Request) =>
  `${req.ip}|${String((req.body && req.body.email) || '').trim().toLowerCase()}`;
const loginAccountLimiter = rateLimit({
  ...limiterOptions,
  max: config.rateLimit.authMax,
  skipSuccessfulRequests: true,
  keyGenerator: loginKey,
});
const loginAddressLimiter = rateLimit({
  ...limiterOptions,
  max: config.rateLimit.authFailuresPerIp,
  skipSuccessfulRequests: true,
});
const registerLimiter = rateLimit({ ...limiterOptions, max: config.rateLimit.authMax });
// The general limit is per signed-in person, so colleagues behind one office address
// don't share it; requests without a valid token are counted per address.
const personOrAddress = (req: express.Request) => {
  const header = req.headers.authorization;
  if (header && header.startsWith('Bearer ')) {
    try {
      const claims = jwt.verify(header.slice(7), config.jwt.secret) as { sub?: string };
      if (claims.sub) return `user:${claims.sub}`;
    } catch {
      // fall through to the address
    }
  }
  return `ip:${req.ip}`;
};
app.use('/api', rateLimit({ ...limiterOptions, max: config.rateLimit.max, keyGenerator: personOrAddress }));

// Body parsing
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));
// The sign-in limits read the email from the body, so they run after body parsing.
app.use('/api/v1/auth/login', loginAddressLimiter, loginAccountLimiter);
app.use('/api/v1/auth/register', registerLimiter);
// Password reset requests send email, so they share the strict sign-up limit.
const resetLimiter = rateLimit({ ...limiterOptions, max: config.rateLimit.authMax });
app.use('/api/v1/auth/forgot-password', resetLimiter);
app.use('/api/v1/auth/reset-password', resetLimiter);
app.use(cookieParser());
app.use(compression());


// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// API Documentation. Off in production unless API_DOCS=on, so customers' sites don't publish it.
if (config.nodeEnv !== 'production' || process.env.API_DOCS === 'on') {
  app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec, {
    explorer: true,
    customCss: '.swagger-ui .topbar { display: none }',
    customSiteTitle: 'Super CRM API Documentation',
  }));
}

// API Routes
app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/users', userRoutes);
app.use('/api/v1/tenants', tenantRoutes);
app.use('/api/v1/employees', employeeRoutes);
app.use('/api/v1/departments', departmentRoutes);
app.use('/api/v1/attendance', attendanceRoutes);
app.use('/api/v1/leaves', leaveRoutes);
app.use('/api/v1/payroll', payrollRoutes);
app.use('/api/v1/performance', performanceRoutes);
app.use('/api/v1/documents', documentRoutes);
app.use('/api/v1/assets', assetRoutes);
app.use('/api/v1/integrations', integrationRoutes);
app.use('/api/v1/import', importRoutes);
app.use('/api/v1/analytics', analyticsRoutes);
app.use('/api/v1/workflows', workflowRoutes);
app.use('/api/v1/announcements', announcementRoutes);
app.use('/api/v1/audit', auditRoutes);
app.use('/api/v1/ai', aiRoutes);

// 404 handler
app.use((req, res) => {
  res.status(404).json({ error: 'Not found' });
});

// Global error handler
app.use(errorHandler);

export default app;
