import { describe, expect, it } from 'vitest';
import { PayslipGenerator, type PayslipData } from '../src';

const data: PayslipData = {
  company: { name: 'Example Co', address: '1 Sample Road', city: 'Pune', state: 'MH', country: 'India', postalCode: '411001' },
  employee: { id: '1', employeeId: 'E1', firstName: 'Asha', lastName: 'Rao', email: 'asha@example.test', department: 'Support', designation: 'Lead', dateOfJoining: new Date(2024, 1, 1) },
  payPeriod: { startDate: new Date(2030, 0, 1), endDate: new Date(2030, 0, 31), payDate: new Date(2030, 0, 31), workingDays: 23, presentDays: 22, leaveDays: 1, holidays: 1 },
  earnings: { basic: 50000, allowances: [{ name: 'House rent', code: 'HRA', amount: 20000, type: 'FIXED', taxable: true }], bonuses: [], overtime: { hours: 0, rate: 0, amount: 0 }, reimbursements: [], otherEarnings: [], grossEarnings: 70000 },
  deductions: { taxes: [{ name: 'Income tax', code: 'TDS', amount: 5000 }], statutory: [], benefits: [], loans: [], otherDeductions: [], totalDeductions: 5000 },
  netPay: 65000,
  payslipNumber: 'PS-1',
  generatedAt: new Date(2030, 0, 31),
  status: 'FINAL',
};

describe('payslips', () => {
  it('makes a PDF', async () => {
    const pdf = await new PayslipGenerator().generatePDF(data, { compression: false } as any);
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    expect(pdf.toString('latin1')).toContain('/Type /Page');
    expect(pdf.length).toBeGreaterThan(1500);
  });

  it('makes a PDF for someone with no allowances or deductions', async () => {
    const plain: PayslipData = {
      ...data,
      earnings: { ...data.earnings, allowances: [], grossEarnings: 50000 },
      deductions: { ...data.deductions, taxes: [], totalDeductions: 0 },
      netPay: 50000,
    };
    const pdf = await new PayslipGenerator().generatePDF(plain);
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
  });

  it('fills in a template and escapes what people typed', () => {
    const generator = new PayslipGenerator();
    const html = generator.generateHTML(
      { ...data, employee: { ...data.employee, lastName: '<b>Rao</b>' } },
      { customTemplate: '<p>{{employee.firstName}} {{employee.lastName}}: {{netPay}}</p>' },
    );
    expect(html).toBe('<p>Asha &lt;b&gt;Rao&lt;/b&gt;: 65000</p>');
  });

  it('says which template is missing', () => {
    expect(() => new PayslipGenerator().generateHTML(data, { template: 'nope' as any })).toThrow(/nope/);
  });
});
