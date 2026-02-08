/**
 * Import Processor
 * Handles the actual processing and database insertion of import data
 */

import { EventEmitter } from 'events';
import PQueue from 'p-queue';
import { v4 as uuidv4 } from 'uuid';
import {
  ImportJob,
  ImportStatus,
  ImportEntityType,
  ColumnMapping,
  ProcessingError,
  RollbackData,
  ValidationError,
} from './types';
import { FileParser } from './parser';
import { ImportValidator, ValidationResult } from './validator';

export interface ProcessorOptions {
  batchSize?: number;
  concurrency?: number;
  onProgress?: (progress: ProcessingProgress) => void;
  onError?: (error: ProcessingError) => void;
  dryRun?: boolean;
}

export interface ProcessingProgress {
  jobId: string;
  status: ImportStatus;
  totalRows: number;
  processedRows: number;
  successRows: number;
  failedRows: number;
  percentage: number;
  currentBatch: number;
  totalBatches: number;
  estimatedTimeRemaining?: number;
}

export interface ProcessResult {
  jobId: string;
  status: ImportStatus;
  totalRows: number;
  processedRows: number;
  successRows: number;
  failedRows: number;
  skippedRows: number;
  errors: ProcessingError[];
  rollbackData: RollbackData;
  duration: number;
}

// Database operation interface - implement based on your ORM
export interface DatabaseOperations {
  createEmployee(data: any, tenantId: string): Promise<{ id: string }>;
  updateEmployee(id: string, data: any): Promise<void>;
  createAttendance(data: any, tenantId: string): Promise<{ id: string }>;
  createSalary(data: any, tenantId: string): Promise<{ id: string }>;
  createLeave(data: any, tenantId: string): Promise<{ id: string }>;
  findEmployeeByEmployeeId(employeeId: string, tenantId: string): Promise<any | null>;
  beginTransaction(): Promise<void>;
  commitTransaction(): Promise<void>;
  rollbackTransaction(): Promise<void>;
}

export class ImportProcessor extends EventEmitter {
  private parser: FileParser;
  private validator: ImportValidator;
  private dbOps?: DatabaseOperations;
  private queue: PQueue;
  
  constructor(dbOps?: DatabaseOperations) {
    super();
    this.parser = new FileParser();
    this.validator = new ImportValidator();
    this.dbOps = dbOps;
    this.queue = new PQueue({ concurrency: 1 });
  }

