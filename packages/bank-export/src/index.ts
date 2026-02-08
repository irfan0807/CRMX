/**
 * Bank Export Package
 * Generate payment files for payroll processing (SEPA, ACH, BACS, etc.)
 */

export { BankExportService, type BankExportServiceOptions, type CreateBatchOptions, type AddPaymentResult } from './service';
export { PaymentValidator } from './validator';
export { FormatGenerator, type GeneratorResult } from './generator';

export {
  // Payment types
  type PaymentFormat,
  type PaymentStatus,
  type TransactionType,
  
  // Core types
  type PaymentBatch,
  type Payment,
  type Beneficiary,
  type BankAccount,
  type Address,
  type ValidationError,
  type ValidationWarning,
  
  // Format configs
  type SEPAConfig,
  type ACHConfig,
  type BACSConfig,
  type WPSConfig,
  type ExportOptions,
  
  // Input types
  type PaymentInput,
  PaymentInputSchema,
  BankAccountSchema,
  
  // Country configs
  COUNTRY_BANK_CONFIGS,
} from './types';

// Re-export default
import { BankExportService } from './service';
export default BankExportService;
