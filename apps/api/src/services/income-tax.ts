/**
 * Indian income tax on salary, for the monthly TDS on payslips.
 *
 * Rates are those for FY 2025-26 (AY 2026-27) as published by the Income Tax Department,
 * which Budget 2026 kept for FY 2026-27. Check them each year when a Finance Act changes them.
 *
 * New regime (the default):
 *   up to 4L nil, 4-8L 5%, 8-12L 10%, 12-16L 15%, 16-20L 20%, 20-24L 25%, above 24L 30%.
 *   Standard deduction 75,000. Rebate makes tax nil up to 12L of taxable income, with marginal
 *   relief just above 12L (tax can't exceed the income above 12L).
 * Old regime (if the employee chose it):
 *   up to 2.5L nil (3L at 60-79, 5L at 80+), to 5L 5%, to 10L 20%, above 30%.
 *   Standard deduction 50,000. Rebate up to 12,500 when taxable income is at most 5L.
 *   Professional tax and declared deductions (80C capped at 1.5L, including employee PF) reduce income.
 * Both: surcharge 10% above 50L, 15% above 1Cr, 25% above 2Cr, and above 5Cr 25% (new) or 37% (old),
 * with marginal relief at each threshold; then 4% health and education cess on tax plus surcharge.
 */

export type TaxRegime = 'NEW' | 'OLD';

const LAKH = 100000;

const NEW_SLABS: [number, number][] = [
  [4 * LAKH, 0], [8 * LAKH, 0.05], [12 * LAKH, 0.1], [16 * LAKH, 0.15],
  [20 * LAKH, 0.2], [24 * LAKH, 0.25], [Infinity, 0.3],
];

function oldSlabs(age: number): [number, number][] {
  const exempt = age >= 80 ? 5 * LAKH : age >= 60 ? 3 * LAKH : 2.5 * LAKH;
  if (exempt >= 5 * LAKH) return [[5 * LAKH, 0], [10 * LAKH, 0.2], [Infinity, 0.3]];
  return [[exempt, 0], [5 * LAKH, 0.05], [10 * LAKH, 0.2], [Infinity, 0.3]];
}

function slabTax(income: number, slabs: [number, number][]): number {
  let tax = 0;
  let lower = 0;
  for (const [upper, rate] of slabs) {
    if (income <= lower) break;
    tax += (Math.min(income, upper) - lower) * rate;
    lower = upper;
  }
  return tax;
}

/** Tax after the rebate, before surcharge and cess. */
function taxAfterRebate(income: number, regime: TaxRegime, age: number): number {
  if (regime === 'NEW') {
    const tax = slabTax(income, NEW_SLABS);
    if (income <= 12 * LAKH) return 0;
    return Math.min(tax, income - 12 * LAKH); // marginal relief on the rebate
  }
  const tax = slabTax(income, oldSlabs(age));
  if (income <= 5 * LAKH) return Math.max(0, tax - Math.min(tax, 12500));
  return tax;
}

function surchargeRate(income: number, regime: TaxRegime): number {
  if (income > 500 * LAKH) return regime === 'NEW' ? 0.25 : 0.37;
  if (income > 200 * LAKH) return 0.25;
  if (income > 100 * LAKH) return 0.15;
  if (income > 50 * LAKH) return 0.1;
  return 0;
}

const SURCHARGE_THRESHOLDS = [50 * LAKH, 100 * LAKH, 200 * LAKH, 500 * LAKH];

function taxWithSurcharge(income: number, regime: TaxRegime, age: number): number {
  const base = taxAfterRebate(income, regime, age);
  let total = base * (1 + surchargeRate(income, regime));
  // Marginal relief: crossing a threshold can't cost more than the income above it.
  for (const t of SURCHARGE_THRESHOLDS) {
    if (income > t) {
      const atT = taxAfterRebate(t, regime, age) * (1 + surchargeRate(t, regime));
      total = Math.min(total, atT + (income - t));
    }
  }
  return total;
}