  /**
   * Process an import job
   */
  async process(
    job: ImportJob,
    fileBuffer: Buffer,
    options: ProcessorOptions = {}
  ): Promise<ProcessResult> {
    const startTime = Date.now();
    const batchSize = options.batchSize || 100;
    const rollbackData: RollbackData = {
      createdIds: [],
      updatedRecords: [],
      deletedRecords: [],
    };
    const errors: ProcessingError[] = [];
    
    let processedRows = 0;
    let successRows = 0;
    let failedRows = 0;
    let skippedRows = 0;

    try {
      // Update status
      this.emitProgress(job, 'PROCESSING', 0, 0, 0, 0);

      // Parse file
      const parseResult = await this.parser.parseFile(
        fileBuffer,
        job.fileType,
        {
          sheetName: job.sheetName,
          headerRow: job.headerRow,
          startRow: job.startRow,
        }
      );

      const totalRows = parseResult.rows.length;
      const totalBatches = Math.ceil(totalRows / batchSize);

      // Process in batches
      for (let batchNum = 0; batchNum < totalBatches; batchNum++) {
        const startIdx = batchNum * batchSize;
        const endIdx = Math.min(startIdx + batchSize, totalRows);
        const batch = parseResult.rows.slice(startIdx, endIdx);

        // Map rows to objects
        const mappedRows = batch.map((row, idx) => ({
          rowNumber: startIdx + idx + job.startRow,
          data: this.parser.mapRowToObject(row, parseResult.headers, job.columnMappings),
        }));

        // Process each row in the batch
        for (const { rowNumber, data } of mappedRows) {
          try {
            if (options.dryRun) {
              // Dry run - just validate
              successRows++;
            } else {
              // Actual processing
              const result = await this.processRow(
                data,
                job.entityType,
                job.tenantId,
                rollbackData
              );

              if (result.success) {
                successRows++;
              } else if (result.skipped) {
                skippedRows++;
              } else {
                failedRows++;
                if (result.error) {
                  errors.push({
                    row: rowNumber,
                    errorCode: result.error.code,
                    message: result.error.message,
                    details: result.error.details,
                  });
                }
              }
            }
          } catch (error: any) {
            failedRows++;
            errors.push({
              row: rowNumber,
              errorCode: 'PROCESSING_ERROR',
              message: error.message,
              details: error.stack,
            });

            options.onError?.({
              row: rowNumber,
              errorCode: 'PROCESSING_ERROR',
              message: error.message,
            });
          }

          processedRows++;

          // Emit progress
          if (processedRows % 10 === 0 || processedRows === totalRows) {
            this.emitProgress(
              job,
              'PROCESSING',
              totalRows,
              processedRows,
              successRows,
              failedRows,
              batchNum + 1,
              totalBatches
            );
          }
        }
      }

      const duration = Date.now() - startTime;
      const finalStatus: ImportStatus = errors.length === 0 ? 'COMPLETED' : 'PARTIAL';

      this.emitProgress(job, finalStatus, totalRows, processedRows, successRows, failedRows);

      return {
        jobId: job.id,
        status: finalStatus,
        totalRows,
        processedRows,
        successRows,
        failedRows,
        skippedRows,
        errors,
        rollbackData,
        duration,
      };
    } catch (error: any) {
      // Rollback on critical error
      if (rollbackData.createdIds.length > 0) {
        await this.rollback(job.entityType, rollbackData);
      }

      return {
        jobId: job.id,
        status: 'FAILED',
        totalRows: job.totalRows,
        processedRows,
        successRows,
        failedRows: failedRows + 1,
        skippedRows,
        errors: [
          ...errors,
          {
            row: 0,
            errorCode: 'CRITICAL_ERROR',
            message: error.message,
            details: error.stack,
          },
        ],
        rollbackData,
        duration: Date.now() - startTime,
      };
    }
  }

  /**
   * Process a single row
   */
  private async processRow(
    data: Record<string, any>,
    entityType: ImportEntityType,
    tenantId: string,
    rollbackData: RollbackData
  ): Promise<{ success: boolean; skipped?: boolean; error?: { code: string; message: string; details?: any } }> {
    if (!this.dbOps) {
      // Simulated processing for demo
      return { success: true };
    }

    try {
      switch (entityType) {
        case 'EMPLOYEES':
          return await this.processEmployee(data, tenantId, rollbackData);
        
        case 'ATTENDANCE':
          return await this.processAttendance(data, tenantId, rollbackData);
        
        case 'SALARIES':
          return await this.processSalary(data, tenantId, rollbackData);
        
        case 'LEAVES':
          return await this.processLeave(data, tenantId, rollbackData);
        
        default:
          return { success: false, error: { code: 'UNSUPPORTED_ENTITY', message: `Entity type ${entityType} not supported` } };
      }
    } catch (error: any) {
      return {
        success: false,
        error: {
          code: 'DB_ERROR',
          message: error.message,
          details: error,
        },
      };
    }
  }

  private async processEmployee(
    data: Record<string, any>,
    tenantId: string,
    rollbackData: RollbackData
  ): Promise<{ success: boolean; skipped?: boolean; error?: { code: string; message: string; details?: any } }> {
    // Check if employee exists
    const existing = await this.dbOps!.findEmployeeByEmployeeId(data.employeeId, tenantId);

    if (existing) {
      // Update existing
      const previousData = { ...existing };
      await this.dbOps!.updateEmployee(existing.id, data);
      rollbackData.updatedRecords.push({ id: existing.id, previousData });
    } else {
      // Create new
      const result = await this.dbOps!.createEmployee(data, tenantId);
      rollbackData.createdIds.push(result.id);
    }

    return { success: true };
  }

