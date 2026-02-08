"use strict";
/**
 * Bank Export Service
 * High-level service for creating and managing payment batches
 */
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.BankExportService = void 0;
const uuid_1 = require("uuid");
const date_fns_1 = require("date-fns");
const crypto = __importStar(require("crypto"));
const types_1 = require("./types");
const validator_1 = require("./validator");
const generator_1 = require("./generator");
class BankExportService {
    constructor(options) {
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
    createBatch(options) {
        const batchNumber = this.generateBatchNumber();
        return {
            id: (0, uuid_1.v4)(),
            companyId: options.companyId,
            batchNumber,
            format: options.format || this.options.defaultFormat,
            status: 'PENDING',
            description: options.description,
            paymentDate: options.paymentDate,
            currency: options.currency || this.options.defaultCurrency,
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
    addPayment(batch, input) {
        // Validate input
        const parseResult = types_1.PaymentInputSchema.safeParse(input);
        if (!parseResult.success) {
            return {
                success: false,
                errors: parseResult.error.errors.map(e => `${e.path.join('.')}: ${e.message}`),
            };
        }
        // Create payment object
        const payment = {
            id: (0, uuid_1.v4)(),
            batchId: batch.id,
            paymentReference: this.generatePaymentReference(),
            endToEndId: this.generateEndToEndId(),
            beneficiary: {
                id: (0, uuid_1.v4)(),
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
            const validation = validator_1.PaymentValidator.validatePayment(payment, batch.format);
            payment.isValid = validation.isValid;
            payment.validationErrors = validation.errors.map(e => e.message);
        }
        // Add to batch
        batch.payments.push(payment);
        batch.totalPayments = batch.payments.length;
        batch.totalAmount = batch.payments.reduce((sum, p) => sum + p.amount, 0);
        if (payment.isValid) {
            batch.successfulPayments++;
        }
        else {
            batch.failedPayments++;
        }
        return { success: true, payment };
    }
    /**
     * Add multiple payments to batch
     */
    addPayments(batch, inputs) {
        const successful = [];
        const failed = [];
        for (const input of inputs) {
            const result = this.addPayment(batch, input);
            if (result.success && result.payment) {
                successful.push(result.payment);
            }
            else {
                failed.push({ input, errors: result.errors || ['Unknown error'] });
            }
        }
        return { successful, failed };
    }
    /**
     * Validate entire batch
     */
    validateBatch(batch) {
        const validation = validator_1.PaymentValidator.validateBatch(batch);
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
            }
            else {
                batch.failedPayments++;
            }
        }
        return {
            isValid: validation.isValid,
            errors: validation.errors.map(e => e.paymentId
                ? `Payment ${e.paymentId}: ${e.message}`
                : e.message),
            warnings: validation.warnings.map(w => w.paymentId
                ? `Payment ${w.paymentId}: ${w.message}`
                : w.message),
        };
    }
    /**
     * Generate payment file
     */
    async generateFile(batch, options = {}) {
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
        const generateBatch = {
            ...batch,
            payments: validPayments,
            totalPayments: validPayments.length,
            totalAmount: validPayments.reduce((sum, p) => sum + p.amount, 0),
        };
        // Generate file
        const exportOptions = {
            format: batch.format,
            encoding: 'UTF-8',
            lineEnding: 'CRLF',
            ...options,
        };
        const result = await generator_1.FormatGenerator.generate(generateBatch, exportOptions);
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
    removePayment(batch, paymentId) {
        const index = batch.payments.findIndex(p => p.id === paymentId);
        if (index === -1)
            return false;
        const payment = batch.payments[index];
        batch.payments.splice(index, 1);
        // Update totals
        batch.totalPayments = batch.payments.length;
        batch.totalAmount = batch.payments.reduce((sum, p) => sum + p.amount, 0);
        if (payment.isValid) {
            batch.successfulPayments--;
        }
        else {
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
    updateStatus(batch, status) {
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
    getBatchSummary(batch) {
        const byTransactionType = {};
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
    cloneBatch(batch, newPaymentDate) {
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
                id: (0, uuid_1.v4)(),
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
    generateBatchNumber() {
        const date = (0, date_fns_1.format)(new Date(), 'yyyyMMdd');
        const random = Math.random().toString(36).substring(2, 6).toUpperCase();
        return `BATCH-${date}-${random}`;
    }
    /**
     * Generate payment reference
     */
    generatePaymentReference() {
        return `PMT${(0, date_fns_1.format)(new Date(), 'yyyyMMdd')}${Math.random().toString(36).substring(2, 8).toUpperCase()}`;
    }
    /**
     * Generate end-to-end ID
     */
    generateEndToEndId() {
        return `E2E${(0, date_fns_1.format)(new Date(), 'yyyyMMddHHmmss')}${Math.random().toString(36).substring(2, 6).toUpperCase()}`;
    }
    /**
     * Generate file hash for integrity
     */
    generateHash(content) {
        return crypto.createHash('sha256').update(content).digest('hex');
    }
}
exports.BankExportService = BankExportService;
exports.default = BankExportService;
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoic2VydmljZS5qcyIsInNvdXJjZVJvb3QiOiIiLCJzb3VyY2VzIjpbIi4uL3NyYy9zZXJ2aWNlLnRzIl0sIm5hbWVzIjpbXSwibWFwcGluZ3MiOiI7QUFBQTs7O0dBR0c7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7OztBQUVILCtCQUFvQztBQUNwQyx1Q0FBZ0Q7QUFDaEQsK0NBQWlDO0FBQ2pDLG1DQVVpQjtBQUNqQiwyQ0FBK0M7QUFDL0MsMkNBQStEO0FBd0IvRCxNQUFhLGlCQUFpQjtJQUc1QixZQUFZLE9BQWtDO1FBQzVDLElBQUksQ0FBQyxPQUFPLEdBQUc7WUFDYixhQUFhLEVBQUUsU0FBUztZQUN4QixlQUFlLEVBQUUsS0FBSztZQUN0QixZQUFZLEVBQUUsSUFBSTtZQUNsQixHQUFHLE9BQU87U0FDWCxDQUFDO0lBQ0osQ0FBQztJQUVEOztPQUVHO0lBQ0gsV0FBVyxDQUFDLE9BQTJCO1FBQ3JDLE1BQU0sV0FBVyxHQUFHLElBQUksQ0FBQyxtQkFBbUIsRUFBRSxDQUFDO1FBRS9DLE9BQU87WUFDTCxFQUFFLEVBQUUsSUFBQSxTQUFNLEdBQUU7WUFDWixTQUFTLEVBQUUsT0FBTyxDQUFDLFNBQVM7WUFDNUIsV0FBVztZQUNYLE1BQU0sRUFBRSxPQUFPLENBQUMsTUFBTSxJQUFJLElBQUksQ0FBQyxPQUFPLENBQUMsYUFBYztZQUNyRCxNQUFNLEVBQUUsU0FBUztZQUNqQixXQUFXLEVBQUUsT0FBTyxDQUFDLFdBQVc7WUFDaEMsV0FBVyxFQUFFLE9BQU8sQ0FBQyxXQUFXO1lBQ2hDLFFBQVEsRUFBRSxPQUFPLENBQUMsUUFBUSxJQUFJLElBQUksQ0FBQyxPQUFPLENBQUMsZUFBZ0I7WUFDM0QsVUFBVSxFQUFFLE9BQU8sQ0FBQyxVQUFVO1lBQzlCLFFBQVEsRUFBRSxFQUFFO1lBQ1osV0FBVyxFQUFFLENBQUM7WUFDZCxhQUFhLEVBQUUsQ0FBQztZQUNoQixrQkFBa0IsRUFBRSxDQUFDO1lBQ3JCLGNBQWMsRUFBRSxDQUFDO1lBQ2pCLGdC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Q25FLENBQUM7Q0FDRjtBQXRZRCw4Q0FzWUM7QUFFRCxrQkFBZSxpQkFBaUIsQ0FBQyIsInNvdXJjZXNDb250ZW50IjpbIi8qKlxuICogQmFuayBFeHBvcnQgU2VydmljZVxuICogSGlnaC1sZXZlbCBzZXJ2aWNlIGZvciBjcmVhdGluZyBhbmQgbWFuYWdpbmcgcGF5bWVudCBiYXRjaGVzXG4gKi9cblxuaW1wb3J0IHsgdjQgYXMgdXVpZHY0IH0gZnJvbSAndXVpZCc7XG5pbXBvcnQgeyBmb3JtYXQgYXMgZm9ybWF0RGF0ZSB9IGZyb20gJ2RhdGUtZm5zJztcbmltcG9ydCAqIGFzIGNyeXB0byBmcm9tICdjcnlwdG8nO1xuaW1wb3J0IHtcbiAgUGF5bWVudEJhdGNoLFxuICBQYXltZW50LFxuICBQYXltZW50Rm9ybWF0LFxuICBQYXltZW50U3RhdHVzLFxuICBQYXltZW50SW5wdXQsXG4gIEV4cG9ydE9wdGlvbnMsXG4gIEJhbmtBY2NvdW50LFxuICBCZW5lZmljaWFyeSxcbiAgUGF5bWVudElucHV0U2NoZW1hLFxufSBmcm9tICcuL3R5cGVzJztcbmltcG9ydCB7IFBheW1lbnRWYWxpZGF0b3IgfSBmcm9tICcuL3ZhbGlkYXRvcic7XG5pbXBvcnQgeyBGb3JtYXRHZW5lcmF0b3IsIEdlbmVyYXRvclJlc3VsdCB9IGZyb20gJy4vZ2VuZXJhdG9yJztcblxuZXhwb3J0IGludGVyZmFjZSBCYW5rRXhwb3J0U2VydmljZU9wdGlvbnMge1xuICBkZWZhdWx0Rm9ybWF0PzogUGF5bWVudEZvcm1hdDtcbiAgZGVmYXVsdEN1cnJlbmN5Pzogc3RyaW5nO1xuICBhdXRvVmFsaWRhdGU/OiBib29sZWFuO1xufVxuXG5leHBvcnQgaW50ZXJmYWNlIENyZWF0ZUJhdGNoT3B0aW9ucyB7XG4gIGNvbXBhbnlJZDogc3RyaW5nO1xuICBkZXNjcmlwdGlvbjogc3RyaW5nO1xuICBwYXltZW50RGF0ZTogRGF0ZTtcbiAgY3VycmVuY3k/OiBzdHJpbmc7XG4gIGZvcm1hdD86IFBheW1lbnRGb3JtYXQ7XG4gIG9yaWdpbmF0b3I6IEJhbmtBY2NvdW50O1xuICBjcmVhdGVkQnk6IHN0cmluZztcbn1cblxuZXhwb3J0IGludGVyZmFjZSBBZGRQYXltZW50UmVzdWx0IHtcbiAgc3VjY2VzczogYm9vbGVhbjtcbiAgcGF5bWVudD86IFBheW1lbnQ7XG4gIGVycm9ycz86IHN0cmluZ1tdO1xufVxuXG5leHBvcnQgY2xhc3MgQmFua0V4cG9ydFNlcnZpY2Uge1xuICBwcml2YXRlIG9wdGlvbnM6IEJhbmtFeHBvcnRTZXJ2aWNlT3B0aW9ucztcblxuICBjb25zdHJ1Y3RvcihvcHRpb25zPzogQmFua0V4cG9ydFNlcnZpY2VPcHRpb25zKSB7XG4gICAgdGhpcy5vcHRpb25zID0ge1xuICAgICAgZGVmYXVsdEZvcm1hdDogJ1NFUEFfQ1QnLFxuICAgICAgZGVmYXVsdEN1cnJlbmN5OiAnRVVSJyxcbiAgICAgIGF1dG9WYWxpZGF0ZTogdHJ1ZSxcbiAgICAgIC4uLm9wdGlvbnMsXG4gICAgfTtcbiAgfVxuXG4gIC8qKlxuICAgKiBDcmVhdGUgYSBuZXcgcGF5bWVudCBiYXRjaFxuICAgKi9cbiAgY3JlYXRlQmF0Y2gob3B0aW9uczogQ3JlYXRlQmF0Y2hPcHRpb25zKTogUGF5bWVudEJhdGNoIHtcbiAgICBjb25zdCBiYXRjaE51bWJlciA9IHRoaXMuZ2VuZXJhdGVCYXRjaE51bWJlcigpO1xuICAgIFxuICAgIHJldHVybiB7XG4gICAgICBpZDogdXVpZHY0KCksXG4gICAgICBjb21wYW55SWQ6IG9wdGlvbnMuY29tcGFueUlkLFxuICAgICAgYmF0Y2hOdW1iZXIsXG4gICAgICBmb3JtYXQ6IG9wdGlvbnMuZm9ybWF0IHx8IHRoaXMub3B0aW9ucy5kZWZhdWx0Rm9ybWF0ISxcbiAgICAgIHN0YXR1czogJ1BFTkRJTkcnLFxuICAgICAgZGVzY3JpcHRpb246IG9wdGlvbnMuZGVzY3JpcHRpb24sXG4gICAgICBwYXltZW50RGF0ZTogb3B0aW9ucy5wYXltZW50RGF0ZSxcbiAgICAgIGN1cnJlbmN5OiBvcHRpb25zLmN1cnJlbmN5IHx8IHRoaXMub3B0aW9ucy5kZWZhdWx0Q3VycmVuY3khLFxuICAgICAgb3JpZ2luYXRvcjogb3B0aW9ucy5vcmlnaW5hdG9yLFxuICAgICAgcGF5bWVudHM6IFtdLFxuICAgICAgdG90YWxBbW91bnQ6IDAsXG4gICAgICB0b3RhbFBheW1lbnRzOiAwLFxuICAgICAgc3VjY2Vzc2Z1bFBheW1lbnRzOiAwLFxuICAgICAgZmFpbGVkUGF5bWVudHM6IDAsXG4gICAgICB2YWxpZGF0aW9uRXJyb3JzOiBbXSxcbiAgICAgIHZhbGlkYXRpb25XYXJuaW5nczogW10sXG4gICAgICBjcmVhdGVkQnk6IG9wdGlvbnMuY3JlYXRlZEJ5LFxuICAgICAgY3JlYXRlZEF0OiBuZXcgRGF0ZSgpLFxuICAgIH07XG4gIH1cblxuICAvKipcbiAgICogQWRkIHBheW1lbnQgdG8gYmF0Y2hcbiAgICovXG4gIGFkZFBheW1lbnQoYmF0Y2g6IFBheW1lbnRCYXRjaCwgaW5wdXQ6IFBheW1lbnRJbnB1dCk6IEFkZFBheW1lbnRSZXN1bHQge1xuICAgIC8vIFZhbGlkYXRlIGlucHV0XG4gICAgY29uc3QgcGFyc2VSZXN1bHQgPSBQYXltZW50SW5wdXRTY2hlbWEuc2FmZVBhcnNlKGlucHV0KTtcbiAgICBpZiAoIXBhcnNlUmVzdWx0LnN1Y2Nlc3MpIHtcbiAgICAgIHJldHVybiB7XG4gICAgICAgIHN1Y2Nlc3M6IGZhbHNlLFxuICAgICAgICBlcnJvcnM6IHBhcnNlUmVzdWx0LmVycm9yLmVycm9ycy5tYXAoZSA9PiBgJHtlLnBhdGguam9pbignLicpfTogJHtlLm1lc3NhZ2V9YCksXG4gICAgICB9O1xuICAgIH1cblxuICAgIC8vIENyZWF0ZSBwYXltZW50IG9iamVjdFxuICAgIGNvbnN0IHBheW1lbnQ6IFBheW1lbnQgPSB7XG4gICAgICBpZDogdXVpZHY0KCksXG4gICAgICBiYXRjaElkOiBiYXRjaC5pZCxcbiAgICAgIHBheW1lbnRSZWZlcmVuY2U6IHRoaXMuZ2VuZXJhdGVQYXltZW50UmVmZXJlbmNlKCksXG4gICAgICBlbmRUb0VuZElkOiB0aGlzLmdlbmVyYXRlRW5kVG9FbmRJZCgpLFxuICAgICAgYmVuZWZpY2lhcnk6IHtcbiAgICAgICAgaWQ6IHV1aWR2NCgpLFxuICAgICAgICB0eXBlOiBpbnB1dC5iZW5lZmljaWFyeVR5cGUgfHwgJ0lORElWSURVQUwnLFxuICAgICAgICBuYW1lOiBpbnB1dC5iZW5lZmljaWFyeU5hbWUsXG4gICAgICB9LFxuICAgICAgYmVuZWZpY2lhcnlBY2NvdW50OiBpbnB1dC5iZW5lZmljaWFyeUFjY291bnQsXG4gICAgICBhbW91bnQ6IGlucHV0LmFtb3VudCxcbiAgICAgIGN1cnJlbmN5OiBpbnB1dC5jdXJyZW5jeSxcbiAgICAgIHRyYW5zYWN0aW9uVHlwZTogaW5wdXQudHJhbnNhY3Rpb25UeXBlLFxuICAgICAgZGVzY3JpcHRpb246IGlucHV0LmRlc2NyaXB0aW9uLFxuICAgICAgcmVtaXR0YW5jZUluZm86IGlucHV0LnJlbWl0dGFuY2VJbmZvLFxuICAgICAgc3RhdHVzOiAnUEVORElORycsXG4gICAgICBpc1ZhbGlkOiB0cnVlLFxuICAgICAgdmFsaWRhdGlvbkVycm9yczogW10sXG4gICAgICBtZXRhZGF0YTogaW5wdXQubWV0YWRhdGEsXG4gICAgfTtcblxuICAgIC8vIFZhbGlkYXRlIHBheW1lbnQgaWYgYXV0by12YWxpZGF0ZSBpcyBlbmFibGVkXG4gICAgaWYgKHRoaXMub3B0aW9ucy5hdXRvVmFsaWRhdGUpIHtcbiAgICAgIGNvbnN0IHZhbGlkYXRpb24gPSBQYXltZW50VmFsaWRhdG9yLnZhbGlkYXRlUGF5bWVudChwYXltZW50LCBiYXRjaC5mb3JtYXQpO1xuICAgICAgcGF5bWVudC5pc1ZhbGlkID0gdmFsaWRhdGlvbi5pc1ZhbGlkO1xuICAgICAgcGF5bWVudC52YWxpZGF0aW9uRXJyb3JzID0gdmFsaWRhdGlvbi5lcnJvcnMubWFwKGUgPT4gZS5tZXNzYWdlKTtcbiAgICB9XG5cbiAgICAvLyBBZGQgdG8gYmF0Y2hcbiAgICBiYXRjaC5wYXltZW50cy5wdXNoKHBheW1lbnQpO1xuICAgIGJhdGNoLnRvdGFsUGF5bWVudHMgPSBiYXRjaC5wYXltZW50cy5sZW5ndGg7XG4gICAgYmF0Y2gudG90YWxBbW91bnQgPSBiYXRjaC5wYXltZW50cy5yZWR1Y2UoKHN1bSwgcCkgPT4gc3VtICsgcC5hbW91bnQsIDApO1xuXG4gICAgaWYgKHBheW1lbnQuaXNWYWxpZCkge1xuICAgICAgYmF0Y2guc3VjY2Vzc2Z1bFBheW1lbnRzKys7XG4gICAgfSBlbHNlIHtcbiAgICAgIGJhdGNoLmZhaWxlZFBheW1lbnRzKys7XG4gICAgfVxuXG4gICAgcmV0dXJuIHsgc3VjY2VzczogdHJ1ZSwgcGF5bWVudCB9O1xuICB9XG5cbiAgLyoqXG4gICAqIEFkZCBtdWx0aXBsZSBwYXltZW50cyB0byBiYXRjaFxuICAgKi9cbiAgYWRkUGF5bWVudHMoYmF0Y2g6IFBheW1lbnRCYXRjaCwgaW5wdXRzOiBQYXltZW50SW5wdXRbXSk6IHtcbiAgICBzdWNjZXNzZnVsOiBQYXltZW50W107XG4gICAgZmFpbGVkOiBBcnJheTx7IGlucHV0OiBQYXltZW50SW5wdXQ7IGVycm9yczogc3RyaW5nW10gfT47XG4gIH0ge1xuICAgIGNvbnN0IHN1Y2Nlc3NmdWw6IFBheW1lbnRbXSA9IFtdO1xuICAgIGNvbnN0IGZhaWxlZDogQXJyYXk8eyBpbnB1dDogUGF5bWVudElucHV0OyBlcnJvcnM6IHN0cmluZ1tdIH0+ID0gW107XG5cbiAgICBmb3IgKGNvbnN0IGlucHV0IG9mIGlucHV0cykge1xuICAgICAgY29uc3QgcmVzdWx0ID0gdGhpcy5hZGRQYXltZW50KGJhdGNoLCBpbnB1dCk7XG4gICAgICBpZiAocmVzdWx0LnN1Y2Nlc3MgJiYgcmVzdWx0LnBheW1lbnQpIHtcbiAgICAgICAgc3VjY2Vzc2Z1bC5wdXNoKHJlc3VsdC5wYXltZW50KTtcbiAgICAgIH0gZWxzZSB7XG4gICAgICAgIGZhaWxlZC5wdXNoKHsgaW5wdXQsIGVycm9yczogcmVzdWx0LmVycm9ycyB8fCBbJ1Vua25vd24gZXJyb3InXSB9KTtcbiAgICAgIH1cbiAgICB9XG5cbiAgICByZXR1cm4geyBzdWNjZXNzZnVsLCBmYWlsZWQgfTtcbiAgfVxuXG4gIC8qKlxuICAgKiBWYWxpZGF0ZSBlbnRpcmUgYmF0Y2hcbiAgICovXG4gIHZhbGlkYXRlQmF0Y2goYmF0Y2g6IFBheW1lbnRCYXRjaCk6IHtcbiAgICBpc1ZhbGlkOiBib29sZWFuO1xuICAgIGVycm9yczogc3RyaW5nW107XG4gICAgd2FybmluZ3M6IHN0cmluZ1tdO1xuICB9IHtcbiAgICBjb25zdCB2YWxpZGF0aW9uID0gUGF5bWVudFZhbGlkYXRvci52YWxpZGF0ZUJhdGNoKGJhdGNoKTtcbiAgICBcbiAgICBiYXRjaC52YWxpZGF0aW9uRXJyb3JzID0gdmFsaWRhdGlvbi5lcnJvcnM7XG4gICAgYmF0Y2gudmFsaWRhdGlvbldhcm5pbmdzID0gdmFsaWRhdGlvbi53YXJuaW5ncztcbiAgICBiYXRjaC5zdGF0dXMgPSB2YWxpZGF0aW9uLmlzVmFsaWQgPyAnVkFMSURBVEVEJyA6ICdQRU5ESU5HJztcblxuICAgIC8vIFVwZGF0ZSBwYXltZW50IHN0YXR1c2VzXG4gICAgYmF0Y2guc3VjY2Vzc2Z1bFBheW1lbnRzID0gMDtcbiAgICBiYXRjaC5mYWlsZWRQYXltZW50cyA9IDA7XG5cbiAgICBmb3IgKGNvbnN0IHBheW1lbnQgb2YgYmF0Y2gucGF5bWVudHMpIHtcbiAgICAgIGNvbnN0IHBheW1lbnRFcnJvcnMgPSB2YWxpZGF0aW9uLmVycm9ycy5maWx0ZXIoZSA9PiBlLnBheW1lbnRJZCA9PT0gcGF5bWVudC5pZCk7XG4gICAgICBwYXltZW50LmlzVmFsaWQgPSBwYXltZW50RXJyb3JzLmxlbmd0aCA9PT0gMDtcbiAgICAgIHBheW1lbnQudmFsaWRhdGlvbkVycm9ycyA9IHBheW1lbnRFcnJvcnMubWFwKGUgPT4gZS5tZXNzYWdlKTtcbiAgICAgIFxuICAgICAgaWYgKHBheW1lbnQuaXNWYWxpZCkge1xuICAgICAgICBiYXRjaC5zdWNjZXNzZnVsUGF5bWVudHMrKztcbiAgICAgIH0gZWxzZSB7XG4gICAgICAgIGJhdGNoLmZhaWxlZFBheW1lbnRzKys7XG4gICAgICB9XG4gICAgfVxuXG4gICAgcmV0dXJuIHtcbiAgICAgIGlzVmFsaWQ6IHZhbGlkYXRpb24uaXNWYWxpZCxcbiAgICAgIGVycm9yczogdmFsaWRhdGlvbi5lcnJvcnMubWFwKGUgPT4gZS5wYXltZW50SWQgXG4gICAgICAgID8gYFBheW1lbnQgJHtlLnBheW1lbnRJZH06ICR7ZS5tZXNzYWdlfWAgXG4gICAgICAgIDogZS5tZXNzYWdlXG4gICAgICApLFxuICAgICAgd2FybmluZ3M6IHZhbGlkYXRpb24ud2FybmluZ3MubWFwKHcgPT4gdy5wYXltZW50SWQgXG4gICAgICAgID8gYFBheW1lbnQgJHt3LnBheW1lbnRJZH06ICR7dy5tZXNzYWdlfWAgXG4gICAgICAgIDogdy5tZXNzYWdlXG4gICAgICApLFxuICAgIH07XG4gIH1cblxuICAvKipcbiAgICogR2VuZXJhdGUgcGF5bWVudCBmaWxlXG4gICAqL1xuICBhc3luYyBnZW5lcmF0ZUZpbGUoYmF0Y2g6IFBheW1lbnRCYXRjaCwgb3B0aW9uczogUGFydGlhbDxFeHBvcnRPcHRpb25zPiA9IHt9KTogUHJvbWlzZTx7XG4gICAgc3VjY2VzczogYm9vbGVhbjtcbiAgICBiYXRjaDogUGF5bWVudEJhdGNoO1xuICAgIGNvbnRlbnQ/OiBzdHJpbmc7XG4gICAgZmlsZU5hbWU/OiBzdHJpbmc7XG4gICAgZXJyb3I/OiBzdHJpbmc7XG4gIH0+IHtcbiAgICAvLyBWYWxpZGF0ZSBmaXJzdCBpZiBub3QgYWxyZWFkeSB2YWxpZGF0ZWRcbiAgICBpZiAoYmF0Y2guc3RhdHVzICE9PSAnVkFMSURBVEVEJykge1xuICAgICAgY29uc3QgdmFsaWRhdGlvbiA9IHRoaXMudmFsaWRhdGVCYXRjaChiYXRjaCk7XG4gICAgICBpZiAoIXZhbGlkYXRpb24uaXNWYWxpZCkge1xuICAgICAgICByZXR1cm4ge1xuICAgICAgICAgIHN1Y2Nlc3M6IGZhbHNlLFxuICAgICAgICAgIGJhdGNoLFxuICAgICAgICAgIGVycm9yOiBgVmFsaWRhdGlvbiBmYWlsZWQ6ICR7dmFsaWRhdGlvbi5lcnJvcnMuam9pbignOyAnKX1gLFxuICAgICAgICB9O1xuICAgICAgfVxuICAgIH1cblxuICAgIC8vIEZpbHRlciBvdXQgaW52YWxpZCBwYXltZW50c1xuICAgIGNvbnN0IHZhbGlkUGF5bWVudHMgPSBiYXRjaC5wYXltZW50cy5maWx0ZXIocCA9PiBwLmlzVmFsaWQpO1xuICAgIGlmICh2YWxpZFBheW1lbnRzLmxlbmd0aCA9PT0gMCkge1xuICAgICAgcmV0dXJuIHtcbiAgICAgICAgc3VjY2VzczogZmFsc2UsXG4gICAgICAgIGJhdGNoLFxuICAgICAgICBlcnJvcjogJ05vIHZhbGlkIHBheW1lbnRzIGluIGJhdGNoJyxcbiAgICAgIH07XG4gICAgfVxuXG4gICAgLy8gQ3JlYXRlIGJhdGNoIGNvcHkgd2l0aCBvbmx5IHZhbGlkIHBheW1lbnRzIGZvciBnZW5lcmF0aW9uXG4gICAgY29uc3QgZ2VuZXJhdGVCYXRjaDogUGF5bWVudEJhdGNoID0ge1xuICAgICAgLi4uYmF0Y2gsXG4gICAgICBwYXltZW50czogdmFsaWRQYXltZW50cyxcbiAgICAgIHRvdGFsUGF5bWVudHM6IHZhbGlkUGF5bWVudHMubGVuZ3RoLFxuICAgICAgdG90YWxBbW91bnQ6IHZhbGlkUGF5bWVudHMucmVkdWNlKChzdW0sIHApID0+IHN1bSArIHAuYW1vdW50LCAwKSxcbiAgICB9O1xuXG4gICAgLy8gR2VuZXJhdGUgZmlsZVxuICAgIGNvbnN0IGV4cG9ydE9wdGlvbnM6IEV4cG9ydE9wdGlvbnMgPSB7XG4gICAgICBmb3JtYXQ6IGJhdGNoLmZvcm1hdCxcbiAgICAgIGVuY29kaW5nOiAnVVRGLTgnLFxuICAgICAgbGluZUVuZGluZzogJ0NSTEYnLFxuICAgICAgLi4ub3B0aW9ucyxcbiAgICB9O1xuXG4gICAgY29uc3QgcmVzdWx0ID0gYXdhaXQgRm9ybWF0R2VuZXJhdG9yLmdlbmVyYXRlKGdlbmVyYXRlQmF0Y2gsIGV4cG9ydE9wdGlvbnMpO1xuXG4gICAgaWYgKHJlc3VsdC5zdWNjZXNzICYmIHJlc3VsdC5jb250ZW50KSB7XG4gICAgICBiYXRjaC5zdGF0dXMgPSAnR0VORVJBVEVEJztcbiAgICAgIGJhdGNoLmdlbmVyYXRlZEF0ID0gbmV3IERhdGUoKTtcbiAgICAgIGJhdGNoLmZpbGVOYW1lID0gcmVzdWx0LmZpbGVOYW1lO1xuICAgICAgYmF0Y2guZmlsZUNvbnRlbnQgPSByZXN1bHQuY29udGVudDtcbiAgICAgIGJhdGNoLmZpbGVIYXNoID0gdGhpcy5nZW5lcmF0ZUhhc2gocmVzdWx0LmNvbnRlbnQpO1xuXG4gICAgICByZXR1cm4ge1xuICAgICAgICBzdWNjZXNzOiB0cnVlLFxuICAgICAgICBiYXRjaCxcbiAgICAgICAgY29udGVudDogcmVzdWx0LmNvbnRlbnQsXG4gICAgICAgIGZpbGVOYW1lOiByZXN1bHQuZmlsZU5hbWUsXG4gICAgICB9O1xuICAgIH1cblxuICAgIHJldHVybiB7XG4gICAgICBzdWNjZXNzOiBmYWxzZSxcbiAgICAgIGJhdGNoLFxuICAgICAgZXJyb3I6IHJlc3VsdC5lcnJvcixcbiAgICB9O1xuICB9XG5cbiAgLyoqXG4gICAqIFJlbW92ZSBwYXltZW50IGZyb20gYmF0Y2hcbiAgICovXG4gIHJlbW92ZVBheW1lbnQoYmF0Y2g6IFBheW1lbnRCYXRjaCwgcGF5bWVudElkOiBzdHJpbmcpOiBib29sZWFuIHtcbiAgICBjb25zdCBpbmRleCA9IGJhdGNoLnBheW1lbnRzLmZpbmRJbmRleChwID0+IHAuaWQgPT09IHBheW1lbnRJZCk7XG4gICAgaWYgKGluZGV4ID09PSAtMSkgcmV0dXJuIGZhbHNlO1xuXG4gICAgY29uc3QgcGF5bWVudCA9IGJhdGNoLnBheW1lbnRzW2luZGV4XTtcbiAgICBiYXRjaC5wYXltZW50cy5zcGxpY2UoaW5kZXgsIDEpO1xuXG4gICAgLy8gVXBkYXRlIHRvdGFsc1xuICAgIGJhdGNoLnRvdGFsUGF5bWVudHMgPSBiYXRjaC5wYXltZW50cy5sZW5ndGg7XG4gICAgYmF0Y2gudG90YWxBbW91bnQgPSBiYXRjaC5wYXltZW50cy5yZWR1Y2UoKHN1bSwgcCkgPT4gc3VtICsgcC5hbW91bnQsIDApO1xuXG4gICAgaWYgKHBheW1lbnQuaXNWYWxpZCkge1xuICAgICAgYmF0Y2guc3VjY2Vzc2Z1bFBheW1lbnRzLS07XG4gICAgfSBlbHNlIHtcbiAgICAgIGJhdGNoLmZhaWxlZFBheW1lbnRzLS07XG4gICAgfVxuXG4gICAgLy8gUmVzZXQgc3RhdHVzIGlmIGJhdGNoIHdhcyBhbHJlYWR5IHZhbGlkYXRlZC9nZW5lcmF0ZWRcbiAgICBpZiAoWydWQUxJREFURUQnLCAnR0VORVJBVEVEJ10uaW5jbHVkZXMoYmF0Y2guc3RhdHVzKSkge1xuICAgICAgYmF0Y2guc3RhdHVzID0gJ1BFTkRJTkcnO1xuICAgIH1cblxuICAgIHJldHVybiB0cnVlO1xuICB9XG5cbiAgLyoqXG4gICAqIFVwZGF0ZSBiYXRjaCBzdGF0dXNcbiAgICovXG4gIHVwZGF0ZVN0YXR1cyhiYXRjaDogUGF5bWVudEJhdGNoLCBzdGF0dXM6IFBheW1lbnRTdGF0dXMpOiB2b2lkIHtcbiAgICBiYXRjaC5zdGF0dXMgPSBzdGF0dXM7XG5cbiAgICBzd2l0Y2ggKHN0YXR1cykge1xuICAgICAgY2FzZSAnU1VCTUlUVEVEJzpcbiAgICAgICAgYmF0Y2guc3VibWl0dGVkQXQgPSBuZXcgRGF0ZSgpO1xuICAgICAgICBicmVhaztcbiAgICAgIGNhc2UgJ0NPTVBMRVRFRCc6XG4gICAgICAgIGJhdGNoLmNvbXBsZXRlZEF0ID0gbmV3IERhdGUoKTtcbiAgICAgICAgYnJlYWs7XG4gICAgfVxuICB9XG5cbiAgLyoqXG4gICAqIEdlbmVyYXRlIGJhdGNoIHN1bW1hcnkgcmVwb3J0XG4gICAqL1xuICBnZXRCYXRjaFN1bW1hcnkoYmF0Y2g6IFBheW1lbnRCYXRjaCk6IHtcbiAgICBiYXRjaE51bWJlcjogc3RyaW5nO1xuICAgIHN0YXR1czogUGF5bWVudFN0YXR1cztcbiAgICBmb3JtYXQ6IFBheW1lbnRGb3JtYXQ7XG4gICAgY3VycmVuY3k6IHN0cmluZztcbiAgICB0b3RhbFBheW1lbnRzOiBudW1iZXI7XG4gICAgdmFsaWRQYXltZW50czogbnVtYmVyO1xuICAgIGludmFsaWRQYXltZW50czogbnVtYmVyO1xuICAgIHRvdGFsQW1vdW50OiBudW1iZXI7XG4gICAgdmFsaWRBbW91bnQ6IG51bWJlcjtcbiAgICBwYXltZW50RGF0ZTogRGF0ZTtcbiAgICBjcmVhdGVkQXQ6IERhdGU7XG4gICAgZ2VuZXJhdGVkQXQ/OiBEYXRlO1xuICAgIGJ5VHJhbnNhY3Rpb25UeXBlOiBSZWNvcmQ8c3RyaW5nLCB7IGNvdW50OiBudW1iZXI7IGFtb3VudDogbnVtYmVyIH0+O1xuICB9IHtcbiAgICBjb25zdCBieVRyYW5zYWN0aW9uVHlwZTogUmVjb3JkPHN0cmluZywgeyBjb3VudDogbnVtYmVyOyBhbW91bnQ6IG51bWJlciB9PiA9IHt9O1xuXG4gICAgZm9yIChjb25zdCBwYXltZW50IG9mIGJhdGNoLnBheW1lbnRzKSB7XG4gICAgICBpZiAoIWJ5VHJhbnNhY3Rpb25UeXBlW3BheW1lbnQudHJhbnNhY3Rpb25UeXBlXSkge1xuICAgICAgICBieVRyYW5zYWN0aW9uVHlwZVtwYXltZW50LnRyYW5zYWN0aW9uVHlwZV0gPSB7IGNvdW50OiAwLCBhbW91bnQ6IDAgfTtcbiAgICAgIH1cbiAgICAgIGJ5VHJhbnNhY3Rpb25UeXBlW3BheW1lbnQudHJhbnNhY3Rpb25UeXBlXS5jb3VudCsrO1xuICAgICAgYnlUcmFuc2FjdGlvblR5cGVbcGF5bWVudC50cmFuc2FjdGlvblR5cGVdLmFtb3VudCArPSBwYXltZW50LmFtb3VudDtcbiAgICB9XG5cbiAgICBjb25zdCB2YWxpZFBheW1lbnRzID0gYmF0Y2gucGF5bWVudHMuZmlsdGVyKHAgPT4gcC5pc1ZhbGlkKTtcbiAgICBjb25zdCB2YWxpZEFtb3VudCA9IHZhbGlkUGF5bWVudHMucmVkdWNlKChzdW0sIHApID0+IHN1bSArIHAuYW1vdW50LCAwKTtcblxuICAgIHJldHVybiB7XG4gICAgICBiYXRjaE51bWJlcjogYmF0Y2guYmF0Y2hOdW1iZXIsXG4gICAgICBzdGF0dXM6IGJhdGNoLnN0YXR1cyxcbiAgICAgIGZvcm1hdDogYmF0Y2guZm9ybWF0LFxuICAgICAgY3VycmVuY3k6IGJhdGNoLmN1cnJlbmN5LFxuICAgICAgdG90YWxQYXltZW50czogYmF0Y2gudG90YWxQYXltZW50cyxcbiAgICAgIHZhbGlkUGF5bWVudHM6IGJhdGNoLnN1Y2Nlc3NmdWxQYXltZW50cyxcbiAgICAgIGludmFsaWRQYXltZW50czogYmF0Y2guZmFpbGVkUGF5bWVudHMsXG4gICAgICB0b3RhbEFtb3VudDogYmF0Y2gudG90YWxBbW91bnQsXG4gICAgICB2YWxpZEFtb3VudCxcbiAgICAgIHBheW1lbnREYXRlOiBiYXRjaC5wYXltZW50RGF0ZSxcbiAgICAgIGNyZWF0ZWRBdDogYmF0Y2guY3JlYXRlZEF0LFxuICAgICAgZ2VuZXJhdGVkQXQ6IGJhdGNoLmdlbmVyYXRlZEF0LFxuICAgICAgYnlUcmFuc2FjdGlvblR5cGUsXG4gICAgfTtcbiAgfVxuXG4gIC8qKlxuICAgKiBDbG9uZSBhIGJhdGNoIChmb3IgcmUtcnVucyBvciBjb3JyZWN0aW9ucylcbiAgICovXG4gIGNsb25lQmF0Y2goYmF0Y2g6IFBheW1lbnRCYXRjaCwgbmV3UGF5bWVudERhdGU6IERhdGUpOiBQYXltZW50QmF0Y2gge1xuICAgIGNvbnN0IG5ld0JhdGNoID0gdGhpcy5jcmVhdGVCYXRjaCh7XG4gICAgICBjb21wYW55SWQ6IGJhdGNoLmNvbXBhbnlJZCxcbiAgICAgIGRlc2NyaXB0aW9uOiBgJHtiYXRjaC5kZXNjcmlwdGlvbn0gKENsb25lKWAsXG4gICAgICBwYXltZW50RGF0ZTogbmV3UGF5bWVudERhdGUsXG4gICAgICBjdXJyZW5jeTogYmF0Y2guY3VycmVuY3ksXG4gICAgICBmb3JtYXQ6IGJhdGNoLmZvcm1hdCxcbiAgICAgIG9yaWdpbmF0b3I6IGJhdGNoLm9yaWdpbmF0b3IsXG4gICAgICBjcmVhdGVkQnk6IGJhdGNoLmNyZWF0ZWRCeSxcbiAgICB9KTtcblxuICAgIC8vIENsb25lIHBheW1lbnRzXG4gICAgZm9yIChjb25zdCBwYXltZW50IG9mIGJhdGNoLnBheW1lbnRzKSB7XG4gICAgICBuZXdCYXRjaC5wYXltZW50cy5wdXNoKHtcbiAgICAgICAgLi4ucGF5bWVudCxcbiAgICAgICAgaWQ6IHV1aWR2NCgpLFxuICAgICAgICBiYXRjaElkOiBuZXdCYXRjaC5pZCxcbiAgICAgICAgcGF5bWVudFJlZmVyZW5jZTogdGhpcy5nZW5lcmF0ZVBheW1lbnRSZWZlcmVuY2UoKSxcbiAgICAgICAgZW5kVG9FbmRJZDogdGhpcy5nZW5lcmF0ZUVuZFRvRW5kSWQoKSxcbiAgICAgICAgc3RhdHVzOiAnUEVORElORycsXG4gICAgICAgIGlzVmFsaWQ6IHRydWUsXG4gICAgICAgIHZhbGlkYXRpb25FcnJvcnM6IFtdLFxuICAgICAgfSk7XG4gICAgfVxuXG4gICAgbmV3QmF0Y2gudG90YWxQYXltZW50cyA9IG5ld0JhdGNoLnBheW1lbnRzLmxlbmd0aDtcbiAgICBuZXdCYXRjaC50b3RhbEFtb3VudCA9IG5ld0JhdGNoLnBheW1lbnRzLnJlZHVjZSgoc3VtLCBwKSA9PiBzdW0gKyBwLmFtb3VudCwgMCk7XG4gICAgbmV3QmF0Y2guc3VjY2Vzc2Z1bFBheW1lbnRzID0gbmV3QmF0Y2gucGF5bWVudHMubGVuZ3RoO1xuXG4gICAgcmV0dXJuIG5ld0JhdGNoO1xuICB9XG5cbiAgLyoqXG4gICAqIEdlbmVyYXRlIHVuaXF1ZSBiYXRjaCBudW1iZXJcbiAgICovXG4gIHByaXZhdGUgZ2VuZXJhdGVCYXRjaE51bWJlcigpOiBzdHJpbmcge1xuICAgIGNvbnN0IGRhdGUgPSBmb3JtYXREYXRlKG5ldyBEYXRlKCksICd5eXl5TU1kZCcpO1xuICAgIGNvbnN0IHJhbmRvbSA9IE1hdGgucmFuZG9tKCkudG9TdHJpbmcoMzYpLnN1YnN0cmluZygyLCA2KS50b1VwcGVyQ2FzZSgpO1xuICAgIHJldHVybiBgQkFUQ0gtJHtkYXRlfS0ke3JhbmRvbX1gO1xuICB9XG5cbiAgLyoqXG4gICAqIEdlbmVyYXRlIHBheW1lbnQgcmVmZXJlbmNlXG4gICAqL1xuICBwcml2YXRlIGdlbmVyYXRlUGF5bWVudFJlZmVyZW5jZSgpOiBzdHJpbmcge1xuICAgIHJldHVybiBgUE1UJHtmb3JtYXREYXRlKG5ldyBEYXRlKCksICd5eXl5TU1kZCcpfSR7TWF0aC5yYW5kb20oKS50b1N0cmluZygzNikuc3Vic3RyaW5nKDIsIDgpLnRvVXBwZXJDYXNlKCl9YDtcbiAgfVxuXG4gIC8qKlxuICAgKiBHZW5lcmF0ZSBlbmQtdG8tZW5kIElEXG4gICAqL1xuICBwcml2YXRlIGdlbmVyYXRlRW5kVG9FbmRJZCgpOiBzdHJpbmcge1xuICAgIHJldHVybiBgRTJFJHtmb3JtYXREYXRlKG5ldyBEYXRlKCksICd5eXl5TU1kZEhIbW1zcycpfSR7TWF0aC5yYW5kb20oKS50b1N0cmluZygzNikuc3Vic3RyaW5nKDIsIDYpLnRvVXBwZXJDYXNlKCl9YDtcbiAgfVxuXG4gIC8qKlxuICAgKiBHZW5lcmF0ZSBmaWxlIGhhc2ggZm9yIGludGVncml0eVxuICAgKi9cbiAgcHJpdmF0ZSBnZW5lcmF0ZUhhc2goY29udGVudDogc3RyaW5nKTogc3RyaW5nIHtcbiAgICByZXR1cm4gY3J5cHRvLmNyZWF0ZUhhc2goJ3NoYTI1NicpLnVwZGF0ZShjb250ZW50KS5kaWdlc3QoJ2hleCcpO1xuICB9XG59XG5cbmV4cG9ydCBkZWZhdWx0IEJhbmtFeHBvcnRTZXJ2aWNlO1xuIl19