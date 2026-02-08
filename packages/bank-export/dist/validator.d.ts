/**
 * Bank Account & Payment Validator
 */
import { Payment, BankAccount, PaymentBatch, ValidationError, ValidationWarning, PaymentFormat } from './types';
export declare class PaymentValidator {
    /**
     * Validate entire payment batch
     */
    static validateBatch(batch: PaymentBatch): {
        isValid: boolean;
        errors: ValidationError[];
        warnings: ValidationWarning[];
    };
    /**
     * Validate single payment
     */
    static validatePayment(payment: Payment, format: PaymentFormat): {
        isValid: boolean;
        errors: ValidationError[];
        warnings: ValidationWarning[];
    };
    /**
     * Validate bank account based on format requirements
     */
    static validateBankAccount(account: BankAccount, format: PaymentFormat, prefix: string): {
        errors: ValidationError[];
        warnings: ValidationWarning[];
    };
    /**
     * Validate format-specific requirements
     */
    private static validateFormatSpecific;
    /**
     * Validate ABA routing number (US)
     */
    private static validateABARoutingNumber;
    /**
     * Validate UK sort code
     */
    private static validateUKSortCode;
    /**
     * Validate Indian IFSC code
     */
    private static validateIFSC;
    /**
     * Sanitize text for bank file formats
     */
    static sanitizeText(text: string, maxLength?: number, allowedChars?: RegExp): string;
}
export default PaymentValidator;
