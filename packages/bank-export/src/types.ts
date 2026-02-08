/**
 * Bank Export Types and Interfaces
 */

import { z } from 'zod';

// =====================
// Payment Types
// =====================

export type PaymentFormat = 
  | 'SEPA_CT'      // SEPA Credit Transfer (EU)
  | 'SEPA_DD'      // SEPA Direct Debit (EU)
  | 'ACH'          // ACH (US)
  | 'BACS'         // BACS (UK)
  | 'WIRE'         // Wire Transfer
  | 'EFT'          // Electronic Funds Transfer (Canada)
  | 'RTGS'         // Real Time Gross Settlement (India)
  | 'NEFT'         // National Electronic Funds Transfer (India)
  | 'IMPS'         // Immediate Payment Service (India)
  | 'WPS'          // Wage Protection System (UAE)
  | 'CUSTOM';

export type PaymentStatus = 
  | 'PENDING'
  | 'VALIDATED'
  | 'GENERATED'
  | 'SUBMITTED'
  | 'PROCESSING'
  | 'COMPLETED'
  | 'FAILED'
  | 'CANCELLED';

export type TransactionType = 
  | 'SALARY'
  | 'BONUS'
  | 'REIMBURSEMENT'
  | 'EXPENSE'
  | 'VENDOR'
  | 'TAX'
  | 'OTHER';

// =====================
// Payment Batch
// =====================

export interface PaymentBatch {
  id: string;
  companyId: string;
  batchNumber: string;
  format: PaymentFormat;
  status: PaymentStatus;
  
  // Batch details
  description: string;
  paymentDate: Date;
  currency: string;
  
  // Originator (company) info
  originator: BankAccount;
  
  // Payments in batch
  payments: Payment[];
  
  // Totals
  totalAmount: number;
  totalPayments: number;
  successfulPayments: number;
  failedPayments: number;
  
  // File info
  fileName?: string;
  fileContent?: string;
  fileHash?: string;
  
  // Validation
  validationErrors: ValidationError[];
  validationWarnings: ValidationWarning[];
  
  // Audit
  createdBy: string;
  createdAt: Date;
  generatedAt?: Date;
  submittedAt?: Date;
  completedAt?: Date;
}

export interface Payment {
  id: string;
  batchId: string;
  
  // Reference
  paymentReference: string;
  endToEndId: string;
  
  // Beneficiary
  beneficiary: Beneficiary;
  beneficiaryAccount: BankAccount;
  
  // Amount
  amount: number;
  currency: string;
  
  // Payment details
  transactionType: TransactionType;
  description: string;
  remittanceInfo?: string;
  
  // Status
  status: PaymentStatus;
  errorMessage?: string;
  
  // Validation
  isValid: boolean;
  validationErrors: string[];
  
  // Metadata
  metadata?: Record<string, any>;
}

export interface Beneficiary {
  id: string;
  type: 'INDIVIDUAL' | 'COMPANY';
  name: string;
  address?: Address;
  email?: string;
  phone?: string;
  nationalId?: string;
}

export interface BankAccount {
  accountName: string;
  accountNumber: string;
  iban?: string;
  bic?: string;        // SWIFT/BIC code
  routingNumber?: string;  // US routing number
  sortCode?: string;   // UK sort code
  ifscCode?: string;   // India IFSC
  bankName: string;
  bankAddress?: Address;
  branchName?: string;
  branchCode?: string;
}

export interface Address {
  line1: string;
  line2?: string;
  city: string;
  state?: string;
  postalCode: string;
  country: string;
  countryCode: string;
}

export interface ValidationError {
  paymentId?: string;
  field: string;
  message: string;
  code: string;
}

export interface ValidationWarning {
  paymentId?: string;
  field: string;
  message: string;
}

// =====================
// Format Configurations
// =====================

export interface SEPAConfig {
  initiatingPartyName: string;
  initiatingPartyId: string;
  messageId: string;
  paymentInfoId: string;
  creationDateTime: Date;
  batchBooking: boolean;
  categoryPurpose?: string;
  serviceLevel: 'SEPA' | 'URGP';
  localInstrument?: string;
}

export interface ACHConfig {
  originatorId: string;
  originatorName: string;
  companyId: string;
  companyName: string;
  companyDiscretionaryData?: string;
  companyEntryDescription: string;
  effectiveEntryDate: Date;
  serviceClassCode: '200' | '220' | '225'; // Mixed, Credits only, Debits only
  standardEntryClassCode: 'PPD' | 'CCD' | 'CTX'; // Prearranged, Corporate, Corp Trade Exchange
  fileIdModifier: string;
  immediateDestination: string;
  immediateOrigin: string;
  immediateDestinationName: string;
  immediateOriginName: string;
}

