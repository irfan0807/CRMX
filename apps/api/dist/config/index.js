"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.config = void 0;
exports.config = {
    // Server
    port: parseInt(process.env.PORT || '4000', 10),
    nodeEnv: process.env.NODE_ENV || 'development',
    // CORS
    corsOrigins: (process.env.CORS_ORIGINS || 'http://localhost:3000').split(','),
    // Database
    databaseUrl: process.env.DATABASE_URL || 'postgresql://supercrm:supercrm_secret@localhost:5432/supercrm',
    // Redis
    redis: {
        host: process.env.REDIS_HOST || 'localhost',
        port: parseInt(process.env.REDIS_PORT || '6379', 10),
        password: process.env.REDIS_PASSWORD || 'redis_secret',
        url: process.env.REDIS_URL,
    },
    // JWT
    jwt: {
        secret: process.env.JWT_SECRET || 'super-secret-jwt-key-change-in-production',
        expiresIn: process.env.JWT_EXPIRES_IN || '7d',
        refreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '30d',
    },
    // S3 / MinIO
    s3: {
        endpoint: process.env.S3_ENDPOINT || 'http://localhost:9000',
        accessKey: process.env.S3_ACCESS_KEY || 'supercrm',
        secretKey: process.env.S3_SECRET_KEY || 'minio_secret_key',
        bucket: process.env.S3_BUCKET || 'supercrm-files',
        region: process.env.S3_REGION || 'us-east-1',
    },
    // Email
    email: {
        host: process.env.SMTP_HOST || 'smtp.example.com',
        port: parseInt(process.env.SMTP_PORT || '587', 10),
        user: process.env.SMTP_USER,
        password: process.env.SMTP_PASSWORD,
        from: process.env.SMTP_FROM || 'noreply@supercrm.com',
    },
    // AI Service
    ai: {
        serviceUrl: process.env.AI_SERVICE_URL || 'http://localhost:8000',
        openaiApiKey: process.env.OPENAI_API_KEY,
    },
    // SAP Integration
    sap: {
        baseUrl: process.env.SAP_BASE_URL,
        clientId: process.env.SAP_CLIENT_ID,
        clientSecret: process.env.SAP_CLIENT_SECRET,
        username: process.env.SAP_USERNAME,
        password: process.env.SAP_PASSWORD,
    },
    // Security
    security: {
        bcryptRounds: parseInt(process.env.BCRYPT_ROUNDS || '12', 10),
        encryptionKey: process.env.ENCRYPTION_KEY || '32-character-encryption-key-here',
    },
    // RabbitMQ
    rabbitmq: {
        url: process.env.RABBITMQ_URL || 'amqp://supercrm:rabbitmq_secret@localhost:5672',
    },
    // Elasticsearch
    elasticsearch: {
        url: process.env.ELASTICSEARCH_URL || 'http://localhost:9200',
    },
};
//# sourceMappingURL=index.js.map