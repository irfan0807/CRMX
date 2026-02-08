/**
 * Payslip Generator Package
 * Generate professional payslips in PDF and HTML formats
 */

export { PayslipGenerator, type GeneratorOptions, type BatchGenerateOptions, type BatchResult } from './generator';

export {
  type PayslipData,
  type CompanyInfo,
  type EmployeeInfo,
  type PayPeriod,
  type EarningsBreakdown,
  type DeductionsBreakdown,
  type AllowanceItem,
  type BonusItem,
  type OvertimeDetails,
  type ReimbursementItem,
  type EarningItem,
  type TaxDeduction,
  type StatutoryDeduction,
  type BenefitDeduction,
  type LoanDeduction,
  type DeductionItem,
  type BankDetails,
  type LeaveBalance,
  type YTDSummary,
  type PayslipTemplateOptions,
  type CountryConfig,
  DEFAULT_TEMPLATE_OPTIONS,
  COUNTRY_CONFIGS,
} from './types';

// Re-export default
import { PayslipGenerator } from './generator';
export default PayslipGenerator;
