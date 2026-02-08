/**
 * SAP Employee Sync Service
 * Handles synchronization of employee data between SAP HCM and CRM
 */

import { SAPODataClient, ODataQueryOptions } from '../clients/odata-client';
import {
  SAPConnectionConfig,
  FieldMappingConfig,
  SyncResult,
  SyncError,
  SAPEntityType,
  ConflictResolutionStrategy,
} from '../config/types';
import { Logger } from '../utils/logger';
import { FieldMapper } from '../utils/field-mapper';
import { differenceBy, chunk } from 'lodash';
import { v4 as uuidv4 } from 'uuid';

// SAP HR Master Data structures
export interface SAPEmployee {
  Pernr: string;              // Personnel Number
  Ename: string;              // Employee Name
  Vorna: string;              // First Name
  Nachn: string;              // Last Name
  Gesch: string;              // Gender
  Gbdat: string;              // Date of Birth
  Email: string;              // Email
  Celph: string;              // Cell Phone
  Bukrs: string;              // Company Code
  Werks: string;              // Personnel Area
  Btrtl: string;              // Personnel Subarea
  Persg: string;              // Employee Group
  Persk: string;              // Employee Subgroup
  Orgeh: string;              // Organizational Unit
  Plans: string;              // Position
  Stell: string;              // Job
  Kostl: string;              // Cost Center
  Begda: string;              // Start Date
  Endda: string;              // End Date
  Stat2: string;              // Employment Status
  Ansvh: string;              // Work Contract
  Massn: string;              // Action Type
  Massg: string;              // Action Reason
  Aession?: string;           // Change Date
  Uname?: string;             // Changed By
}

export interface CRMEmployee {
  id: string;
  employeeId: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  dateOfBirth: Date;
  gender: 'MALE' | 'FEMALE' | 'OTHER';
  hireDate: Date;
  terminationDate?: Date;
  status: 'ACTIVE' | 'INACTIVE' | 'ON_LEAVE' | 'TERMINATED';
  departmentId: string;
  designationId: string;
  costCenterId?: string;
  reportingToId?: string;
  sapPernr?: string;
  sapOrgUnit?: string;
  sapPosition?: string;
  lastSyncedAt?: Date;
  tenantId: string;
}

export class EmployeeSyncService {
  private odataClient: SAPODataClient;
  private config: SAPConnectionConfig;
  private logger: Logger;
  private fieldMapper: FieldMapper;

  constructor(
    config: SAPConnectionConfig,
    odataClient: SAPODataClient,
    logger: Logger
  ) {
    this.config = config;
    this.odataClient = odataClient;
    this.logger = logger;
    this.fieldMapper = new FieldMapper(
      config.fieldMappings.filter(m => m.entityType === 'EMPLOYEE')
    );
  }

