/**
 * PDF Payslip Generator Service
 * Generates professional payslips in PDF format
 */

import * as PDFDocumentModule from 'pdfkit';
import * as Handlebars from 'handlebars';
import { format } from 'date-fns';
import * as numeralModule from 'numeral';
import * as fs from 'fs';
import * as path from 'path';
import { Readable } from 'stream';

// Handle default exports
const PDFDocument = (PDFDocumentModule as any).default || PDFDocumentModule;
const numeral = (numeralModule as any).default || numeralModule;

import {
  PayslipData,
  PayslipTemplateOptions,
  DEFAULT_TEMPLATE_OPTIONS,
  COUNTRY_CONFIGS,
} from './types';

// Register Handlebars helpers
Handlebars.registerHelper('formatDate', (date: Date | string, formatStr: string) => {
  if (!date) return '';
  const d = typeof date === 'string' ? new Date(date) : date;
  return format(d, formatStr);
});

Handlebars.registerHelper('formatCurrency', function(this: any, amount: number) {
  const options = this.options || DEFAULT_TEMPLATE_OPTIONS;
  const symbol = options?.currencySymbol || '$';
  return `${symbol}${numeral(amount).format('0,0.00')}`;
});

Handlebars.registerHelper('maskAccountNumber', (accountNumber: string) => {
  if (!accountNumber) return '';
  const visible = 4;
  const masked = accountNumber.slice(0, -visible).replace(/./g, '*');
  return masked + accountNumber.slice(-visible);
});

Handlebars.registerHelper('toLowerCase', (str: string) => {
  return str?.toLowerCase() || '';
});

Handlebars.registerHelper('amountInWords', (amount: number) => {
  return numberToWords(amount);
});

