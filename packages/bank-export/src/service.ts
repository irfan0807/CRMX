/**
 * Bank Export Service
 * High-level service for creating and managing payment batches
 */

import { v4 as uuidv4 } from 'uuid';
import { format as formatDate } from 'date-fns';
import * as crypto from 'crypto';
import {
  PaymentBatch,
  Payment,
  PaymentFormat,
  PaymentStatus,
  PaymentInput,
  ExportOptions,
  BankAccount,
  Beneficiary,
  PaymentInputSchema,
} from './types';
import { PaymentValidator } from './validator';
import { FormatGenerator, GeneratorResult } from './generator';

export interface BankExportServiceOptions {
  defaultFormat?: PaymentFormat;
  defaultCurrency?: string;
  autoValidate?: boolean;
}

export interface CreateBatchOptions {
  companyId: string;
  description: string;
  paymentDate: Date;
  currency?: string;
  format?: PaymentFormat;
  originator: BankAccount;
  createdBy: string;
}

export interface AddPaymentResult {
  success: boolean;
  payment?: Payment;
  errors?: string[];
}

export class BankExportService {
  private options: BankExportServiceOptions;

  constructor(options?: BankExportServiceOptions) {
    this.options = {
      defaultFormat: 'SEPA_CT',
      defaultCurrency: 'EUR',
      autoValidate: true,
      ...options,
    };
  }

  /**
   * Create a new payment batch
   */
  createBatch(options: CreateBatchOptions): PaymentBatch {
    const batchNumber = this.generateBatchNumber();
    
    return {
      id: uuidv4(),
      companyId: options.companyId,
      batchNumber,
      format: options.format || this.options.defaultFormat!,
      status: 'PENDING',
      description: options.description,
      paymentDate: options.paymentDate,
      currency: options.currency || this.options.defaultCurrency!,
      originator: options.originator,
      payments: [],
      totalAmount: 0,
      totalPayments: 0,
      successfulPayments: 0,
      failedPayments: 0,
      validationErrors: [],
      validationWarnings: [],
      createdBy: options.createdBy,
      createdAt: new Date(),
    };
  }

  /**
   * Add payment to batch
   */
  addPayment(batch: PaymentBatch, input: PaymentInput): AddPaymentResult {
    // Validate input
    const parseResult = PaymentInputSchema.safeParse(input);
    if (!parseResult.success) {
      return {
        success: false,
        errors: parseResult.error.errors.map(e => `${e.path.join('.')}: ${e.message}`),
      };
    }

    // Create payment object
    const payment: Payment = {
      id: uuidv4(),
      batchId: batch.id,
      paymentReference: this.generatePaymentReference(),
      endToEndId: this.generateEndToEndId(),
      beneficiary: {
        id: uuidv4(),
        type: input.beneficiaryType || 'INDIVIDUAL',
        name: input.beneficiaryName,
      },
      beneficiaryAccount: input.beneficiaryAccount,
      amount: input.amount,
      currency: input.currency,
      transactionType: input.transactionType,
      description: input.description,
      remittanceInfo: input.remittanceInfo,
      status: 'PENDING',
      isValid: true,
      validationErrors: [],
      metadata: input.metadata,
    };

    // Validate payment if auto-validate is enabled
    if (this.options.autoValidate) {
      const validation = PaymentValidator.validatePayment(payment, batch.format);
      payment.isValid = validation.isValid;
      payment.validationErrors = validation.errors.map(e => e.message);
    }

    // Add to batch
    batch.payments.push(payment);
    batch.totalPayments = batch.payments.length;
    batch.totalAmount = batch.payments.reduce((sum, p) => sum + p.amount, 0);

    if (payment.isValid) {
      batch.successfulPayments++;
    } else {
      batch.failedPayments++;
    }

    return { success: true, payment };
  }

