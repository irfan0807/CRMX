/**
 * SAP Integration Configuration
 * Defines connection types and settings for SAP systems
 */

export interface SAPConnectionConfig {
  // Connection identification
  id: string;
  name: string;
  type: SAPConnectionType;
  enabled: boolean;
  
  // Authentication
  authentication: SAPAuthConfig;
  
  // System details
  systemId: string;
  client: string;
  language: string;
  
  // Endpoints (for OData/REST)
  baseUrl?: string;
  
  // RFC specific (for BAPI calls)
  rfcConfig?: SAPRFCConfig;
  
  // Sync settings
  syncSettings: SAPSyncSettings;
  
  // Field mappings
  fieldMappings: FieldMappingConfig[];
  
  // Error handling
  errorHandling: ErrorHandlingConfig;
  
  // Metadata
  createdAt: Date;
  updatedAt: Date;
  lastSyncAt?: Date;
  lastSyncStatus?: SyncStatus;
}

export type SAPConnectionType = 'ODATA' | 'REST' | 'RFC' | 'BAPI' | 'IDOC';

export interface SAPAuthConfig {
  type: 'BASIC' | 'OAUTH2' | 'X509' | 'SAP_LOGON_TICKET';
  
  // Basic Auth
  username?: string;
  password?: string;
  
  // OAuth2
  clientId?: string;
  clientSecret?: string;
  tokenUrl?: string;
  scope?: string;
  
  // X509 Certificate
  certificate?: string;
  privateKey?: string;
  
  // Token storage
  accessToken?: string;
  refreshToken?: string;
  tokenExpiry?: Date;
}

export interface SAPRFCConfig {
  ashost: string;           // Application server host
  sysnr: string;            // System number
  saprouter?: string;       // SAP Router string (for external connections)
  gwhost?: string;          // Gateway host
  gwserv?: string;          // Gateway service
  mshost?: string;          // Message server host (for load balancing)
  msserv?: string;          // Message server service
  sysid?: string;           // System ID
  group?: string;           // Logon group (for load balancing)
  poolSize?: number;        // Connection pool size
}

export interface SAPSyncSettings {
  // Sync direction
  direction: 'SAP_TO_CRM' | 'CRM_TO_SAP' | 'BIDIRECTIONAL';
  
  // Schedule
  schedule: {
    enabled: boolean;
    cron: string;           // Cron expression
    timezone: string;
  };
  
  // Real-time sync
  realTimeSync: boolean;
  webhookUrl?: string;
  
  // Batch settings
  batchSize: number;
  maxRetries: number;
  retryDelayMs: number;
  
  // Conflict resolution
  conflictResolution: ConflictResolutionStrategy;
  
  // Data filters
  filters?: SyncFilter[];
  
  // Delta sync
  deltaSync: boolean;
  deltaField?: string;
  lastDeltaValue?: string;
}

export type ConflictResolutionStrategy = 
  | 'SAP_WINS'              // SAP data takes precedence
  | 'CRM_WINS'              // CRM data takes precedence  
  | 'LATEST_WINS'           // Most recent modification wins
  | 'MANUAL_REVIEW'         // Queue for manual review
  | 'MERGE';                // Attempt to merge non-conflicting fields

export interface SyncFilter {
  field: string;
  operator: 'eq' | 'ne' | 'gt' | 'lt' | 'gte' | 'lte' | 'contains' | 'in';
  value: string | number | string[] | number[];
}

export interface FieldMappingConfig {
  id: string;
  entityType: SAPEntityType;
  enabled: boolean;
  
  // Source (SAP)
  sapField: string;
  sapFieldType: string;
  sapTable?: string;
  
  // Target (CRM)
  crmField: string;
  crmFieldType: string;
  crmEntity: string;
  
  // Transformation
  transformation?: FieldTransformation;
  
  // Validation
  required: boolean;
  defaultValue?: any;
  validationRules?: ValidationRule[];
}

export type SAPEntityType = 
  | 'EMPLOYEE'
  | 'DEPARTMENT'
  | 'COST_CENTER'
  | 'ORGANIZATIONAL_UNIT'
  | 'POSITION'
  | 'PAYROLL'
  | 'TIME_MANAGEMENT'
  | 'ABSENCE'
  | 'COMPENSATION';

export interface FieldTransformation {
  type: 'DIRECT' | 'LOOKUP' | 'FORMULA' | 'CUSTOM';
  
  // Lookup transformation
  lookupTable?: string;
  lookupKeyField?: string;
  lookupValueField?: string;
  
  // Formula transformation
  formula?: string;
  
  // Custom transformation
  customFunction?: string;
  
  // Value mappings
  valueMappings?: { sapValue: string; crmValue: string }[];
}

export interface ValidationRule {
  type: 'REQUIRED' | 'REGEX' | 'RANGE' | 'ENUM' | 'CUSTOM';
  value?: any;
  message: string;
}

export interface ErrorHandlingConfig {
  // Retry settings
  maxRetries: number;
  retryDelayMs: number;
  exponentialBackoff: boolean;
  
  // Error notification
  notifyOnError: boolean;
  notificationEmails: string[];
  
  // Error logging
  logErrors: boolean;
  logLevel: 'ERROR' | 'WARN' | 'INFO' | 'DEBUG';
  
  // Error recovery
  skipOnError: boolean;
  quarantineErrors: boolean;
}

export type SyncStatus = 'SUCCESS' | 'PARTIAL' | 'FAILED' | 'IN_PROGRESS' | 'CANCELLED';

export interface SyncResult {
  id: string;
  connectionId: string;
  startTime: Date;
  endTime?: Date;
  status: SyncStatus;
  
  // Statistics
  totalRecords: number;
  processedRecords: number;
  successRecords: number;
  failedRecords: number;
  skippedRecords: number;
  
  // Details
  direction: string;
  entityTypes: SAPEntityType[];
  
  // Errors
  errors: SyncError[];
  
  // Delta info
  lastDeltaValue?: string;
}

export interface SyncError {
  id: string;
  timestamp: Date;
  entityType: SAPEntityType;
  recordId?: string;
  sapId?: string;
  crmId?: string;
  errorCode: string;
  errorMessage: string;
  errorDetails?: any;
  retryCount: number;
  resolved: boolean;
  resolvedAt?: Date;
  resolvedBy?: string;
  resolution?: string;
}

// Default configurations
export const DEFAULT_SYNC_SETTINGS: SAPSyncSettings = {
  direction: 'SAP_TO_CRM',
  schedule: {
    enabled: false,
    cron: '0 2 * * *', // Daily at 2 AM
    timezone: 'UTC',
  },
  realTimeSync: false,
  batchSize: 100,
  maxRetries: 3,
  retryDelayMs: 5000,
  conflictResolution: 'SAP_WINS',
  deltaSync: true,
};

export const DEFAULT_ERROR_HANDLING: ErrorHandlingConfig = {
  maxRetries: 3,
  retryDelayMs: 5000,
  exponentialBackoff: true,
  notifyOnError: true,
  notificationEmails: [],
  logErrors: true,
  logLevel: 'ERROR',
  skipOnError: false,
  quarantineErrors: true,
};
