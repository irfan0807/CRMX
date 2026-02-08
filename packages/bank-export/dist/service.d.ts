/**
 * Bank Export Service
 * High-level service for creating and managing payment batches
 */
import { PaymentBatch, Payment, PaymentFormat, PaymentStatus, PaymentInput, ExportOptions, BankAccount } from './types';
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
export declare class BankExportService {
    private options;
    constructor(options?: BankExportServiceOptions);
    /**
     * Create a new payment batch
     */
    createBatch(options: CreateBatchOptions): PaymentBatch;
    /**
     * Add payment to batch
     */
    addPayment(batch: PaymentBatch, input: PaymentInput): AddPaymentResult;
    /**
     * Add multiple payments to batch
     */
    addPayments(batch: PaymentBatch, inputs: PaymentInput[]): {
        successful: Payment[];
        failed: Array<{
            input: PaymentInput;
            errors: string[];
        }>;
    };
    /**
     * Validate entire batch
     */
    validateBatch(batch: PaymentBatch): {
        isValid: boolean;
        errors: string[];
        warnings: string[];
    };
    /**
     * Generate payment file
     */
    generateFile(batch: PaymentBatch, options?: Partial<ExportOptions>): Promise<{
        success: boolean;
        batch: PaymentBatch;
        content?: string;
        fileName?: string;
        error?: string;
    }>;
    /**
     * Remove payment from batch
     */
    removePayment(batch: PaymentBatch, paymentId: string): boolean;
    /**
     * Update batch status
     */
    updateStatus(batch: PaymentBatch, status: PaymentStatus): void;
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
        byTransactionType: Record<string, {
            count: number;
            amount: number;
        }>;
    };
    /**
     * Clone a batch (for re-runs or corrections)
     */
    cloneBatch(batch: PaymentBatch, newPaymentDate: Date): PaymentBatch;
    /**
     * Generate unique batch number
     */
    private generateBatchNumber;
    /**
     * Generate payment reference
     */
    private generatePaymentReference;
    /**
     * Generate end-to-end ID
     */
    private generateEndToEndId;
    /**
     * Generate file hash for integrity
     */
    private generateHash;
}
export default BankExportService;
