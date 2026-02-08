/**
 * Import Service - Main Entry Point
 */

export * from './types';
export * from './parser';
export * from './validator';
export * from './processor';

import { v4 as uuidv4 } from 'uuid';
import { FileParser } from './parser';
import { ImportValidator } from './validator';
import { ImportProcessor, DatabaseOperations, ProcessorOptions, ProcessResult } from './processor';
import {
  ImportJob,
  ImportStatus,
  ImportEntityType,
  ColumnMapping,
  ImportPreview,
  ImportTemplate,
  EMPLOYEE_TEMPLATE,
  ATTENDANCE_TEMPLATE,
  SALARY_TEMPLATE,
} from './types';

export interface ImportServiceConfig {
  dbOperations?: DatabaseOperations;
  maxFileSize?: number;
  allowedFileTypes?: ('xlsx' | 'xls' | 'csv')[];
  maxPreviewRows?: number;
}

/**
 * Import Service - Main class for handling file imports
 */
export class ImportService {
  private parser: FileParser;
  private validator: ImportValidator;
  private processor: ImportProcessor;
  private config: ImportServiceConfig;
  
  // In-memory job storage (replace with database in production)
  private jobs: Map<string, ImportJob> = new Map();
  
  // Templates
  private templates: Map<ImportEntityType, ImportTemplate> = new Map([
    ['EMPLOYEES', EMPLOYEE_TEMPLATE],
    ['ATTENDANCE', ATTENDANCE_TEMPLATE],
    ['SALARIES', SALARY_TEMPLATE],
  ]);

  constructor(config: ImportServiceConfig = {}) {
    this.config = {
      maxFileSize: 50 * 1024 * 1024, // 50MB default
      allowedFileTypes: ['xlsx', 'xls', 'csv'],
      maxPreviewRows: 100,
      ...config,
    };
    
    this.parser = new FileParser();
    this.validator = new ImportValidator();
    this.processor = new ImportProcessor(config.dbOperations);
  }

  /**
   * Create a new import job
   */
  async createJob(
    tenantId: string,
    userId: string,
    entityType: ImportEntityType,
    fileName: string,
    fileSize: number,
    fileType: 'xlsx' | 'xls' | 'csv',
    fileUrl: string
  ): Promise<ImportJob> {
    // Validate file type
    if (!this.config.allowedFileTypes?.includes(fileType)) {
      throw new Error(`File type ${fileType} not allowed`);
    }

    // Validate file size
    if (this.config.maxFileSize && fileSize > this.config.maxFileSize) {
      throw new Error(`File size exceeds maximum allowed (${this.config.maxFileSize} bytes)`);
    }

    const job: ImportJob = {
      id: uuidv4(),
      tenantId,
      userId,
      entityType,
      status: 'PENDING',
      fileName,
      fileSize,
      fileType,
      fileUrl,
      columnMappings: [],
      headerRow: 1,
      startRow: 2,
      totalRows: 0,
      processedRows: 0,
      successRows: 0,
      failedRows: 0,
      skippedRows: 0,
      validationErrors: [],
      validationWarnings: [],
      processingErrors: [],
      createdAt: new Date(),
      rollbackAvailable: false,
      version: 1,
    };

    this.jobs.set(job.id, job);
    return job;
  }

  /**
   * Generate preview for an import job
   */
  async getPreview(
    jobId: string,
    fileBuffer: Buffer,
    options?: {
      sheetName?: string;
      headerRow?: number;
      startRow?: number;
    }
  ): Promise<ImportPreview> {
    const job = this.jobs.get(jobId);
    if (!job) {
      throw new Error(`Job ${jobId} not found`);
    }

    const preview = await this.processor.generatePreview(
      fileBuffer,
      job.fileType,
      job.entityType,
      {
        ...options,
        maxPreviewRows: this.config.maxPreviewRows,
      }
    );

    // Update job with discovered info
    if (options?.sheetName) job.sheetName = options.sheetName;
    if (options?.headerRow) job.headerRow = options.headerRow;
    if (options?.startRow) job.startRow = options.startRow;
    job.totalRows = preview.totalRows;
    job.columnMappings = preview.suggestedMappings;

    return {
      jobId,
      fileName: job.fileName,
      sheets: preview.sheets,
      selectedSheet: preview.selectedSheet,
      headers: preview.headers,
      sampleRows: preview.sampleRows,
      totalRows: preview.totalRows,
      suggestedMappings: preview.suggestedMappings,
      validationSummary: {
        totalErrors: 0,
        totalWarnings: 0,
        errorsByField: {},
        warningsByField: {},
      },
      previewErrors: [],
      previewWarnings: [],
    };
  }