export interface BACSConfig {
  userNumber: string;
  submissionSerialNumber: string;
  processingDate: Date;
  serviceUserNumber: string;
}

export interface WPSConfig {
  molId: string;
  employerId: string;
  bankCode: string;
  salaryMonth: string;
  salaryYear: string;
}

// =====================
// Export Options
// =====================

export interface ExportOptions {
  format: PaymentFormat;
  fileName?: string;
  includeHeader?: boolean;
  includeTrailer?: boolean;
  encoding?: 'UTF-8' | 'ISO-8859-1' | 'ASCII';
  lineEnding?: 'CRLF' | 'LF';
  
  // Format-specific configs
  sepaConfig?: SEPAConfig;
  achConfig?: ACHConfig;
  bacsConfig?: BACSConfig;
  wpsConfig?: WPSConfig;
}

// =====================
// Zod Schemas
// =====================

export const BankAccountSchema = z.object({
  accountName: z.string().min(1),
  accountNumber: z.string().min(1),
  iban: z.string().optional(),
  bic: z.string().optional(),
  routingNumber: z.string().optional(),
  sortCode: z.string().optional(),
  ifscCode: z.string().optional(),
  bankName: z.string().min(1),
  bankAddress: z.object({
    line1: z.string(),
    line2: z.string().optional(),
    city: z.string(),
    state: z.string().optional(),
    postalCode: z.string(),
    country: z.string(),
    countryCode: z.string().length(2),
  }).optional(),
  branchName: z.string().optional(),
  branchCode: z.string().optional(),
});

export const PaymentInputSchema = z.object({
  beneficiaryName: z.string().min(1),
  beneficiaryType: z.enum(['INDIVIDUAL', 'COMPANY']).default('INDIVIDUAL'),
  beneficiaryAccount: BankAccountSchema,
  amount: z.number().positive(),
  currency: z.string().length(3),
  transactionType: z.enum(['SALARY', 'BONUS', 'REIMBURSEMENT', 'EXPENSE', 'VENDOR', 'TAX', 'OTHER']),
  description: z.string().min(1),
  remittanceInfo: z.string().optional(),
  metadata: z.record(z.any()).optional(),
});

export type PaymentInput = z.infer<typeof PaymentInputSchema>;

// =====================
// Country Bank Configs
// =====================

export const COUNTRY_BANK_CONFIGS: Record<string, {
  supportedFormats: PaymentFormat[];
  defaultFormat: PaymentFormat;
  requiresIBAN: boolean;
  requiresBIC: boolean;
  requiresRoutingNumber: boolean;
  requiresSortCode: boolean;
  requiresIFSC: boolean;
  currency: string;
}> = {
  US: {
    supportedFormats: ['ACH', 'WIRE'],
    defaultFormat: 'ACH',
    requiresIBAN: false,
    requiresBIC: false,
    requiresRoutingNumber: true,
    requiresSortCode: false,
    requiresIFSC: false,
    currency: 'USD',
  },
  GB: {
    supportedFormats: ['BACS', 'SEPA_CT', 'WIRE'],
    defaultFormat: 'BACS',
    requiresIBAN: false,
    requiresBIC: false,
    requiresRoutingNumber: false,
    requiresSortCode: true,
    requiresIFSC: false,
    currency: 'GBP',
  },
  DE: {
    supportedFormats: ['SEPA_CT', 'SEPA_DD', 'WIRE'],
    defaultFormat: 'SEPA_CT',
    requiresIBAN: true,
    requiresBIC: true,
    requiresRoutingNumber: false,
    requiresSortCode: false,
    requiresIFSC: false,
    currency: 'EUR',
  },
  IN: {
    supportedFormats: ['NEFT', 'RTGS', 'IMPS', 'WIRE'],
    defaultFormat: 'NEFT',
    requiresIBAN: false,
    requiresBIC: false,
    requiresRoutingNumber: false,
    requiresSortCode: false,
    requiresIFSC: true,
    currency: 'INR',
  },
  AE: {
    supportedFormats: ['WPS', 'WIRE'],
    defaultFormat: 'WPS',
    requiresIBAN: true,
    requiresBIC: true,
    requiresRoutingNumber: false,
    requiresSortCode: false,
    requiresIFSC: false,
    currency: 'AED',
  },
};