// Number to words converter
function numberToWords(num: number): string {
  const ones = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
  const teens = ['Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];

  if (num === 0) return 'Zero';

  const convertLessThanThousand = (n: number): string => {
    if (n === 0) return '';
    if (n < 10) return ones[n];
    if (n < 20) return teens[n - 10];
    if (n < 100) return tens[Math.floor(n / 10)] + (n % 10 ? ' ' + ones[n % 10] : '');
    return ones[Math.floor(n / 100)] + ' Hundred' + (n % 100 ? ' ' + convertLessThanThousand(n % 100) : '');
  };

  const parts: string[] = [];
  const intPart = Math.floor(num);
  const decPart = Math.round((num - intPart) * 100);

  if (intPart >= 1000000) {
    parts.push(convertLessThanThousand(Math.floor(intPart / 1000000)) + ' Million');
  }
  if (intPart >= 1000) {
    const thousands = Math.floor((intPart % 1000000) / 1000);
    if (thousands > 0) parts.push(convertLessThanThousand(thousands) + ' Thousand');
  }
  const remainder = intPart % 1000;
  if (remainder > 0) parts.push(convertLessThanThousand(remainder));

  let result = parts.join(' ');
  if (decPart > 0) {
    result += ' and ' + convertLessThanThousand(decPart) + '/100';
  }
  
  return result + ' Only';
}

export interface GeneratorOptions {
  outputFormat: 'pdf' | 'html';
  saveToFile?: boolean;
  outputPath?: string;
  compression?: boolean;
}

export interface BatchGenerateOptions extends GeneratorOptions {
  parallelLimit?: number;
  onProgress?: (current: number, total: number, employeeId: string) => void;
  onError?: (employeeId: string, error: Error) => void;
}

export interface BatchResult {
  successful: Array<{ employeeId: string; path?: string; buffer?: Buffer }>;
  failed: Array<{ employeeId: string; error: string }>;
  totalGenerated: number;
  totalFailed: number;
}

export class PayslipGenerator {
  private templates: Map<string, Handlebars.TemplateDelegate> = new Map();
  private defaultOptions: PayslipTemplateOptions;

  constructor(options?: Partial<PayslipTemplateOptions>) {
    this.defaultOptions = { ...DEFAULT_TEMPLATE_OPTIONS, ...options };
    this.loadTemplates();
  }

  private loadTemplates(): void {
    const templatesDir = path.join(__dirname, 'templates');
    const templateFiles = ['standard', 'detailed', 'compact'];

    for (const templateName of templateFiles) {
      const templatePath = path.join(templatesDir, `${templateName}.hbs`);
      if (fs.existsSync(templatePath)) {
        const templateSource = fs.readFileSync(templatePath, 'utf-8');
        this.templates.set(templateName, Handlebars.compile(templateSource));
      }
    }
  }

  /**
   * Register a custom template
   */
  registerTemplate(name: string, source: string): void {
    this.templates.set(name, Handlebars.compile(source));
  }

  /**
   * Generate HTML payslip
   */
  generateHTML(data: PayslipData, options?: Partial<PayslipTemplateOptions>): string {
    const mergedOptions = { ...this.defaultOptions, ...options };
    const templateName = mergedOptions.customTemplate ? 'custom' : mergedOptions.template;
    
    // Use custom template if provided
    if (mergedOptions.customTemplate) {
      this.registerTemplate('custom', mergedOptions.customTemplate);
    }

    const template = this.templates.get(templateName);
    if (!template) {
      throw new Error(`Template '${templateName}' not found`);
    }

    // Prepare context with options for helpers
    const context = {
      ...data,
      options: mergedOptions,
    };

    return template(context);
  }

  /**
   * Generate PDF payslip
   */
  async generatePDF(
    data: PayslipData,
    options?: Partial<PayslipTemplateOptions & GeneratorOptions>
  ): Promise<Buffer> {
    const mergedOptions = { ...this.defaultOptions, ...options };
    
    return new Promise((resolve, reject) => {
      try {
        const doc = new PDFDocument({
          size: 'A4',
          margin: 40,
          info: {
            Title: `Payslip - ${data.employee.firstName} ${data.employee.lastName}`,
            Author: data.company.name,
            Subject: `Payslip for ${format(data.payPeriod.endDate, 'MMMM yyyy')}`,
            Creator: 'Super CRM Payslip Generator',
          },
          compress: options?.compression !== false,
        });

        const chunks: Buffer[] = [];
        doc.on('data', (chunk) => chunks.push(chunk));
        doc.on('end', () => resolve(Buffer.concat(chunks)));
        doc.on('error', reject);

        // Generate PDF content
        this.renderPDFContent(doc, data, mergedOptions);

        doc.end();
      } catch (error) {
        reject(error);
      }
    });
  }

  /**
   * Render PDF content using PDFKit
   */
  private renderPDFContent(
    doc: PDFKit.PDFDocument,
    data: PayslipData,
    options: PayslipTemplateOptions
  ): void {
    const { company, employee, payPeriod, earnings, deductions, netPay } = data;
    const pageWidth = doc.page.width - 80;
    const currencySymbol = options.currencySymbol;

    // Colors
    const primaryColor = '#1e40af';
    const textColor = '#333333';
    const lightGray = '#f8fafc';
    const borderColor = '#e2e8f0';

    // Helper functions
    const formatMoney = (amount: number) =>
      `${currencySymbol}${new Intl.NumberFormat(options.locale || 'en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(amount || 0)}`;
    const formatDate = (date: Date) => format(date, options.dateFormat);

    // Header
    doc.fontSize(18).fillColor(primaryColor).text(company.name, { continued: false });
    doc.fontSize(9).fillColor('#666666').text(company.address);
    doc.text(`${company.city}, ${company.state} ${company.postalCode}`);
    doc.text(company.country);
    if (company.taxId) doc.text(`Tax ID: ${company.taxId}`);

    // Payslip Title
    doc.fontSize(24).fillColor(primaryColor).text('PAYSLIP', 400, 40, { align: 'right' });
    doc.fontSize(10).fillColor('#666666').text(data.payslipNumber, { align: 'right' });
    
    // Status badge
    const statusColor = data.status === 'FINAL' ? '#166534' : '#92400e';
    doc.fontSize(9).fillColor(statusColor).text(data.status, { align: 'right' });

    // Separator line
    doc.moveTo(40, 130).lineTo(555, 130).strokeColor(primaryColor).lineWidth(2).stroke();

    // Employee & Pay Period Info boxes
    let yPos = 150;

    // Employee Details Box
    doc.rect(40, yPos, 250, 120).fill(lightGray);
    doc.fillColor(primaryColor).fontSize(11).text('Employee Details', 50, yPos + 10);
    doc.moveTo(50, yPos + 25).lineTo(280, yPos + 25).strokeColor(borderColor).lineWidth(1).stroke();

    doc.fillColor(textColor).fontSize(9);
    const empDetails = [
      ['Name', `${employee.firstName} ${employee.lastName}`],
      ['Employee ID', employee.employeeId],
      ['Department', employee.department],
      ['Designation', employee.designation],
    ];
    if (employee.taxId) empDetails.push(['Tax ID', employee.taxId]);

    let detailY = yPos + 35;
    empDetails.forEach(([label, value]) => {
      doc.fillColor('#64748b').text(label, 50, detailY);
      doc.fillColor(textColor).text(value, 150, detailY);
      detailY += 15;
    });

    // Pay Period Box
    doc.rect(305, yPos, 250, 120).fill(lightGray);
    doc.fillColor(primaryColor).fontSize(11).text('Pay Period', 315, yPos + 10);
    doc.moveTo(315, yPos + 25).lineTo(545, yPos + 25).strokeColor(borderColor).lineWidth(1).stroke();

    const payDetails = [
      ['Period', `${format(payPeriod.startDate, 'dd MMM')} - ${format(payPeriod.endDate, 'dd MMM yyyy')}`],
      ['Pay Date', formatDate(payPeriod.payDate)],
      ['Working Days', payPeriod.workingDays.toString()],
      ['Days Present', payPeriod.presentDays.toString()],
      ['Leave Days', payPeriod.leaveDays.toString()],
    ];

    detailY = yPos + 35;
    payDetails.forEach(([label, value]) => {
      doc.fillColor('#64748b').text(label, 315, detailY);
      doc.fillColor(textColor).text(value, 415, detailY);
      detailY += 15;
    });

    // Earnings & Deductions Tables
    yPos = 290;

    // Earnings Section
    doc.rect(40, yPos, 12, 20).fill(primaryColor);
    doc.fillColor(primaryColor).fontSize(12).text('Earnings', 60, yPos + 4);
    yPos += 30;

    // Earnings table header
    doc.fontSize(9).fillColor('#475569');
    doc.rect(40, yPos, pageWidth / 2 - 10, 18).fill(lightGray);
    doc.text('Component', 50, yPos + 5);
    doc.text('Amount', 220, yPos + 5, { align: 'right' });
    yPos += 20;

    // Earnings rows
    doc.fillColor(textColor);
    const earningsRows: [string, number][] = [
      ['Basic Salary', earnings.basic],
      ...earnings.allowances.map(a => [a.name, a.amount] as [string, number]),
      ...earnings.bonuses.map(b => [b.name, b.amount] as [string, number]),
    ];
    if (earnings.overtime.amount > 0) {
      earningsRows.push([`Overtime (${earnings.overtime.hours} hrs)`, earnings.overtime.amount]);
    }
    earnings.reimbursements.forEach(r => earningsRows.push([r.name, r.amount]));
    earnings.otherEarnings.forEach(e => earningsRows.push([e.name, e.amount]));

    earningsRows.forEach(([name, amount]) => {
      doc.text(name, 50, yPos);
      doc.fillColor('#166534').text(formatMoney(amount), 130, yPos, { width: 120, align: 'right' });
      doc.fillColor(textColor);
      doc.moveTo(40, yPos + 14).lineTo(270, yPos + 14).strokeColor(borderColor).lineWidth(0.5).stroke();
      yPos += 18;
    });

    // Gross Earnings
    doc.rect(40, yPos, pageWidth / 2 - 10, 22).fill(lightGray);
    doc.fontSize(10).fillColor(primaryColor).text('Gross Earnings', 50, yPos + 6);
    doc.fillColor('#166534').text(formatMoney(earnings.grossEarnings), 130, yPos + 6, { width: 120, align: 'right' });

    // Deductions Section (right column)
    let deductY = 290;
    doc.rect(295, deductY, 12, 20).fill('#dc2626');
    doc.fillColor('#dc2626').fontSize(12).text('Deductions', 315, deductY + 4);
    deductY += 30;

    // Deductions table header
    doc.fontSize(9).fillColor('#475569');
    doc.rect(295, deductY, pageWidth / 2 - 10, 18).fill(lightGray);
    doc.text('Component', 305, deductY + 5);
    doc.text('Amount', 475, deductY + 5, { align: 'right' });
    deductY += 20;

    // Deductions rows
    doc.fillColor(textColor);
    const deductionRows: [string, number][] = [
      ...deductions.taxes.map(t => [t.name, t.amount] as [string, number]),
      ...deductions.statutory.map(s => [s.name, s.employeeContribution] as [string, number]),
      ...deductions.benefits.map(b => [b.name, b.amount] as [string, number]),
      ...deductions.loans.map(l => [`${l.name} (EMI ${l.currentInstallment}/${l.totalInstallments})`, l.emiAmount] as [string, number]),
      ...deductions.otherDeductions.map(d => [d.name, d.amount] as [string, number]),
    ];

    deductionRows.forEach(([name, amount]) => {
      doc.text(name, 305, deductY);
      doc.fillColor('#dc2626').text(formatMoney(amount), 385, deductY, { width: 120, align: 'right' });
      doc.fillColor(textColor);
      doc.moveTo(295, deductY + 14).lineTo(525, deductY + 14).strokeColor(borderColor).lineWidth(0.5).stroke();
      deductY += 18;
    });

    // Total Deductions
    doc.rect(295, deductY, pageWidth / 2 - 10, 22).fill(lightGray);
    doc.fontSize(10).fillColor('#dc2626').text('Total Deductions', 305, deductY + 6);
    doc.text(formatMoney(deductions.totalDeductions), 385, deductY + 6, { width: 120, align: 'right' });

    // Net Pay Box
    const netPayY = Math.max(yPos, deductY) + 40;
    
    // Gradient effect for net pay box
    doc.rect(40, netPayY, pageWidth, 70).fill(primaryColor);
    
    doc.fillColor('white').fontSize(12).text('NET PAY', 60, netPayY + 15);
    doc.fontSize(28).text(formatMoney(netPay), 60, netPayY + 32);
    doc.fontSize(9).text(numberToWords(netPay), 300, netPayY + 45, { width: 230, align: 'right' });

    // YTD Summary
    if (options.showYTDSummary && data.ytdSummary) {
      const ytdY = netPayY + 90;
      doc.rect(40, ytdY, pageWidth, 50).fill('#fefce8').stroke('#fef08a');
      doc.fillColor('#854d0e').fontSize(11).text('Year-to-Date Summary', 50, ytdY + 8);
      
      const ytdItems = [
        ['Gross', formatMoney(data.ytdSummary.grossEarnings)],
        ['Deductions', formatMoney(data.ytdSummary.totalDeductions)],
        ['Net', formatMoney(data.ytdSummary.netPay)],
        ['Tax', formatMoney(data.ytdSummary.taxPaid)],
      ];
      
      let ytdX = 60;
      doc.fontSize(9);
      ytdItems.forEach(([label, value]) => {
        doc.fillColor('#a16207').text(label, ytdX, ytdY + 25);
        doc.fillColor('#854d0e').text(value, ytdX, ytdY + 36);
        ytdX += 120;
      });
    }

    // Leave Balances
    if (options.showLeaveBalances && data.leaveBalances && data.leaveBalances.length > 0) {
      const leaveY = netPayY + (data.ytdSummary ? 155 : 90);
      doc.fillColor(primaryColor).fontSize(11).text('Leave Balances', 50, leaveY);
      
      let leaveX = 50;
      data.leaveBalances.forEach(leave => {
        doc.rect(leaveX, leaveY + 15, 100, 45).fill(lightGray).stroke(borderColor);
        doc.fillColor('#64748b').fontSize(8).text(leave.type, leaveX + 10, leaveY + 22);
        doc.fillColor(primaryColor).fontSize(16).text(leave.balance.toString(), leaveX + 10, leaveY + 32);
        doc.fillColor('#94a3b8').fontSize(7).text(`Used: ${leave.used}/${leave.allocated}`, leaveX + 10, leaveY + 50);
        leaveX += 110;
      });
    }

    // Footer
    const footerY = doc.page.height - 60;
    doc.moveTo(40, footerY).lineTo(555, footerY).strokeColor(borderColor).lineWidth(1).stroke();
    doc.fillColor('#94a3b8').fontSize(8);
    doc.text('This is a computer-generated payslip and does not require a signature.', 40, footerY + 10);
    doc.text(`Generated on ${format(data.generatedAt, 'dd MMM yyyy HH:mm')}`, 400, footerY + 10, { align: 'right' });
  }

  /**
   * Generate payslip and save to file
   */
  async generateAndSave(
    data: PayslipData,
    outputPath: string,
    options?: Partial<PayslipTemplateOptions & GeneratorOptions>
  ): Promise<string> {
    const outputFormat = options?.outputFormat || 'pdf';
    const ext = outputFormat === 'pdf' ? '.pdf' : '.html';
    const filename = `payslip_${data.employee.employeeId}_${format(data.payPeriod.endDate, 'yyyy-MM')}_${Date.now()}${ext}`;
    const fullPath = path.join(outputPath, filename);

    // Ensure directory exists
    fs.mkdirSync(outputPath, { recursive: true });

    if (outputFormat === 'pdf') {
      const buffer = await this.generatePDF(data, options);
      fs.writeFileSync(fullPath, buffer);
    } else {
      const html = this.generateHTML(data, options);
      fs.writeFileSync(fullPath, html, 'utf-8');
    }

    return fullPath;
  }

  /**
   * Generate payslips for multiple employees in batch
   */
  async generateBatch(
    payslips: PayslipData[],
    options?: BatchGenerateOptions
  ): Promise<BatchResult> {
    const result: BatchResult = {
      successful: [],
      failed: [],
      totalGenerated: 0,
      totalFailed: 0,
    };

    const parallelLimit = options?.parallelLimit || 5;
    const outputFormat = options?.outputFormat || 'pdf';

    // Process in batches
    for (let i = 0; i < payslips.length; i += parallelLimit) {
      const batch = payslips.slice(i, i + parallelLimit);
      
      const promises = batch.map(async (data) => {
        try {
          if (options?.onProgress) {
            options.onProgress(i + 1, payslips.length, data.employee.employeeId);
          }

          if (options?.saveToFile && options?.outputPath) {
            const filepath = await this.generateAndSave(data, options.outputPath, options as Partial<PayslipTemplateOptions & GeneratorOptions>);
            return { employeeId: data.employee.employeeId, path: filepath };
          } else if (outputFormat === 'pdf') {
            const buffer = await this.generatePDF(data, options as Partial<PayslipTemplateOptions>);
            return { employeeId: data.employee.employeeId, buffer };
          } else {
            const html = this.generateHTML(data, options as Partial<PayslipTemplateOptions>);
            return { employeeId: data.employee.employeeId, buffer: Buffer.from(html) };
          }
        } catch (error) {
          if (options?.onError) {
            options.onError(data.employee.employeeId, error as Error);
          }
          throw { employeeId: data.employee.employeeId, error };
        }
      });

      const results = await Promise.allSettled(promises);

      results.forEach((r) => {
        if (r.status === 'fulfilled') {
          result.successful.push(r.value);
          result.totalGenerated++;
        } else {
          result.failed.push({
            employeeId: r.reason.employeeId,
            error: r.reason.error?.message || 'Unknown error',
          });
          result.totalFailed++;
        }
      });
    }

    return result;
  }

  /**
   * Get a readable stream for the PDF
   */
  async generatePDFStream(
    data: PayslipData,
    options?: Partial<PayslipTemplateOptions>
  ): Promise<Readable> {
    const buffer = await this.generatePDF(data, options);
    return Readable.from(buffer);
  }

  /**
   * Calculate payslip totals from raw salary data
   */
  static calculatePayslip(
    basicSalary: number,
    allowances: Array<{ name: string; code: string; amount: number; taxable: boolean }>,
    deductions: Array<{ name: string; amount: number; type: string }>,
    overtimeHours: number = 0,
    overtimeRate: number = 0
  ): { grossEarnings: number; totalDeductions: number; netPay: number } {
    const overtimeAmount = overtimeHours * overtimeRate;
    const totalAllowances = allowances.reduce((sum, a) => sum + a.amount, 0);
    const grossEarnings = basicSalary + totalAllowances + overtimeAmount;
    
    const totalDeductions = deductions.reduce((sum, d) => sum + d.amount, 0);
    const netPay = grossEarnings - totalDeductions;

    return { grossEarnings, totalDeductions, netPay };
  }
}

export default PayslipGenerator;
