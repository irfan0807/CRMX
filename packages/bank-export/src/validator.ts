/**
 * Bank Account & Payment Validator
 */

import { validateIBAN, validateBIC, isValidIBAN, isValidBIC } from 'ibantools';
import {
  Payment,
  BankAccount,
  PaymentBatch,
  ValidationError,
  ValidationWarning,
  PaymentFormat,
  COUNTRY_BANK_CONFIGS,
} from './types';

export class PaymentValidator {
  /**
   * Validate entire payment batch
   */
  static validateBatch(batch: PaymentBatch): {
    isValid: boolean;
    errors: ValidationError[];
    warnings: ValidationWarning[];
  } {
    const errors: ValidationError[] = [];
    const warnings: ValidationWarning[] = [];

    // Validate originator account
    const originatorValidation = this.validateBankAccount(
      batch.originator,
      batch.format,
      'originator'
    );
    errors.push(...originatorValidation.errors);
    warnings.push(...originatorValidation.warnings);

    // Validate each payment
    for (const payment of batch.payments) {
      const paymentValidation = this.validatePayment(payment, batch.format);
      errors.push(...paymentValidation.errors.map(e => ({ ...e, paymentId: payment.id })));
      warnings.push(...paymentValidation.warnings.map(w => ({ ...w, paymentId: payment.id })));
    }

    // Validate batch-level rules
    if (batch.payments.length === 0) {
      errors.push({
        field: 'payments',
        message: 'Batch must contain at least one payment',
        code: 'EMPTY_BATCH',
      });
    }

    // Check total amount
    const calculatedTotal = batch.payments.reduce((sum, p) => sum + p.amount, 0);
    if (Math.abs(calculatedTotal - batch.totalAmount) > 0.01) {
      errors.push({
        field: 'totalAmount',
        message: `Total amount mismatch. Expected: ${batch.totalAmount}, Calculated: ${calculatedTotal}`,
        code: 'TOTAL_MISMATCH',
      });
    }

    // Format-specific validations
    const formatValidation = this.validateFormatSpecific(batch);
    errors.push(...formatValidation.errors);
    warnings.push(...formatValidation.warnings);

    return {
      isValid: errors.length === 0,
      errors,
      warnings,
    };
  }

  /**
   * Validate single payment
   */
  static validatePayment(
    payment: Payment,
    format: PaymentFormat
  ): { isValid: boolean; errors: ValidationError[]; warnings: ValidationWarning[] } {
    const errors: ValidationError[] = [];
    const warnings: ValidationWarning[] = [];

    // Basic validations
    if (payment.amount <= 0) {
      errors.push({
        field: 'amount',
        message: 'Payment amount must be positive',
        code: 'INVALID_AMOUNT',
      });
    }

    if (!payment.beneficiary.name || payment.beneficiary.name.trim().length === 0) {
      errors.push({
        field: 'beneficiary.name',
        message: 'Beneficiary name is required',
        code: 'MISSING_BENEFICIARY_NAME',
      });
    }

    // Validate beneficiary account
    const accountValidation = this.validateBankAccount(
      payment.beneficiaryAccount,
      format,
      'beneficiaryAccount'
    );
    errors.push(...accountValidation.errors);
    warnings.push(...accountValidation.warnings);

    // Payment reference validation
    if (payment.paymentReference && payment.paymentReference.length > 35) {
      errors.push({
        field: 'paymentReference',
        message: 'Payment reference cannot exceed 35 characters',
        code: 'REFERENCE_TOO_LONG',
      });
    }

    // End-to-end ID validation
    if (payment.endToEndId && payment.endToEndId.length > 35) {
      errors.push({
        field: 'endToEndId',
        message: 'End-to-end ID cannot exceed 35 characters',
        code: 'E2E_ID_TOO_LONG',
      });
    }

    // Description validation
    if (!payment.description || payment.description.trim().length === 0) {
      warnings.push({
        field: 'description',
        message: 'Payment description is recommended',
      });
    }

    return {
      isValid: errors.length === 0,
      errors,
      warnings,
    };
  }

