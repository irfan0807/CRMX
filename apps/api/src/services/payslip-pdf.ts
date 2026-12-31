import { PayslipGenerator, type PayslipData } from '@super-crm/payslip-generator';

/** Turns a stored payslip into a PDF the employee can download. Figures come only from the payslip itself. */

const generator = new PayslipGenerator({
  locale: 'en-IN',
  currency: 'INR',
  // pdfkit's built-in fonts have no rupee sign, so the PDF writes "Rs."
  currencySymbol: 'Rs. ',
  dateFormat: 'dd MMM yyyy',
} as any);

type Line = { name?: string; amount?: number };

const isTax = (name: string) => /income tax|tds/i.test(name);
const isStatutory = (name: string) => /provident|\bpf\b|esi|professional tax/i.test(name);
const code = (name: string) => name.replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '').toUpperCase().slice(0, 12) || 'OTHER';

/** Shows only the last four digits of an account number. */
function mask(value?: string): string | undefined {
  if (!value) return undefined;
  const digits = String(value).replace(/\s+/g, '');
  return digits.length <= 4 ? digits : `XXXX${digits.slice(-4)}`;
}

function workingDaysBetween(start: Date, end: Date): number {
  let n = 0;
  const d = new Date(start);
  while (d <= end) {
    const day = d.getDay();
    if (day !== 0 && day !== 6) n += 1;
    d.setDate(d.getDate() + 1);
  }
  return n;
}

export async function buildPayslipPdf(payslip: any, employee: any, tenant: any): Promise<{ buffer: Buffer; filename: string }> {
  const start = new Date(payslip.payPeriodStart);
  const end = new Date(payslip.payPeriodEnd);
  const earningsLines: Line[] = payslip.earnings || [];
  const deductionLines: Line[] = payslip.deductions || [];

  const basicLine = earningsLines.find((e) => /^basic/i.test(String(e.name || '')));
  const basic = Math.round(Number(basicLine?.amount ?? payslip.basicSalary ?? 0));
  const otherEarnings = earningsLines.filter((e) => e !== basicLine && Number(e.amount) > 0);

  const workingDays = workingDaysBetween(start, end);
  const lop = Number(payslip.lossOfPayDays || 0);
  const paidDays = Number(payslip.paidDays ?? workingDays - lop);
  const addr = tenant.billingAddress || tenant.settings?.address || {};

  const data: PayslipData = {
    company: {
      name: tenant.name,
      address: addr.line1 || addr.street || '',
      city: addr.city || '',
      state: addr.state || '',
      country: addr.country || 'India',
      postalCode: addr.postalCode || addr.pincode || '',
      email: tenant.billingEmail,
    },
    employee: {
      id: String(employee._id),
      employeeId: employee.employeeNumber,
      firstName: employee.firstName,
      lastName: employee.lastName,
      email: employee.email,
      department: employee.departmentId?.name || '',
      designation: employee.designationId?.title || '',
      dateOfJoining: employee.hireDate ? new Date(employee.hireDate) : start,
      taxId: employee.taxId,
      bankName: employee.bankName,
      accountNumber: mask(employee.bankAccountNumber),
    } as any,
    payPeriod: {
      startDate: start,
      endDate: end,
      payDate: payslip.paidAt ? new Date(payslip.paidAt) : end,
      workingDays,
      presentDays: Math.max(0, paidDays),
      leaveDays: lop,
      holidays: 0,
    },
    earnings: {
      basic,
      allowances: otherEarnings.map((e) => ({ name: String(e.name), code: code(String(e.name)), amount: Math.round(Number(e.amount)), type: 'FIXED' as const, taxable: true })),
      bonuses: [],
      overtime: { hours: 0, rate: 0, amount: 0 },
      reimbursements: [],
      otherEarnings: [],
      grossEarnings: Math.round(Number(payslip.grossSalary || 0)),
    },
    deductions: {
      taxes: deductionLines.filter((d) => isTax(String(d.name))).map((d) => ({ name: String(d.name), code: 'TDS', amount: Math.round(Number(d.amount)) })),
      statutory: deductionLines.filter((d) => !isTax(String(d.name)) && isStatutory(String(d.name))).map((d) => ({ name: String(d.name), code: code(String(d.name)), employeeContribution: Math.round(Number(d.amount)), employerContribution: 0 })),
      benefits: [],
      loans: [],
      otherDeductions: deductionLines.filter((d) => !isTax(String(d.name)) && !isStatutory(String(d.name))).map((d) => ({ name: String(d.name), amount: Math.round(Number(d.amount)) })),
      totalDeductions: Math.round(Number(payslip.totalDeductions || 0)),
    },
    netPay: Math.round(Number(payslip.netSalary || 0)),
    payslipNumber: `PS-${start.getFullYear()}${String(start.getMonth() + 1).padStart(2, '0')}-${employee.employeeNumber}`,
    generatedAt: new Date(),
    status: payslip.status === 'PAID' || payslip.status === 'APPROVED' ? 'FINAL' : 'DRAFT',
  };

  const buffer = await generator.generatePDF(data);
  const period = `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, '0')}`;
  const safeNumber = String(employee.employeeNumber || 'employee').replace(/[^A-Za-z0-9_-]/g, '');
  return { buffer: Buffer.from(buffer), filename: `payslip-${safeNumber}-${period}.pdf` };
}