  /**
   * Add multiple payments to batch
   */
  addPayments(batch: PaymentBatch, inputs: PaymentInput[]): {
    successful: Payment[];
    failed: Array<{ input: PaymentInput; errors: string[] }>;
  } {
    const successful: Payment[] = [];
    const failed: Array<{ input: PaymentInput; errors: string[] }> = [];

    for (const input of inputs) {
      const result = this.addPayment(batch, input);
      if (result.success && result.payment) {
        successful.push(result.payment);
      } else {
        failed.push({ input, errors: result.errors || ['Unknown error'] });
      }
    }

    return { successful, failed };
  }

  /**
   * Validate entire batch
   */
  validateBatch(batch: PaymentBatch): {
    isValid: boolean;
    errors: string[];
    warnings: string[];
  } {
    const validation = PaymentValidator.validateBatch(batch);
    
    batch.validationErrors = validation.errors;
    batch.validationWarnings = validation.warnings;
    batch.status = validation.isValid ? 'VALIDATED' : 'PENDING';

    // Update payment statuses
    batch.successfulPayments = 0;
    batch.failedPayments = 0;

    for (const payment of batch.payments) {
      const paymentErrors = validation.errors.filter(e => e.paymentId === payment.id);
      payment.isValid = paymentErrors.length === 0;
      payment.validationErrors = paymentErrors.map(e => e.message);
      
      if (payment.isValid) {
        batch.successfulPayments++;
      } else {
        batch.failedPayments++;
      }
    }

    return {
      isValid: validation.isValid,
      errors: validation.errors.map(e => e.paymentId 
        ? `Payment ${e.paymentId}: ${e.message}` 
        : e.message
      ),
      warnings: validation.warnings.map(w => w.paymentId 
        ? `Payment ${w.paymentId}: ${w.message}` 
        : w.message
      ),
    };
  }

  /**
   * Generate payment file
   */
  async generateFile(batch: PaymentBatch, options: Partial<ExportOptions> = {}): Promise<{
    success: boolean;
    batch: PaymentBatch;
    content?: string;
    fileName?: string;
    error?: string;
  }> {
    // Validate first if not already validated
    if (batch.status !== 'VALIDATED') {
      const validation = this.validateBatch(batch);
      if (!validation.isValid) {
        return {
          success: false,
          batch,
          error: `Validation failed: ${validation.errors.join('; ')}`,
        };
      }
    }

    // Filter out invalid payments
    const validPayments = batch.payments.filter(p => p.isValid);
    if (validPayments.length === 0) {
      return {
        success: false,
        batch,
        error: 'No valid payments in batch',
      };
    }

    // Create batch copy with only valid payments for generation
    const generateBatch: PaymentBatch = {
      ...batch,
      payments: validPayments,
      totalPayments: validPayments.length,
      totalAmount: validPayments.reduce((sum, p) => sum + p.amount, 0),
    };

    // Generate file
    const exportOptions: ExportOptions = {
      format: batch.format,
      encoding: 'UTF-8',
      lineEnding: 'CRLF',
      ...options,
    };

    const result = await FormatGenerator.generate(generateBatch, exportOptions);

    if (result.success && result.content) {
      batch.status = 'GENERATED';
      batch.generatedAt = new Date();
      batch.fileName = result.fileName;
      batch.fileContent = result.content;
      batch.fileHash = this.generateHash(result.content);

      return {
        success: true,
        batch,
        content: result.content,
        fileName: result.fileName,
      };
    }

    return {
      success: false,
      batch,
      error: result.error,
    };
  }

  /**
   * Remove payment from batch
   */
  removePayment(batch: PaymentBatch, paymentId: string): boolean {
    const index = batch.payments.findIndex(p => p.id === paymentId);
    if (index === -1) return false;

    const payment = batch.payments[index];
    batch.payments.splice(index, 1);

    // Update totals
    batch.totalPayments = batch.payments.length;
    batch.totalAmount = batch.payments.reduce((sum, p) => sum + p.amount, 0);

    if (payment.isValid) {
      batch.successfulPayments--;
    } else {
      batch.failedPayments--;
    }

    // Reset status if batch was already validated/generated
    if (['VALIDATED', 'GENERATED'].includes(batch.status)) {
      batch.status = 'PENDING';
    }

    return true;
  }