  /**
   * Validate bank account based on format requirements
   */
  static validateBankAccount(
    account: BankAccount,
    format: PaymentFormat,
    prefix: string
  ): { errors: ValidationError[]; warnings: ValidationWarning[] } {
    const errors: ValidationError[] = [];
    const warnings: ValidationWarning[] = [];

    // Basic validations
    if (!account.accountName || account.accountName.trim().length === 0) {
      errors.push({
        field: `${prefix}.accountName`,
        message: 'Account name is required',
        code: 'MISSING_ACCOUNT_NAME',
      });
    }

    if (!account.bankName || account.bankName.trim().length === 0) {
      errors.push({
        field: `${prefix}.bankName`,
        message: 'Bank name is required',
        code: 'MISSING_BANK_NAME',
      });
    }

    // Format-specific validations
    switch (format) {
      case 'SEPA_CT':
      case 'SEPA_DD':
        // SEPA requires IBAN and BIC
        if (!account.iban) {
          errors.push({
            field: `${prefix}.iban`,
            message: 'IBAN is required for SEPA payments',
            code: 'MISSING_IBAN',
          });
        } else {
          const ibanValidation = validateIBAN(account.iban);
          if (!ibanValidation.valid) {
            errors.push({
              field: `${prefix}.iban`,
              message: `Invalid IBAN: ${ibanValidation.errorCodes.join(', ')}`,
              code: 'INVALID_IBAN',
            });
          }
        }

        if (!account.bic) {
          warnings.push({
            field: `${prefix}.bic`,
            message: 'BIC is recommended for SEPA payments',
          });
        } else {
          const bicValidation = validateBIC(account.bic);
          if (!bicValidation.valid) {
            errors.push({
              field: `${prefix}.bic`,
              message: 'Invalid BIC/SWIFT code',
              code: 'INVALID_BIC',
            });
          }
        }
        break;

      case 'ACH':
        // ACH requires routing number
        if (!account.routingNumber) {
          errors.push({
            field: `${prefix}.routingNumber`,
            message: 'Routing number is required for ACH payments',
            code: 'MISSING_ROUTING_NUMBER',
          });
        } else if (!this.validateABARoutingNumber(account.routingNumber)) {
          errors.push({
            field: `${prefix}.routingNumber`,
            message: 'Invalid ABA routing number',
            code: 'INVALID_ROUTING_NUMBER',
          });
        }

        if (!account.accountNumber) {
          errors.push({
            field: `${prefix}.accountNumber`,
            message: 'Account number is required for ACH payments',
            code: 'MISSING_ACCOUNT_NUMBER',
          });
        }
        break;

      case 'BACS':
        // BACS requires sort code
        if (!account.sortCode) {
          errors.push({
            field: `${prefix}.sortCode`,
            message: 'Sort code is required for BACS payments',
            code: 'MISSING_SORT_CODE',
          });
        } else if (!this.validateUKSortCode(account.sortCode)) {
          errors.push({
            field: `${prefix}.sortCode`,
            message: 'Invalid UK sort code format',
            code: 'INVALID_SORT_CODE',
          });
        }

        if (!account.accountNumber) {
          errors.push({
            field: `${prefix}.accountNumber`,
            message: 'Account number is required for BACS payments',
            code: 'MISSING_ACCOUNT_NUMBER',
          });
        } else if (account.accountNumber.length !== 8) {
          errors.push({
            field: `${prefix}.accountNumber`,
            message: 'UK account number must be 8 digits',
            code: 'INVALID_ACCOUNT_NUMBER',
          });
        }
        break;

      case 'NEFT':
      case 'RTGS':
      case 'IMPS':
        // Indian payments require IFSC
        if (!account.ifscCode) {
          errors.push({
            field: `${prefix}.ifscCode`,
            message: 'IFSC code is required for Indian bank transfers',
            code: 'MISSING_IFSC',
          });
        } else if (!this.validateIFSC(account.ifscCode)) {
          errors.push({
            field: `${prefix}.ifscCode`,
            message: 'Invalid IFSC code format',
            code: 'INVALID_IFSC',
          });
        }
        break;

      case 'WPS':
        // UAE WPS requires IBAN
        if (!account.iban) {
          errors.push({
            field: `${prefix}.iban`,
            message: 'IBAN is required for WPS payments',
            code: 'MISSING_IBAN',
          });
        } else {
          const ibanValidation = validateIBAN(account.iban);
          if (!ibanValidation.valid) {
            errors.push({
              field: `${prefix}.iban`,
              message: `Invalid IBAN: ${ibanValidation.errorCodes.join(', ')}`,
              code: 'INVALID_IBAN',
            });
          }
        }
        break;
    }

    return { errors, warnings };
  }