  /**
   * Full sync of employees from SAP to CRM
   */
  async syncFromSAP(
    tenantId: string,
    options?: {
      deltaSync?: boolean;
      lastSyncDate?: Date;
      filters?: Record<string, any>;
    }
  ): Promise<SyncResult> {
    const syncId = uuidv4();
    const startTime = new Date();
    const errors: SyncError[] = [];
    
    this.logger.info(`Starting employee sync [${syncId}]`, {
      tenantId,
      deltaSync: options?.deltaSync,
      lastSyncDate: options?.lastSyncDate,
    });

    try {
      // Build OData query
      const queryOptions = this.buildQueryOptions(options);
      
      // Fetch employees from SAP
      this.logger.info('Fetching employees from SAP...');
      const sapEmployees = await this.odataClient.getAll<SAPEmployee>(
        'EmployeeSet',
        queryOptions
      );
      
      this.logger.info(`Fetched ${sapEmployees.length} employees from SAP`);

      // Fetch existing CRM employees for comparison
      const existingEmployees = await this.fetchCRMEmployees(tenantId);
      const existingMap = new Map(
        existingEmployees.map(e => [e.sapPernr, e])
      );

      // Process in batches
      const batches = chunk(sapEmployees, this.config.syncSettings.batchSize);
      let processed = 0;
      let created = 0;
      let updated = 0;
      let failed = 0;
      let skipped = 0;

      for (const batch of batches) {
        const batchResults = await Promise.allSettled(
          batch.map(async (sapEmp) => {
            try {
              const existingEmp = existingMap.get(sapEmp.Pernr);
              
              if (existingEmp) {
                // Check for conflicts and update
                const shouldUpdate = await this.checkForUpdate(
                  sapEmp,
                  existingEmp,
                  this.config.syncSettings.conflictResolution
                );
                
                if (shouldUpdate) {
                  await this.updateCRMEmployee(sapEmp, existingEmp, tenantId);
                  updated++;
                } else {
                  skipped++;
                }
              } else {
                // Create new employee
                await this.createCRMEmployee(sapEmp, tenantId);
                created++;
              }
              
              processed++;
            } catch (error: any) {
              failed++;
              errors.push({
                id: uuidv4(),
                timestamp: new Date(),
                entityType: 'EMPLOYEE',
                recordId: sapEmp.Pernr,
                sapId: sapEmp.Pernr,
                errorCode: error.code || 'SYNC_ERROR',
                errorMessage: error.message,
                errorDetails: error.response?.data,
                retryCount: 0,
                resolved: false,
              });
              
              if (!this.config.errorHandling.skipOnError) {
                throw error;
              }
            }
          })
        );

        this.logger.info(`Processed batch: ${processed}/${sapEmployees.length}`);
      }

      // Handle deleted employees (employees in CRM but not in SAP)
      if (!options?.deltaSync) {
        const deletedEmployees = differenceBy(
          existingEmployees,
          sapEmployees,
          (emp: CRMEmployee | SAPEmployee) => 'sapPernr' in emp ? emp.sapPernr : (emp as SAPEmployee).Pernr
        );
        
        for (const emp of deletedEmployees) {
          if ('id' in emp) {
            await this.markEmployeeInactive(emp.id);
            updated++;
          }
        }
      }

      const endTime = new Date();
      
      return {
        id: syncId,
        connectionId: this.config.id,
        startTime,
        endTime,
        status: errors.length === 0 ? 'SUCCESS' : 'PARTIAL',
        totalRecords: sapEmployees.length,
        processedRecords: processed,
        successRecords: created + updated,
        failedRecords: failed,
        skippedRecords: skipped,
        direction: 'SAP_TO_CRM',
        entityTypes: ['EMPLOYEE'],
        errors,
        lastDeltaValue: sapEmployees.length > 0 
          ? sapEmployees[sapEmployees.length - 1].Aession 
          : undefined,
      };
    } catch (error: any) {
      this.logger.error('Employee sync failed', error);
      
      return {
        id: syncId,
        connectionId: this.config.id,
        startTime,
        endTime: new Date(),
        status: 'FAILED',
        totalRecords: 0,
        processedRecords: 0,
        successRecords: 0,
        failedRecords: 1,
        skippedRecords: 0,
        direction: 'SAP_TO_CRM',
        entityTypes: ['EMPLOYEE'],
        errors: [{
          id: uuidv4(),
          timestamp: new Date(),
          entityType: 'EMPLOYEE',
          errorCode: error.code || 'SYNC_FAILED',
          errorMessage: error.message,
          errorDetails: error.stack,
          retryCount: 0,
          resolved: false,
        }],
      };
    }
  }

  /**
   * Sync single employee from SAP
   */
  async syncSingleEmployee(
    sapPernr: string,
    tenantId: string
  ): Promise<CRMEmployee> {
    this.logger.info(`Syncing single employee: ${sapPernr}`);
    
    const sapEmployee = await this.odataClient.getById<SAPEmployee>(
      'EmployeeSet',
      sapPernr
    );
    
    const existingEmployee = await this.findCRMEmployeeBySapPernr(sapPernr, tenantId);
    
    if (existingEmployee) {
      return this.updateCRMEmployee(sapEmployee, existingEmployee, tenantId);
    } else {
      return this.createCRMEmployee(sapEmployee, tenantId);
    }
  }

