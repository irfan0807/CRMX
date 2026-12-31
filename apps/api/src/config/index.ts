/**
 * Reads a required environment variable. Secrets and connection strings have
 * no fallback values in source: the app fails fast at startup if they are unset.
 * Copy .env.example to .env and fill in real values for local development.
 */
function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

if (process.env.NODE_ENV === 'production') {
  for (const name of ['JWT_SECRET', 'ENCRYPTION_KEY']) {
    if ((process.env[name] || '').length < 32) {
      throw new Error(`${name} must be at least 32 characters in production`);
    }
  }
}

/**
 * TRUST_PROXY: the number of proxies in front of the API (1 behind Caddy, Nginx or a host such as
 * Render), or their addresses, comma separated. Unset or 0 when the API is reached directly.
 */
function readTrustProxy(): number | string[] | false {
  const value = (process.env.TRUST_PROXY || '').trim();
  if (!value || value === '0' || value === 'false') return false;
  if (value === 'true') return 1;
  return /^\d+$/.test(value) ? parseInt(value, 10) : value.split(',').map((v) => v.trim()).filter(Boolean);
}

export const config = {
  trustProxy: readTrustProxy(),

  // Server
  port: parseInt(process.env.PORT || '4000', 10),
  nodeEnv: process.env.NODE_ENV || 'development',

  // CORS
  corsOrigins: (process.env.CORS_ORIGINS || 'http://localhost:3000,http://localhost:3001').split(','),

  // Database
  mongodbUri: requireEnv('MONGODB_URI'),

  // Redis
  redis: {
    host: process.env.REDIS_HOST || 'localhost',
    port: parseInt(process.env.REDIS_PORT || '6379', 10),
    password: process.env.REDIS_PASSWORD,
    url: process.env.REDIS_URL,
  },

  // JWT
  jwt: {
    secret: requireEnv('JWT_SECRET'),
    expiresIn: process.env.JWT_EXPIRES_IN || '7d',
    refreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '30d',
  },

  // S3 / MinIO
  s3: {
    endpoint: process.env.S3_ENDPOINT || 'http://localhost:9000',
    accessKey: process.env.S3_ACCESS_KEY,
    secretKey: process.env.S3_SECRET_KEY,
    bucket: process.env.S3_BUCKET || 'supercrm-files',
    region: process.env.S3_REGION || 'us-east-1',
  },
  
  // Email
  smtp: {
    host: process.env.SMTP_HOST || 'smtp.example.com',
    port: parseInt(process.env.SMTP_PORT || '587', 10),
    user: process.env.SMTP_USER,
    password: process.env.SMTP_PASSWORD,
    from: process.env.SMTP_FROM || 'noreply@supercrm.com',
  },

  // Public URL of the web app (used in emailed links)
  appUrl: process.env.APP_URL || 'http://localhost:3001',

  // Local directory for uploaded files
  uploadDir: process.env.UPLOAD_DIR || 'uploads',
  
  // AI Service
  ai: {
    serviceUrl: process.env.AI_SERVICE_URL || 'http://localhost:8000',
    // Shared key sent to the AI service as X-Internal-Key (its INTERNAL_API_KEY)
    serviceKey: process.env.AI_SERVICE_KEY || '',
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
  // Rate limiting: requests per IP per 15 minutes
  rateLimit: {
    max: parseInt(process.env.RATE_LIMIT_MAX || '1000', 10),
    // failed sign-ins per account per address
    authMax: parseInt(process.env.AUTH_RATE_LIMIT_MAX || '20', 10),
    // failed sign-ins per address across all accounts
    authFailuresPerIp: parseInt(process.env.AUTH_FAILED_PER_IP_MAX || '200', 10),
  },

  security: {
    bcryptRounds: parseInt(process.env.BCRYPT_ROUNDS || '12', 10),
    encryptionKey: requireEnv('ENCRYPTION_KEY'),
  },

  // RabbitMQ
  rabbitmq: {
    url: process.env.RABBITMQ_URL,
  },
  
  // Elasticsearch
  elasticsearch: {
    url: process.env.ELASTICSEARCH_URL || 'http://localhost:9200',
  },
};