  /**
   * Validate format-specific requirements
   */
  private static validateFormatSpecific(batch: PaymentBatch): {
    errors: ValidationError[];
    warnings: ValidationWarning[];
  } {
    const errors: ValidationError[] = [];
    const warnings: ValidationWarning[] = [];

    switch (batch.format) {
      case 'SEPA_CT':
        // SEPA Credit Transfer limits
        const maxAmount = 999999999.99;
        if (batch.totalAmount > maxAmount) {
          errors.push({
            field: 'totalAmount',
            message: `SEPA batch total cannot exceed ${maxAmount}`,
            code: 'SEPA_AMOUNT_LIMIT',
          });
        }

        // Check all payments are in EUR for SEPA
        for (const payment of batch.payments) {
          if (payment.currency !== 'EUR') {
            errors.push({
              paymentId: payment.id,
              field: 'currency',
              message: 'SEPA payments must be in EUR',
              code: 'SEPA_CURRENCY_MISMATCH',
            });
          }
        }
        break;

      case 'ACH':
        // ACH batch limits (varies by bank, using common limit)
        if (batch.payments.length > 10000) {
          warnings.push({
            field: 'payments',
            message: 'ACH batch contains more than 10,000 entries, may need to be split',
          });
        }
        break;

      case 'BACS':
        // BACS processing day validation
        const paymentDay = batch.paymentDate.getDay();
        if (paymentDay === 0 || paymentDay === 6) {
          errors.push({
            field: 'paymentDate',
            message: 'BACS payments cannot be processed on weekends',
            code: 'BACS_INVALID_DATE',
          });
        }
        break;
    }

    return { errors, warnings };
  }

  /**
   * Validate ABA routing number (US)
   */
  private static validateABARoutingNumber(routing: string): boolean {
    // Remove any formatting
    const cleanRouting = routing.replace(/[^0-9]/g, '');
    
    if (cleanRouting.length !== 9) return false;

    // ABA checksum validation
    const digits = cleanRouting.split('').map(Number);
    const checksum = 
      3 * (digits[0] + digits[3] + digits[6]) +
      7 * (digits[1] + digits[4] + digits[7]) +
      1 * (digits[2] + digits[5] + digits[8]);
    
    return checksum % 10 === 0;
  }

  /**
   * Validate UK sort code
   */
  private static validateUKSortCode(sortCode: string): boolean {
    const cleanSortCode = sortCode.replace(/[^0-9]/g, '');
    return cleanSortCode.length === 6;
  }

  /**
   * Validate Indian IFSC code
   */
  private static validateIFSC(ifsc: string): boolean {
    // IFSC format: 4 letters (bank code) + 0 + 6 alphanumeric (branch code)
    return /^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc.toUpperCase());
  }

  /**
   * Sanitize text for bank file formats
   */
  static sanitizeText(text: string, maxLength?: number, allowedChars?: RegExp): string {
    // Default allowed chars for most bank formats
    const allowed = allowedChars || /[^a-zA-Z0-9\s\-\/\.\,]/g;
    let sanitized = text.replace(allowed, '');
    
    // Remove multiple spaces
    sanitized = sanitized.replace(/\s+/g, ' ').trim();
    
    // Truncate if needed
    if (maxLength && sanitized.length > maxLength) {
      sanitized = sanitized.substring(0, maxLength);
    }
    
    return sanitized;
  }
}

export default PaymentValidator;