  /**
   * Sync employees from CRM to SAP
   */
  async syncToSAP(
    tenantId: string,
    employeeIds?: string[]
  ): Promise<SyncResult> {
    const syncId = uuidv4();
    const startTime = new Date();
    const errors: SyncError[] = [];
    
    this.logger.info(`Starting CRM to SAP sync [${syncId}]`);

    try {
      const employees = employeeIds
        ? await this.fetchCRMEmployeesByIds(employeeIds, tenantId)
        : await this.fetchModifiedCRMEmployees(tenantId);
      
      let processed = 0;
      let success = 0;
      let failed = 0;

      for (const employee of employees) {
        try {
          const sapData = this.mapToSAPEmployee(employee);
          
          if (employee.sapPernr) {
            // Update existing SAP record
            await this.odataClient.update('EmployeeSet', employee.sapPernr, sapData);
          } else {
            // Create new SAP record (if allowed)
            const result = await this.odataClient.create<SAPEmployee>('EmployeeSet', sapData);
            // Update CRM with SAP Pernr
            await this.updateCRMEmployeeSapId(employee.id, result.Pernr);
          }
          
          success++;
          processed++;
        } catch (error: any) {
          failed++;
          errors.push({
            id: uuidv4(),
            timestamp: new Date(),
            entityType: 'EMPLOYEE',
            crmId: employee.id,
            sapId: employee.sapPernr,
            errorCode: error.code || 'SAP_SYNC_ERROR',
            errorMessage: error.message,
            retryCount: 0,
            resolved: false,
          });
        }
      }

      return {
        id: syncId,
        connectionId: this.config.id,
        startTime,
        endTime: new Date(),
        status: errors.length === 0 ? 'SUCCESS' : 'PARTIAL',
        totalRecords: employees.length,
        processedRecords: processed,
        successRecords: success,
        failedRecords: failed,
        skippedRecords: 0,
        direction: 'CRM_TO_SAP',
        entityTypes: ['EMPLOYEE'],
        errors,
      };
    } catch (error: any) {
      this.logger.error('CRM to SAP sync failed', error);
      throw error;
    }
  }

  private buildQueryOptions(options?: {
    deltaSync?: boolean;
    lastSyncDate?: Date;
    filters?: Record<string, any>;
  }): ODataQueryOptions {
    const queryOptions: ODataQueryOptions = {
      $select: 'Pernr,Ename,Vorna,Nachn,Gesch,Gbdat,Email,Celph,Bukrs,Werks,Btrtl,Persg,Persk,Orgeh,Plans,Stell,Kostl,Begda,Endda,Stat2',
      $orderby: 'Pernr',
    };

    const filters: string[] = [];

    // Add delta filter
    if (options?.deltaSync && options.lastSyncDate) {
      const dateStr = options.lastSyncDate.toISOString().split('T')[0].replace(/-/g, '');
      filters.push(`Aession ge '${dateStr}'`);
    }

    // Add custom filters
    if (options?.filters) {
      Object.entries(options.filters).forEach(([key, value]) => {
        if (Array.isArray(value)) {
          filters.push(`(${value.map(v => `${key} eq '${v}'`).join(' or ')})`);
        } else {
          filters.push(`${key} eq '${value}'`);
        }
      });
    }

    // Add sync filters from config
    if (this.config.syncSettings.filters) {
      this.config.syncSettings.filters.forEach(filter => {
        switch (filter.operator) {
          case 'eq':
            filters.push(`${filter.field} eq '${filter.value}'`);
            break;
          case 'ne':
            filters.push(`${filter.field} ne '${filter.value}'`);
            break;
          case 'in':
            if (Array.isArray(filter.value)) {
              filters.push(`(${filter.value.map(v => `${filter.field} eq '${v}'`).join(' or ')})`);
            }
            break;
        }
      });
    }

    if (filters.length > 0) {
      queryOptions.$filter = filters.join(' and ');
    }

    return queryOptions;
  }

  private async checkForUpdate(
    sapEmployee: SAPEmployee,
    crmEmployee: CRMEmployee,
    strategy: ConflictResolutionStrategy
  ): Promise<boolean> {
    switch (strategy) {
      case 'SAP_WINS':
        return true;
      
      case 'CRM_WINS':
        return false;
      
      case 'LATEST_WINS':
        // Compare modification dates
        const sapModDate = sapEmployee.Aession 
          ? new Date(sapEmployee.Aession) 
          : new Date(0);
        const crmModDate = crmEmployee.lastSyncedAt || new Date(0);
        return sapModDate > crmModDate;
      
      case 'MANUAL_REVIEW':
        // Queue for review - don't auto-update
        await this.queueForReview(sapEmployee, crmEmployee);
        return false;
      
      case 'MERGE':
        // Always update with merge logic
        return true;
      
      default:
        return true;
    }
  }

  private async createCRMEmployee(
    sapEmployee: SAPEmployee,
    tenantId: string
  ): Promise<CRMEmployee> {
    const crmEmployee = this.mapToCRMEmployee(sapEmployee, tenantId);
    
    // Call CRM API to create employee
    // This would be an actual API call in production
    this.logger.info(`Creating CRM employee: ${crmEmployee.employeeId}`);
    
    return crmEmployee;
  }

