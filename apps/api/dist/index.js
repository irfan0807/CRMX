"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
require("dotenv/config");
require("express-async-errors");
const express_1 = __importDefault(require("express"));
const cors_1 = __importDefault(require("cors"));
const helmet_1 = __importDefault(require("helmet"));
const compression_1 = __importDefault(require("compression"));
const cookie_parser_1 = __importDefault(require("cookie-parser"));
const express_rate_limit_1 = __importDefault(require("express-rate-limit"));
const swagger_ui_express_1 = __importDefault(require("swagger-ui-express"));
const config_1 = require("./config");
const logger_1 = require("./utils/logger");
const errorHandler_1 = require("./middleware/errorHandler");
const requestLogger_1 = require("./middleware/requestLogger");
const swagger_1 = require("./config/swagger");
const database_1 = require("./config/database");
// Route imports
const auth_routes_1 = __importDefault(require("./routes/auth.routes"));
const users_routes_1 = __importDefault(require("./routes/users.routes"));
const tenants_routes_1 = __importDefault(require("./routes/tenants.routes"));
const employees_routes_1 = __importDefault(require("./routes/employees.routes"));
const departments_routes_1 = __importDefault(require("./routes/departments.routes"));
const attendance_routes_1 = __importDefault(require("./routes/attendance.routes"));
const leaves_routes_1 = __importDefault(require("./routes/leaves.routes"));
const payroll_routes_1 = __importDefault(require("./routes/payroll.routes"));
const performance_routes_1 = __importDefault(require("./routes/performance.routes"));
const documents_routes_1 = __importDefault(require("./routes/documents.routes"));
const assets_routes_1 = __importDefault(require("./routes/assets.routes"));
const integrations_routes_1 = __importDefault(require("./routes/integrations.routes"));
const import_routes_1 = __importDefault(require("./routes/import.routes"));
const analytics_routes_1 = __importDefault(require("./routes/analytics.routes"));
const workflows_routes_1 = __importDefault(require("./routes/workflows.routes"));
const announcements_routes_1 = __importDefault(require("./routes/announcements.routes"));
const audit_routes_1 = __importDefault(require("./routes/audit.routes"));
const ai_routes_1 = __importDefault(require("./routes/ai.routes"));
const app = (0, express_1.default)();
// Trust proxy for rate limiting behind reverse proxy
app.set('trust proxy', 1);
// Security middleware
app.use((0, helmet_1.default)());
app.use((0, cors_1.default)({
    origin: config_1.config.corsOrigins,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Tenant-ID'],
}));
// Rate limiting
const limiter = (0, express_rate_limit_1.default)({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 100, // Limit each IP to 100 requests per windowMs
    message: { error: 'Too many requests, please try again later.' },
    standardHeaders: true,
    legacyHeaders: false,
});
app.use('/api', limiter);
// Body parsing
app.use(express_1.default.json({ limit: '10mb' }));
app.use(express_1.default.urlencoded({ extended: true, limit: '10mb' }));
app.use((0, cookie_parser_1.default)());
app.use((0, compression_1.default)());
// Request logging
app.use(requestLogger_1.requestLogger);
// Health check
app.get('/health', (req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
});
// API Documentation
app.use('/api/docs', swagger_ui_express_1.default.serve, swagger_ui_express_1.default.setup(swagger_1.swaggerSpec, {
    explorer: true,
    customCss: '.swagger-ui .topbar { display: none }',
    customSiteTitle: 'Super CRM API Documentation',
}));
// API Routes
app.use('/api/v1/auth', auth_routes_1.default);
app.use('/api/v1/users', users_routes_1.default);
app.use('/api/v1/tenants', tenants_routes_1.default);
app.use('/api/v1/employees', employees_routes_1.default);
app.use('/api/v1/departments', departments_routes_1.default);
app.use('/api/v1/attendance', attendance_routes_1.default);
app.use('/api/v1/leaves', leaves_routes_1.default);
app.use('/api/v1/payroll', payroll_routes_1.default);
app.use('/api/v1/performance', performance_routes_1.default);
app.use('/api/v1/documents', documents_routes_1.default);
app.use('/api/v1/assets', assets_routes_1.default);
app.use('/api/v1/integrations', integrations_routes_1.default);
app.use('/api/v1/import', import_routes_1.default);
app.use('/api/v1/analytics', analytics_routes_1.default);
app.use('/api/v1/workflows', workflows_routes_1.default);
app.use('/api/v1/announcements', announcements_routes_1.default);
app.use('/api/v1/audit', audit_routes_1.default);
app.use('/api/v1/ai', ai_routes_1.default);
// 404 handler
app.use((req, res) => {
    res.status(404).json({ error: 'Not found' });
});
// Global error handler
app.use(errorHandler_1.errorHandler);
// Start server
const PORT = config_1.config.port;
const startServer = async () => {
    try {
        await (0, database_1.connectDB)();
        app.listen(PORT, () => {
            logger_1.logger.info(`🚀 Super CRM API running on http://localhost:${PORT}`);
            logger_1.logger.info(`📚 API Documentation: http://localhost:${PORT}/api/docs`);
        });
    }
    catch (error) {
        logger_1.logger.error('Failed to start server:', error);
        process.exit(1);
    }
};
startServer();
exports.default = app;
//# sourceMappingURL=index.js.map