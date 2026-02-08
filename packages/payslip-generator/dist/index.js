var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/index.ts
var index_exports = {};
__export(index_exports, {
  COUNTRY_CONFIGS: () => COUNTRY_CONFIGS,
  DEFAULT_TEMPLATE_OPTIONS: () => DEFAULT_TEMPLATE_OPTIONS,
  PayslipGenerator: () => PayslipGenerator,
  default: () => index_default
});
module.exports = __toCommonJS(index_exports);

// src/generator.ts
var PDFDocumentModule = __toESM(require("pdfkit"));
var Handlebars = __toESM(require("handlebars"));
var import_date_fns = require("date-fns");
var numeralModule = __toESM(require("numeral"));
var fs = __toESM(require("fs"));
var path = __toESM(require("path"));
var import_stream = require("stream");

// src/types.ts
var DEFAULT_TEMPLATE_OPTIONS = {
  template: "standard",
  locale: "en-US",
  currency: "USD",
  currencySymbol: "$",
  dateFormat: "MMM dd, yyyy",
  showCompanyLogo: true,
  showBankDetails: true,
  showLeaveBalances: true,
  showYTDSummary: true,
  showEmployerContributions: true
};
var COUNTRY_CONFIGS = {
  US: {
    code: "US",
    name: "United States",
    currency: "USD",
    currencySymbol: "$",
    dateFormat: "MM/dd/yyyy",
    taxName: "Federal Income Tax",
    statutoryDeductions: [
      { name: "Social Security", code: "FICA_SS", description: "Social Security Tax" },
      { name: "Medicare", code: "FICA_MED", description: "Medicare Tax" },
      { name: "State Tax", code: "STATE_TAX", description: "State Income Tax" }
    ]
  },
  IN: {
    code: "IN",
    name: "India",
    currency: "INR",
    currencySymbol: "\u20B9",
    dateFormat: "dd/MM/yyyy",
    taxName: "Income Tax (TDS)",
    statutoryDeductions: [
      { name: "Provident Fund", code: "PF", description: "Employee Provident Fund" },
      { name: "ESI", code: "ESI", description: "Employee State Insurance" },
      { name: "Professional Tax", code: "PT", description: "Professional Tax" }
    ]
  },
  UK: {
    code: "UK",
    name: "United Kingdom",
    currency: "GBP",
    currencySymbol: "\xA3",
    dateFormat: "dd/MM/yyyy",
    taxName: "PAYE Income Tax",
    statutoryDeductions: [
      { name: "National Insurance", code: "NI", description: "National Insurance Contributions" },
      { name: "Pension", code: "PENSION", description: "Workplace Pension" },
      { name: "Student Loan", code: "SL", description: "Student Loan Repayment" }
    ]
  },
  AE: {
    code: "AE",
    name: "United Arab Emirates",
    currency: "AED",
    currencySymbol: "\u062F.\u0625",
    dateFormat: "dd/MM/yyyy",
    taxName: "N/A",
    statutoryDeductions: [
      { name: "GPSSA", code: "GPSSA", description: "General Pension & Social Security Authority" }
    ]
  }
};