  private async updateCRMEmployee(
    sapEmployee: SAPEmployee,
    existingEmployee: CRMEmployee,
    tenantId: string
  ): Promise<CRMEmployee> {
    const updates = this.mapToCRMEmployee(sapEmployee, tenantId);
    
    // Merge with existing
    const updatedEmployee: CRMEmployee = {
      ...existingEmployee,
      ...updates,
      id: existingEmployee.id,
      lastSyncedAt: new Date(),
    };
    
    // Call CRM API to update employee
    this.logger.info(`Updating CRM employee: ${updatedEmployee.employeeId}`);
    
    return updatedEmployee;
  }

  private mapToCRMEmployee(sapEmployee: SAPEmployee, tenantId: string): CRMEmployee {
    return {
      id: uuidv4(),
      employeeId: sapEmployee.Pernr,
      firstName: sapEmployee.Vorna,
      lastName: sapEmployee.Nachn,
      email: sapEmployee.Email,
      phone: sapEmployee.Celph,
      dateOfBirth: this.parseSAPDate(sapEmployee.Gbdat),
      gender: this.mapGender(sapEmployee.Gesch),
      hireDate: this.parseSAPDate(sapEmployee.Begda),
      terminationDate: sapEmployee.Endda !== '99991231' 
        ? this.parseSAPDate(sapEmployee.Endda) 
        : undefined,
      status: this.mapStatus(sapEmployee.Stat2),
      departmentId: '', // Would be resolved via lookup
      designationId: '', // Would be resolved via lookup
      costCenterId: sapEmployee.Kostl,
      sapPernr: sapEmployee.Pernr,
      sapOrgUnit: sapEmployee.Orgeh,
      sapPosition: sapEmployee.Plans,
      lastSyncedAt: new Date(),
      tenantId,
    };
  }

  private mapToSAPEmployee(crmEmployee: CRMEmployee): Partial<SAPEmployee> {
    return {
      Vorna: crmEmployee.firstName,
      Nachn: crmEmployee.lastName,
      Email: crmEmployee.email,
      Celph: crmEmployee.phone,
      Gbdat: this.formatSAPDate(crmEmployee.dateOfBirth),
      Gesch: this.reverseMapGender(crmEmployee.gender),
      Begda: this.formatSAPDate(crmEmployee.hireDate),
      Endda: crmEmployee.terminationDate 
        ? this.formatSAPDate(crmEmployee.terminationDate)
        : '99991231',
    };
  }

  private parseSAPDate(dateStr: string): Date {
    // SAP dates are typically YYYYMMDD
    const year = parseInt(dateStr.substring(0, 4));
    const month = parseInt(dateStr.substring(4, 6)) - 1;
    const day = parseInt(dateStr.substring(6, 8));
    return new Date(year, month, day);
  }

  private formatSAPDate(date: Date): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}${month}${day}`;
  }

  private mapGender(sapGender: string): 'MALE' | 'FEMALE' | 'OTHER' {
    switch (sapGender) {
      case '1':
      case 'M':
        return 'MALE';
      case '2':
      case 'F':
        return 'FEMALE';
      default:
        return 'OTHER';
    }
  }

  private reverseMapGender(gender: 'MALE' | 'FEMALE' | 'OTHER'): string {
    switch (gender) {
      case 'MALE':
        return '1';
      case 'FEMALE':
        return '2';
      default:
        return '0';
    }
  }

  private mapStatus(sapStatus: string): CRMEmployee['status'] {
    switch (sapStatus) {
      case '0':
        return 'TERMINATED';
      case '1':
      case '2':
        return 'INACTIVE';
      case '3':
        return 'ACTIVE';
      default:
        return 'ACTIVE';
    }
  }

  // Placeholder methods - would interact with actual CRM API/database
  private async fetchCRMEmployees(tenantId: string): Promise<CRMEmployee[]> {
    return [];
  }

  private async fetchCRMEmployeesByIds(ids: string[], tenantId: string): Promise<CRMEmployee[]> {
    return [];
  }

  private async fetchModifiedCRMEmployees(tenantId: string): Promise<CRMEmployee[]> {
    return [];
  }

  private async findCRMEmployeeBySapPernr(pernr: string, tenantId: string): Promise<CRMEmployee | null> {
    return null;
  }

  private async markEmployeeInactive(employeeId: string): Promise<void> {}

  private async updateCRMEmployeeSapId(employeeId: string, sapPernr: string): Promise<void> {}

  private async queueForReview(sapEmployee: SAPEmployee, crmEmployee: CRMEmployee): Promise<void> {}
}
