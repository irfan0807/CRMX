/**
 * Payslip Types and Interfaces
 */

export interface PayslipData {
  // Company Info
  company: CompanyInfo;
  
  // Employee Info
  employee: EmployeeInfo;
  
  // Pay Period
  payPeriod: PayPeriod;
  
  // Earnings
  earnings: EarningsBreakdown;
  
  // Deductions
  deductions: DeductionsBreakdown;
  
  // Net Pay
  netPay: number;
  
  // Additional Info
  bankDetails?: BankDetails;
  leaveBalances?: LeaveBalance[];
  ytdSummary?: YTDSummary;
  
  // Metadata
  payslipNumber: string;
  generatedAt: Date;
  status: 'DRAFT' | 'FINAL';
}

export interface CompanyInfo {
  name: string;
  logo?: string;
  address: string;
  city: string;
  state: string;
  country: string;
  postalCode: string;
  phone?: string;
  email?: string;
  website?: string;
  taxId?: string;
  registrationNumber?: string;
}

export interface EmployeeInfo {
  id: string;
  employeeId: string;
  firstName: string;
  lastName: string;
  email: string;
  department: string;
  designation: string;
  dateOfJoining: Date;
  
  // Tax identifiers
  taxId?: string;          // SSN, PAN, etc.
  nationalId?: string;
  
  // Bank Details (for display)
  bankName?: string;
  accountNumber?: string;  // Masked
  
  // Location
  workLocation?: string;
}

export interface PayPeriod {
  startDate: Date;
  endDate: Date;
  payDate: Date;
  workingDays: number;
  presentDays: number;
  leaveDays: number;
  holidays: number;
}

export interface EarningsBreakdown {
  basic: number;
  allowances: AllowanceItem[];
  bonuses: BonusItem[];
  overtime: OvertimeDetails;
  reimbursements: ReimbursementItem[];
  otherEarnings: EarningItem[];
  
  // Calculated
  grossEarnings: number;
}

export interface AllowanceItem {
  name: string;
  code: string;
  amount: number;
  type: 'FIXED' | 'PERCENTAGE';
  taxable: boolean;
}

export interface BonusItem {
  name: string;
  amount: number;
  type: 'PERFORMANCE' | 'FESTIVAL' | 'SPECIAL' | 'OTHER';
}

export interface OvertimeDetails {
  hours: number;
  rate: number;
  amount: number;
}

export interface ReimbursementItem {
  name: string;
  amount: number;
  claimDate?: Date;
}

export interface EarningItem {
  name: string;
  amount: number;
  description?: string;
}

export interface DeductionsBreakdown {
  taxes: TaxDeduction[];
  statutory: StatutoryDeduction[];
  benefits: BenefitDeduction[];
  loans: LoanDeduction[];
  otherDeductions: DeductionItem[];
  
  // Calculated
  totalDeductions: number;
}

export interface TaxDeduction {
  name: string;
  code: string;
  amount: number;
  rate?: number;
  description?: string;
}

export interface StatutoryDeduction {
  name: string;
  code: string;
  employeeContribution: number;
  employerContribution: number;
  description?: string;
}

export interface BenefitDeduction {
  name: string;
  amount: number;
  type: 'INSURANCE' | 'PENSION' | 'HEALTH' | 'OTHER';
}

export interface LoanDeduction {
  name: string;
  emiAmount: number;
  remainingBalance: number;
  totalInstallments: number;
  currentInstallment: number;
}

export interface DeductionItem {
  name: string;
  amount: number;
  description?: string;
}

export interface BankDetails {
  bankName: string;
  branchName?: string;
  accountNumber: string;
  ifscCode?: string;
  swiftCode?: string;
}

export interface LeaveBalance {
  type: string;
  allocated: number;
  used: number;
  balance: number;
}

export interface YTDSummary {
  grossEarnings: number;
  totalDeductions: number;
  netPay: number;
  taxPaid: number;
}

// Template options
export interface PayslipTemplateOptions {
  template: 'standard' | 'detailed' | 'compact' | 'custom';
  locale: string;
  currency: string;
  currencySymbol: string;
  dateFormat: string;
  showCompanyLogo: boolean;
  showBankDetails: boolean;
  showLeaveBalances: boolean;
  showYTDSummary: boolean;
  showEmployerContributions: boolean;
  watermark?: string;
  customCSS?: string;
  customTemplate?: string;
}

export const DEFAULT_TEMPLATE_OPTIONS: PayslipTemplateOptions = {
  template: 'standard',
  locale: 'en-US',
  currency: 'USD',
  currencySymbol: '$',
  dateFormat: 'MMM dd, yyyy',
  showCompanyLogo: true,
  showBankDetails: true,
  showLeaveBalances: true,
  showYTDSummary: true,
  showEmployerContributions: true,
};

// Country-specific configurations
export interface CountryConfig {
  code: string;
  name: string;
  currency: string;
  currencySymbol: string;
  dateFormat: string;
  taxName: string;
  statutoryDeductions: {
    name: string;
    code: string;
    description: string;
  }[];
}

export const COUNTRY_CONFIGS: Record<string, CountryConfig> = {
  US: {
    code: 'US',
    name: 'United States',
    currency: 'USD',
    currencySymbol: '$',
    dateFormat: 'MM/dd/yyyy',
    taxName: 'Federal Income Tax',
    statutoryDeductions: [
      { name: 'Social Security', code: 'FICA_SS', description: 'Social Security Tax' },
      { name: 'Medicare', code: 'FICA_MED', description: 'Medicare Tax' },
      { name: 'State Tax', code: 'STATE_TAX', description: 'State Income Tax' },
    ],
  },
  IN: {
    code: 'IN',
    name: 'India',
    currency: 'INR',
    currencySymbol: '₹',
    dateFormat: 'dd/MM/yyyy',
    taxName: 'Income Tax (TDS)',
    statutoryDeductions: [
      { name: 'Provident Fund', code: 'PF', description: 'Employee Provident Fund' },
      { name: 'ESI', code: 'ESI', description: 'Employee State Insurance' },
      { name: 'Professional Tax', code: 'PT', description: 'Professional Tax' },
    ],
  },
  UK: {
    code: 'UK',
    name: 'United Kingdom',
    currency: 'GBP',
    currencySymbol: '£',
    dateFormat: 'dd/MM/yyyy',
    taxName: 'PAYE Income Tax',
    statutoryDeductions: [
      { name: 'National Insurance', code: 'NI', description: 'National Insurance Contributions' },
      { name: 'Pension', code: 'PENSION', description: 'Workplace Pension' },
      { name: 'Student Loan', code: 'SL', description: 'Student Loan Repayment' },
    ],
  },
  AE: {
    code: 'AE',
    name: 'United Arab Emirates',
    currency: 'AED',
    currencySymbol: 'د.إ',
    dateFormat: 'dd/MM/yyyy',
    taxName: 'N/A',
    statutoryDeductions: [
      { name: 'GPSSA', code: 'GPSSA', description: 'General Pension & Social Security Authority' },
    ],
  },
};
