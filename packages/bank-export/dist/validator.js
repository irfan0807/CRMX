"use strict";
/**
 * Bank Account & Payment Validator
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.PaymentValidator = void 0;
const ibantools_1 = require("ibantools");
class PaymentValidator {
    /**
     * Validate entire payment batch
     */
    static validateBatch(batch) {
        const errors = [];
        const warnings = [];
        // Validate originator account
        const originatorValidation = this.validateBankAccount(batch.originator, batch.format, 'originator');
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
    static validatePayment(payment, format) {
        const errors = [];
        const warnings = [];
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
        const accountValidation = this.validateBankAccount(payment.beneficiaryAccount, format, 'beneficiaryAccount');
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
    static validateBankAccount(account, format, prefix) {
        const errors = [];
        const warnings = [];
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
                }
                else {
                    const ibanValidation = (0, ibantools_1.validateIBAN)(account.iban);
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
                }
                else {
                    const bicValidation = (0, ibantools_1.validateBIC)(account.bic);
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
                }
                else if (!this.validateABARoutingNumber(account.routingNumber)) {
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
                }
                else if (!this.validateUKSortCode(account.sortCode)) {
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
                }
                else if (account.accountNumber.length !== 8) {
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
                }
                else if (!this.validateIFSC(account.ifscCode)) {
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
                }
                else {
                    const ibanValidation = (0, ibantools_1.validateIBAN)(account.iban);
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
    static validateFormatSpecific(batch) {
        const errors = [];
        const warnings = [];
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
    static validateABARoutingNumber(routing) {
        // Remove any formatting
        const cleanRouting = routing.replace(/[^0-9]/g, '');
        if (cleanRouting.length !== 9)
            return false;
        // ABA checksum validation
        const digits = cleanRouting.split('').map(Number);
        const checksum = 3 * (digits[0] + digits[3] + digits[6]) +
            7 * (digits[1] + digits[4] + digits[7]) +
            1 * (digits[2] + digits[5] + digits[8]);
        return checksum % 10 === 0;
    }
    /**
     * Validate UK sort code
     */
    static validateUKSortCode(sortCode) {
        const cleanSortCode = sortCode.replace(/[^0-9]/g, '');
        return cleanSortCode.length === 6;
    }
    /**
     * Validate Indian IFSC code
     */
    static validateIFSC(ifsc) {
        // IFSC format: 4 letters (bank code) + 0 + 6 alphanumeric (branch code)
        return /^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc.toUpperCase());
    }
    /**
     * Sanitize text for bank file formats
     */
    static sanitizeText(text, maxLength, allowedChars) {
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
exports.PaymentValidator = PaymentValidator;
exports.default = PaymentValidator;
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoidmFsaWRhdG9yLmpzIiwic291cmNlUm9vdCI6IiIsInNvdXJjZXMiOlsiLi4vc3JjL3ZhbGlkYXRvci50cyJdLCJuYW1lcyI6W10sIm1hcHBpbmdzIjoiO0FBQUE7O0dBRUc7OztBQUVILHlDQUErRTtBQVcvRSxNQUFhLGdCQUFnQjtJQUMzQjs7T0FFRztJQUNILE1BQU0sQ0FBQyxhQUFhLENBQUMsS0FBbUI7UUFLdEMsTUFBTSxNQUFNLEdBQXNCLEVBQUUsQ0FBQztRQUNyQyxNQUFNLFFBQVEsR0FBd0IsRUFBRSxDQUFDO1FBRXpDLDhCQUE4QjtRQUM5QixNQUFNLG9CQUFvQixHQUFHLElBQUksQ0FBQyxtQkFBbUIsQ0FDbkQsS0FBSyxDQUFDLFVBQVUsRUFDaEIsS0FBSyxDQUFDLE1BQU0sRUFDWixZQUFZLENBQ2IsQ0FBQztRQUNGLE1BQU0sQ0FBQyxJQUFJLENBQUMsR0FBRyxvQkFBb0IsQ0FBQyxNQUFNLENBQUMsQ0FBQztRQUM1QyxRQUFRLENBQUMsSUFBSSxDQUFDLEdBQUcsb0JBQW9CLENBQUMsUUFBUSxDQUFDLENBQUM7UUFFaEQsd0JBQXdCO1FBQ3hCLEtBQUssTUFBTSxPQUFPLElBQUksS0FBSyxDQUFDLFFBQVEsRUFBRSxDQUFDO1lBQ3JDLE1BQU0saUJBQWlCLEdBQUcsSUFBSSxDQUFDLGVBQWUsQ0FBQyxPQUFPLEVBQUUsS0FBSyxDQUFDLE1BQU0sQ0FBQyxDQUFDO1lBQ3RFLE1BQU0sQ0FBQyxJQUFJLENBQUMsR0FBRyxpQkFBaUIsQ0FBQyxNQUFNLENBQUMsR0FBRyxDQUFDLENBQUMsQ0FBQyxFQUFFLENBQUMsQ0FBQyxFQUFFLEdBQUcsQ0FBQyxFQUFFLFNBQVMsRUFBRSxPQUFPLENBQUMsRUFBRSxFQUFFLENBQUMsQ0FBQyxDQUFDLENBQUM7WUFDckYsUUFBUSxDQUFDLElBQUksQ0FBQyxHQUFHLGlCQUFpQixDQUFDLFFBQVEsQ0FBQyxHQUFHLENBQUMsQ0FBQyxDQUFDLEVBQUUsQ0FBQyxDQUFDLEVBQUUsR0FBRyxDQUFDLEVBQUUsU0FBUyxFQUFFLE9BQU8sQ0FBQyxFQUFFLEVBQUUsQ0FBQyxDQUFDLENBQUMsQ0FBQztRQUMzRixDQUFDO1FBRUQsNkJBQTZCO1FBQzdCLElBQUksS0FBSyxDQUFDLFFBQVEsQ0FBQyxNQUFNLEtBQUssQ0FBQyxFQUFFLENBQUM7WUFDaEMsTUFBTSxDQUFDLElBQUksQ0FBQztnQkFDVixLQUFLLEVBQUUsVUFBVTtnQkFDakIsT0FBTyxFQUFFLHlDQUF5QztnQkFDbEQsSUFBSSxFQUFFLGFBQWE7YUFDcEIsQ0FBQyxDQUFDO1FBQ0wsQ0FBQztRQUVELHFCQUFxQjtRQUNyQixNQUFNLGVBQWUsR0FBRyxLQUFLLENBQUMsUUFBUSxDQUFDLE1BQU0sQ0FBQyxDQUFDLEdBQUcsRUFBRSxDQUFDLEVBQUUsRUFBRSxDQUFDLEdBQUcsR0FBRyxDQUFDLENBQUMsTUFBTSxFQUFFLENBQUMsQ0FBQyxDQUFDO1FBQzdFLElBQUksSUFBSSxDQUFDLEdBQUcsQ0FBQyxlQUFlLEdBQUcsS0FBSyxDQUFDLFdBQVcsQ0FBQyxHQUFHLElBQUksRUFBRSxDQUFDO1lBQ3pELE1BQU0sQ0FBQyxJQUFJLENBQUM7Z0JBQ1YsS0FBSyxFQUFFLGFBQWE7Z0JBQ3BCLE9BQU8sRUFBRSxvQ0FBb0MsS0FBSyxDQUFDLFdBQVcsaUJBQWlCLGVBQWUsRUFBRTtnQkFDaEcsSUFBSSxFQUFFLGdCQUFnQjthQUN2QixDQUFDLENBQUM7UUFDTCxDQUFDO1FBRUQsOEJBQThCO1FBQzlCLE1BQU0sZ0JBQWdCLEdBQUcsSUFBSSxDQUFDLHNCQUFzQixDQUFDLEtBQUssQ0FBQyxDQUFDO1FBQzVELE1BQU0sQ0FBQyxJQUFJLENBQUMsR0FBRyxnQkFBZ0IsQ0FBQyxNQUFNLENBQUMsQ0FBQztRQUN4QyxRQUFRLENBQUMsSUFBSSxDQUFDLEdBQUcsZ0JBQWdCLENBQUMsUUFBUSxDQUFDLENBQUM7UUFFNUMsT0FBTztZQUNMLE9BQU8sRUFBRSxNQUFNLENBQUMsTUFBTSxLQUFLLENBQUM7WUFDNUIsTUFBTTtZQUNOLFFBQVE7U0FDVCxDQUFDO0lBQ0osQ0FBQztJQUVEOztPQUVHO0lBQ0gsTUFBTSxDQUFDLGVBQWUsQ0FDcEIsT0FBZ0IsRUFDaEIsTUFBcUI7UUFFckIsTUFBTSxNQUFNLEdBQXNCLEVBQUUsQ0FBQztRQUNyQyxNQUFNLFFBQVEsR0FBd0IsRUFBRSxDQUFDO1FBRXpDLG9CQUFvQjtRQUNwQixJQUFJLE9BQU8sQ0FBQyxNQUFNLElBQUksQ0FBQyxFQUFFLENBQUM7WUFDeEIsTUFBTSxDQUFDLElBQUksQ0FBQztnQkFDVixLQUFLLEVBQUUsUUFBUTtnQkFDZixPQUFPLEVBQUUsaUNBQWlDO2dCQUMxQyxJQUFJLEVBQUUsZ0JBQWdCO2FBQ3ZCLENBQUMsQ0FBQztRQUNMLENBQUM7UUFFRCxJQUFJLENBQUMsT0FBTyxDQUFDLFdBQVcsQ0FBQyxJQUFJLElBQUksT0FBTyxDQUFDLFdBQVcsQ0FBQyxJQUFJLENBQUMsSUFBSSxFQUFFLENBQUMsTUFBTSxLQUFLLENBQUMsRUFBRSxDQUFDO1lBQzlFLE1BQU0sQ0FBQyxJQUFJLENBQUM7Z0JBQ1YsS0FBSyxFQUFFLGtCQUFrQjtnQkFDekIsT0FBTyxFQUFFLDhCQUE4QjtnQkFDdkMsSUFBSSxFQUFFLDBCQUEwQjthQUNqQyxDQUFDLENBQUM7UUFDTCxDQUFDO1FBRUQsK0JBQStCO1FBQy9CLE1BQU0saUJBQWlCLEdBQUcsSUFBSSxDQUFDLG1CQUFtQixDQUNoRCxPQUFPLENBQUMsa0JBQWtCLEVBQzFCLE1BQU0sRUFDTixvQkFBb0IsQ0FDckIsQ0FBQztRQUNGLE1BQU0sQ0FBQyxJQUFJLENBQUMsR0FBRyxpQkFBaUIsQ0FBQyxNQUFNLENBQUMsQ0FBQztRQUN6QyxRQUFRLENBQUMsSUFBSSxDQUFDLEdBQUcsaUJBQWlCLENBQUMsUUFBUSxDQUFDLENBQUM7UUFFN0MsK0JBQStCO1FBQy9CLElBQUksT0FBTyxDQUFDLGdCQUFnQixJQUFJLE9BQU8sQ0FBQyxnQkFBZ0IsQ0FBQyxNQUFNLEdBQUcsRUFBRSxFQUFFLENBQUM7WUFDckUsTUFBTSxDQUFDLElBQUksQ0FBQztnQkFDVixLQUFLLEVBQUUsa0JBQWtCO2dCQUN6QixPQUFPLEVBQUUsK0NBQStDO2dCQUN4RCxJQUFJLEVBQUUsb0JBQW9CO2FBQzNCLENBQUMsQ0FBQztRQUNMLENBQUM7UUFFRCwyQkFBMkI7UUFDM0IsSUFBSSxPQUFPLENBQUMsVUFBVSxJQUFJLE9BQU8sQ0FBQyxVQUFVLENBQUMsTUFBTSxHQUFHLEVBQUUsRUFBRSxDQUFDO1lBQ3pELE1BQU0sQ0FBQyxJQUFJLENBQUM7Z0JBQ1YsS0FBSyxFQUFFLFlBQVk7Z0JBQ25CLE9BQU8sRUFBRSwyQ0FBMkM7Z0JBQ3BELElBQUksRUFBRSxpQkFBaUI7YUFDeEIsQ0FBQyxDQUFDO1FBQ0wsQ0FBQztRQUVELHlCQUF5QjtRQUN6QixJQUFJLENBQUMsT0FBTyxDQUFDLFdBQVcsSUFBSSxPQUFPLENBQUMsV0FBVyxDQUFDLElBQUksRUFBRSxDQUFDLE1BQU0sS0FBSyxDQUFDLEVBQUUsQ0FBQztZQUNwRSxRQUFRLENBQUMsSUFBSSxDQUFDO2dCQUNaLEtBQUssRUFBRSxhQUFhO2dCQUNwQixPQUFPLEVBQUUsb0NBQW9DO2FBQzlDLENBQUMsQ0FBQztRQUNMLENBQUM7UUFFRCxPQUFPO1lBQ0wsT0FBTyxFQUFFLE1BQU0sQ0FBQyxNQUFNLEtBQUssQ0FBQztZQUM1QixNQUFNO1lBQ04sUUFBUTtTQUNULENBQUM7SUFDSixDQUFDO0lBRUQ7O09BRUc7SUFDSCxNQUFNLENBQUMsbUJBQW1CLENBQ3hCLE9BQW9CLEVBQ3BCLE1BQXFCLEVBQ3JCLE1BQWM7UUFFZCxNQUFNLE1BQU0sR0FBc0IsRUFBRSxDQUFDO1FBQ3JDLE1BQU0sUUFBUSxHQUF3QixFQUFFLENBQUM7UUFFekMsb0JBQW9CO1FBQ3BCLElBQUksQ0FBQyxPQUFPLENBQUMsV0FBVyxJQUFJLE9BQU8sQ0FBQyxXQUFXLENBQUMsSUFBSSxFQUFFLENBQUMsTUFBTSxLQUFLLENBQUMsRUFBRSxDQUFDO1lBQ3BFLE1BQU0sQ0FBQyxJQUFJLENBQUM7Z0JBQ1YsS0FBSyxFQUFFLEdBQUcsTUFBTSxjQUFjO2dCQUM5QixPQUFPLEVBQUUsMEJBQTBCO2dCQUNuQyxJQUFJLEVBQUUsc0JBQXNCO2FBQzdCLENBQUMsQ0FBQztRQUNMLENBQUM7UUFFRCxJQUFJLENBQUMsT0FBTyxDQUFDLFFBQVEsSUFBSSxPQUFPLENBQUMsUUFBUSxDQUFDLElBQUksRUFBRSxDQUFDLE1BQU0sS0FBSyxDQUFDLEVBQUUsQ0FBQztZQUM5RCxNQUFNLENBQUMsSUFBSSxDQUFDO2dCQUNWLEtBQUssRUFBRSxHQUFHLE1BQU0sV0FBVztnQkFDM0IsT0FBTyxFQUFFLHVCQUF1QjtnQkFDaEMsSUFBSSxFQUFFLG1CQUFtQjthQUMxQixDQUFDLENBQUM7UUFDTCxDQUFDO1FBRUQsOEJBQThCO1FBQzlCLFFBQVEsTUFBTSxFQUFFLENBQUM7WUFDZixLQUFLLFNBQVMsQ0FBQztZQUNmLEtBQUssU0FBUztnQkFDWiw2QkFBNkI7Z0JBQzdCLElBQUksQ0FBQyxPQUFPLENBQUMsSUFBSSxFQUFFLENBQUM7b0JBQ2xCLE1BQU0sQ0FBQyxJQUFJLENBQUM7d0JBQ1YsS0FBSyxFQUFFLEdBQUcsTUFBTSxPQUFPO3dCQUN2QixPQUFPLEVBQUUsb0NBQW9DO3dCQUM3QyxJQUFJLEVBQUUsY0FBYztxQkFDckIsQ0FBQyxDQUFDO2dCQUNMLENBQUM7cUJBQU0sQ0FBQztvQkFDTixNQUFNLGNBQWMsR0FBRyxJQUFBLHdCQUFZLEVBQUMsT0FBTyxDQUFDLElBQUksQ0FBQyxDQUFDO29CQUNsRCxJQUFJLENBQUMsY0FBYyxDQUFDLEtBQUssRUFBRSxDQUFDO3dCQUMxQixNQUFNLENBQUMsSUFBSSxDQUFDOzRCQUNWLEtBQUssRUFBRSxHQUFHLE1BQU0sT0FBTzs0QkFDdkIsT0FBTyxFQUFFLGlCQUFpQixjQUFjLENBQUMsVUFBVSxDQUFDLElBQUksQ0FBQyxJQUFJLENBQUMsRUFBRTs0QkFDaEUsSUFBSSxFQUFFLGNBQWM7eUJBQ3JCLENBQUMsQ0FBQztvQkFDTCxDQUFDO2dCQUNILENBQUM7Z0JBRUQsSUFBSSxDQUFDLE9BQU8sQ0FBQyxHQUFHLEVBQUUsQ0FBQztvQkFDakIsUUFBUSxDQUFDLElBQUksQ0FBQzt3QkFDWixLQUFLLEVBQUUsR0FBRyxNQUFNLE1BQU07d0JBQ3RCLE9BQU8sRUFBRSxzQ0FBc0M7cUJBQ2hELENBQUMsQ0FBQztnQkFDTCxDQUFDO3FCQUFNLENBQUM7b0JBQ04sTUFBTSxhQUFhLEdBQUcsSUFBQSx1QkFBVyxFQUFDLE9BQU8sQ0FBQyxHQUFHLENBQUMsQ0FBQztvQkFDL0MsSUFBSSxDQUFDLGFBQWEsQ0FBQyxLQUFLLEVBQUUsQ0FBQzt3QkFDekIsTUFBTSxDQUFDLElBQUksQ0FBQzs0QkFDVixLQUFLLEVBQUUsR0FBRyxNQUFNLE1BQU07NEJBQ3RCLE9BQU8sRUFBRSx3QkFBd0I7NEJBQ2pDLElBQUksRUFBRSxhQUFhO3lCQUNwQixDQUFDLENBQUM7b0JBQ0wsQ0FBQztnQkFDSCxDQUFDO2dCQUNELE1BQU07WUFFUixLQUFLLEtBQUs7Z0JBQ1IsOEJBQThCO2dCQUM5QixJQUFJLENBQUMsT0FBTyxDQUFDLGFBQWEsRUFBRSxDQUFDO29CQUMzQixNQUFNLENBQUMsSUFBSSxDQUFDO3dCQUNWLEtBQUssRUFBRSxHQUFHLE1BQU0sZ0JBQWdCO3dCQUNoQyxPQUFPLEVBQUUsNkNBQTZDO3dCQUN0RCxJQUFJLEVBQUUsd0JBQXdCO3FCQUMvQixDQUFDLENBQUM7Z0JBQ0wsQ0FBQztxQkFBTSxJQUFJLENBQUMsSUFBSSxDQUFDLHdCQUF3QixDQUFDLE9BQU8sQ0FBQyxhQUFhLENBQUMsRUFBRSxDQUFDO29CQUNqRSxNQUFNLENBQUMsSUFBSSxDQUFDO3dCQUNWLEtBQUssRUFBRSxHQUFHLE1BQU0sZ0JBQWdCO3dCQUNoQyxPQUFPLEVBQUUsNEJBQTRCO3dCQUNyQyxJQUFJLEVBQUUsd0JBQXdCO3FCQUMvQixDQUFDLENBQUM7Z0JBQ0wsQ0FBQztnQkFFRCxJQUFJLENBQUMsT0FBTyxDQUFDLGFBQWEsRUFBRSxDQUFDO29CQUMzQixNQUFNLENBQUMsSUFBSSxDQUFDO3dCQUNWLEtBQUssRUFBRSxHQUFHLE1BQU0sZ0JBQWdCO3dCQUNoQyxPQUFPLEVBQUUsNkNBQTZDO3dCQUN0RCxJQUFJLEVBQUUsd0JBQXdCO3FCQUMvQixDQUFDLENBQUM7Z0JBQ0wsQ0FBQztnQkFDRCxNQUFNO1lBRVIsS0FBSyxNQUFNO2dCQUNULDBCQUEwQjtnQkFDMUIsSUFBSSxDQUFDLE9BQU8sQ0FBQyxRQUFRLEVBQUUsQ0FBQztvQkFDdEIsTUFBTSxDQUFDLElBQUksQ0FBQzt3QkFDVixLQUFLLEVBQUUsR0FBRyxNQUFNLFdBQVc7d0JBQzNCLE9BQU8sRUFBRSx5Q0FBeUM7d0JBQ2xELElBQUksRUFBRSxtQkFBbUI7cUJBQzFCLENBQUMsQ0FBQztnQkFDTCxDQUFDO3FCQUFNLElBQUksQ0FBQyxJQUFJLENBQUMsa0JBQWtCLENBQUMsT0FBTyxDQUFDLFFBQVEsQ0FBQyxFQUFFLENBQUM7b0JBQ3RELE1BQU0sQ0FBQyxJQUFJLENBQUM7d0JBQ1YsS0FBSyxFQUFFLEdBQUcsTUFBTSxXQUFXO3dCQUMzQixPQUFPLEVBQUUsNkJBQTZCO3dCQUN0QyxJQUFJLEVBQUUsbUJBQW1CO3FCQUMxQixDQUFDLENBQUM7Z0JBQ0wsQ0FBQztnQkFFRCxJQUFJLENBQUMsT0FBTyxDQUFDLGFBQWEsRUFBRSxDQUFDO29CQUMzQixNQUFNLENBQUMsSUFBSSxDQUFDO3dCQUNWLEtBQUssRUFBRSxHQUFHLE1BQU0sZ0JBQWdCO3dCQUNoQyxPQUFPLEVBQUUsOENBQThDO3dCQUN2RCxJQUFJLEVBQUUsd0JBQXdCO3FCQUMvQixDQUFDLENBQUM7Z0JBQ0wsQ0FBQztxQkFBTSxJQUFJLE9BQU8sQ0FBQyxhQUFhLENBQUMsTUFBTSxLQUFLLENBQUMsRUFBRSxDQUFDO29CQUM5QyxNQUFNLENBQUMsSUFBSSxDQUFDO3dCQUNWLEtBQUssRUFBRSxHQUFHLE1BQU0sZ0JBQWdCO3dCQUNoQyxPQUFPLEVBQUUsb0NBQW9DO3dCQUM3QyxJQUFJLEVBQUUsd0JBQXdCO3FCQUMvQixDQUFDLENBQUM7Z0JBQ0wsQ0FBQztnQkFDRCxNQUFNO1lBRVIsS0FBSyxNQUFNLENBQUM7WUFDWixLQUFLLE1BQU0sQ0FBQztZQUNaLEtBQUssTUFBTTtnQkFDVCwrQkFBK0I7Z0JBQy9CLElBQUksQ0FBQyxPQUFPLENBQUMsUUFBUSxFQUFFLENBQUM7b0JBQ3RCLE1BQU0sQ0FBQyxJQUFJLENBQUM7d0JBQ1YsS0FBSyxFQUFFLEdBQUcsTUFBTSxXQUFXO3dCQUMzQixPQUFPLEVBQUUsaURBQWlEO3dCQUMxRCxJQUFJLEVBQUUsY0FBYztxQkFDckIsQ0FBQyxDQUFDO2dCQUNMLENBQUM7cUJBQU0sSUFBSSxDQUFDLElBQUksQ0FBQyxZQUFZLENBQUMsT0FBTyxDQUFDLFFBQVEsQ0FBQyxFQUFFLENBQUM7b0JBQ2hELE1BQU0sQ0FBQyxJQUFJLENBQUM7d0JBQ1YsS0FBSyxFQUFFLEdBQUcsTUFBTSxXQUFXO3dCQUMzQixPQUFPLEVBQUUsMEJBQTBCO3dCQUNuQyxJQUFJLEVBQUUsY0FBYztxQkFDckIsQ0FBQyxDQUFDO2dCQUNMLENBQUM7Z0JBQ0QsTUFBTTtZQUVSLEtBQUssS0FBSztnQkFDUix3QkFBd0I7Z0JBQ3hCLElBQUksQ0FBQyxPQUFPLENBQUMsSUFBSSxFQUFFLENBQUM7b0JBQ2xCLE1BQU0sQ0FBQyxJQUFJLENBQUM7d0JBQ1YsS0FBSyxFQUFFLEdBQUcsTUFBTSxPQUFPO3dCQUN2QixPQUFPLEVBQUUsbUNBQW1DO3dCQUM1QyxJQUFJLEVBQUUsY0FBYztxQkFDckIsQ0FBQyxDQUFDO2dCQUNMLENBQUM7cUJBQU0sQ0FBQztvQkFDTixNQUFNLGNBQWMsR0FBRyxJQUFBLHdCQUFZLEVBQUMsT0FBTyxDQUFDLElBQUksQ0FBQyxDQUFDO29CQUNsRCxJQUFJLENBQUMsY0FBYyxDQUFDLEtBQUssRUFBRSxDQUFDO3dCQUMxQixNQUFNLENBQUMsSUFBSSxDQUFDOzRCQUNWLEtBQUssRUFBRSxHQUFHLE1BQU0sT0FBTzs0QkFDdkIsT0FBTyxFQUFFLGlCQUFpQixjQUFjLENBQUMsVUFBVSxDQUFDLElBQUksQ0FBQyxJQUFJLENBQUMsRUFBRTs0QkFDaEUsSUFBSSxFQUFFLGNBQWM7eUJBQ3JCLENBQUMsQ0FBQztvQkFDTCxDQUFDO2dCQUNILENBQUM7Z0JBQ0QsTUFBTTtRQUNWLENBQUM7UUFFRCxPQUFPLEVBQUUsTUFBTSxFQUFFLFFBQVEsRUFBRSxDQUFDO0lBQzlCLENBQUM7SUFFRDs7T0FFRztJQUNLLE1BQU0sQ0FBQyxzQkFBc0IsQ0FBQyxLQUFtQjtRQUl2RCxNQUFNLE1BQU0sR0FBc0IsRUFBRSxDQUFDO1FBQ3JDLE1BQU0sUUFBUSxHQUF3QixFQUFFLENBQUM7UUFFekMsUUFBUSxLQUFLLENBQUMsTUFBTSxFQUFFLENBQUM7WUFDckIsS0FBSyxTQUFTO2dCQUNaLDhCQUE4QjtnQkFDOUIsTUFBTSxTQUFTLEdBQUcsWUFBWSxDQUFDO2dCQUMvQixJQUFJLEtBQUssQ0FBQyxXQUFXLEdBQUcsU0FBUyxFQUFFLENBQUM7b0JBQ2xDLE1BQU0sQ0FBQyxJQUFJLENBQUM7d0JBQ1YsS0FBSyxFQUFFLGFBQWE7d0JBQ3BCLE9BQU8sRUFBRSxrQ0FBa0MsU0FBUyxFQUFFO3dCQUN0RCxJQUFJLEVBQUUsbUJBQW1CO3FCQUMxQixDQUFDLENBQUM7Z0JBQ0wsQ0FBQztnQkFFRCx5Q0FBeUM7Z0JBQ3pDLEtBQUssTUFBTSxPQUFPLElBQUksS0FBSyxDQUFDLFFBQVEsRUFBRSxDQUFDO29CQUNyQyxJQUFJLE9BQU8sQ0FBQyxRQUFRLEtBQUssS0FBSyxFQUFFLENBQUM7d0JBQy9CLE1BQU0sQ0FBQyxJQUFJLENBQUM7NEJBQ1YsU0FBUyxFQUFFLE9BQU8sQ0FBQyxFQUFFOzRCQUNyQixLQUFLLEVBQUUsVUFBVTs0QkFDakIsT0FBTyxFQUFFLDhCQUE4Qjs0QkFDdkMsSUFBSSxFQUFFLHdCQUF3Qjt5QkFDL0IsQ0FBQyxDQUFDO29CQUNMLENBQUM7Z0JBQ0gsQ0FBQztnQkFDRCxNQUFNO1lBRVIsS0FBSyxLQUFLO2dCQUNSLHdEQUF3RDtnQkFDeEQsSUFBSSxLQUFLLENBQUMsUUFBUSxDQUFDLE1BQU0sR0FBRyxLQUFLLEVBQUUsQ0FBQztvQkFDbEMsUUFBUSxDQUFDLElBQUksQ0FBQzt3QkFDWixLQUFLLEVBQUUsVUFBVTt3QkFDakIsT0FBTyxFQUFFLG1FQUFtRTtxQkFDN0UsQ0FBQyxDQUFDO2dCQUNMLENBQUM7Z0JBQ0QsTUFBTTtZQUVSLEtBQUssTUFBTTtnQkFDVCxpQ0FBaUM7Z0JBQ2pDLE1BQU0sVUFBVSxHQUFHLEtBQUssQ0FBQyxXQUFXLENBQUMsTUFBTSxFQUFFLENBQUM7Z0JBQzlDLElBQUksVUFBVSxLQUFLLENBQUMsSUFBSSxVQUFVLEtBQUssQ0FBQyxFQUFFLENBQUM7b0JBQ3pDLE1BQU0sQ0FBQyxJQUFJLENBQUM7d0JBQ1YsS0FBSyxFQUFFLGFBQWE7d0JBQ3BCLE9BQU8sRUFBRSwrQ0FBK0M7d0JBQ3hELElBQUksRUFBRSxtQkFBbUI7cUJBQzFCLENBQUMsQ0FBQztnQkFDTCxDQUFDO2dCQUNELE1BQU07UUFDVixDQUFDO1FBRUQsT0FBTyxFQUFFLE1BQU0sRUFBRSxRQUFRLEVBQUUsQ0FBQztJQUM5QixDQUFDO0lBRUQ7O09BRUc7SUFDSyxNQUFNLENBQUMsd0JBQXdCLENBQUMsT0FBZTtRQUNyRCx3QkFBd0I7UUFDeEIsTUFBTSxZQUFZLEdBQUcsT0FBTyxDQUFDLE9BQU8sQ0FBQyxTQUFTLEVBQUUsRUFBRSxDQUFDLENBQUM7UUFFcEQsSUFBSSxZQUFZLENBQUMsTUFBTSxLQUFLLENBQUM7WUFBRSxPQUFPLEtBQUssQ0FBQztRQUU1QywwQkFBMEI7UUFDMUIsTUFBTSxNQUFNLEdBQUcsWUFBWSxDQUFDLEtBQUssQ0FBQyxFQUFFLENBQUMsQ0FBQyxHQUFHLENBQUMsTUFBTSxDQUFDLENBQUM7UUFDbEQsTUFBTSxRQUFRLEdBQ1osQ0FBQyxHQUFHLENBQUMsTUFBTSxDQUFDLENBQUMsQ0FBQyxHQUFHLE1BQU0sQ0FBQyxDQUFDLENBQUMsR0FBRyxNQUFNLENBQUMsQ0FBQyxDQUFDLENBQUM7WUFDdkMsQ0FBQyxHQUFHLENBQUMsTUFBTSxDQUFDLENBQUMsQ0FBQyxHQUFHLE1BQU0sQ0FBQyxDQUFDLENBQUMsR0FBRyxNQUFNLENBQUMsQ0FBQyxDQUFDLENBQUM7WUFDdkMsQ0FBQyxHQUFHLENBQUMsTUFBTSxDQUFDLENBQUMsQ0FBQyxHQUFHLE1BQU0sQ0FBQyxDQUFDLENBQUMsR0FBRyxNQUFNLENBQUMsQ0FBQyxDQUFDLENBQUMsQ0FBQztRQUUxQyxPQUFPLFFBQVEsR0FBRyxFQUFFLEtBQUssQ0FBQyxDQUFDO0lBQzdCLENBQUM7SUFFRDs7T0FFRztJQUNLLE1BQU0sQ0FBQyxrQkFBa0IsQ0FBQyxRQUFnQjtRQUNoRCxNQUFNLGFBQWEsR0FBRyxRQUFRLENBQUMsT0FBTyxDQUFDLFNBQVMsRUFBRSxFQUFFLENBQUMsQ0FBQztRQUN0RCxPQUFPLGFBQWEsQ0FBQyxNQUFNLEtBQUssQ0FBQyxDQUFDO0lBQ3BDLENBQUM7SUFFRDs7T0FFRztJQUNLLE1BQU0sQ0FBQyxZQUFZLENBQUMsSUFBWTtRQUN0Qyx3RUFBd0U7UUFDeEUsT0FBTyx3QkFBd0IsQ0FBQyxJQUFJLENBQUMsSUFBSSxDQUFDLFdBQVcsRUFBRSxDQUFDLENBQUM7SUFDM0QsQ0FBQztJQUVEOztPQUVHO0lBQ0gsTUFBTSxDQUFDLFlBQVksQ0FBQyxJQUFZLEVBQUUsU0FBa0IsRUFBRSxZQUFxQjtRQUN6RSw4Q0FBOEM7UUFDOUMsTUFBTSxPQUFPLEdBQUcsWUFBWSxJQUFJLHlCQUF5QixDQUFDO1FBQzFELElBQUksU0FBUyxHQUFHLElBQUksQ0FBQyxPQUFPLENBQUMsT0FBTyxFQUFFLEVBQUUsQ0FBQyxDQUFDO1FBRTFDLHlCQUF5QjtRQUN6QixTQUFTLEdBQUcsU0FBUyxDQUFDLE9BQU8sQ0FBQyxNQUFNLEVBQUUsR0FBRyxDQUFDLENBQUMsSUFBSSxFQUFFLENBQUM7UUFFbEQscUJBQXFCO1FBQ3JCLElBQUksU0FBUyxJQUFJLFNBQVMsQ0FBQyxNQUFNLEdBQUcsU0FBUyxFQUFFLENBQUM7WUFDOUMsU0FBUyxHQUFHLFNBQVMsQ0FBQyxTQUFTLENBQUMsQ0FBQyxFQUFFLFNBQVMsQ0FBQyxDQUFDO1FBQ2hELENBQUM7UUFFRCxPQUFPLFNBQVMsQ0FBQztJQUNuQixDQUFDO0NBQ0Y7QUF4WkQsNENBd1pDO0FBRUQsa0JBQWUsZ0JBQWdCLENBQUMiLCJzb3VyY2VzQ29udGVudCI6WyIvKipcbiAqIEJhbmsgQWNjb3VudCAmIFBheW1lbnQgVmFsaWRhdG9yXG4gKi9cblxuaW1wb3J0IHsgdmFsaWRhdGVJQkFOLCB2YWxpZGF0ZUJJQywgaXNWYWxpZElCQU4sIGlzVmFsaWRCSUMgfSBmcm9tICdpYmFudG9vbHMnO1xuaW1wb3J0IHtcbiAgUGF5bWVudCxcbiAgQmFua0FjY291bnQsXG4gIFBheW1lbnRCYXRjaCxcbiAgVmFsaWRhdGlvbkVycm9yLFxuICBWYWxpZGF0aW9uV2FybmluZyxcbiAgUGF5bWVudEZvcm1hdCxcbiAgQ09VTlRSWV9CQU5LX0NPTkZJR1MsXG59IGZyb20gJy4vdHlwZXMnO1xuXG5leHBvcnQgY2xhc3MgUGF5bWVudFZhbGlkYXRvciB7XG4gIC8qKlxuICAgKiBWYWxpZGF0ZSBlbnRpcmUgcGF5bWVudCBiYXRjaFxuICAgKi9cbiAgc3RhdGljIHZhbGlkYXRlQmF0Y2goYmF0Y2g6IFBheW1lbnRCYXRjaCk6IHtcbiAgICBpc1ZhbGlkOiBib29sZWFuO1xuICAgIGVycm9yczogVmFsaWRhdGlvbkVycm9yW107XG4gICAgd2FybmluZ3M6IFZhbGlkYXRpb25XYXJuaW5nW107XG4gIH0ge1xuICAgIGNvbnN0IGVycm9yczogVmFsaWRhdGlvbkVycm9yW10gPSBbXTtcbiAgICBjb25zdCB3YXJuaW5nczogVmFsaWRhdGlvbldhcm5pbmdbXSA9IFtdO1xuXG4gICAgLy8gVmFsaWRhdGUgb3JpZ2luYXRvciBhY2NvdW50XG4gICAgY29uc3Qgb3JpZ2luYXRvclZhbGlkYXRpb24gPSB0aGlzLnZhbGlkYXRlQmFua0FjY291bnQoXG4gICAgICBiYXRjaC5vcmlnaW5hdG9yLFxuICAgICAgYmF0Y2guZm9ybWF0LFxuICAgICAgJ29yaWdpbmF0b3InXG4gICAgKTtcbiAgICBlcnJvcnMucHVzaCguLi5vcmlnaW5hdG9yVmFsaWRhdGlvbi5lcnJvcnMpO1xuICAgIHdhcm5pbmdzLnB1c2goLi4ub3JpZ2luYXRvclZhbGlkYXRpb24ud2FybmluZ3MpO1xuXG4gICAgLy8gVmFsaWRhdGUgZWFjaCBwYXltZW50XG4gICAgZm9yIChjb25zdCBwYXltZW50IG9mIGJhdGNoLnBheW1lbnRzKSB7XG4gICAgICBjb25zdCBwYXltZW50VmFsaWRhdGlvbiA9IHRoaXMudmFsaWRhdGVQYXltZW50KHBheW1lbnQsIGJhdGNoLmZvcm1hdCk7XG4gICAgICBlcnJvcnMucHVzaCguLi5wYXltZW50VmFsaWRhdGlvbi5lcnJvcnMubWFwKGUgPT4gKHsgLi4uZSwgcGF5bWVudElkOiBwYXltZW50LmlkIH0pKSk7XG4gICAgICB3YXJuaW5ncy5wdXNoKC4uLnBheW1lbnRWYWxpZGF0aW9uLndhcm5pbmdzLm1hcCh3ID0+ICh7IC4uLncsIHBheW1lbnRJZDogcGF5bWVudC5pZCB9KSkpO1xuICAgIH1cblxuICAgIC8vIFZhbGlkYXRlIGJhdGNoLWxldmVsIHJ1bGVzXG4gICAgaWYgKGJhdGNoLnBheW1lbnRzLmxlbmd0aCA9PT0gMCkge1xuICAgICAgZXJyb3JzLnB1c2goe1xuICAgICAgICBmaWVsZDogJ3BheW1lbnRzJyxcbiAgICAgICAgbWVzc2FnZTogJ0JhdGNoIG11c3QgY29udGFpbiBhdCBsZWFzdCBvbmUgcGF5bWVudCcsXG4gICAgICAgIGNvZGU6ICdFTVBUWV9CQVRDSCcsXG4gICAgICB9KTtcbiAgICB9XG5cbiAgICAvLyBDaGVjayB0b3RhbCBhbW91bnRcbiAgICBjb25zdCBjYWxjdWxhdGVkVG90YWwgPSBiYXRjaC5wYXltZW50cy5yZWR1Y2UoKHN1bSwgcCkgPT4gc3VtICsgcC5hbW91bnQsIDApO1xuICAgIGlmIChNYXRoLmFicyhjYWxjdWxhdGVkVG90YWwgLSBiYXRjaC50b3RhbEFtb3VudCkgPiAwLjAxKSB7XG4gICAgICBlcnJvcnMucHVzaCh7XG4gICAgICAgIGZpZWxkOiAndG90YWxBbW91bnQnLFxuICAgICAgICBtZXNzYWdlOiBgVG90YWwgYW1vdW50IG1pc21hdGNoLiBFeHBlY3RlZDogJHtiYXRjaC50b3RhbEFtb3VudH0sIENhbGN1bGF0ZWQ6ICR7Y2FsY3VsYXRlZFRvdGFsfWAsXG4gICAgICAgIGNvZGU6ICdUT1RBTF9NSVNNQVRDSCcsXG4gICAgICB9KTtcbiAgICB9XG5cbiAgICAvLyBGb3JtYXQtc3BlY2lmaWMgdmFsaWRhdGlvbnNcbiAgICBjb25zdCBmb3JtYXRWYWxpZGF0aW9uID0gdGhpcy52YWxpZGF0ZUZvcm1hdFNwZWNpZmljKGJhdGNoKTtcbiAgICBlcnJvcnMucHVzaCguLi5mb3JtYXRWYWxpZGF0aW9uLmVycm9ycyk7XG4gICAgd2FybmluZ3MucHVzaCguLi5mb3JtYXRWYWxpZGF0aW9uLndhcm5pbmdzKTtcblxuICAgIHJldHVybiB7XG4gICAgICBpc1ZhbGlkOiBlcnJvcnMubGVuZ3RoID09PSAwLFxuICAgICAgZXJyb3JzLFxuICAgICAgd2FybmluZ3MsXG4gICAgfTtcbiAgfVxuXG4gIC8qKlxuICAgKiBWYWxpZGF0ZSBzaW5nbGUgcGF5bWVudFxuICAgKi9cbiAgc3RhdGljIHZhbGlkYXRlUGF5bWVudChcbiAgICBwYXltZW50OiBQYXltZW50LFxuICAgIGZvcm1hdDogUGF5bWVudEZvcm1hdFxuICApOiB7IGlzVmFsaWQ6IGJvb2xlYW47IGVycm9yczogVmFsaWRhdGlvbkVycm9yW107IHdhcm5pbmdzOiBWYWxpZGF0aW9uV2FybmluZ1tdIH0ge1xuICAgIGNvbnN0IGVycm9yczogVmFsaWRhdGlvbkVycm9yW10gPSBbXTtcbiAgICBjb25zdCB3YXJuaW5nczogVmFsaWRhdGlvbldhcm5pbmdbXSA9IFtdO1xuXG4gICAgLy8gQmFzaWMgdmFsaWRhdGlvbnNcbiAgICBpZiAocGF5bWVudC5hbW91bnQgPD0gMCkge1xuICAgICAgZXJyb3JzLnB1c2goe1xuICAgICAgICBmaWVsZDogJ2Ftb3VudCcsXG4gICAgICAgIG1lc3NhZ2U6ICdQYXltZW50IGFtb3VudCBtdXN0IGJlIHBvc2l0aXZlJyxcbiAgICAgICAgY29kZTogJ0lOVkFMSURfQU1PVU5UJyxcbiAgICAgIH0pO1xuICAgIH1cblxuICAgIGlmICghcGF5bWVudC5iZW5lZmljaWFyeS5uYW1lIHx8IHBheW1lbnQuYmVuZWZpY2lhcnkubmFtZS50cmltKCkubGVuZ3RoID09PSAwKSB7XG4gICAgICBlcnJvcnMucHVzaCh7XG4gICAgICAgIGZpZWxkOiAnYmVuZWZpY2lhcnkubmFtZScsXG4gICAgICAgIG1lc3NhZ2U6ICdCZW5lZmljaWFyeSBuYW1lIGlzIHJlcXVpcmVkJyxcbiAgICAgICAgY29kZTogJ01JU1NJTkdfQkVORUZJQ0lBUllfTkFNRScsXG4gICAgICB9KTtcbiAgICB9XG5cbiAgICAvLyBWYWxpZGF0ZSBiZW5lZmljaWFyeSBhY2NvdW50XG4gICAgY29uc3QgYWNjb3VudFZhbGlkYXRpb24gPSB0aGlzLnZhbGlkYXRlQmFua0FjY291bnQoXG4gICAgICBwYXltZW50LmJlbmVmaWNpYXJ5QWNjb3VudCxcbiAgICAgIGZvcm1hdCxcbiAgICAgICdiZW5lZmljaWFyeUFjY291bnQnXG4gICAgKTtcbiAgICBlcnJvcnMucHVzaCguLi5hY2NvdW50VmFsaWRhdGlvbi5lcnJvcnMpO1xuICAgIHdhcm5pbmdzLnB1c2goLi4uYWNjb3VudFZhbGlkYXRpb24ud2FybmluZ3MpO1xuXG4gICAgLy8gUGF5bWVudCByZWZlcmVuY2UgdmFsaWRhdGlvblxuICAgIGlmIChwYXltZW50LnBheW1lbnRSZWZlcmVuY2UgJiYgcGF5bWVudC5wYXltZW50UmVmZXJlbmNlLmxlbmd0aCA+IDM1KSB7XG4gICAgICBlcnJvcnMucHVzaCh7XG4gICAgICAgIGZpZWxkOiAncGF5bWVudFJlZmVyZW5jZScsXG4gICAgICAgIG1lc3NhZ2U6ICdQYXltZW50IHJlZmVyZW5jZSBjYW5ub3QgZXhjZWVkIDM1IGNoYXJhY3RlcnMnLFxuICAgICAgICBjb2RlOiAnUkVGRVJFTkNFX1RPT19MT05HJyxcbiAgICAgIH0pO1xuICAgIH1cblxuICAgIC8vIEVuZC10by1lbmQgSUQgdmFsaWRhdGlvblxuICAgIGlmIChwYXltZW50LmVuZFRvRW5kSWQgJiYgcGF5bWVudC5lbmRUb0VuZElkLmxlbmd0aCA+IDM1KSB7XG4gICAgICBlcnJvcnMucHVzaCh7XG4gICAgICAgIGZpZWxkOiAnZW5kVG9FbmRJZCcsXG4gICAgICAgIG1lc3NhZ2U6ICdFbmQtdG8tZW5kIElEIGNhbm5vdCBleGNlZWQgMzUgY2hhcmFjdGVycycsXG4gICAgICAgIGNvZGU6ICdFMkVfSURfVE9PX0xPTkcnLFxuICAgICAgfSk7XG4gICAgfVxuXG4gICAgLy8gRGVzY3JpcHRpb24gdmFsaWRhdGlvblxuICAgIGlmICghcGF5bWVudC5kZXNjcmlwdGlvbiB8fCBwYXltZW50LmRlc2NyaXB0aW9uLnRyaW0oKS5sZW5ndGggPT09IDApIHtcbiAgICAgIHdhcm5pbmdzLnB1c2goe1xuICAgICAgICBmaWVsZDogJ2Rlc2NyaXB0aW9uJyxcbiAgICAgICAgbWVzc2FnZTogJ1BheW1lbnQgZGVzY3JpcHRpb24gaXMgcmVjb21tZW5kZWQnLFxuICAgICAgfSk7XG4gICAgfVxuXG4gICAgcmV0dXJuIHtcbiAgICAgIGlzVmFsaWQ6IGVycm9ycy5sZW5ndGggPT09IDAsXG4gICAgICBlcnJvcnMsXG4gICAgICB3YXJuaW5ncyxcbiAgICB9O1xuICB9XG5cbiAgLyoqXG4gICAqIFZhbGlkYXRlIGJhbmsgYWNjb3VudCBiYXNlZCBvbiBmb3JtYXQgcmVxdWlyZW1lbnRzXG4gICAqL1xuICBzdGF0aWMgdmFsaWRhdGVCYW5rQWNjb3VudChcbiAgICBhY2NvdW50OiBCYW5rQWNjb3VudCxcbiAgICBmb3JtYXQ6IFBheW1lbnRGb3JtYXQsXG4gICAgcHJlZml4OiBzdHJpbmdcbiAgKTogeyBlcnJvcnM6IFZhbGlkYXRpb25FcnJvcltdOyB3YXJuaW5nczogVmFsaWRhdGlvbldhcm5pbmdbXSB9IHtcbiAgICBjb25zdCBlcnJvcnM6IFZhbGlkYXRpb25FcnJvcltdID0gW107XG4gICAgY29uc3Qgd2FybmluZ3M6IFZhbGlkYXRpb25XYXJuaW5nW10gPSBbXTtcblxuICAgIC8vIEJhc2ljIHZhbGlkYXRpb25zXG4gICAgaWYgKCFhY2NvdW50LmFjY291bnROYW1lIHx8IGFjY291bnQuYWNjb3VudE5hbWUudHJpbSgpLmxlbmd0aCA9PT0gMCkge1xuICAgICAgZXJyb3JzLnB1c2goe1xuICAgICAgICBmaWVsZDogYCR7cHJlZml4fS5hY2NvdW50TmFtZWAsXG4gICAgICAgIG1lc3NhZ2U6ICdBY2NvdW50IG5hbWUgaXMgcmVxdWlyZWQnLFxuICAgICAgICBjb2RlOiAnTUlTU0lOR19BQ0NPVU5UX05BTUUnLFxuICAgICAgfSk7XG4gICAgfVxuXG4gICAgaWYgKCFhY2NvdW50LmJhbmtOYW1lIHx8IGFjY291bnQuYmFua05hbWUudHJpbSgpLmxlbmd0aCA9PT0gMCkge1xuICAgICAgZXJyb3JzLnB1c2goe1xuICAgICAgICBmaWVsZDogYCR7cHJlZml4fS5iYW5rTmFtZWAsXG4gICAgICAgIG1lc3NhZ2U6ICdCYW5rIG5hbWUgaXMgcmVxdWlyZWQnLFxuICAgICAgICBjb2RlOiAnTUlTU0lOR19CQU5LX05BTUUnLFxuICAgICAgfSk7XG4gICAgfVxuXG4gICAgLy8gRm9ybWF0LXNwZWNpZmljIHZhbGlkYXRpb25zXG4gICAgc3dpdGNoIChmb3JtYXQpIHtcbiAgICAgIGNhc2UgJ1NFUEFfQ1QnOlxuICAgICAgY2FzZSAnU0VQQV9ERCc6XG4gICAgICAgIC8vIFNFUEEgcmVxdWlyZXMgSUJBTiBhbmQgQklDXG4gICAgICAgIGlmICghYWNjb3VudC5pYmFuKSB7XG4gICAgICAgICAgZXJyb3JzLnB1c2goe1xuICAgICAgICAgICAgZmllbGQ6IGAke3ByZWZpeH0uaWJhbmAsXG4gICAgICAgICAgICBtZXNzYWdlOiAnSUJBTiBpcyByZXF1aXJlZCBmb3IgU0VQQSBwYXltZW50cycsXG4gICAgICAgICAgICBjb2RlOiAnTUlTU0lOR19JQkFOJyxcbiAgICAgICAgICB9KTtcbiAgICAgICAgfSBlbHNlIHtcbiAgICAgICAgICBjb25zdCBpYmFuVmFsaWRhdGlvbiA9IHZhbGlkYXRlSUJBTihhY2NvdW50LmliYW4pO1xuICAgICAgICAgIGlmICghaWJhblZhbGlkYXRpb24udmFsaWQpIHtcbiAgICAgICAgICAgIGVycm9ycy5wdXNoKHtcbiAgICAgICAgICAgICAgZmllbGQ6IGAke3ByZWZpeH0uaWJhbmAsXG4gICAgICAgICAgICAgIG1lc3NhZ2U6IGBJbnZhbGlkIElCQU46ICR7aWJhblZhbGlkYXRpb24uZXJyb3JDb2Rlcy5qb2luKCcsICcpfWAsXG4gICAgICAgICAgICAgIGNvZGU6ICdJTlZBTElEX0lCQU4nLFxuICAgICAgICAgICAgfSk7XG4gICAgICAgICAgfVxuICAgICAgICB9XG5cbiAgICAgICAgaWYgKCFhY2NvdW50LmJpYykge1xuICAgICAgICAgIHdhcm5pbmdzLnB1c2goe1xuICAgICAgICAgICAgZmllbGQ6IGAke3ByZWZpeH0uYmljYCxcbiAgICAgICAgICAgIG1lc3NhZ2U6ICdCSUMgaXMgcmVjb21tZW5kZWQgZm9yIFNFUEEgcGF5bWVudHMnLFxuICAgICAgICAgIH0pO1xuICAgICAgICB9IGVsc2Uge1xuICAgICAgICAgIGNvbnN0IGJpY1ZhbGlkYXRpb24gPSB2YWxpZGF0ZUJJQyhhY2NvdW50LmJpYyk7XG4gICAgICAgICAgaWYgKCFiaWNWYWxpZGF0aW9uLnZhbGlkKSB7XG4gICAgICAgICAgICBlcnJvcnMucHVzaCh7XG4gICAgICAgICAgICAgIGZpZWxkOiBgJHtwcmVmaXh9LmJpY2AsXG4gICAgICAgICAgICAgIG1lc3NhZ2U6ICdJbnZhbGlkIEJJQy9TV0lGVCBjb2RlJyxcbiAgICAgICAgICAgICAgY29kZTogJ0lOVkFMSURfQklDJyxcbiAgICAgICAgICAgIH0pO1xuICAgICAgICAgIH1cbiAgICAgICAgfVxuICAgICAgICBicmVhaztcblxuICAgICAgY2FzZSAnQUNIJzpcbiAgICAgICAgLy8gQUNIIHJlcXVpcmVzIHJvdXRpbmcgbnVtYmVyXG4gICAgICAgIGlmICghYWNjb3VudC5yb3V0aW5nTnVtYmVyKSB7XG4gICAgICAgICAgZXJyb3JzLnB1c2goe1xuICAgICAgICAgICAgZmllbGQ6IGAke3ByZWZpeH0ucm91dGluZ051bWJlcmAsXG4gICAgICAgICAgICBtZXNzYWdlOiAnUm91dGluZyBudW1iZXIgaXMgcmVxdWlyZWQgZm9yIEFDSCBwYXltZW50cycsXG4gICAgICAgICAgICBjb2RlOiAnTUlTU0lOR19ST1VUSU5HX05VTUJFUicsXG4gICAgICAgICAgfSk7XG4gICAgICAgIH0gZWxzZSBpZiAoIXRoaXMudmFsaWRhdGVBQkFSb3V0aW5nTnVtYmVyKGFjY291bnQucm91dGluZ051bWJlcikpIHtcbiAgICAgICAgICBlcnJvcnMucHVzaCh7XG4gICAgICAgICAgICBmaWVsZDogYCR7cHJlZml4fS5yb3V0aW5nTnVtYmVyYCxcbiAgICAgICAgICAgIG1lc3NhZ2U6ICdJbnZhbGlkIEFCQSByb3V0aW5nIG51bWJlcicsXG4gICAgICAgICAgICBjb2RlOiAnSU5WQUxJRF9ST1VUSU5HX05VTUJFUicsXG4gICAgICAgICAgfSk7XG4gICAgICAgIH1cblxuICAgICAgICBpZiAoIWFjY291bnQuYWNjb3VudE51bWJlcikge1xuICAgICAgICAgIGVycm9ycy5wdXNoKHtcbiAgICAgICAgICAgIGZpZWxkOiBgJHtwcmVmaXh9LmFjY291bnROdW1iZXJgLFxuICAgICAgICAgICAgbWVzc2FnZTogJ0FjY291bnQgbnVtYmVyIGlzIHJlcXVpcmVkIGZvciBBQ0ggcGF5bWVudHMnLFxuICAgICAgICAgICAgY29kZTogJ01JU1NJTkdfQUNDT1VOVF9OVU1CRVInLFxuICAgICAgICAgIH0pO1xuICAgICAgICB9XG4gICAgICAgIGJyZWFrO1xuXG4gICAgICBjYXNlICdCQUNTJzpcbiAgICAgICAgLy8gQkFDUyByZXF1aXJlcyBzb3J0IGNvZGVcbiAgICAgICAgaWYgKCFhY2NvdW50LnNvcnRDb2RlKSB7XG4gICAgICAgICAgZXJyb3JzLnB1c2goe1xuICAgICAgICAgICAgZmllbGQ6IGAke3ByZWZpeH0uc29ydENvZGVgLFxuICAgICAgICAgICAgbWVzc2FnZTogJ1NvcnQgY29kZSBpcyByZXF1aXJlZCBmb3IgQkFDUyBwYXltZW50cycsXG4gICAgICAgICAgICBjb2RlOiAnTUlTU0lOR19TT1JUX0NPREUnLFxuICAgICAgICAgIH0pO1xuICAgICAgICB9IGVsc2UgaWYgKCF0aGlzLnZhbGlkYXRlVUtTb3J0Q29kZShhY2NvdW50LnNvcnRDb2RlKSkge1xuICAgICAgICAgIGVycm9ycy5wdXNoKHtcbiAgICAgICAgICAgIGZpZWxkOiBgJHtwcmVmaXh9LnNvcnRDb2RlYCxcbiAgICAgICAgICAgIG1lc3NhZ2U6ICdJbnZhbGlkIFVLIHNvcnQgY29kZSBmb3JtYXQnLFxuICAgICAgICAgICAgY29kZTogJ0lOVkFMSURfU09SVF9DT0RFJyxcbiAgICAgICAgICB9KTtcbiAgICAgICAgfVxuXG4gICAgICAgIGlmICghYWNjb3VudC5hY2NvdW50TnVtYmVyKSB7XG4gICAgICAgICAgZXJyb3JzLnB1c2goe1xuICAgICAgICAgICAgZmllbGQ6IGAke3ByZWZpeH0uYWNjb3VudE51bWJlcmAsXG4gICAgICAgICAgICBtZXNzYWdlOiAnQWNjb3VudCBudW1iZXIgaXMgcmVxdWlyZWQgZm9yIEJBQ1MgcGF5bWVudHMnLFxuICAgICAgICAgICAgY29kZTogJ01JU1NJTkdfQUNDT1VOVF9OVU1CRVInLFxuICAgICAgICAgIH0pO1xuICAgICAgICB9IGVsc2UgaWYgKGFjY291bnQuYWNjb3VudE51bWJlci5sZW5ndGggIT09IDgpIHtcbiAgICAgICAgICBlcnJvcnMucHVzaCh7XG4gICAgICAgICAgICBmaWVsZDogYCR7cHJlZml4fS5hY2NvdW50TnVtYmVyYCxcbiAgICAgICAgICAgIG1lc3NhZ2U6ICdVSyBhY2NvdW50IG51bWJlciBtdXN0IGJlIDggZGlnaXRzJyxcbiAgICAgICAgICAgIGNvZGU6ICdJTlZBTElEX0FDQ09VTlRfTlVNQkVSJyxcbiAgICAgICAgICB9KTtcbiAgICAgICAgfVxuICAgICAgICBicmVhaztcblxuICAgICAgY2FzZSAnTkVGVCc6XG4gICAgICBjYXNlICdSVEdTJzpcbiAgICAgIGNhc2UgJ0lNUFMnOlxuICAgICAgICAvLyBJbmRpYW4gcGF5bWVudHMgcmVxdWlyZSBJRlNDXG4gICAgICAgIGlmICghYWNjb3VudC5pZnNjQ29kZSkge1xuICAgICAgICAgIGVycm9ycy5wdXNoKHtcbiAgICAgICAgICAgIGZpZWxkOiBgJHtwcmVmaXh9Lmlmc2NDb2RlYCxcbiAgICAgICAgICAgIG1lc3NhZ2U6ICdJRlNDIGNvZGUgaXMgcmVxdWlyZWQgZm9yIEluZGlhbiBiYW5rIHRyYW5zZmVycycsXG4gICAgICAgICAgICBjb2RlOiAnTUlTU0lOR19JRlNDJyxcbiAgICAgICAgICB9KTtcbiAgICAgICAgfSBlbHNlIGlmICghdGhpcy52YWxpZGF0ZUlGU0MoYWNjb3VudC5pZnNjQ29kZSkpIHtcbiAgICAgICAgICBlcnJvcnMucHVzaCh7XG4gICAgICAgICAgICBmaWVsZDogYCR7cHJlZml4fS5pZnNjQ29kZWAsXG4gICAgICAgICAgICBtZXNzYWdlOiAnSW52YWxpZCBJRlNDIGNvZGUgZm9ybWF0JyxcbiAgICAgICAgICAgIGNvZGU6ICdJTlZBTElEX0lGU0MnLFxuICAgICAgICAgIH0pO1xuICAgICAgICB9XG4gICAgICAgIGJyZWFrO1xuXG4gICAgICBjYXNlICdXUFMnOlxuICAgICAgICAvLyBVQUUgV1BTIHJlcXVpcmVzIElCQU5cbiAgICAgICAgaWYgKCFhY2NvdW50LmliYW4pIHtcbiAgICAgICAgICBlcnJvcnMucHVzaCh7XG4gICAgICAgICAgICBmaWVsZDogYCR7cHJlZml4fS5pYmFuYCxcbiAgICAgICAgICAgIG1lc3NhZ2U6ICdJQkFOIGlzIHJlcXVpcmVkIGZvciBXUFMgcGF5bWVudHMnLFxuICAgICAgICAgICAgY29kZTogJ01JU1NJTkdfSUJBTicsXG4gICAgICAgICAgfSk7XG4gICAgICAgIH0gZWxzZSB7XG4gICAgICAgICAgY29uc3QgaWJhblZhbGlkYXRpb24gPSB2YWxpZGF0ZUlCQU4oYWNjb3VudC5pYmFuKTtcbiAgICAgICAgICBpZiAoIWliYW5WYWxpZGF0aW9uLnZhbGlkKSB7XG4gICAgICAgICAgICBlcnJvcnMucHVzaCh7XG4gICAgICAgICAgICAgIGZpZWxkOiBgJHtwcmVmaXh9LmliYW5gLFxuICAgICAgICAgICAgICBtZXNzYWdlOiBgSW52YWxpZCBJQkFOOiAke2liYW5WYWxpZGF0aW9uLmVycm9yQ29kZXMuam9pbignLCAnKX1gLFxuICAgICAgICAgICAgICBjb2RlOiAnSU5WQUxJRF9JQkFOJyxcbiAgICAgICAgICAgIH0pO1xuICAgICAgICAgIH1cbiAgICAgICAgfVxuICAgICAgICBicmVhaztcbiAgICB9XG5cbiAgICByZXR1cm4geyBlcnJvcnMsIHdhcm5pbmdzIH07XG4gIH1cblxuICAvKipcbiAgICogVmFsaWRhdGUgZm9ybWF0LXNwZWNpZmljIHJlcXVpcmVtZW50c1xuICAgKi9cbiAgcHJpdmF0ZSBzdGF0aWMgdmFsaWRhdGVGb3JtYXRTcGVjaWZpYyhiYXRjaDogUGF5bWVudEJhdGNoKToge1xuICAgIGVycm9yczogVmFsaWRhdGlvbkVycm9yW107XG4gICAgd2FybmluZ3M6IFZhbGlkYXRpb25XYXJuaW5nW107XG4gIH0ge1xuICAgIGNvbnN0IGVycm9yczogVmFsaWRhdGlvbkVycm9yW10gPSBbXTtcbiAgICBjb25zdCB3YXJuaW5nczogVmFsaWRhdGlvbldhcm5pbmdbXSA9IFtdO1xuXG4gICAgc3dpdGNoIChiYXRjaC5mb3JtYXQpIHtcbiAgICAgIGNhc2UgJ1NFUEFfQ1QnOlxuICAgICAgICAvLyBTRVBBIENyZWRpdCBUcmFuc2ZlciBsaW1pdHNcbiAgICAgICAgY29uc3QgbWF4QW1vdW50ID0gOTk5OTk5OTk5Ljk5O1xuICAgICAgICBpZiAoYmF0Y2gudG90YWxBbW91bnQgPiBtYXhBbW91bnQpIHtcbiAgICAgICAgICBlcnJvcnMucHVzaCh7XG4gICAgICAgICAgICBmaWVsZDogJ3RvdGFsQW1vdW50JyxcbiAgICAgICAgICAgIG1lc3NhZ2U6IGBTRVBBIGJhdGNoIHRvdGFsIGNhbm5vdCBleGNlZWQgJHttYXhBbW91bnR9YCxcbiAgICAgICAgICAgIGNvZGU6ICdTRVBBX0FNT1VOVF9MSU1JVCcsXG4gICAgICAgICAgfSk7XG4gICAgICAgIH1cblxuICAgICAgICAvLyBDaGVjayBhbGwgcGF5bWVudHMgYXJlIGluIEVVUiBmb3IgU0VQQVxuICAgICAgICBmb3IgKGNvbnN0IHBheW1lbnQgb2YgYmF0Y2gucGF5bWVudHMpIHtcbiAgICAgICAgICBpZiAocGF5bWVudC5jdXJyZW5jeSAhPT0gJ0VVUicpIHtcbiAgICAgICAgICAgIGVycm9ycy5wdXNoKHtcbiAgICAgICAgICAgICAgcGF5bWVudElkOiBwYXltZW50LmlkLFxuICAgICAgICAgICAgICBmaWVsZDogJ2N1cnJlbmN5JyxcbiAgICAgICAgICAgICAgbWVzc2FnZTogJ1NFUEEgcGF5bWVudHMgbXVzdCBiZSBpbiBFVVInLFxuICAgICAgICAgICAgICBjb2RlOiAnU0VQQV9DVVJSRU5DWV9NSVNNQVRDSCcsXG4gICAgICAgICAgICB9KTtcbiAgICAgICAgICB9XG4gICAgICAgIH1cbiAgICAgICAgYnJlYWs7XG5cbiAgICAgIGNhc2UgJ0FDSCc6XG4gICAgICAgIC8vIEFDSCBiYXRjaCBsaW1pdHMgKHZhcmllcyBieSBiYW5rLCB1c2luZyBjb21tb24gbGltaXQpXG4gICAgICAgIGlmIChiYXRjaC5wYXltZW50cy5sZW5ndGggPiAxMDAwMCkge1xuICAgICAgICAgIHdhcm5pbmdzLnB1c2goe1xuICAgICAgICAgICAgZmllbGQ6ICdwYXltZW50cycsXG4gICAgICAgICAgICBtZXNzYWdlOiAnQUNIIGJhdGNoIGNvbnRhaW5zIG1vcmUgdGhhbiAxMCwwMDAgZW50cmllcywgbWF5IG5lZWQgdG8gYmUgc3BsaXQnLFxuICAgICAgICAgIH0pO1xuICAgICAgICB9XG4gICAgICAgIGJyZWFrO1xuXG4gICAgICBjYXNlICdCQUNTJzpcbiAgICAgICAgLy8gQkFDUyBwcm9jZXNzaW5nIGRheSB2YWxpZGF0aW9uXG4gICAgICAgIGNvbnN0IHBheW1lbnREYXkgPSBiYXRjaC5wYXltZW50RGF0ZS5nZXREYXkoKTtcbiAgICAgICAgaWYgKHBheW1lbnREYXkgPT09IDAgfHwgcGF5bWVudERheSA9PT0gNikge1xuICAgICAgICAgIGVycm9ycy5wdXNoKHtcbiAgICAgICAgICAgIGZpZWxkOiAncGF5bWVudERhdGUnLFxuICAgICAgICAgICAgbWVzc2FnZTogJ0JBQ1MgcGF5bWVudHMgY2Fubm90IGJlIHByb2Nlc3NlZCBvbiB3ZWVrZW5kcycsXG4gICAgICAgICAgICBjb2RlOiAnQkFDU19JTlZBTElEX0RBVEUnLFxuICAgICAgICAgIH0pO1xuICAgICAgICB9XG4gICAgICAgIGJyZWFrO1xuICAgIH1cblxuICAgIHJldHVybiB7IGVycm9ycywgd2FybmluZ3MgfTtcbiAgfVxuXG4gIC8qKlxuICAgKiBWYWxpZGF0ZSBBQkEgcm91dGluZyBudW1iZXIgKFVTKVxuICAgKi9cbiAgcHJpdmF0ZSBzdGF0aWMgdmFsaWRhdGVBQkFSb3V0aW5nTnVtYmVyKHJvdXRpbmc6IHN0cmluZyk6IGJvb2xlYW4ge1xuICAgIC8vIFJlbW92ZSBhbnkgZm9ybWF0dGluZ1xuICAgIGNvbnN0IGNsZWFuUm91dGluZyA9IHJvdXRpbmcucmVwbGFjZSgvW14wLTldL2csICcnKTtcbiAgICBcbiAgICBpZiAoY2xlYW5Sb3V0aW5nLmxlbmd0aCAhPT0gOSkgcmV0dXJuIGZhbHNlO1xuXG4gICAgLy8gQUJBIGNoZWNrc3VtIHZhbGlkYXRpb25cbiAgICBjb25zdCBkaWdpdHMgPSBjbGVhblJvdXRpbmcuc3BsaXQoJycpLm1hcChOdW1iZXIpO1xuICAgIGNvbnN0IGNoZWNrc3VtID0gXG4gICAgICAzICogKGRpZ2l0c1swXSArIGRpZ2l0c1szXSArIGRpZ2l0c1s2XSkgK1xuICAgICAgNyAqIChkaWdpdHNbMV0gKyBkaWdpdHNbNF0gKyBkaWdpdHNbN10pICtcbiAgICAgIDEgKiAoZGlnaXRzWzJdICsgZGlnaXRzWzVdICsgZGlnaXRzWzhdKTtcbiAgICBcbiAgICByZXR1cm4gY2hlY2tzdW0gJSAxMCA9PT0gMDtcbiAgfVxuXG4gIC8qKlxuICAgKiBWYWxpZGF0ZSBVSyBzb3J0IGNvZGVcbiAgICovXG4gIHByaXZhdGUgc3RhdGljIHZhbGlkYXRlVUtTb3J0Q29kZShzb3J0Q29kZTogc3RyaW5nKTogYm9vbGVhbiB7XG4gICAgY29uc3QgY2xlYW5Tb3J0Q29kZSA9IHNvcnRDb2RlLnJlcGxhY2UoL1teMC05XS9nLCAnJyk7XG4gICAgcmV0dXJuIGNsZWFuU29ydENvZGUubGVuZ3RoID09PSA2O1xuICB9XG5cbiAgLyoqXG4gICAqIFZhbGlkYXRlIEluZGlhbiBJRlNDIGNvZGVcbiAgICovXG4gIHByaXZhdGUgc3RhdGljIHZhbGlkYXRlSUZTQyhpZnNjOiBzdHJpbmcpOiBib29sZWFuIHtcbiAgICAvLyBJRlNDIGZvcm1hdDogNCBsZXR0ZXJzIChiYW5rIGNvZGUpICsgMCArIDYgYWxwaGFudW1lcmljIChicmFuY2ggY29kZSlcbiAgICByZXR1cm4gL15bQS1aXXs0fTBbQS1aMC05XXs2fSQvLnRlc3QoaWZzYy50b1VwcGVyQ2FzZSgpKTtcbiAgfVxuXG4gIC8qKlxuICAgKiBTYW5pdGl6ZSB0ZXh0IGZvciBiYW5rIGZpbGUgZm9ybWF0c1xuICAgKi9cbiAgc3RhdGljIHNhbml0aXplVGV4dCh0ZXh0OiBzdHJpbmcsIG1heExlbmd0aD86IG51bWJlciwgYWxsb3dlZENoYXJzPzogUmVnRXhwKTogc3RyaW5nIHtcbiAgICAvLyBEZWZhdWx0IGFsbG93ZWQgY2hhcnMgZm9yIG1vc3QgYmFuayBmb3JtYXRzXG4gICAgY29uc3QgYWxsb3dlZCA9IGFsbG93ZWRDaGFycyB8fCAvW15hLXpBLVowLTlcXHNcXC1cXC9cXC5cXCxdL2c7XG4gICAgbGV0IHNhbml0aXplZCA9IHRleHQucmVwbGFjZShhbGxvd2VkLCAnJyk7XG4gICAgXG4gICAgLy8gUmVtb3ZlIG11bHRpcGxlIHNwYWNlc1xuICAgIHNhbml0aXplZCA9IHNhbml0aXplZC5yZXBsYWNlKC9cXHMrL2csICcgJykudHJpbSgpO1xuICAgIFxuICAgIC8vIFRydW5jYXRlIGlmIG5lZWRlZFxuICAgIGlmIChtYXhMZW5ndGggJiYgc2FuaXRpemVkLmxlbmd0aCA+IG1heExlbmd0aCkge1xuICAgICAgc2FuaXRpemVkID0gc2FuaXRpemVkLnN1YnN0cmluZygwLCBtYXhMZW5ndGgpO1xuICAgIH1cbiAgICBcbiAgICByZXR1cm4gc2FuaXRpemVkO1xuICB9XG59XG5cbmV4cG9ydCBkZWZhdWx0IFBheW1lbnRWYWxpZGF0b3I7XG4iXX0=