  /**
   * Update batch status
   */
  updateStatus(batch: PaymentBatch, status: PaymentStatus): void {
    batch.status = status;

    switch (status) {
      case 'SUBMITTED':
        batch.submittedAt = new Date();
        break;
      case 'COMPLETED':
        batch.completedAt = new Date();
        break;
    }
  }

  /**
   * Generate batch summary report
   */
  getBatchSummary(batch: PaymentBatch): {
    batchNumber: string;
    status: PaymentStatus;
    format: PaymentFormat;
    currency: string;
    totalPayments: number;
    validPayments: number;
    invalidPayments: number;
    totalAmount: number;
    validAmount: number;
    paymentDate: Date;
    createdAt: Date;
    generatedAt?: Date;
    byTransactionType: Record<string, { count: number; amount: number }>;
  } {
    const byTransactionType: Record<string, { count: number; amount: number }> = {};

    for (const payment of batch.payments) {
      if (!byTransactionType[payment.transactionType]) {
        byTransactionType[payment.transactionType] = { count: 0, amount: 0 };
      }
      byTransactionType[payment.transactionType].count++;
      byTransactionType[payment.transactionType].amount += payment.amount;
    }

    const validPayments = batch.payments.filter(p => p.isValid);
    const validAmount = validPayments.reduce((sum, p) => sum + p.amount, 0);

    return {
      batchNumber: batch.batchNumber,
      status: batch.status,
      format: batch.format,
      currency: batch.currency,
      totalPayments: batch.totalPayments,
      validPayments: batch.successfulPayments,
      invalidPayments: batch.failedPayments,
      totalAmount: batch.totalAmount,
      validAmount,
      paymentDate: batch.paymentDate,
      createdAt: batch.createdAt,
      generatedAt: batch.generatedAt,
      byTransactionType,
    };
  }

  /**
   * Clone a batch (for re-runs or corrections)
   */
  cloneBatch(batch: PaymentBatch, newPaymentDate: Date): PaymentBatch {
    const newBatch = this.createBatch({
      companyId: batch.companyId,
      description: `${batch.description} (Clone)`,
      paymentDate: newPaymentDate,
      currency: batch.currency,
      format: batch.format,
      originator: batch.originator,
      createdBy: batch.createdBy,
    });

    // Clone payments
    for (const payment of batch.payments) {
      newBatch.payments.push({
        ...payment,
        id: uuidv4(),
        batchId: newBatch.id,
        paymentReference: this.generatePaymentReference(),
        endToEndId: this.generateEndToEndId(),
        status: 'PENDING',
        isValid: true,
        validationErrors: [],
      });
    }

    newBatch.totalPayments = newBatch.payments.length;
    newBatch.totalAmount = newBatch.payments.reduce((sum, p) => sum + p.amount, 0);
    newBatch.successfulPayments = newBatch.payments.length;

    return newBatch;
  }

  /**
   * Generate unique batch number
   */
  private generateBatchNumber(): string {
    const date = formatDate(new Date(), 'yyyyMMdd');
    const random = Math.random().toString(36).substring(2, 6).toUpperCase();
    return `BATCH-${date}-${random}`;
  }

  /**
   * Generate payment reference
   */
  private generatePaymentReference(): string {
    return `PMT${formatDate(new Date(), 'yyyyMMdd')}${Math.random().toString(36).substring(2, 8).toUpperCase()}`;
  }

  /**
   * Generate end-to-end ID
   */
  private generateEndToEndId(): string {
    return `E2E${formatDate(new Date(), 'yyyyMMddHHmmss')}${Math.random().toString(36).substring(2, 6).toUpperCase()}`;
  }

  /**
   * Generate file hash for integrity
   */
  private generateHash(content: string): string {
    return crypto.createHash('sha256').update(content).digest('hex');
  }
}

export default BankExportService;
