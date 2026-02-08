/**
 * Bank File Format Generators
 * Generates payment files in various formats (SEPA, ACH, BACS, etc.)
 */

import { v4 as uuidv4 } from 'uuid';
import { format as formatDate } from 'date-fns';
import * as xml2js from 'xml2js';
import {
  PaymentBatch,
  Payment,
  ExportOptions,
  SEPAConfig,
  ACHConfig,
  BACSConfig,
} from './types';
import { PaymentValidator } from './validator';

export interface GeneratorResult {
  success: boolean;
  content?: string;
  fileName?: string;
  error?: string;
}

export class FormatGenerator {
  /**
   * Generate file based on format
   */
  static async generate(batch: PaymentBatch, options: ExportOptions): Promise<GeneratorResult> {
    switch (options.format) {
      case 'SEPA_CT':
        return this.generateSEPACreditTransfer(batch, options);
      case 'ACH':
        return this.generateACH(batch, options);
      case 'BACS':
        return this.generateBACS(batch, options);
      case 'NEFT':
      case 'RTGS':
        return this.generateIndianFormat(batch, options);
      case 'WPS':
        return this.generateWPS(batch, options);
      default:
        return { success: false, error: `Unsupported format: ${options.format}` };
    }
  }

  /**
   * Generate SEPA Credit Transfer XML (pain.001.001.03)
   */
  static async generateSEPACreditTransfer(
    batch: PaymentBatch,
    options: ExportOptions
  ): Promise<GeneratorResult> {
    try {
      const config = options.sepaConfig!;
      const messageId = config.messageId || `MSG${formatDate(new Date(), 'yyyyMMddHHmmss')}`;
      const paymentInfoId = config.paymentInfoId || `PMT${formatDate(new Date(), 'yyyyMMddHHmmss')}`;
      
      // Build XML structure
      const xmlObj = {
        Document: {
          $: {
            xmlns: 'urn:iso:std:iso:20022:tech:xsd:pain.001.001.03',
            'xmlns:xsi': 'http://www.w3.org/2001/XMLSchema-instance',
          },
          CstmrCdtTrfInitn: {
            GrpHdr: {
              MsgId: messageId,
              CreDtTm: formatDate(config.creationDateTime || new Date(), "yyyy-MM-dd'T'HH:mm:ss"),
              NbOfTxs: batch.payments.length.toString(),
              CtrlSum: batch.totalAmount.toFixed(2),
              InitgPty: {
                Nm: PaymentValidator.sanitizeText(config.initiatingPartyName, 70),
                Id: config.initiatingPartyId ? {
                  OrgId: {
                    Othr: {
                      Id: config.initiatingPartyId,
                    },
                  },
                } : undefined,
              },
            },
            PmtInf: {
              PmtInfId: paymentInfoId,
              PmtMtd: 'TRF',
              BtchBookg: config.batchBooking ? 'true' : 'false',
              NbOfTxs: batch.payments.length.toString(),
              CtrlSum: batch.totalAmount.toFixed(2),
              PmtTpInf: {
                SvcLvl: {
                  Cd: config.serviceLevel || 'SEPA',
                },
                ...(config.categoryPurpose && {
                  CtgyPurp: {
                    Cd: config.categoryPurpose,
                  },
                }),
              },
              ReqdExctnDt: formatDate(batch.paymentDate, 'yyyy-MM-dd'),
              Dbtr: {
                Nm: PaymentValidator.sanitizeText(batch.originator.accountName, 70),
              },
              DbtrAcct: {
                Id: {
                  IBAN: batch.originator.iban,
                },
              },
              DbtrAgt: {
                FinInstnId: {
                  BIC: batch.originator.bic,
                },
              },
              ChrgBr: 'SLEV',
              CdtTrfTxInf: batch.payments.map((payment) => ({
                PmtId: {
                  EndToEndId: payment.endToEndId || payment.id.substring(0, 35),
                },
                Amt: {
                  InstdAmt: {
                    $: { Ccy: payment.currency },
                    _: payment.amount.toFixed(2),
                  },
                },
                CdtrAgt: {
                  FinInstnId: {
                    BIC: payment.beneficiaryAccount.bic,
                  },
                },
                Cdtr: {
                  Nm: PaymentValidator.sanitizeText(payment.beneficiary.name, 70),
                },
                CdtrAcct: {
                  Id: {
                    IBAN: payment.beneficiaryAccount.iban,
                  },
                },
                RmtInf: payment.remittanceInfo ? {
                  Ustrd: PaymentValidator.sanitizeText(payment.remittanceInfo, 140),
                } : undefined,
              })),
            },
          },
        },
      };

      const builder = new xml2js.Builder({
        xmldec: { version: '1.0', encoding: options.encoding || 'UTF-8' },
        renderOpts: { pretty: true, indent: '  ', newline: '\n' },
      });

      const xml = builder.buildObject(xmlObj);
      const fileName = options.fileName || `SEPA_CT_${batch.batchNumber}_${formatDate(new Date(), 'yyyyMMdd')}.xml`;

      return {
        success: true,
        content: xml,
        fileName,
      };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'SEPA generation failed',
      };
    }
  }

  /**
   * Generate ACH NACHA file
   */
  static async generateACH(batch: PaymentBatch, options: ExportOptions): Promise<GeneratorResult> {
    try {
      const config = options.achConfig!;
      const lines: string[] = [];
      const lineEnding = options.lineEnding === 'CRLF' ? '\r\n' : '\n';

      // File Header Record (1)
      lines.push(this.formatACHRecord([
        { value: '1', length: 1 },                    // Record Type
        { value: '01', length: 2 },                   // Priority Code
        { value: config.immediateDestination, length: 10, padLeft: true, padChar: ' ' },
        { value: config.immediateOrigin, length: 10, padLeft: true, padChar: ' ' },
        { value: formatDate(new Date(), 'yyMMdd'), length: 6 },  // File Creation Date
        { value: formatDate(new Date(), 'HHmm'), length: 4 },    // File Creation Time
        { value: config.fileIdModifier || 'A', length: 1 },
        { value: '094', length: 3 },                  // Record Size
        { value: '10', length: 2 },                   // Blocking Factor
        { value: '1', length: 1 },                    // Format Code
        { value: config.immediateDestinationName, length: 23 },
        { value: config.immediateOriginName, length: 23 },
        { value: '', length: 8 },                     // Reference Code
      ]));

      // Batch Header Record (5)
      lines.push(this.formatACHRecord([
        { value: '5', length: 1 },                    // Record Type
        { value: config.serviceClassCode, length: 3 },
        { value: config.companyName, length: 16 },
        { value: config.companyDiscretionaryData || '', length: 20 },
        { value: config.companyId, length: 10 },
        { value: config.standardEntryClassCode, length: 3 },
        { value: config.companyEntryDescription, length: 10 },
        { value: '', length: 6 },                     // Company Descriptive Date
        { value: formatDate(config.effectiveEntryDate, 'yyMMdd'), length: 6 },
        { value: '', length: 3 },                     // Settlement Date
        { value: '1', length: 1 },                    // Originator Status Code
        { value: config.originatorId.substring(0, 8), length: 8 },
        { value: '0000001', length: 7 },              // Batch Number
      ]));

      // Entry Detail Records (6)
      let entryHash = 0;
      let totalDebits = 0;
      let totalCredits = 0;

      batch.payments.forEach((payment, index) => {
        const routingNumber = payment.beneficiaryAccount.routingNumber!;
        entryHash += parseInt(routingNumber.substring(0, 8), 10);

        // Determine transaction code (22 = checking credit, 32 = savings credit)
        const transactionCode = '22'; // Default to checking credit
        
        totalCredits += Math.round(payment.amount * 100);

        lines.push(this.formatACHRecord([
          { value: '6', length: 1 },                  // Record Type
          { value: transactionCode, length: 2 },
          { value: routingNumber, length: 9 },
          { value: payment.beneficiaryAccount.accountNumber, length: 17 },
          { value: Math.round(payment.amount * 100).toString(), length: 10, padLeft: true, padChar: '0' },
          { value: payment.beneficiary.nationalId || '', length: 15 },
          { value: payment.beneficiary.name, length: 22 },
          { value: '', length: 2 },                   // Discretionary Data
          { value: '0', length: 1 },                  // Addenda Record Indicator
          { value: config.originatorId.substring(0, 8), length: 8 },
          { value: (index + 1).toString().padStart(7, '0'), length: 7 }, // Trace Number
        ]));
      });

      // Batch Control Record (8)
      lines.push(this.formatACHRecord([
        { value: '8', length: 1 },                    // Record Type
        { value: config.serviceClassCode, length: 3 },
        { value: batch.payments.length.toString(), length: 6, padLeft: true, padChar: '0' },
        { value: (entryHash % 10000000000).toString(), length: 10, padLeft: true, padChar: '0' },
        { value: totalDebits.toString(), length: 12, padLeft: true, padChar: '0' },
        { value: totalCredits.toString(), length: 12, padLeft: true, padChar: '0' },
        { value: config.companyId, length: 10 },
        { value: '', length: 19 },                    // Message Authentication Code
        { value: '', length: 6 },                     // Reserved
        { value: config.originatorId.substring(0, 8), length: 8 },
        { value: '0000001', length: 7 },              // Batch Number
      ]));

      // File Control Record (9)
      const batchCount = 1;
      const blockCount = Math.ceil((lines.length + 1) / 10);
      
      lines.push(this.formatACHRecord([
        { value: '9', length: 1 },                    // Record Type
        { value: batchCount.toString(), length: 6, padLeft: true, padChar: '0' },
        { value: blockCount.toString(), length: 6, padLeft: true, padChar: '0' },
        { value: batch.payments.length.toString(), length: 8, padLeft: true, padChar: '0' },
        { value: (entryHash % 10000000000).toString(), length: 10, padLeft: true, padChar: '0' },
        { value: totalDebits.toString(), length: 12, padLeft: true, padChar: '0' },
        { value: totalCredits.toString(), length: 12, padLeft: true, padChar: '0' },
        { value: '', length: 39 },                    // Reserved
      ]));

      // Pad to complete block
      while (lines.length % 10 !== 0) {
        lines.push('9'.repeat(94));
      }

      const content = lines.join(lineEnding);
      const fileName = options.fileName || `ACH_${batch.batchNumber}_${formatDate(new Date(), 'yyyyMMdd')}.txt`;

      return {
        success: true,
        content,
        fileName,
      };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'ACH generation failed',
      };
    }
  }

  /**
   * Generate BACS Standard 18 file
   */
  static async generateBACS(batch: PaymentBatch, options: ExportOptions): Promise<GeneratorResult> {
    try {
      const config = options.bacsConfig!;
      const lines: string[] = [];
      const lineEnding = options.lineEnding === 'CRLF' ? '\r\n' : '\n';

      // VOL1 - Volume Header
      lines.push(`VOL1${config.userNumber.padEnd(6)}                              ${'1'.padEnd(20)}                  `);

      // HDR1 - File Header
      lines.push(`HDR1A${config.userNumber.padEnd(6)}S  1                ${formatDate(batch.paymentDate, 'yyddd')} ${formatDate(batch.paymentDate, 'yyddd')}000000   `);

      // UHL1 - User Header Label
      lines.push(`UHL1 ${formatDate(batch.paymentDate, 'yyddd')}999999    000000001DAILY  001${config.serviceUserNumber.padEnd(6)}         `);

      // Data records
      let totalAmount = 0;
      batch.payments.forEach((payment) => {
        const sortCode = payment.beneficiaryAccount.sortCode!.replace(/-/g, '');
        const accountNumber = payment.beneficiaryAccount.accountNumber.padStart(8, '0');
        const amount = Math.round(payment.amount * 100).toString().padStart(11, '0');
        const name = PaymentValidator.sanitizeText(payment.beneficiary.name, 18).padEnd(18);
        const reference = PaymentValidator.sanitizeText(payment.paymentReference || '', 18).padEnd(18);

        totalAmount += Math.round(payment.amount * 100);

        // Transaction type: 99 = Credit
        lines.push(`${sortCode}${accountNumber}0099${amount}${config.serviceUserNumber.padEnd(6)}${reference}${name}`);
      });

      // EOF1 - End of File
      lines.push(`EOF1A${config.userNumber.padEnd(6)}S  1                ${formatDate(batch.paymentDate, 'yyddd')} ${formatDate(batch.paymentDate, 'yyddd')}000000   `);

      // UTL1 - User Trailer Label
      const totalAmountStr = totalAmount.toString().padStart(13, '0');
      lines.push(`UTL1 ${totalAmountStr}${batch.payments.length.toString().padStart(7, '0')}                                            `);

      const content = lines.join(lineEnding);
      const fileName = options.fileName || `BACS_${batch.batchNumber}_${formatDate(new Date(), 'yyyyMMdd')}.txt`;

      return {
        success: true,
        content,
        fileName,
      };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'BACS generation failed',
      };
    }
  }

  /**
   * Generate Indian bank format (NEFT/RTGS)
   */
  static async generateIndianFormat(
    batch: PaymentBatch,
    options: ExportOptions
  ): Promise<GeneratorResult> {
    try {
      const lines: string[] = [];
      const lineEnding = options.lineEnding === 'CRLF' ? '\r\n' : '\n';
      const formatType = options.format === 'RTGS' ? 'RTGS' : 'NEFT';

      // Header record
      lines.push([
        'H',                                          // Record Type
        formatDate(new Date(), 'ddMMyyyy'),           // File Date
        batch.batchNumber.padEnd(16),                 // Batch Reference
        batch.originator.accountNumber.padEnd(20),   // Debit Account
        batch.originator.ifscCode?.padEnd(11) || ''.padEnd(11),
        formatType.padEnd(4),
        batch.payments.length.toString().padStart(6, '0'),
        Math.round(batch.totalAmount * 100).toString().padStart(17, '0'),
      ].join('|'));

      // Detail records
      batch.payments.forEach((payment, index) => {
        lines.push([
          'D',                                        // Record Type
          (index + 1).toString().padStart(6, '0'),   // Serial Number
          payment.beneficiaryAccount.ifscCode?.padEnd(11) || '',
          payment.beneficiaryAccount.accountNumber.padEnd(20),
          Math.round(payment.amount * 100).toString().padStart(17, '0'),
          PaymentValidator.sanitizeText(payment.beneficiary.name, 50).padEnd(50),
          PaymentValidator.sanitizeText(payment.remittanceInfo || payment.description, 50).padEnd(50),
          'C',                                        // Credit/Debit
          payment.beneficiary.email?.padEnd(50) || ''.padEnd(50),
          payment.beneficiary.phone?.padEnd(15) || ''.padEnd(15),
        ].join('|'));
      });

      // Trailer record
      lines.push([
        'T',                                          // Record Type
        batch.payments.length.toString().padStart(6, '0'),
        Math.round(batch.totalAmount * 100).toString().padStart(17, '0'),
      ].join('|'));

      const content = lines.join(lineEnding);
      const fileName = options.fileName || `${formatType}_${batch.batchNumber}_${formatDate(new Date(), 'yyyyMMdd')}.txt`;

      return {
        success: true,
        content,
        fileName,
      };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Indian format generation failed',
      };
    }
  }

  /**
   * Generate UAE WPS (Wage Protection System) file
   */
  static async generateWPS(batch: PaymentBatch, options: ExportOptions): Promise<GeneratorResult> {
    try {
      const config = options.wpsConfig!;
      const lines: string[] = [];
      const lineEnding = options.lineEnding === 'CRLF' ? '\r\n' : '\n';

      // Header record
      lines.push([
        'H',
        config.employerId.padEnd(13),
        config.bankCode.padEnd(4),
        formatDate(new Date(), 'ddMMyyyy'),
        config.salaryMonth.padStart(2, '0'),
        config.salaryYear,
        batch.payments.length.toString().padStart(6, '0'),
        Math.round(batch.totalAmount * 100).toString().padStart(15, '0'),
        batch.batchNumber.padEnd(20),
      ].join(','));

      // Employee records
      batch.payments.forEach((payment) => {
        const employee = payment.metadata || {};
        
        lines.push([
          'D',
          employee.laborCardNumber?.padEnd(14) || ''.padEnd(14),
          employee.emiratesId?.padEnd(18) || ''.padEnd(18),
          PaymentValidator.sanitizeText(payment.beneficiary.name, 50),
          payment.beneficiaryAccount.iban,
          Math.round(payment.amount * 100).toString().padStart(15, '0'),
          employee.basicSalary ? Math.round(employee.basicSalary * 100).toString().padStart(15, '0') : ''.padStart(15, '0'),
          employee.allowances ? Math.round(employee.allowances * 100).toString().padStart(15, '0') : ''.padStart(15, '0'),
          employee.daysWorked?.toString().padStart(2, '0') || '30',
          employee.overtimeHours?.toString().padStart(4, '0') || '0000',
          employee.leaveBalance?.toString().padStart(4, '0') || '0000',
        ].join(','));
      });

      // Trailer record
      lines.push([
        'T',
        batch.payments.length.toString().padStart(6, '0'),
        Math.round(batch.totalAmount * 100).toString().padStart(15, '0'),
      ].join(','));

      const content = lines.join(lineEnding);
      const fileName = options.fileName || `WPS_${config.employerId}_${config.salaryYear}${config.salaryMonth}.csv`;

      return {
        success: true,
        content,
        fileName,
      };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'WPS generation failed',
      };
    }
  }

  /**
   * Helper to format ACH records
   */
  private static formatACHRecord(
    fields: Array<{
      value: string;
      length: number;
      padLeft?: boolean;
      padChar?: string;
    }>
  ): string {
    return fields
      .map((field) => {
        const padChar = field.padChar || ' ';
        if (field.padLeft) {
          return field.value.substring(0, field.length).padStart(field.length, padChar);
        }
        return field.value.substring(0, field.length).padEnd(field.length, padChar);
      })
      .join('');
  }
}

export default FormatGenerator;
