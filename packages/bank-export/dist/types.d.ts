/**
 * Bank Export Types and Interfaces
 */
import { z } from 'zod';
export type PaymentFormat = 'SEPA_CT' | 'SEPA_DD' | 'ACH' | 'BACS' | 'WIRE' | 'EFT' | 'RTGS' | 'NEFT' | 'IMPS' | 'WPS' | 'CUSTOM';
export type PaymentStatus = 'PENDING' | 'VALIDATED' | 'GENERATED' | 'SUBMITTED' | 'PROCESSING' | 'COMPLETED' | 'FAILED' | 'CANCELLED';
export type TransactionType = 'SALARY' | 'BONUS' | 'REIMBURSEMENT' | 'EXPENSE' | 'VENDOR' | 'TAX' | 'OTHER';
export interface PaymentBatch {
    id: string;
    companyId: string;
    batchNumber: string;
    format: PaymentFormat;
    status: PaymentStatus;
    description: string;
    paymentDate: Date;
    currency: string;
    originator: BankAccount;
    payments: Payment[];
    totalAmount: number;
    totalPayments: number;
    successfulPayments: number;
    failedPayments: number;
    fileName?: string;
    fileContent?: string;
    fileHash?: string;
    validationErrors: ValidationError[];
    validationWarnings: ValidationWarning[];
    createdBy: string;
    createdAt: Date;
    generatedAt?: Date;
    submittedAt?: Date;
    completedAt?: Date;
}
export interface Payment {
    id: string;
    batchId: string;
    paymentReference: string;
    endToEndId: string;
    beneficiary: Beneficiary;
    beneficiaryAccount: BankAccount;
    amount: number;
    currency: string;
    transactionType: TransactionType;
    description: string;
    remittanceInfo?: string;
    status: PaymentStatus;
    errorMessage?: string;
    isValid: boolean;
    validationErrors: string[];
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
    bic?: string;
    routingNumber?: string;
    sortCode?: string;
    ifscCode?: string;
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
    serviceClassCode: '200' | '220' | '225';
    standardEntryClassCode: 'PPD' | 'CCD' | 'CTX';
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
export interface ExportOptions {
    format: PaymentFormat;
    fileName?: string;
    includeHeader?: boolean;
    includeTrailer?: boolean;
    encoding?: 'UTF-8' | 'ISO-8859-1' | 'ASCII';
    lineEnding?: 'CRLF' | 'LF';
    sepaConfig?: SEPAConfig;
    achConfig?: ACHConfig;
    bacsConfig?: BACSConfig;
    wpsConfig?: WPSConfig;
}
export declare const BankAccountSchema: z.ZodObject<{
    accountName: z.ZodString;
    accountNumber: z.ZodString;
    iban: z.ZodOptional<z.ZodString>;
    bic: z.ZodOptional<z.ZodString>;
    routingNumber: z.ZodOptional<z.ZodString>;
    sortCode: z.ZodOptional<z.ZodString>;
    ifscCode: z.ZodOptional<z.ZodString>;
    bankName: z.ZodString;
    bankAddress: z.ZodOptional<z.ZodObject<{
        line1: z.ZodString;
        line2: z.ZodOptional<z.ZodString>;
        city: z.ZodString;
        state: z.ZodOptional<z.ZodString>;
        postalCode: z.ZodString;
        country: z.ZodString;
        countryCode: z.ZodString;
    }, "strip", z.ZodTypeAny, {
        line1: string;
        city: string;
        postalCode: string;
        country: string;
        countryCode: string;
        line2?: string | undefined;
        state?: string | undefined;
    }, {
        line1: string;
        city: string;
        postalCode: string;
        country: string;
        countryCode: string;
        line2?: string | undefined;
        state?: string | undefined;
    }>>;
    branchName: z.ZodOptional<z.ZodString>;
    branchCode: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    accountName: string;
    accountNumber: string;
    bankName: string;
    iban?: string | undefined;
    bic?: string | undefined;
    routingNumber?: string | undefined;
    sortCode?: string | undefined;
    ifscCode?: string | undefined;
    bankAddress?: {
        line1: string;
        city: string;
        postalCode: string;
        country: string;
        countryCode: string;
        line2?: string | undefined;
        state?: string | undefined;
    } | undefined;
    branchName?: string | undefined;
    branchCode?: string | undefined;
}, {
    accountName: string;
    accountNumber: string;
    bankName: string;
    iban?: string | undefined;
    bic?: string | undefined;
    routingNumber?: string | undefined;
    sortCode?: string | undefined;
    ifscCode?: string | undefined;
    bankAddress?: {
        line1: string;
        city: string;
        postalCode: string;
        country: string;
        countryCode: string;
        line2?: string | undefined;
        state?: string | undefined;
    } | undefined;
    branchName?: string | undefined;
    branchCode?: string | undefined;
}>;
export declare const PaymentInputSchema: z.ZodObject<{
    beneficiaryName: z.ZodString;
    beneficiaryType: z.ZodDefault<z.ZodEnum<["INDIVIDUAL", "COMPANY"]>>;
    beneficiaryAccount: z.ZodObject<{
        accountName: z.ZodString;
        accountNumber: z.ZodString;
        iban: z.ZodOptional<z.ZodString>;
        bic: z.ZodOptional<z.ZodString>;
        routingNumber: z.ZodOptional<z.ZodString>;
        sortCode: z.ZodOptional<z.ZodString>;
        ifscCode: z.ZodOptional<z.ZodString>;
        bankName: z.ZodString;
        bankAddress: z.ZodOptional<z.ZodObject<{
            line1: z.ZodString;
            line2: z.ZodOptional<z.ZodString>;
            city: z.ZodString;
            state: z.ZodOptional<z.ZodString>;
            postalCode: z.ZodString;
            country: z.ZodString;
            countryCode: z.ZodString;
        }, "strip", z.ZodTypeAny, {
            line1: string;
            city: string;
            postalCode: string;
            country: string;
            countryCode: string;
            line2?: string | undefined;
            state?: string | undefined;
        }, {
            line1: string;
            city: string;
            postalCode: string;
            country: string;
            countryCode: string;
            line2?: string | undefined;
            state?: string | undefined;
        }>>;
        branchName: z.ZodOptional<z.ZodString>;
        branchCode: z.ZodOptional<z.ZodString>;
    }, "strip", z.ZodTypeAny, {
        accountName: string;
        accountNumber: string;
        bankName: string;
        iban?: string | undefined;
        bic?: string | undefined;
        routingNumber?: string | undefined;
        sortCode?: string | undefined;
        ifscCode?: string | undefined;
        bankAddress?: {
            line1: string;
            city: string;
            postalCode: string;
            country: string;
            countryCode: string;
            line2?: string | undefined;
            state?: string | undefined;
        } | undefined;
        branchName?: string | undefined;
        branchCode?: string | undefined;
    }, {
        accountName: string;
        accountNumber: string;
        bankName: string;
        iban?: string | undefined;
        bic?: string | undefined;
        routingNumber?: string | undefined;
        sortCode?: string | undefined;
        ifscCode?: string | undefined;
        bankAddress?: {
            line1: string;
            city: string;
            postalCode: string;
            country: string;
            countryCode: string;
            line2?: string | undefined;
            state?: string | undefined;
        } | undefined;
        branchName?: string | undefined;
        branchCode?: string | undefined;
    }>;
    amount: z.ZodNumber;
    currency: z.ZodString;
    transactionType: z.ZodEnum<["SALARY", "BONUS", "REIMBURSEMENT", "EXPENSE", "VENDOR", "TAX", "OTHER"]>;
    description: z.ZodString;
    remittanceInfo: z.ZodOptional<z.ZodString>;
    metadata: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodAny>>;
}, "strip", z.ZodTypeAny, {
    beneficiaryName: string;
    beneficiaryType: "INDIVIDUAL" | "COMPANY";
    beneficiaryAccount: {
        accountName: string;
        accountNumber: string;
        bankName: string;
        iban?: string | undefined;
        bic?: string | undefined;
        routingNumber?: string | undefined;
        sortCode?: string | undefined;
        ifscCode?: string | undefined;
        bankAddress?: {
            line1: string;
            city: string;
            postalCode: string;
            country: string;
            countryCode: string;
            line2?: string | undefined;
            state?: string | undefined;
        } | undefined;
        branchName?: string | undefined;
        branchCode?: string | undefined;
    };
    amount: number;
    currency: string;
    transactionType: "SALARY" | "BONUS" | "REIMBURSEMENT" | "EXPENSE" | "VENDOR" | "TAX" | "OTHER";
    description: string;
    remittanceInfo?: string | undefined;
    metadata?: Record<string, any> | undefined;
}, {
    beneficiaryName: string;
    beneficiaryAccount: {
        accountName: string;
        accountNumber: string;
        bankName: string;
        iban?: string | undefined;
        bic?: string | undefined;
        routingNumber?: string | undefined;
        sortCode?: string | undefined;
        ifscCode?: string | undefined;
        bankAddress?: {
            line1: string;
            city: string;
            postalCode: string;
            country: string;
            countryCode: string;
            line2?: string | undefined;
            state?: string | undefined;
        } | undefined;
        branchName?: string | undefined;
        branchCode?: string | undefined;
    };
    amount: number;
    currency: string;
    transactionType: "SALARY" | "BONUS" | "REIMBURSEMENT" | "EXPENSE" | "VENDOR" | "TAX" | "OTHER";
    description: string;
    beneficiaryType?: "INDIVIDUAL" | "COMPANY" | undefined;
    remittanceInfo?: string | undefined;
    metadata?: Record<string, any> | undefined;
}>;
export type PaymentInput = z.infer<typeof PaymentInputSchema>;
export declare const COUNTRY_BANK_CONFIGS: Record<string, {
    supportedFormats: PaymentFormat[];
    defaultFormat: PaymentFormat;
    requiresIBAN: boolean;
    requiresBIC: boolean;
    requiresRoutingNumber: boolean;
    requiresSortCode: boolean;
    requiresIFSC: boolean;
    currency: string;
}>;
