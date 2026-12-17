import { annualIncomeTax, taxForYear, financialYear, hraExemption } from '../src/services/income-tax';

describe('income tax (new regime, FY 2026-27)', () => {
  it('is nil up to 12 lakh of taxable income', () => {
    expect(annualIncomeTax(1200000)).toBe(0);
  });
  it('gives marginal relief just above 12 lakh', () => {
    expect(annualIncomeTax(1210000)).toBe(10400);
  });
  it('uses the slabs above 12 lakh', () => {
    expect(annualIncomeTax(1600000)).toBe(124800);
    expect(annualIncomeTax(2400000)).toBe(312000);
  });
  it('adds surcharge above 50 lakh with marginal relief', () => {
    expect(annualIncomeTax(5100000)).toBe(1227200);
  });
  it('takes the standard deduction from salary', () => {
    expect(taxForYear({ regime: 'NEW', age: 30, grossSalary: 1275000, professionalTax: 2400, employeePf: 21600, declared80C: 0, otherDeductions: 0, hasPan: true }))
      .toEqual({ taxableIncome: 1200000, annualTax: 0 });
  });
  it('takes 20% when there is no PAN', () => {
    expect(taxForYear({ regime: 'NEW', age: 30, grossSalary: 1675000, professionalTax: 0, employeePf: 0, declared80C: 0, otherDeductions: 0, hasPan: false }).annualTax).toBe(320000);
  });
});

describe('income tax (old regime)', () => {
  it('applies the rebate up to 5 lakh', () => {
    expect(annualIncomeTax(500000, 'OLD')).toBe(0);
  });
  it('uses the old slabs', () => {
    expect(annualIncomeTax(800000, 'OLD')).toBe(75400);
    expect(annualIncomeTax(1500000, 'OLD')).toBe(273000);
  });
});

describe('financial year', () => {
  it('runs April to March', () => {
    expect(financialYear(new Date('2026-11-30')).label).toBe('2026-27');
    expect(financialYear(new Date('2027-02-28')).label).toBe('2026-27');
    expect(financialYear(new Date('2026-03-31')).label).toBe('2025-26');
  });
});

describe('HRA exemption (old regime)', () => {
  it('is the least of HRA, rent less 10% of basic, and 50% of basic in a listed city', () => {
    expect(hraExemption({ hraReceived: 240000, basicSalary: 400000, rentPaid: 360000, city: 'Bengaluru' })).toBe(200000);
  });
  it('uses 40% of basic elsewhere', () => {
    expect(hraExemption({ hraReceived: 240000, basicSalary: 400000, rentPaid: 360000, city: 'Jaipur' })).toBe(160000);
  });
  it('is limited by rent paid', () => {
    expect(hraExemption({ hraReceived: 240000, basicSalary: 400000, rentPaid: 100000, city: 'Pune' })).toBe(60000);
  });
  it('is nil without rent', () => {
    expect(hraExemption({ hraReceived: 240000, basicSalary: 400000, rentPaid: 0, city: 'Pune' })).toBe(0);
  });
  it('lowers old-regime tax', () => {
    const base = { regime: 'OLD' as const, age: 30, grossSalary: 1500000, professionalTax: 2400, employeePf: 21600, declared80C: 0, otherDeductions: 0, hasPan: true };
    expect(taxForYear({ ...base, hraExemption: 200000 }).annualTax).toBeLessThan(taxForYear(base).annualTax);
  });
});