  /**
   * Update column mappings for a job
   */
  async updateMappings(jobId: string, mappings: ColumnMapping[]): Promise<ImportJob> {
    const job = this.jobs.get(jobId);
    if (!job) {
      throw new Error(`Job ${jobId} not found`);
    }

    job.columnMappings = mappings;
    return job;
  }

  /**
   * Validate import data
   */
  async validate(jobId: string, fileBuffer: Buffer): Promise<ImportJob> {
    const job = this.jobs.get(jobId);
    if (!job) {
      throw new Error(`Job ${jobId} not found`);
    }

    job.status = 'VALIDATING';

    try {
      // Parse file
      const parseResult = await this.parser.parseFile(fileBuffer, job.fileType, {
        sheetName: job.sheetName,
        headerRow: job.headerRow,
        startRow: job.startRow,
      });

      // Map rows to objects
      const mappedRows = parseResult.rows.map(row =>
        this.parser.mapRowToObject(row, parseResult.headers, job.columnMappings)
      );

      // Get template
      const template = this.templates.get(job.entityType);
      if (!template) {
        throw new Error(`No template found for entity type ${job.entityType}`);
      }

      // Validate
      const validationResult = await this.validator.validateAll(
        mappedRows,
        job.entityType,
        template
      );

      // Update job
      job.validationErrors = validationResult.errors;
      job.validationWarnings = validationResult.warnings;
      job.status = validationResult.isValid ? 'VALIDATED' : 'PENDING';

      return job;
    } catch (error: any) {
      job.status = 'FAILED';
      job.processingErrors.push({
        row: 0,
        errorCode: 'VALIDATION_ERROR',
        message: error.message,
      });
      throw error;
    }
  }

  /**
   * Process an import job
   */
  async processJob(
    jobId: string,
    fileBuffer: Buffer,
    options?: ProcessorOptions
  ): Promise<ProcessResult> {
    const job = this.jobs.get(jobId);
    if (!job) {
      throw new Error(`Job ${jobId} not found`);
    }

    if (job.status !== 'VALIDATED' && job.validationErrors.length > 0) {
      throw new Error('Cannot process job with validation errors');
    }

    // Set up progress handler
    this.processor.on('progress', (progress) => {
      job.status = progress.status;
      job.processedRows = progress.processedRows;
      job.successRows = progress.successRows;
      job.failedRows = progress.failedRows;
    });

    const result = await this.processor.process(job, fileBuffer, options);

    // Update job with results
    job.status = result.status;
    job.processedRows = result.processedRows;
    job.successRows = result.successRows;
    job.failedRows = result.failedRows;
    job.skippedRows = result.skippedRows;
    job.processingErrors = result.errors;
    job.rollbackData = result.rollbackData;
    job.rollbackAvailable = result.rollbackData.createdIds.length > 0;
    job.completedAt = new Date();

    return result;
  }

  /**
   * Get job by ID
   */
  getJob(jobId: string): ImportJob | undefined {
    return this.jobs.get(jobId);
  }

  /**
   * Get all jobs for a tenant
   */
  getJobsByTenant(tenantId: string): ImportJob[] {
    return Array.from(this.jobs.values())
      .filter(job => job.tenantId === tenantId)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }

  /**
   * Get template for entity type
   */
  getTemplate(entityType: ImportEntityType): ImportTemplate | undefined {
    return this.templates.get(entityType);
  }

  /**
   * Get all available templates
   */
  getTemplates(): ImportTemplate[] {
    return Array.from(this.templates.values());
  }

  /**
   * Download template as Excel
   */
  generateTemplateExcel(entityType: ImportEntityType): Buffer {
    const template = this.templates.get(entityType);
    if (!template) {
      throw new Error(`Template not found for ${entityType}`);
    }

    // This would use xlsx to generate a template file
    // For now, return empty buffer
    return Buffer.from('');
  }

  /**
   * Cancel a job
   */
  async cancelJob(jobId: string): Promise<void> {
    const job = this.jobs.get(jobId);
    if (!job) {
      throw new Error(`Job ${jobId} not found`);
    }

    if (['COMPLETED', 'FAILED', 'CANCELLED'].includes(job.status)) {
      throw new Error('Cannot cancel completed or failed job');
    }

    job.status = 'CANCELLED';
  }

  /**
   * Rollback a completed import
   */
  async rollbackJob(jobId: string): Promise<void> {
    const job = this.jobs.get(jobId);
    if (!job) {
      throw new Error(`Job ${jobId} not found`);
    }

    if (!job.rollbackAvailable || !job.rollbackData) {
      throw new Error('Rollback not available for this job');
    }

    await this.processor.rollback(job.entityType, job.rollbackData);
    
    job.status = 'ROLLED_BACK';
    job.rollbackAvailable = false;
  }
}

// Export singleton instance
export const importService = new ImportService();