// src/generator.ts
var PDFDocument = PDFDocumentModule.default || PDFDocumentModule;
var numeral = numeralModule.default || numeralModule;
Handlebars.registerHelper("formatDate", (date, formatStr) => {
  if (!date) return "";
  const d = typeof date === "string" ? new Date(date) : date;
  return (0, import_date_fns.format)(d, formatStr);
});
Handlebars.registerHelper("formatCurrency", function(amount) {
  const options = this.options || DEFAULT_TEMPLATE_OPTIONS;
  const symbol = (options == null ? void 0 : options.currencySymbol) || "$";
  return `${symbol}${numeral(amount).format("0,0.00")}`;
});
Handlebars.registerHelper("maskAccountNumber", (accountNumber) => {
  if (!accountNumber) return "";
  const visible = 4;
  const masked = accountNumber.slice(0, -visible).replace(/./g, "*");
  return masked + accountNumber.slice(-visible);
});
Handlebars.registerHelper("toLowerCase", (str) => {
  return (str == null ? void 0 : str.toLowerCase()) || "";
});
Handlebars.registerHelper("amountInWords", (amount) => {
  return numberToWords(amount);
});
function numberToWords(num) {
  const ones = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine"];
  const tens = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
  const teens = ["Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
  if (num === 0) return "Zero";
  const convertLessThanThousand = (n) => {
    if (n === 0) return "";
    if (n < 10) return ones[n];
    if (n < 20) return teens[n - 10];
    if (n < 100) return tens[Math.floor(n / 10)] + (n % 10 ? " " + ones[n % 10] : "");
    return ones[Math.floor(n / 100)] + " Hundred" + (n % 100 ? " " + convertLessThanThousand(n % 100) : "");
  };
  const parts = [];
  const intPart = Math.floor(num);
  const decPart = Math.round((num - intPart) * 100);
  if (intPart >= 1e6) {
    parts.push(convertLessThanThousand(Math.floor(intPart / 1e6)) + " Million");
  }
  if (intPart >= 1e3) {
    const thousands = Math.floor(intPart % 1e6 / 1e3);
    if (thousands > 0) parts.push(convertLessThanThousand(thousands) + " Thousand");
  }
  const remainder = intPart % 1e3;
  if (remainder > 0) parts.push(convertLessThanThousand(remainder));
  let result = parts.join(" ");
  if (decPart > 0) {
    result += " and " + convertLessThanThousand(decPart) + "/100";
  }
  return result + " Only";
}
var PayslipGenerator = class {
  templates = /* @__PURE__ */ new Map();
  defaultOptions;
  constructor(options) {
    this.defaultOptions = { ...DEFAULT_TEMPLATE_OPTIONS, ...options };
    this.loadTemplates();
  }
  loadTemplates() {
    const templatesDir = path.join(__dirname, "templates");
    const templateFiles = ["standard", "detailed", "compact"];
    for (const templateName of templateFiles) {
      const templatePath = path.join(templatesDir, `${templateName}.hbs`);
      if (fs.existsSync(templatePath)) {
        const templateSource = fs.readFileSync(templatePath, "utf-8");
        this.templates.set(templateName, Handlebars.compile(templateSource));
      }
    }
  }
  /**
   * Register a custom template
   */
  registerTemplate(name, source) {
    this.templates.set(name, Handlebars.compile(source));
  }
  /**
   * Generate HTML payslip
   */
  generateHTML(data, options) {
    const mergedOptions = { ...this.defaultOptions, ...options };
    const templateName = mergedOptions.customTemplate ? "custom" : mergedOptions.template;
    if (mergedOptions.customTemplate) {
      this.registerTemplate("custom", mergedOptions.customTemplate);
    }
    const template = this.templates.get(templateName);
    if (!template) {
      throw new Error(`Template '${templateName}' not found`);
    }
    const context = {
      ...data,
      options: mergedOptions
    };
    return template(context);
  }
  /**
   * Generate PDF payslip
   */
  async generatePDF(data, options) {
    const mergedOptions = { ...this.defaultOptions, ...options };
    return new Promise((resolve, reject) => {
      try {
        const doc = new PDFDocument({
          size: "A4",
          margin: 40,
          info: {
            Title: `Payslip - ${data.employee.firstName} ${data.employee.lastName}`,
            Author: data.company.name,
            Subject: `Payslip for ${(0, import_date_fns.format)(data.payPeriod.endDate, "MMMM yyyy")}`,
            Creator: "Super CRM Payslip Generator"
          },
          compress: (options == null ? void 0 : options.compression) !== false
        });
        const chunks = [];
        doc.on("data", (chunk) => chunks.push(chunk));
        doc.on("end", () => resolve(Buffer.concat(chunks)));
        doc.on("error", reject);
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
  renderPDFContent(doc, data, options) {
    const { company, employee, payPeriod, earnings, deductions, netPay } = data;
    const pageWidth = doc.page.width - 80;
    const currencySymbol = options.currencySymbol;
    const primaryColor = "#1e40af";
    const textColor = "#333333";
    const lightGray = "#f8fafc";
    const borderColor = "#e2e8f0";
    const formatMoney = (amount) => `${currencySymbol}${numeral(amount).format("0,0.00")}`;
    const formatDate = (date) => (0, import_date_fns.format)(date, options.dateFormat);
    doc.fontSize(18).fillColor(primaryColor).text(company.name, { continued: false });
    doc.fontSize(9).fillColor("#666666").text(company.address);
    doc.text(`${company.city}, ${company.state} ${company.postalCode}`);
    doc.text(company.country);
    if (company.taxId) doc.text(`Tax ID: ${company.taxId}`);
    doc.fontSize(24).fillColor(primaryColor).text("PAYSLIP", 400, 40, { align: "right" });
    doc.fontSize(10).fillColor("#666666").text(data.payslipNumber, { align: "right" });
    const statusColor = data.status === "FINAL" ? "#166534" : "#92400e";
    doc.fontSize(9).fillColor(statusColor).text(data.status, { align: "right" });
    doc.moveTo(40, 130).lineTo(555, 130).strokeColor(primaryColor).lineWidth(2).stroke();
    let yPos = 150;
    doc.rect(40, yPos, 250, 120).fill(lightGray);
    doc.fillColor(primaryColor).fontSize(11).text("Employee Details", 50, yPos + 10);
    doc.moveTo(50, yPos + 25).lineTo(280, yPos + 25).strokeColor(borderColor).lineWidth(1).stroke();
    doc.fillColor(textColor).fontSize(9);
    const empDetails = [
      ["Name", `${employee.firstName} ${employee.lastName}`],
      ["Employee ID", employee.employeeId],
      ["Department", employee.department],
      ["Designation", employee.designation]
    ];
    if (employee.taxId) empDetails.push(["Tax ID", employee.taxId]);
    let detailY = yPos + 35;
    empDetails.forEach(([label, value]) => {
      doc.fillColor("#64748b").text(label, 50, detailY);
      doc.fillColor(textColor).text(value, 150, detailY);
      detailY += 15;
    });
    doc.rect(305, yPos, 250, 120).fill(lightGray);
    doc.fillColor(primaryColor).fontSize(11).text("Pay Period", 315, yPos + 10);
    doc.moveTo(315, yPos + 25).lineTo(545, yPos + 25).strokeColor(borderColor).lineWidth(1).stroke();
    const payDetails = [
      ["Period", `${formatDate(payPeriod.startDate)} - ${formatDate(payPeriod.endDate)}`],
      ["Pay Date", formatDate(payPeriod.payDate)],
      ["Working Days", payPeriod.workingDays.toString()],
      ["Days Present", payPeriod.presentDays.toString()],
      ["Leave Days", payPeriod.leaveDays.toString()]
    ];
    detailY = yPos + 35;
    payDetails.forEach(([label, value]) => {
      doc.fillColor("#64748b").text(label, 315, detailY);
      doc.fillColor(textColor).text(value, 415, detailY);
      detailY += 15;
    });
    yPos = 290;
    doc.rect(40, yPos, 12, 20).fill(primaryColor);
    doc.fillColor(primaryColor).fontSize(12).text("Earnings", 60, yPos + 4);
    yPos += 30;
    doc.fontSize(9).fillColor("#475569");
    doc.rect(40, yPos, pageWidth / 2 - 10, 18).fill(lightGray);
    doc.text("Component", 50, yPos + 5);
    doc.text("Amount", 220, yPos + 5, { align: "right" });
    yPos += 20;
    doc.fillColor(textColor);
    const earningsRows = [
      ["Basic Salary", earnings.basic],
      ...earnings.allowances.map((a) => [a.name, a.amount]),
      ...earnings.bonuses.map((b) => [b.name, b.amount])
    ];
    if (earnings.overtime.amount > 0) {
      earningsRows.push([`Overtime (${earnings.overtime.hours} hrs)`, earnings.overtime.amount]);
    }
    earnings.reimbursements.forEach((r) => earningsRows.push([r.name, r.amount]));
    earnings.otherEarnings.forEach((e) => earningsRows.push([e.name, e.amount]));
    earningsRows.forEach(([name, amount]) => {
      doc.text(name, 50, yPos);
      doc.fillColor("#166534").text(formatMoney(amount), 130, yPos, { width: 120, align: "right" });
      doc.fillColor(textColor);
      doc.moveTo(40, yPos + 14).lineTo(270, yPos + 14).strokeColor(borderColor).lineWidth(0.5).stroke();
      yPos += 18;
    });
    doc.rect(40, yPos, pageWidth / 2 - 10, 22).fill(lightGray);
    doc.fontSize(10).fillColor(primaryColor).text("Gross Earnings", 50, yPos + 6);
    doc.fillColor("#166534").text(formatMoney(earnings.grossEarnings), 130, yPos + 6, { width: 120, align: "right" });
    let deductY = 290;
    doc.rect(295, deductY, 12, 20).fill("#dc2626");
    doc.fillColor("#dc2626").fontSize(12).text("Deductions", 315, deductY + 4);
    deductY += 30;
    doc.fontSize(9).fillColor("#475569");
    doc.rect(295, deductY, pageWidth / 2 - 10, 18).fill(lightGray);
    doc.text("Component", 305, deductY + 5);
    doc.text("Amount", 475, deductY + 5, { align: "right" });
    deductY += 20;
    doc.fillColor(textColor);
    const deductionRows = [
      ...deductions.taxes.map((t) => [t.name, t.amount]),
      ...deductions.statutory.map((s) => [s.name, s.employeeContribution]),
      ...deductions.benefits.map((b) => [b.name, b.amount]),
      ...deductions.loans.map((l) => [`${l.name} (EMI ${l.currentInstallment}/${l.totalInstallments})`, l.emiAmount]),
      ...deductions.otherDeductions.map((d) => [d.name, d.amount])
    ];
    deductionRows.forEach(([name, amount]) => {
      doc.text(name, 305, deductY);
      doc.fillColor("#dc2626").text(formatMoney(amount), 385, deductY, { width: 120, align: "right" });
      doc.fillColor(textColor);
      doc.moveTo(295, deductY + 14).lineTo(525, deductY + 14).strokeColor(borderColor).lineWidth(0.5).stroke();
      deductY += 18;
    });
    doc.rect(295, deductY, pageWidth / 2 - 10, 22).fill(lightGray);
    doc.fontSize(10).fillColor("#dc2626").text("Total Deductions", 305, deductY + 6);
    doc.text(formatMoney(deductions.totalDeductions), 385, deductY + 6, { width: 120, align: "right" });
    const netPayY = Math.max(yPos, deductY) + 40;
    doc.rect(40, netPayY, pageWidth, 70).fill(primaryColor);
    doc.fillColor("white").fontSize(12).text("NET PAY", 60, netPayY + 15);
    doc.fontSize(28).text(formatMoney(netPay), 60, netPayY + 32);
    doc.fontSize(9).text(numberToWords(netPay), 300, netPayY + 45, { width: 230, align: "right" });
    if (options.showYTDSummary && data.ytdSummary) {
      const ytdY = netPayY + 90;
      doc.rect(40, ytdY, pageWidth, 50).fill("#fefce8").stroke("#fef08a");
      doc.fillColor("#854d0e").fontSize(11).text("Year-to-Date Summary", 50, ytdY + 8);
      const ytdItems = [
        ["Gross", formatMoney(data.ytdSummary.grossEarnings)],
        ["Deductions", formatMoney(data.ytdSummary.totalDeductions)],
        ["Net", formatMoney(data.ytdSummary.netPay)],
        ["Tax", formatMoney(data.ytdSummary.taxPaid)]
      ];
      let ytdX = 60;
      doc.fontSize(9);
      ytdItems.forEach(([label, value]) => {
        doc.fillColor("#a16207").text(label, ytdX, ytdY + 25);
        doc.fillColor("#854d0e").text(value, ytdX, ytdY + 36);
        ytdX += 120;
      });
    }
    if (options.showLeaveBalances && data.leaveBalances && data.leaveBalances.length > 0) {
      const leaveY = netPayY + (data.ytdSummary ? 155 : 90);
      doc.fillColor(primaryColor).fontSize(11).text("Leave Balances", 50, leaveY);
      let leaveX = 50;
      data.leaveBalances.forEach((leave) => {
        doc.rect(leaveX, leaveY + 15, 100, 45).fill(lightGray).stroke(borderColor);
        doc.fillColor("#64748b").fontSize(8).text(leave.type, leaveX + 10, leaveY + 22);
        doc.fillColor(primaryColor).fontSize(16).text(leave.balance.toString(), leaveX + 10, leaveY + 32);
        doc.fillColor("#94a3b8").fontSize(7).text(`Used: ${leave.used}/${leave.allocated}`, leaveX + 10, leaveY + 50);
        leaveX += 110;
      });
    }
    const footerY = doc.page.height - 60;
    doc.moveTo(40, footerY).lineTo(555, footerY).strokeColor(borderColor).lineWidth(1).stroke();
    doc.fillColor("#94a3b8").fontSize(8);
    doc.text("This is a computer-generated payslip and does not require a signature.", 40, footerY + 10);
    doc.text(`Generated on ${(0, import_date_fns.format)(data.generatedAt, "MMM dd, yyyy HH:mm")}`, 400, footerY + 10, { align: "right" });
  }
  /**
   * Generate payslip and save to file
   */
  async generateAndSave(data, outputPath, options) {
    const outputFormat = (options == null ? void 0 : options.outputFormat) || "pdf";
    const ext = outputFormat === "pdf" ? ".pdf" : ".html";
    const filename = `payslip_${data.employee.employeeId}_${(0, import_date_fns.format)(data.payPeriod.endDate, "yyyy-MM")}_${Date.now()}${ext}`;
    const fullPath = path.join(outputPath, filename);
    fs.mkdirSync(outputPath, { recursive: true });
    if (outputFormat === "pdf") {
      const buffer = await this.generatePDF(data, options);
      fs.writeFileSync(fullPath, buffer);
    } else {
      const html = this.generateHTML(data, options);
      fs.writeFileSync(fullPath, html, "utf-8");
    }
    return fullPath;
  }
  /**
   * Generate payslips for multiple employees in batch
   */
  async generateBatch(payslips, options) {
    const result = {
      successful: [],
      failed: [],
      totalGenerated: 0,
      totalFailed: 0
    };
    const parallelLimit = (options == null ? void 0 : options.parallelLimit) || 5;
    const outputFormat = (options == null ? void 0 : options.outputFormat) || "pdf";
    for (let i = 0; i < payslips.length; i += parallelLimit) {
      const batch = payslips.slice(i, i + parallelLimit);
      const promises = batch.map(async (data) => {
        try {
          if (options == null ? void 0 : options.onProgress) {
            options.onProgress(i + 1, payslips.length, data.employee.employeeId);
          }
          if ((options == null ? void 0 : options.saveToFile) && (options == null ? void 0 : options.outputPath)) {
            const filepath = await this.generateAndSave(data, options.outputPath, options);
            return { employeeId: data.employee.employeeId, path: filepath };
          } else if (outputFormat === "pdf") {
            const buffer = await this.generatePDF(data, options);
            return { employeeId: data.employee.employeeId, buffer };
          } else {
            const html = this.generateHTML(data, options);
            return { employeeId: data.employee.employeeId, buffer: Buffer.from(html) };
          }
        } catch (error) {
          if (options == null ? void 0 : options.onError) {
            options.onError(data.employee.employeeId, error);
          }
          throw { employeeId: data.employee.employeeId, error };
        }
      });
      const results = await Promise.allSettled(promises);
      results.forEach((r) => {
        var _a;
        if (r.status === "fulfilled") {
          result.successful.push(r.value);
          result.totalGenerated++;
        } else {
          result.failed.push({
            employeeId: r.reason.employeeId,
            error: ((_a = r.reason.error) == null ? void 0 : _a.message) || "Unknown error"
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
  async generatePDFStream(data, options) {
    const buffer = await this.generatePDF(data, options);
    return import_stream.Readable.from(buffer);
  }
  /**
   * Calculate payslip totals from raw salary data
   */
  static calculatePayslip(basicSalary, allowances, deductions, overtimeHours = 0, overtimeRate = 0) {
    const overtimeAmount = overtimeHours * overtimeRate;
    const totalAllowances = allowances.reduce((sum, a) => sum + a.amount, 0);
    const grossEarnings = basicSalary + totalAllowances + overtimeAmount;
    const totalDeductions = deductions.reduce((sum, d) => sum + d.amount, 0);
    const netPay = grossEarnings - totalDeductions;
    return { grossEarnings, totalDeductions, netPay };
  }
};

// src/index.ts
var index_default = PayslipGenerator;
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  COUNTRY_CONFIGS,
  DEFAULT_TEMPLATE_OPTIONS,
  PayslipGenerator
});