/** Annual tax including cess, rounded to the rupee. */
export function annualIncomeTax(taxableIncome: number, regime: TaxRegime = 'NEW', age = 30): number {
  const income = Math.max(0, Math.round(taxableIncome / 10) * 10); // income is rounded to the nearest 10
  const tax = taxWithSurcharge(income, regime, age);
  return Math.round(tax * 1.04);
}

export const STANDARD_DEDUCTION: Record<TaxRegime, number> = { NEW: 75000, OLD: 50000 };

export interface AnnualSalaryPicture {
  regime: TaxRegime;
  age: number;
  grossSalary: number; // whole financial year: paid so far, this month and projected
  professionalTax: number; // for the year (old regime only)
  employeePf: number; // for the year (old regime only, inside the 80C limit)
  declared80C: number; // old regime only
  otherDeductions: number; // old regime only, such as 80D
  hraExemption?: number; // old regime only, from hraExemption()
  hasPan: boolean;
}

/** Taxable income and annual tax for one employee's salary for the year. */
export function taxForYear(p: AnnualSalaryPicture): { taxableIncome: number; annualTax: number } {
  let taxable = p.grossSalary - STANDARD_DEDUCTION[p.regime];
  if (p.regime === 'OLD') {
    taxable -= p.professionalTax;
    taxable -= Math.min(150000, p.employeePf + p.declared80C);
    taxable -= p.otherDeductions;
    taxable -= p.hraExemption || 0;
  }
  taxable = Math.max(0, taxable);
  let annualTax = annualIncomeTax(taxable, p.regime, p.age);
  // Without a PAN, tax on salary is taken at the average rate or 20%, whichever is higher.
  if (!p.hasPan && annualTax > 0) annualTax = Math.max(annualTax, Math.round(taxable * 0.2));
  return { taxableIncome: taxable, annualTax };
}

/** Indian financial year (April to March) that a date falls in, as [start, end] YYYY-MM-DD. */
export function financialYear(d: Date): { start: string; end: string; label: string } {
  const y = d.getUTCFullYear();
  const startYear = d.getUTCMonth() >= 3 ? y : y - 1;
  return {
    start: `${startYear}-04-01`,
    end: `${startYear + 1}-03-31`,
    label: `${startYear}-${String((startYear + 1) % 100).padStart(2, '0')}`,
  };
}

export function ageOn(dateOfBirth: Date | string | undefined, on: Date): number {
  if (!dateOfBirth) return 30;
  const dob = new Date(dateOfBirth);
  let age = on.getUTCFullYear() - dob.getUTCFullYear();
  const beforeBirthday = on.getUTCMonth() < dob.getUTCMonth()
    || (on.getUTCMonth() === dob.getUTCMonth() && on.getUTCDate() < dob.getUTCDate());
  if (beforeBirthday) age--;
  return age;
}

/**
 * Cities where the HRA exemption is 50% of salary from 1 April 2026 (Income-tax Rules, 2026);
 * everywhere else it is 40%.
 */
export const HRA_50_PERCENT_CITIES = ['mumbai', 'delhi', 'new delhi', 'kolkata', 'chennai', 'bengaluru', 'bangalore', 'hyderabad', 'pune', 'ahmedabad'];

/**
 * House rent allowance that is free of tax (old regime only), for a whole year: the least of
 * the HRA received, rent paid less 10% of salary, and 50% (listed cities) or 40% of salary.
 * Salary here is basic pay (plus dearness allowance, which CRMX doesn't model).
 */
export function hraExemption(a: { hraReceived: number; basicSalary: number; rentPaid: number; city?: string }): number {
  if (a.hraReceived <= 0 || a.rentPaid <= 0) return 0;
  const pct = a.city && HRA_50_PERCENT_CITIES.includes(a.city.trim().toLowerCase()) ? 0.5 : 0.4;
  return Math.max(0, Math.round(Math.min(a.hraReceived, a.rentPaid - 0.1 * a.basicSalary, pct * a.basicSalary)));
}
