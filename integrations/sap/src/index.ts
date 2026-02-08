/**
 * SAP Integration Module - Main Entry Point
 */

export * from './config/types';
export * from './clients/odata-client';
export * from './services/employee-sync';
export * from './utils/logger';
export * from './utils/field-mapper';

import { SAPODataClient } from './clients/odata-client';
import { EmployeeSyncService } from './services/employee-sync';
import { Logger } from './utils/logger';
import {
  SAPConnectionConfig,
  DEFAULT_SYNC_SETTINGS,
  DEFAULT_ERROR_HANDLING,
} from './config/types';

/**
 * SAP Connector - Main class for SAP integration
 */
export class SAPConnector {
  private config: SAPConnectionConfig;
  private odataClient: SAPODataClient;
  private logger: Logger;
  private employeeSyncService: EmployeeSyncService;

  constructor(config: SAPConnectionConfig) {
    this.config = {
      ...config,
      syncSettings: { ...DEFAULT_SYNC_SETTINGS, ...config.syncSettings },
      errorHandling: { ...DEFAULT_ERROR_HANDLING, ...config.errorHandling },
    };
    
    this.logger = new Logger(`SAP-${config.name}`, 
      config.errorHandling.logLevel?.toLowerCase() as any || 'info'
    );
    
    this.odataClient = new SAPODataClient(this.config, this.logger);
    this.employeeSyncService = new EmployeeSyncService(
      this.config,
      this.odataClient,
      this.logger
    );
  }

  /**
   * Test the connection to SAP
   */
  async testConnection() {
    this.logger.info('Testing SAP connection...');
    return this.odataClient.testConnection();
  }

  /**
   * Sync employees from SAP to CRM
   */
  async syncEmployeesFromSAP(tenantId: string, options?: {
    deltaSync?: boolean;
    lastSyncDate?: Date;
  }) {
    return this.employeeSyncService.syncFromSAP(tenantId, options);
  }

  /**
   * Sync employees from CRM to SAP
   */
  async syncEmployeesToSAP(tenantId: string, employeeIds?: string[]) {
    return this.employeeSyncService.syncToSAP(tenantId, employeeIds);
  }

  /**
   * Sync a single employee
   */
  async syncSingleEmployee(sapPernr: string, tenantId: string) {
    return this.employeeSyncService.syncSingleEmployee(sapPernr, tenantId);
  }

  /**
   * Get OData client for custom queries
   */
  getODataClient() {
    return this.odataClient;
  }

  /**
   * Get current configuration
   */
  getConfig() {
    return this.config;
  }
}

/**
 * Create SAP connector from minimal configuration
 */
export function createSAPConnector(options: {
  id: string;
  name: string;
  baseUrl: string;
  username: string;
  password: string;
  systemId: string;
  client: string;
}): SAPConnector {
  const config: SAPConnectionConfig = {
    id: options.id,
    name: options.name,
    type: 'ODATA',
    enabled: true,
    authentication: {
      type: 'BASIC',
      username: options.username,
      password: options.password,
    },
    systemId: options.systemId,
    client: options.client,
    language: 'EN',
    baseUrl: options.baseUrl,
    syncSettings: DEFAULT_SYNC_SETTINGS,
    fieldMappings: [],
    errorHandling: DEFAULT_ERROR_HANDLING,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  return new SAPConnector(config);
}