  private async processAttendance(
    data: Record<string, any>,
    tenantId: string,
    rollbackData: RollbackData
  ): Promise<{ success: boolean; skipped?: boolean; error?: { code: string; message: string; details?: any } }> {
    const result = await this.dbOps!.createAttendance(data, tenantId);
    rollbackData.createdIds.push(result.id);
    return { success: true };
  }

  private async processSalary(
    data: Record<string, any>,
    tenantId: string,
    rollbackData: RollbackData
  ): Promise<{ success: boolean; skipped?: boolean; error?: { code: string; message: string; details?: any } }> {
    const result = await this.dbOps!.createSalary(data, tenantId);
    rollbackData.createdIds.push(result.id);
    return { success: true };
  }

  private async processLeave(
    data: Record<string, any>,
    tenantId: string,
    rollbackData: RollbackData
  ): Promise<{ success: boolean; skipped?: boolean; error?: { code: string; message: string; details?: any } }> {
    const result = await this.dbOps!.createLeave(data, tenantId);
    rollbackData.createdIds.push(result.id);
    return { success: true };
  }

  /**
   * Rollback an import
   */
  async rollback(entityType: ImportEntityType, rollbackData: RollbackData): Promise<void> {
    // This would delete created records and restore updated records
    // Implementation depends on your database layer
    console.log('Rolling back import:', {
      entityType,
      createdIds: rollbackData.createdIds.length,
      updatedRecords: rollbackData.updatedRecords.length,
    });
  }

  /**
   * Emit progress event
   */
  private emitProgress(
    job: ImportJob,
    status: ImportStatus,
    totalRows: number,
    processedRows: number,
    successRows: number,
    failedRows: number,
    currentBatch?: number,
    totalBatches?: number
  ): void {
    const progress: ProcessingProgress = {
      jobId: job.id,
      status,
      totalRows,
      processedRows,
      successRows,
      failedRows,
      percentage: totalRows > 0 ? Math.round((processedRows / totalRows) * 100) : 0,
      currentBatch: currentBatch || 0,
      totalBatches: totalBatches || 0,
    };

    this.emit('progress', progress);
  }

  /**
   * Generate preview for an import job
   */
  async generatePreview(
    fileBuffer: Buffer,
    fileType: 'xlsx' | 'xls' | 'csv',
    entityType: ImportEntityType,
    options: {
      sheetName?: string;
      headerRow?: number;
      startRow?: number;
      maxPreviewRows?: number;
    } = {}
  ): Promise<{
    sheets: string[];
    selectedSheet: string;
    headers: string[];
    sampleRows: any[][];
    totalRows: number;
    suggestedMappings: ColumnMapping[];
  }> {
    const parseResult = await this.parser.parseFile(fileBuffer, fileType, {
      ...options,
      maxPreviewRows: options.maxPreviewRows || 10,
    });

    // Get template for entity type
    const template = this.getTemplate(entityType);
    
    // Suggest mappings
    const suggestedMappings = template
      ? this.parser.suggestMappings(parseResult.headers, template.columns)
      : [];

    return {
      sheets: parseResult.sheets || [],
      selectedSheet: parseResult.selectedSheet || '',
      headers: parseResult.headers,
      sampleRows: parseResult.rows,
      totalRows: parseResult.totalRows,
      suggestedMappings,
    };
  }

  private getTemplate(entityType: ImportEntityType): any {
    const templates: Record<string, any> = {
      EMPLOYEES: {
        columns: [
          { name: 'Employee ID', field: 'employeeId', type: 'string', required: true },
          { name: 'First Name', field: 'firstName', type: 'string', required: true },
          { name: 'Last Name', field: 'lastName', type: 'string', required: true },
          { name: 'Email', field: 'email', type: 'email', required: true },
          { name: 'Phone', field: 'phone', type: 'phone', required: false },
          { name: 'Hire Date', field: 'hireDate', type: 'date', required: true },
        ],
      },
      ATTENDANCE: {
        columns: [
          { name: 'Employee ID', field: 'employeeId', type: 'string', required: true },
          { name: 'Date', field: 'date', type: 'date', required: true },
          { name: 'Status', field: 'status', type: 'enum', required: true },
        ],
      },
    };

    return templates[entityType];
  }
}
