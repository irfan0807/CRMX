"use strict";
/**
 * Bank File Format Generators
 * Generates payment files in various formats (SEPA, ACH, BACS, etc.)
 */
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.FormatGenerator = void 0;
const date_fns_1 = require("date-fns");
const xml2js = __importStar(require("xml2js"));
const validator_1 = require("./validator");
class FormatGenerator {
    /**
     * Generate file based on format
     */
    static async generate(batch, options) {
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
    static async generateSEPACreditTransfer(batch, options) {
        try {
            const config = options.sepaConfig;
            const messageId = config.messageId || `MSG${(0, date_fns_1.format)(new Date(), 'yyyyMMddHHmmss')}`;
            const paymentInfoId = config.paymentInfoId || `PMT${(0, date_fns_1.format)(new Date(), 'yyyyMMddHHmmss')}`;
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
                            CreDtTm: (0, date_fns_1.format)(config.creationDateTime || new Date(), "yyyy-MM-dd'T'HH:mm:ss"),
                            NbOfTxs: batch.payments.length.toString(),
                            CtrlSum: batch.totalAmount.toFixed(2),
                            InitgPty: {
                                Nm: validator_1.PaymentValidator.sanitizeText(config.initiatingPartyName, 70),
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
                            ReqdExctnDt: (0, date_fns_1.format)(batch.paymentDate, 'yyyy-MM-dd'),
                            Dbtr: {
                                Nm: validator_1.PaymentValidator.sanitizeText(batch.originator.accountName, 70),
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
                                    Nm: validator_1.PaymentValidator.sanitizeText(payment.beneficiary.name, 70),
                                },
                                CdtrAcct: {
                                    Id: {
                                        IBAN: payment.beneficiaryAccount.iban,
                                    },
                                },
                                RmtInf: payment.remittanceInfo ? {
                                    Ustrd: validator_1.PaymentValidator.sanitizeText(payment.remittanceInfo, 140),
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
            const fileName = options.fileName || `SEPA_CT_${batch.batchNumber}_${(0, date_fns_1.format)(new Date(), 'yyyyMMdd')}.xml`;
            return {
                success: true,
                content: xml,
                fileName,
            };
        }
        catch (error) {
            return {
                success: false,
                error: error instanceof Error ? error.message : 'SEPA generation failed',
            };
        }
    }
    /**
     * Generate ACH NACHA file
     */
    static async generateACH(batch, options) {
        try {
            const config = options.achConfig;
            const lines = [];
            const lineEnding = options.lineEnding === 'CRLF' ? '\r\n' : '\n';
            // File Header Record (1)
            lines.push(this.formatACHRecord([
                { value: '1', length: 1 }, // Record Type
                { value: '01', length: 2 }, // Priority Code
                { value: config.immediateDestination, length: 10, padLeft: true, padChar: ' ' },
                { value: config.immediateOrigin, length: 10, padLeft: true, padChar: ' ' },
                { value: (0, date_fns_1.format)(new Date(), 'yyMMdd'), length: 6 }, // File Creation Date
                { value: (0, date_fns_1.format)(new Date(), 'HHmm'), length: 4 }, // File Creation Time
                { value: config.fileIdModifier || 'A', length: 1 },
                { value: '094', length: 3 }, // Record Size
                { value: '10', length: 2 }, // Blocking Factor
                { value: '1', length: 1 }, // Format Code
                { value: config.immediateDestinationName, length: 23 },
                { value: config.immediateOriginName, length: 23 },
                { value: '', length: 8 }, // Reference Code
            ]));
            // Batch Header Record (5)
            lines.push(this.formatACHRecord([
                { value: '5', length: 1 }, // Record Type
                { value: config.serviceClassCode, length: 3 },
                { value: config.companyName, length: 16 },
                { value: config.companyDiscretionaryData || '', length: 20 },
                { value: config.companyId, length: 10 },
                { value: config.standardEntryClassCode, length: 3 },
                { value: config.companyEntryDescription, length: 10 },
                { value: '', length: 6 }, // Company Descriptive Date
                { value: (0, date_fns_1.format)(config.effectiveEntryDate, 'yyMMdd'), length: 6 },
                { value: '', length: 3 }, // Settlement Date
                { value: '1', length: 1 }, // Originator Status Code
                { value: config.originatorId.substring(0, 8), length: 8 },
                { value: '0000001', length: 7 }, // Batch Number
            ]));
            // Entry Detail Records (6)
            let entryHash = 0;
            let totalDebits = 0;
            let totalCredits = 0;
            batch.payments.forEach((payment, index) => {
                const routingNumber = payment.beneficiaryAccount.routingNumber;
                entryHash += parseInt(routingNumber.substring(0, 8), 10);
                // Determine transaction code (22 = checking credit, 32 = savings credit)
                const transactionCode = '22'; // Default to checking credit
                totalCredits += Math.round(payment.amount * 100);
                lines.push(this.formatACHRecord([
                    { value: '6', length: 1 }, // Record Type
                    { value: transactionCode, length: 2 },
                    { value: routingNumber, length: 9 },
                    { value: payment.beneficiaryAccount.accountNumber, length: 17 },
                    { value: Math.round(payment.amount * 100).toString(), length: 10, padLeft: true, padChar: '0' },
                    { value: payment.beneficiary.nationalId || '', length: 15 },
                    { value: payment.beneficiary.name, length: 22 },
                    { value: '', length: 2 }, // Discretionary Data
                    { value: '0', length: 1 }, // Addenda Record Indicator
                    { value: config.originatorId.substring(0, 8), length: 8 },
                    { value: (index + 1).toString().padStart(7, '0'), length: 7 }, // Trace Number
                ]));
            });
            // Batch Control Record (8)
            lines.push(this.formatACHRecord([
                { value: '8', length: 1 }, // Record Type
                { value: config.serviceClassCode, length: 3 },
                { value: batch.payments.length.toString(), length: 6, padLeft: true, padChar: '0' },
                { value: (entryHash % 10000000000).toString(), length: 10, padLeft: true, padChar: '0' },
                { value: totalDebits.toString(), length: 12, padLeft: true, padChar: '0' },
                { value: totalCredits.toString(), length: 12, padLeft: true, padChar: '0' },
                { value: config.companyId, length: 10 },
                { value: '', length: 19 }, // Message Authentication Code
                { value: '', length: 6 }, // Reserved
                { value: config.originatorId.substring(0, 8), length: 8 },
                { value: '0000001', length: 7 }, // Batch Number
            ]));
            // File Control Record (9)
            const batchCount = 1;
            const blockCount = Math.ceil((lines.length + 1) / 10);
            lines.push(this.formatACHRecord([
                { value: '9', length: 1 }, // Record Type
                { value: batchCount.toString(), length: 6, padLeft: true, padChar: '0' },
                { value: blockCount.toString(), length: 6, padLeft: true, padChar: '0' },
                { value: batch.payments.length.toString(), length: 8, padLeft: true, padChar: '0' },
                { value: (entryHash % 10000000000).toString(), length: 10, padLeft: true, padChar: '0' },
                { value: totalDebits.toString(), length: 12, padLeft: true, padChar: '0' },
                { value: totalCredits.toString(), length: 12, padLeft: true, padChar: '0' },
                { value: '', length: 39 }, // Reserved
            ]));
            // Pad to complete block
            while (lines.length % 10 !== 0) {
                lines.push('9'.repeat(94));
            }
            const content = lines.join(lineEnding);
            const fileName = options.fileName || `ACH_${batch.batchNumber}_${(0, date_fns_1.format)(new Date(), 'yyyyMMdd')}.txt`;
            return {
                success: true,
                content,
                fileName,
            };
        }
        catch (error) {
            return {
                success: false,
                error: error instanceof Error ? error.message : 'ACH generation failed',
            };
        }
    }
    /**
     * Generate BACS Standard 18 file
     */
    static async generateBACS(batch, options) {
        try {
            const config = options.bacsConfig;
            const lines = [];
            const lineEnding = options.lineEnding === 'CRLF' ? '\r\n' : '\n';
            // VOL1 - Volume Header
            lines.push(`VOL1${config.userNumber.padEnd(6)}                              ${'1'.padEnd(20)}                  `);
            // HDR1 - File Header
            lines.push(`HDR1A${config.userNumber.padEnd(6)}S  1                ${(0, date_fns_1.format)(batch.paymentDate, 'yyddd')} ${(0, date_fns_1.format)(batch.paymentDate, 'yyddd')}000000   `);
            // UHL1 - User Header Label
            lines.push(`UHL1 ${(0, date_fns_1.format)(batch.paymentDate, 'yyddd')}999999    000000001DAILY  001${config.serviceUserNumber.padEnd(6)}         `);
            // Data records
            let totalAmount = 0;
            batch.payments.forEach((payment) => {
                const sortCode = payment.beneficiaryAccount.sortCode.replace(/-/g, '');
                const accountNumber = payment.beneficiaryAccount.accountNumber.padStart(8, '0');
                const amount = Math.round(payment.amount * 100).toString().padStart(11, '0');
                const name = validator_1.PaymentValidator.sanitizeText(payment.beneficiary.name, 18).padEnd(18);
                const reference = validator_1.PaymentValidator.sanitizeText(payment.paymentReference || '', 18).padEnd(18);
                totalAmount += Math.round(payment.amount * 100);
                // Transaction type: 99 = Credit
                lines.push(`${sortCode}${accountNumber}0099${amount}${config.serviceUserNumber.padEnd(6)}${reference}${name}`);
            });
            // EOF1 - End of File
            lines.push(`EOF1A${config.userNumber.padEnd(6)}S  1                ${(0, date_fns_1.format)(batch.paymentDate, 'yyddd')} ${(0, date_fns_1.format)(batch.paymentDate, 'yyddd')}000000   `);
            // UTL1 - User Trailer Label
            const totalAmountStr = totalAmount.toString().padStart(13, '0');
            lines.push(`UTL1 ${totalAmountStr}${batch.payments.length.toString().padStart(7, '0')}                                            `);
            const content = lines.join(lineEnding);
            const fileName = options.fileName || `BACS_${batch.batchNumber}_${(0, date_fns_1.format)(new Date(), 'yyyyMMdd')}.txt`;
            return {
                success: true,
                content,
                fileName,
            };
        }
        catch (error) {
            return {
                success: false,
                error: error instanceof Error ? error.message : 'BACS generation failed',
            };
        }
    }
    /**
     * Generate Indian bank format (NEFT/RTGS)
     */
    static async generateIndianFormat(batch, options) {
        try {
            const lines = [];
            const lineEnding = options.lineEnding === 'CRLF' ? '\r\n' : '\n';
            const formatType = options.format === 'RTGS' ? 'RTGS' : 'NEFT';
            // Header record
            lines.push([
                'H', // Record Type
                (0, date_fns_1.format)(new Date(), 'ddMMyyyy'), // File Date
                batch.batchNumber.padEnd(16), // Batch Reference
                batch.originator.accountNumber.padEnd(20), // Debit Account
                batch.originator.ifscCode?.padEnd(11) || ''.padEnd(11),
                formatType.padEnd(4),
                batch.payments.length.toString().padStart(6, '0'),
                Math.round(batch.totalAmount * 100).toString().padStart(17, '0'),
            ].join('|'));
            // Detail records
            batch.payments.forEach((payment, index) => {
                lines.push([
                    'D', // Record Type
                    (index + 1).toString().padStart(6, '0'), // Serial Number
                    payment.beneficiaryAccount.ifscCode?.padEnd(11) || '',
                    payment.beneficiaryAccount.accountNumber.padEnd(20),
                    Math.round(payment.amount * 100).toString().padStart(17, '0'),
                    validator_1.PaymentValidator.sanitizeText(payment.beneficiary.name, 50).padEnd(50),
                    validator_1.PaymentValidator.sanitizeText(payment.remittanceInfo || payment.description, 50).padEnd(50),
                    'C', // Credit/Debit
                    payment.beneficiary.email?.padEnd(50) || ''.padEnd(50),
                    payment.beneficiary.phone?.padEnd(15) || ''.padEnd(15),
                ].join('|'));
            });
            // Trailer record
            lines.push([
                'T', // Record Type
                batch.payments.length.toString().padStart(6, '0'),
                Math.round(batch.totalAmount * 100).toString().padStart(17, '0'),
            ].join('|'));
            const content = lines.join(lineEnding);
            const fileName = options.fileName || `${formatType}_${batch.batchNumber}_${(0, date_fns_1.format)(new Date(), 'yyyyMMdd')}.txt`;
            return {
                success: true,
                content,
                fileName,
            };
        }
        catch (error) {
            return {
                success: false,
                error: error instanceof Error ? error.message : 'Indian format generation failed',
            };
        }
    }
    /**
     * Generate UAE WPS (Wage Protection System) file
     */
    static async generateWPS(batch, options) {
        try {
            const config = options.wpsConfig;
            const lines = [];
            const lineEnding = options.lineEnding === 'CRLF' ? '\r\n' : '\n';
            // Header record
            lines.push([
                'H',
                config.employerId.padEnd(13),
                config.bankCode.padEnd(4),
                (0, date_fns_1.format)(new Date(), 'ddMMyyyy'),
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
                    validator_1.PaymentValidator.sanitizeText(payment.beneficiary.name, 50),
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
        }
        catch (error) {
            return {
                success: false,
                error: error instanceof Error ? error.message : 'WPS generation failed',
            };
        }
    }
    /**
     * Helper to format ACH records
     */
    static formatACHRecord(fields) {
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
exports.FormatGenerator = FormatGenerator;
exports.default = FormatGenerator;
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoiZ2VuZXJhdG9yLmpzIiwic291cmNlUm9vdCI6IiIsInNvdXJjZXMiOlsiLi4vc3JjL2dlbmVyYXRvci50cyJdLCJuYW1lcyI6W10sIm1hcHBpbmdzIjoiO0FBQUE7OztHQUdHOzs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7QUFHSCx1Q0FBZ0Q7QUFDaEQsK0NBQWlDO0FBU2pDLDJDQUErQztBQVMvQyxNQUFhLGVBQWU7SUFDMUI7O09BRUc7SUFDSCxNQUFNLENBQUMsS0FBSyxDQUFDLFFBQVEsQ0FBQyxLQUFtQixFQUFFLE9BQXNCO1FBQy9ELFFBQVEsT0FBTyxDQUFDLE1BQU0sRUFBRSxDQUFDO1lBQ3ZCLEtBQUssU0FBUztnQkFDWixPQUFPLElBQUksQ0FBQywwQkFBMEIsQ0FBQyxLQUFLLEVBQUUsT0FBTyxDQUFDLENBQUM7WUFDekQsS0FBSyxLQUFLO2dCQUNSLE9BQU8sSUFBSSxDQUFDLFdBQVcsQ0FBQyxLQUFLLEVBQUUsT0FBTyxDQUFDLENBQUM7WUFDMUMsS0FBSyxNQUFNO2dCQUNULE9BQU8sSUFBSSxDQUFDLFlBQVksQ0FBQyxLQUFLLEVBQUUsT0FBTyxDQUFDLENBQUM7WUFDM0MsS0FBSyxNQUFNLENBQUM7WUFDWixLQUFLLE1BQU07Z0JBQ1QsT0FBTyxJQUFJLENBQUMsb0JBQW9CLENBQUMsS0FBSyxFQUFFLE9BQU8sQ0FBQyxDQUFDO1lBQ25ELEtBQUssS0FBSztnQkFDUixPQUFPLElBQUksQ0FBQyxXQUFXLENBQUMsS0FBSyxFQUFFLE9BQU8sQ0FBQyxDQUFDO1lBQzFDO2dCQUNFLE9BQU8sRUFBRSxPQUFPLEVBQUUsS0FBSyxFQUFFLEtBQUssRUFBRSx1QkFBdUIsT0FBTyxDQUFDLE1BQU0sRUFBRSxFQUFFLENBQUM7UUFDOUUsQ0FBQztJQUNILENBQUM7SUFFRDs7T0FFRztJQUNILE1BQU0sQ0FBQyxLQUFLLENBQUMsMEJBQTBCLENBQ3JDLEtBQW1CLEVBQ25CLE9BQXNCO1FBRXRCLElBQUksQ0FBQztZQUNILE1BQU0sTUFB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QUMsQ0FBQyxLQUFLLENBQUMsT0FBTyxDQUFDLENBQUMsQ0FBQyx1QkFBdUI7YUFDeEUsQ0FBQztRQUNKLENBQUM7SUFDSCxDQUFDO0lBRUQ7O09BRUc7SUFDSyxNQUFNLENBQUMsZUFBZSxDQUM1QixNQUtFO1FBRUYsT0FBTyxNQUFNO2FBQ1YsR0FBRyxDQUFDLENBQUMsS0FBSyxFQUFFLEVBQUU7WUFDYixNQUFNLE9BQU8sR0FBRyxLQUFLLENBQUMsT0FBTyxJQUFJLEdBQUcsQ0FBQztZQUNyQyxJQUFJLEtBQUssQ0FBQyxPQUFPLEVBQUUsQ0FBQztnQkFDbEIsT0FBTyxLQUFLLENBQUMsS0FBSyxDQUFDLFNBQVMsQ0FBQyxDQUFDLEVBQUUsS0FBSyxDQUFDLE1BQU0sQ0FBQyxDQUFDLFFBQVEsQ0FBQyxLQUFLLENBQUMsTUFBTSxFQUFFLE9BQU8sQ0FBQyxDQUFDO1lBQ2hGLENBQUM7WUFDRCxPQUFPLEtBQUssQ0FBQyxLQUFLLENBQUMsU0FBUyxDQUFDLENBQUMsRUFBRSxLQUFLLENBQUMsTUFBTSxDQUFDLENBQUMsTUFBTSxDQUFDLEtBQUssQ0FBQyxNQUFNLEVBQUUsT0FBTyxDQUFDLENBQUM7UUFDOUUsQ0FBQyxDQUFDO2FBQ0QsSUFBSSxDQUFDLEVBQUUsQ0FBQyxDQUFDO0lBQ2QsQ0FBQztDQUNGO0FBcmRELDBDQXFkQztBQUVELGtCQUFlLGVBQWUsQ0FBQyIsInNvdXJjZXNDb250ZW50IjpbIi8qKlxuICogQmFuayBGaWxlIEZvcm1hdCBHZW5lcmF0b3JzXG4gKiBHZW5lcmF0ZXMgcGF5bWVudCBmaWxlcyBpbiB2YXJpb3VzIGZvcm1hdHMgKFNFUEEsIEFDSCwgQkFDUywgZXRjLilcbiAqL1xuXG5pbXBvcnQgeyB2NCBhcyB1dWlkdjQgfSBmcm9tICd1dWlkJztcbmltcG9ydCB7IGZvcm1hdCBhcyBmb3JtYXREYXRlIH0gZnJvbSAnZGF0ZS1mbnMnO1xuaW1wb3J0ICogYXMgeG1sMmpzIGZyb20gJ3htbDJqcyc7XG5pbXBvcnQge1xuICBQYXltZW50QmF0Y2gsXG4gIFBheW1lbnQsXG4gIEV4cG9ydE9wdGlvbnMsXG4gIFNFUEFDb25maWcsXG4gIEFDSENvbmZpZyxcbiAgQkFDU0NvbmZpZyxcbn0gZnJvbSAnLi90eXBlcyc7XG5pbXBvcnQgeyBQYXltZW50VmFsaWRhdG9yIH0gZnJvbSAnLi92YWxpZGF0b3InO1xuXG5leHBvcnQgaW50ZXJmYWNlIEdlbmVyYXRvclJlc3VsdCB7XG4gIHN1Y2Nlc3M6IGJvb2xlYW47XG4gIGNvbnRlbnQ/OiBzdHJpbmc7XG4gIGZpbGVOYW1lPzogc3RyaW5nO1xuICBlcnJvcj86IHN0cmluZztcbn1cblxuZXhwb3J0IGNsYXNzIEZvcm1hdEdlbmVyYXRvciB7XG4gIC8qKlxuICAgKiBHZW5lcmF0ZSBmaWxlIGJhc2VkIG9uIGZvcm1hdFxuICAgKi9cbiAgc3RhdGljIGFzeW5jIGdlbmVyYXRlKGJhdGNoOiBQYXltZW50QmF0Y2gsIG9wdGlvbnM6IEV4cG9ydE9wdGlvbnMpOiBQcm9taXNlPEdlbmVyYXRvclJlc3VsdD4ge1xuICAgIHN3aXRjaCAob3B0aW9ucy5mb3JtYXQpIHtcbiAgICAgIGNhc2UgJ1NFUEFfQ1QnOlxuICAgICAgICByZXR1cm4gdGhpcy5nZW5lcmF0ZVNFUEFDcmVkaXRUcmFuc2ZlcihiYXRjaCwgb3B0aW9ucyk7XG4gICAgICBjYXNlICdBQ0gnOlxuICAgICAgICByZXR1cm4gdGhpcy5nZW5lcmF0ZUFDSChiYXRjaCwgb3B0aW9ucyk7XG4gICAgICBjYXNlICdCQUNTJzpcbiAgICAgICAgcmV0dXJuIHRoaXMuZ2VuZXJhdGVCQUNTKGJhdGNoLCBvcHRpb25zKTtcbiAgICAgIGNhc2UgJ05FRlQnOlxuICAgICAgY2FzZSAnUlRHUyc6XG4gICAgICAgIHJldHVybiB0aGlzLmdlbmVyYXRlSW5kaWFuRm9ybWF0KGJhdGNoLCBvcHRpb25zKTtcbiAgICAgIGNhc2UgJ1dQUyc6XG4gICAgICAgIHJldHVybiB0aGlzLmdlbmVyYXRlV1BTKGJhdGNoLCBvcHRpb25zKTtcbiAgICAgIGRlZmF1bHQ6XG4gICAgICAgIHJldHVybiB7IHN1Y2Nlc3M6IGZhbHNlLCBlcnJvcjogYFVuc3VwcG9ydGVkIGZvcm1hdDogJHtvcHRpb25zLmZvcm1hdH1gIH07XG4gICAgfVxuICB9XG5cbiAgLyoqXG4gICAqIEdlbmVyYXRlIFNFUEEgQ3JlZGl0IFRyYW5zZmVyIFhNTCAocGFpbi4wMDEuMDAxLjAzKVxuICAgKi9cbiAgc3RhdGljIGFzeW5jIGdlbmVyYXRlU0VQQUNyZWRpdFRyYW5zZmVyKFxuICAgIGJhdGNoOiBQYXltZW50QmF0Y2gsXG4gICAgb3B0aW9uczogRXhwb3J0T3B0aW9uc1xuICApOiBQcm9taXNlPEdlbmVyYXRvclJlc3VsdD4ge1xuICAgIHRyeSB7XG4gICAgICBjb25zdCBjb25maWcgPSBvcHRpb25zLnNlcGFDb25maWchO1xuICAgICAgY29uc3QgbWVzc2FnZUlkID0gY29uZmlnLm1lc3NhZ2VJZCB8fCBgTVNHJHtmb3JtYXREYXRlKG5ldyBEYXRlKCksICd5eXl5TU1kZEhIbW1zcycpfWA7XG4gICAgICBjb25zdCBwYXltZW50SW5mb0lkID0gY29uZmlnLnBheW1lbnRJbmZvSWQgfHwgYFBNVCR7Zm9ybWF0RGF0ZShuZXcgRGF0ZSgpLCAneXl5eU1NZGRISG1tc3MnKX1gO1xuICAgICAgXG4gICAgICAvLyBCdWlsZCBYTUwgc3RydWN0dXJlXG4gICAgICBjb25zdCB4bWxPYmogPSB7XG4gICAgICAgIERvY3VtZW50OiB7XG4gICAgICAgICAgJDoge1xuICAgICAgICAgICAgeG1sbnM6ICd1cm46aXNvOnN0ZDppc286MjAwMjI6dGVjaDp4c2Q6cGFpbi4wMDEuMDAxLjAzJyxcbiAgICAgICAgICAgICd4bWxuczp4c2knOiAnaHR0cDovL3d3dy53My5vcmcvMjAwMS9YTUxTY2hlbWEtaW5zdGFuY2UnLFxuICAgICAgICAgIH0sXG4gICAgICAgICAgQ3N0bXJDZHRUcmZJbml0bjoge1xuICAgICAgICAgICAgR3JwSGRyOiB7XG4gICAgICAgICAgICAgIE1zZ0lkOiBtZXNzYWdlSWQsXG4gICAgICAgICAgICAgIENyZUR0VG06IGZvcm1hdERhdGUoY29uZmlnLmNyZWF0aW9uRGF0ZVRpbWUgfHwgbmV3IERhdGUoKSwgXCJ5eXl5LU1NLWRkJ1QnSEg6bW06c3NcIiksXG4gICAgICAgICAgICAgIE5iT2ZUeHM6IGJhdGNoLnBheW1lbnRzLmxlbmd0aC50b1N0cmluZygpLFxuICAgICAgICAgICAgICBDdHJsU3VtOiBiYXRjaC50b3RhbEFtb3VudC50b0ZpeGVkKDIpLFxuICAgICAgICAgICAgICBJbml0Z1B0eToge1xuICAgICAgICAgICAgICAgIE5tOiBQYXltZW50VmFsaWRhdG9yLnNhbml0aXplVGV4dChjb25maWcuaW5pdGlhdGluZ1BhcnR5TmFtZSwgNzApLFxuICAgICAgICAgICAgICAgIElkOiBjb25maWcuaW5pdGlhdGluZ1BhcnR5SWQgPyB7XG4gICAgICAgICAgICAgICAgICBPcmdJZDoge1xuICAgICAgICAgICAgICAgICAgICBPdGhyOiB7XG4gICAgICAgICAgICAgICAgICAgICAgSWQ6IGNvbmZpZy5pbml0aWF0aW5nUGFydHlJZCxcbiAgICAgICAgICAgICAgICAgICAgfSxcbiAgICAgICAgICAgICAgICAgIH0sXG4gICAgICAgICAgICAgICAgfSA6IHVuZGVmaW5lZCxcbiAgICAgICAgICAgICAgfSxcbiAgICAgICAgICAgIH0sXG4gICAgICAgICAgICBQbXRJbmY6IHtcbiAgICAgICAgICAgICAgUG10SW5mSWQ6IHBheW1lbnRJbmZvSWQsXG4gICAgICAgICAgICAgIFBtdE10ZDogJ1RSRicsXG4gICAgICAgICAgICAgIEJ0Y2hCb29rZzogY29uZmlnLmJhdGNoQm9va2luZyA/ICd0cnVlJyA6ICdmYWxzZScsXG4gICAgICAgICAgICAgIE5iT2ZUeHM6IGJhdGNoLnBheW1lbnRzLmxlbmd0aC50b1N0cmluZygpLFxuICAgICAgICAgICAgICBDdHJsU3VtOiBiYXRjaC50b3RhbEFtb3VudC50b0ZpeGVkKDIpLFxuICAgICAgICAgICAgICBQbXRUcEluZjoge1xuICAgICAgICAgICAgICAgIFN2Y0x2bDoge1xuICAgICAgICAgICAgICAgICAgQ2Q6IGNvbmZpZy5zZXJ2aWNlTGV2ZWwgfHwgJ1NFUEEnLFxuICAgICAgICAgICAgICAgIH0sXG4gICAgICAgICAgICAgICAgLi4uKGNvbmZpZy5jYXRlZ29yeVB1cnBvc2UgJiYge1xuICAgICAgICAgICAgICAgICAgQ3RneVB1cnA6IHtcbiAgICAgICAgICAgICAgICAgICAgQ2Q6IGNvbmZpZy5jYXRlZ29yeVB1cnBvc2UsXG4gICAgICAgICAgICAgICAgICB9LFxuICAgICAgICAgICAgICAgIH0pLFxuICAgICAgICAgICAgICB9LFxuICAgICAgICAgICAgICBSZXFkRXhjdG5EdDogZm9ybWF0RGF0ZShiYXRjaC5wYXltZW50RGF0ZSwgJ3l5eXktTU0tZGQnKSxcbiAgICAgICAgICAgICAgRGJ0cjoge1xuICAgICAgICAgICAgICAgIE5tOiBQYXltZW50VmFsaWRhdG9yLnNhbml0aXplVGV4dChiYXRjaC5vcmlnaW5hdG9yLmFjY291bnROYW1lLCA3MCksXG4gICAgICAgICAgICAgIH0sXG4gICAgICAgICAgICAgIERidHJBY2N0OiB7XG4gICAgICAgICAgICAgICAgSWQ6IHtcbiAgICAgICAgICAgICAgICAgIElCQU46IGJhdGNoLm9yaWdpbmF0b3IuaWJhbixcbiAgICAgICAgICAgICAgICB9LFxuICAgICAgICAgICAgICB9LFxuICAgICAgICAgICAgICBEYnRyQWd0OiB7XG4gICAgICAgICAgICAgICAgRmluSW5zdG5JZDoge1xuICAgICAgICAgICAgICAgICAgQklDOiBiYXRjaC5vcmlnaW5hdG9yLmJpYyxcbiAgICAgICAgICAgICAgICB9LFxuICAgICAgICAgICAgICB9LFxuICAgICAgICAgICAgICBDaHJnQnI6ICdTTEVWJyxcbiAgICAgICAgICAgICAgQ2R0VHJmVHhJbmY6IGJhdGNoLnBheW1lbnRzLm1hcCgocGF5bWVudCkgPT4gKHtcbiAgICAgICAgICAgICAgICBQbXRJZDoge1xuICAgICAgICAgICAgICAgICAgRW5kVG9FbmRJZDogcGF5bWVudC5lbmRUb0VuZElkIHx8IHBheW1lbnQuaWQuc3Vic3RyaW5nKDAsIDM1KSxcbiAgICAgICAgICAgICAgICB9LFxuICAgICAgICAgICAgICAgIEFtdDoge1xuICAgICAgICAgICAgICAgICAgSW5zdGRBbXQ6IHtcbiAgICAgICAgICAgICAgICAgICAgJDogeyBDY3k6IHBheW1lbnQuY3VycmVuY3kgfSxcbiAgICAgICAgICAgICAgICAgICAgXzogcGF5bWVudC5hbW91bnQudG9GaXhlZCgyKSxcbiAgICAgICAgICAgICAgICAgIH0sXG4gICAgICAgICAgICAgICAgfSxcbiAgICAgICAgICAgICAgICBDZHRyQWd0OiB7XG4gICAgICAgICAgICAgICAgICBGaW5JbnN0bklkOiB7XG4gICAgICAgICAgICAgICAgICAgIEJJQzogcGF5bWVudC5iZW5lZmljaWFyeUFjY291bnQuYmljLFxuICAgICAgICAgICAgICAgICAgfSxcbiAgICAgICAgICAgICAgICB9LFxuICAgICAgICAgICAgICAgIENkdHI6IHtcbiAgICAgICAgICAgICAgICAgIE5tOiBQYXltZW50VmFsaWRhdG9yLnNhbml0aXplVGV4dChwYXltZW50LmJlbmVmaWNpYXJ5Lm5hbWUsIDcwKSxcbiAgICAgICAgICAgICAgICB9LFxuICAgICAgICAgICAgICAgIENkdHJBY2N0OiB7XG4gICAgICAgICAgICAgICAgICBJZDoge1xuICAgICAgICAgICAgICAgICAgICBJQkFOOiBwYXltZW50LmJlbmVmaWNpYXJ5QWNjb3VudC5pYmFuLFxuICAgICAgICAgICAgICAgICAgfSxcbiAgICAgICAgICAgICAgICB9LFxuICAgICAgICAgICAgICAgIFJtdEluZjogcGF5bWVudC5yZW1pdHRhbmNlSW5mbyA/IHtcbiAgICAgICAgICAgICAgICAgIFVzdHJkOiBQYXltZW50VmFsaWRhdG9yLnNhbml0aXplVGV4dChwYXltZW50LnJlbWl0dGFuY2VJbmZvLCAxNDApLFxuICAgICAgICAgICAgICAgIH0gOiB1bmRlZmluZWQsXG4gICAgICAgICAgICAgIH0pKSxcbiAgICAgICAgICAgIH0sXG4gICAgICAgICAgfSxcbiAgICAgICAgfSxcbiAgICAgIH07XG5cbiAgICAgIGNvbnN0IGJ1aWxkZXIgPSBuZXcgeG1sMmpzLkJ1aWxkZXIoe1xuICAgICAgICB4bWxkZWM6IHsgdmVyc2lvbjogJzEuMCcsIGVuY29kaW5nOiBvcHRpb25zLmVuY29kaW5nIHx8ICdVVEYtOCcgfSxcbiAgICAgICAgcmVuZGVyT3B0czogeyBwcmV0dHk6IHRydWUsIGluZGVudDogJyAgJywgbmV3bGluZTogJ1xcbicgfSxcbiAgICAgIH0pO1xuXG4gICAgICBjb25zdCB4bWwgPSBidWlsZGVyLmJ1aWxkT2JqZWN0KHhtbE9iaik7XG4gICAgICBjb25zdCBmaWxlTmFtZSA9IG9wdGlvbnMuZmlsZU5hbWUgfHwgYFNFUEFfQ1RfJHtiYXRjaC5iYXRjaE51bWJlcn1fJHtmb3JtYXREYXRlKG5ldyBEYXRlKCksICd5eXl5TU1kZCcpfS54bWxgO1xuXG4gICAgICByZXR1cm4ge1xuICAgICAgICBzdWNjZXNzOiB0cnVlLFxuICAgICAgICBjb250ZW50OiB4bWwsXG4gICAgICAgIGZpbGVOYW1lLFxuICAgICAgfTtcbiAgICB9IGNhdGNoIChlcnJvcikge1xuICAgICAgcmV0dXJuIHtcbiAgICAgICAgc3VjY2VzczogZmFsc2UsXG4gICAgICAgIGVycm9yOiBlcnJvciBpbnN0YW5jZW9mIEVycm9yID8gZXJyb3IubWVzc2FnZSA6ICdTRVBBIGdlbmVyYXRpb24gZmFpbGVkJyxcbiAgICAgIH07XG4gICAgfVxuICB9XG5cbiAgLyoqXG4gICAqIEdlbmVyYXRlIEFDSCBOQUNIQSBmaWxlXG4gICAqL1xuICBzdGF0aWMgYXN5bmMgZ2VuZXJhdGVBQ0goYmF0Y2g6IFBheW1lbnRCYXRjaCwgb3B0aW9uczogRXhwb3J0T3B0aW9ucyk6IFByb21pc2U8R2VuZXJhdG9yUmVzdWx0PiB7XG4gICAgdHJ5IHtcbiAgICAgIGNvbnN0IGNvbmZpZyA9IG9wdGlvbnMuYWNoQ29uZmlnITtcbiAgICAgIGNvbnN0IGxpbmVzOiBzdHJpbmdbXSA9IFtdO1xuICAgICAgY29uc3QgbGluZUVuZGluZyA9IG9wdGlvbnMubGluZUVuZGluZyA9PT0gJ0NSTEYnID8gJ1xcclxcbicgOiAnXFxuJztcblxuICAgICAgLy8gRmlsZSBIZWFkZXIgUmVjb3JkICgxKVxuICAgICAgbGluZXMucHVzaCh0aGlzLmZvcm1hdEFDSFJlY29yZChbXG4gICAgICAgIHsgdmFsdWU6ICcxJywgbGVuZ3RoOiAxIH0sICAgICAgICAgICAgICAgICAgICAvLyBSZWNvcmQgVHlwZVxuICAgICAgICB7IHZhbHVlOiAnMDEnLCBsZW5ndGg6IDIgfSwgICAgICAgICAgICAgICAgICAgLy8gUHJpb3JpdHkgQ29kZVxuICAgICAgICB7IHZhbHVlOiBjb25maWcuaW1tZWRpYXRlRGVzdGluYXRpb24sIGxlbmd0aDogMTAsIHBhZExlZnQ6IHRydWUsIHBhZENoYXI6ICcgJyB9LFxuICAgICAgICB7IHZhbHVlOiBjb25maWcuaW1tZWRpYXRlT3JpZ2luLCBsZW5ndGg6IDEwLCBwYWRMZWZ0OiB0cnVlLCBwYWRDaGFyOiAnICcgfSxcbiAgICAgICAgeyB2YWx1ZTogZm9ybWF0RGF0ZShuZXcgRGF0ZSgpLCAneXlNTWRkJyksIGxlbmd0aDogNiB9LCAgLy8gRmlsZSBDcmVhdGlvbiBEYXRlXG4gICAgICAgIHsgdmFsdWU6IGZvcm1hdERhdGUobmV3IERhdGUoKSwgJ0hIbW0nKSwgbGVuZ3RoOiA0IH0sICAgIC8vIEZpbGUgQ3JlYXRpb24gVGltZVxuICAgICAgICB7IHZhbHVlOiBjb25maWcuZmlsZUlkTW9kaWZpZXIgfHwgJ0EnLCBsZW5ndGg6IDEgfSxcbiAgICAgICAgeyB2YWx1ZTogJzA5NCcsIGxlbmd0aDogMyB9LCAgICAgICAgICAgICAgICAgIC8vIFJlY29yZCBTaXplXG4gICAgICAgIHsgdmFsdWU6ICcxMCcsIGxlbmd0aDogMiB9LCAgICAgICAgICAgICAgICAgICAvLyBCbG9ja2luZyBGYWN0b3JcbiAgICAgICAgeyB2YWx1ZTogJzEnLCBsZW5ndGg6IDEgfSwgICAgICAgICAgICAgICAgICAgIC8vIEZvcm1hdCBDb2RlXG4gICAgICAgIHsgdmFsdWU6IGNvbmZpZy5pbW1lZGlhdGVEZXN0aW5hdGlvbk5hbWUsIGxlbmd0aDogMjMgfSxcbiAgICAgICAgeyB2YWx1ZTogY29uZmlnLmltbWVkaWF0ZU9yaWdpbk5hbWUsIGxlbmd0aDogMjMgfSxcbiAgICAgICAgeyB2YWx1ZTogJycsIGxlbmd0aDogOCB9LCAgICAgICAgICAgICAgICAgICAgIC8vIFJlZmVyZW5jZSBDb2RlXG4gICAgICBdKSk7XG5cbiAgICAgIC8vIEJhdGNoIEhlYWRlciBSZWNvcmQgKDUpXG4gICAgICBsaW5lcy5wdXNoKHRoaXMuZm9ybWF0QUNIUmVjb3JkKFtcbiAgICAgICAgeyB2YWx1ZTogJzUnLCBsZW5ndGg6IDEgfSwgICAgICAgICAgICAgICAgICAgIC8vIFJlY29yZCBUeXBlXG4gICAgICAgIHsgdmFsdWU6IGNvbmZpZy5zZXJ2aWNlQ2xhc3NDb2RlLCBsZW5ndGg6IDMgfSxcbiAgICAgICAgeyB2YWx1ZTogY29uZmlnLmNvbXBhbnlOYW1lLCBsZW5ndGg6IDE2IH0sXG4gICAgICAgIHsgdmFsdWU6IGNvbmZpZy5jb21wYW55RGlzY3JldGlvbmFyeURhdGEgfHwgJycsIGxlbmd0aDogMjAgfSxcbiAgICAgICAgeyB2YWx1ZTogY29uZmlnLmNvbXBhbnlJZCwgbGVuZ3RoOiAxMCB9LFxuICAgICAgICB7IHZhbHVlOiBjb25maWcuc3RhbmRhcmRFbnRyeUNsYXNzQ29kZSwgbGVuZ3RoOiAzIH0sXG4gICAgICAgIHsgdmFsdWU6IGNvbmZpZy5jb21wYW55RW50cnlEZXNjcmlwdGlvbiwgbGVuZ3RoOiAxMCB9LFxuICAgICAgICB7IHZhbHVlOiAnJywgbGVuZ3RoOiA2IH0sICAgICAgICAgICAgICAgICAgICAgLy8gQ29tcGFueSBEZXNjcmlwdGl2ZSBEYXRlXG4gICAgICAgIHsgdmFsdWU6IGZvcm1hdERhdGUoY29uZmlnLmVmZmVjdGl2ZUVudHJ5RGF0ZSwgJ3l5TU1kZCcpLCBsZW5ndGg6IDYgfSxcbiAgICAgICAgeyB2YWx1ZTogJycsIGxlbmd0aDogMyB9LCAgICAgICAgICAgICAgICAgICAgIC8vIFNldHRsZW1lbnQgRGF0ZVxuICAgICAgICB7IHZhbHVlOiAnMScsIGxlbmd0aDogMSB9LCAgICAgICAgICAgICAgICAgICAgLy8gT3JpZ2luYXRvciBTdGF0dXMgQ29kZVxuICAgICAgICB7IHZhbHVlOiBjb25maWcub3JpZ2luYXRvcklkLnN1YnN0cmluZygwLCA4KSwgbGVuZ3RoOiA4IH0sXG4gICAgICAgIHsgdmFsdWU6ICcwMDAwMDAxJywgbGVuZ3RoOiA3IH0sICAgICAgICAgICAgICAvLyBCYXRjaCBOdW1iZXJcbiAgICAgIF0pKTtcblxuICAgICAgLy8gRW50cnkgRGV0YWlsIFJlY29yZHMgKDYpXG4gICAgICBsZXQgZW50cnlIYXNoID0gMDtcbiAgICAgIGxldCB0b3RhbERlYml0cyA9IDA7XG4gICAgICBsZXQgdG90YWxDcmVkaXRzID0gMDtcblxuICAgICAgYmF0Y2gucGF5bWVudHMuZm9yRWFjaCgocGF5bWVudCwgaW5kZXgpID0+IHtcbiAgICAgICAgY29uc3Qgcm91dGluZ051bWJlciA9IHBheW1lbnQuYmVuZWZpY2lhcnlBY2NvdW50LnJvdXRpbmdOdW1iZXIhO1xuICAgICAgICBlbnRyeUhhc2ggKz0gcGFyc2VJbnQocm91dGluZ051bWJlci5zdWJzdHJpbmcoMCwgOCksIDEwKTtcblxuICAgICAgICAvLyBEZXRlcm1pbmUgdHJhbnNhY3Rpb24gY29kZSAoMjIgPSBjaGVja2luZyBjcmVkaXQsIDMyID0gc2F2aW5ncyBjcmVkaXQpXG4gICAgICAgIGNvbnN0IHRyYW5zYWN0aW9uQ29kZSA9ICcyMic7IC8vIERlZmF1bHQgdG8gY2hlY2tpbmcgY3JlZGl0XG4gICAgICAgIFxuICAgICAgICB0b3RhbENyZWRpdHMgKz0gTWF0aC5yb3VuZChwYXltZW50LmFtb3VudCAqIDEwMCk7XG5cbiAgICAgICAgbGluZXMucHVzaCh0aGlzLmZvcm1hdEFDSFJlY29yZChbXG4gICAgICAgICAgeyB2YWx1ZTogJzYnLCBsZW5ndGg6IDEgfSwgICAgICAgICAgICAgICAgICAvLyBSZWNvcmQgVHlwZVxuICAgICAgICAgIHsgdmFsdWU6IHRyYW5zYWN0aW9uQ29kZSwgbGVuZ3RoOiAyIH0sXG4gICAgICAgICAgeyB2YWx1ZTogcm91dGluZ051bWJlciwgbGVuZ3RoOiA5IH0sXG4gICAgICAgICAgeyB2YWx1ZTogcGF5bWVudC5iZW5lZmljaWFyeUFjY291bnQuYWNjb3VudE51bWJlciwgbGVuZ3RoOiAxNyB9LFxuICAgICAgICAgIHsgdmFsdWU6IE1hdGgucm91bmQocGF5bWVudC5hbW91bnQgKiAxMDApLnRvU3RyaW5nKCksIGxlbmd0aDogMTAsIHBhZExlZnQ6IHRydWUsIHBhZENoYXI6ICcwJyB9LFxuICAgICAgICAgIHsgdmFsdWU6IHBheW1lbnQuYmVuZWZpY2lhcnkubmF0aW9uYWxJZCB8fCAnJywgbGVuZ3RoOiAxNSB9LFxuICAgICAgICAgIHsgdmFsdWU6IHBheW1lbnQuYmVuZWZpY2lhcnkubmFtZSwgbGVuZ3RoOiAyMiB9LFxuICAgICAgICAgIHsgdmFsdWU6ICcnLCBsZW5ndGg6IDIgfSwgICAgICAgICAgICAgICAgICAgLy8gRGlzY3JldGlvbmFyeSBEYXRhXG4gICAgICAgICAgeyB2YWx1ZTogJzAnLCBsZW5ndGg6IDEgfSwgICAgICAgICAgICAgICAgICAvLyBBZGRlbmRhIFJlY29yZCBJbmRpY2F0b3JcbiAgICAgICAgICB7IHZhbHVlOiBjb25maWcub3JpZ2luYXRvcklkLnN1YnN0cmluZygwLCA4KSwgbGVuZ3RoOiA4IH0sXG4gICAgICAgICAgeyB2YWx1ZTogKGluZGV4ICsgMSkudG9TdHJpbmcoKS5wYWRTdGFydCg3LCAnMCcpLCBsZW5ndGg6IDcgfSwgLy8gVHJhY2UgTnVtYmVyXG4gICAgICAgIF0pKTtcbiAgICAgIH0pO1xuXG4gICAgICAvLyBCYXRjaCBDb250cm9sIFJlY29yZCAoOClcbiAgICAgIGxpbmVzLnB1c2godGhpcy5mb3JtYXRBQ0hSZWNvcmQoW1xuICAgICAgICB7IHZhbHVlOiAnOCcsIGxlbmd0aDogMSB9LCAgICAgICAgICAgICAgICAgICAgLy8gUmVjb3JkIFR5cGVcbiAgICAgICAgeyB2YWx1ZTogY29uZmlnLnNlcnZpY2VDbGFzc0NvZGUsIGxlbmd0aDogMyB9LFxuICAgICAgICB7IHZhbHVlOiBiYXRjaC5wYXltZW50cy5sZW5ndGgudG9TdHJpbmcoKSwgbGVuZ3RoOiA2LCBwYWRMZWZ0OiB0cnVlLCBwYWRDaGFyOiAnMCcgfSxcbiAgICAgICAgeyB2YWx1ZTogKGVudHJ5SGFzaCAlIDEwMDAwMDAwMDAwKS50b1N0cmluZygpLCBsZW5ndGg6IDEwLCBwYWRMZWZ0OiB0cnVlLCBwYWRDaGFyOiAnMCcgfSxcbiAgICAgICAgeyB2YWx1ZTogdG90YWxEZWJpdHMudG9TdHJpbmcoKSwgbGVuZ3RoOiAxMiwgcGFkTGVmdDogdHJ1ZSwgcGFkQ2hhcjogJzAnIH0sXG4gICAgICAgIHsgdmFsdWU6IHRvdGFsQ3JlZGl0cy50b1N0cmluZygpLCBsZW5ndGg6IDEyLCBwYWRMZWZ0OiB0cnVlLCBwYWRDaGFyOiAnMCcgfSxcbiAgICAgICAgeyB2YWx1ZTogY29uZmlnLmNvbXBhbnlJZCwgbGVuZ3RoOiAxMCB9LFxuICAgICAgICB7IHZhbHVlOiAnJywgbGVuZ3RoOiAxOSB9LCAgICAgICAgICAgICAgICAgICAgLy8gTWVzc2FnZSBBdXRoZW50aWNhdGlvbiBDb2RlXG4gICAgICAgIHsgdmFsdWU6ICcnLCBsZW5ndGg6IDYgfSwgICAgICAgICAgICAgICAgICAgICAvLyBSZXNlcnZlZFxuICAgICAgICB7IHZhbHVlOiBjb25maWcub3JpZ2luYXRvcklkLnN1YnN0cmluZygwLCA4KSwgbGVuZ3RoOiA4IH0sXG4gICAgICAgIHsgdmFsdWU6ICcwMDAwMDAxJywgbGVuZ3RoOiA3IH0sICAgICAgICAgICAgICAvLyBCYXRjaCBOdW1iZXJcbiAgICAgIF0pKTtcblxuICAgICAgLy8gRmlsZSBDb250cm9sIFJlY29yZCAoOSlcbiAgICAgIGNvbnN0IGJhdGNoQ291bnQgPSAxO1xuICAgICAgY29uc3QgYmxvY2tDb3VudCA9IE1hdGguY2VpbCgobGluZXMubGVuZ3RoICsgMSkgLyAxMCk7XG4gICAgICBcbiAgICAgIGxpbmVzLnB1c2godGhpcy5mb3JtYXRBQ0hSZWNvcmQoW1xuICAgICAgICB7IHZhbHVlOiAnOScsIGxlbmd0aDogMSB9LCAgICAgICAgICAgICAgICAgICAgLy8gUmVjb3JkIFR5cGVcbiAgICAgICAgeyB2YWx1ZTogYmF0Y2hDb3VudC50b1N0cmluZygpLCBsZW5ndGg6IDYsIHBhZExlZnQ6IHRydWUsIHBhZENoYXI6ICcwJyB9LFxuICAgICAgICB7IHZhbHVlOiBibG9ja0NvdW50LnRvU3RyaW5nKCksIGxlbmd0aDogNiwgcGFkTGVmdDogdHJ1ZSwgcGFkQ2hhcjogJzAnIH0sXG4gICAgICAgIHsgdmFsdWU6IGJhdGNoLnBheW1lbnRzLmxlbmd0aC50b1N0cmluZygpLCBsZW5ndGg6IDgsIHBhZExlZnQ6IHRydWUsIHBhZENoYXI6ICcwJyB9LFxuICAgICAgICB7IHZhbHVlOiAoZW50cnlIYXNoICUgMTAwMDAwMDAwMDApLnRvU3RyaW5nKCksIGxlbmd0aDogMTAsIHBhZExlZnQ6IHRydWUsIHBhZENoYXI6ICcwJyB9LFxuICAgICAgICB7IHZhbHVlOiB0b3RhbERlYml0cy50b1N0cmluZygpLCBsZW5ndGg6IDEyLCBwYWRMZWZ0OiB0cnVlLCBwYWRDaGFyOiAnMCcgfSxcbiAgICAgICAgeyB2YWx1ZTogdG90YWxDcmVkaXRzLnRvU3RyaW5nKCksIGxlbmd0aDogMTIsIHBhZExlZnQ6IHRydWUsIHBhZENoYXI6ICcwJyB9LFxuICAgICAgICB7IHZhbHVlOiAnJywgbGVuZ3RoOiAzOSB9LCAgICAgICAgICAgICAgICAgICAgLy8gUmVzZXJ2ZWRcbiAgICAgIF0pKTtcblxuICAgICAgLy8gUGFkIHRvIGNvbXBsZXRlIGJsb2NrXG4gICAgICB3aGlsZSAobGluZXMubGVuZ3RoICUgMTAgIT09IDApIHtcbiAgICAgICAgbGluZXMucHVzaCgnOScucmVwZWF0KDk0KSk7XG4gICAgICB9XG5cbiAgICAgIGNvbnN0IGNvbnRlbnQgPSBsaW5lcy5qb2luKGxpbmVFbmRpbmcpO1xuICAgICAgY29uc3QgZmlsZU5hbWUgPSBvcHRpb25zLmZpbGVOYW1lIHx8IGBBQ0hfJHtiYXRjaC5iYXRjaE51bWJlcn1fJHtmb3JtYXREYXRlKG5ldyBEYXRlKCksICd5eXl5TU1kZCcpfS50eHRgO1xuXG4gICAgICByZXR1cm4ge1xuICAgICAgICBzdWNjZXNzOiB0cnVlLFxuICAgICAgICBjb250ZW50LFxuICAgICAgICBmaWxlTmFtZSxcbiAgICAgIH07XG4gICAgfSBjYXRjaCAoZXJyb3IpIHtcbiAgICAgIHJldHVybiB7XG4gICAgICAgIHN1Y2Nlc3M6IGZhbHNlLFxuICAgICAgICBlcnJvcjogZXJyb3IgaW5zdGFuY2VvZiBFcnJvciA/IGVycm9yLm1lc3NhZ2UgOiAnQUNIIGdlbmVyYXRpb24gZmFpbGVkJyxcbiAgICAgIH07XG4gICAgfVxuICB9XG5cbiAgLyoqXG4gICAqIEdlbmVyYXRlIEJBQ1MgU3RhbmRhcmQgMTggZmlsZVxuICAgKi9cbiAgc3RhdGljIGFzeW5jIGdlbmVyYXRlQkFDUyhiYXRjaDogUGF5bWVudEJhdGNoLCBvcHRpb25zOiBFeHBvcnRPcHRpb25zKTogUHJvbWlzZTxHZW5lcmF0b3JSZXN1bHQ+IHtcbiAgICB0cnkge1xuICAgICAgY29uc3QgY29uZmlnID0gb3B0aW9ucy5iYWNzQ29uZmlnITtcbiAgICAgIGNvbnN0IGxpbmVzOiBzdHJpbmdbXSA9IFtdO1xuICAgICAgY29uc3QgbGluZUVuZGluZyA9IG9wdGlvbnMubGluZUVuZGluZyA9PT0gJ0NSTEYnID8gJ1xcclxcbicgOiAnXFxuJztcblxuICAgICAgLy8gVk9MMSAtIFZvbHVtZSBIZWFkZXJcbiAgICAgIGxpbmVzLnB1c2goYFZPTDEke2NvbmZpZy51c2VyTnVtYmVyLnBhZEVuZCg2KX0gICAgICAgICAgICAgICAgICAgICAgICAgICAgICAkeycxJy5wYWRFbmQoMjApfSAgICAgICAgICAgICAgICAgIGApO1xuXG4gICAgICAvLyBIRFIxIC0gRmlsZSBIZWFkZXJcbiAgICAgIGxpbmVzLnB1c2goYEhEUjFBJHtjb25maWcudXNlck51bWJlci5wYWRFbmQoNil9UyAgMSAgICAgICAgICAgICAgICAke2Zvcm1hdERhdGUoYmF0Y2gucGF5bWVudERhdGUsICd5eWRkZCcpfSAke2Zvcm1hdERhdGUoYmF0Y2gucGF5bWVudERhdGUsICd5eWRkZCcpfTAwMDAwMCAgIGApO1xuXG4gICAgICAvLyBVSEwxIC0gVXNlciBIZWFkZXIgTGFiZWxcbiAgICAgIGxpbmVzLnB1c2goYFVITDEgJHtmb3JtYXREYXRlKGJhdGNoLnBheW1lbnREYXRlLCAneXlkZGQnKX05OTk5OTkgICAgMDAwMDAwMDAxREFJTFkgIDAwMSR7Y29uZmlnLnNlcnZpY2VVc2VyTnVtYmVyLnBhZEVuZCg2KX0gICAgICAgICBgKTtcblxuICAgICAgLy8gRGF0YSByZWNvcmRzXG4gICAgICBsZXQgdG90YWxBbW91bnQgPSAwO1xuICAgICAgYmF0Y2gucGF5bWVudHMuZm9yRWFjaCgocGF5bWVudCkgPT4ge1xuICAgICAgICBjb25zdCBzb3J0Q29kZSA9IHBheW1lbnQuYmVuZWZpY2lhcnlBY2NvdW50LnNvcnRDb2RlIS5yZXBsYWNlKC8tL2csICcnKTtcbiAgICAgICAgY29uc3QgYWNjb3VudE51bWJlciA9IHBheW1lbnQuYmVuZWZpY2lhcnlBY2NvdW50LmFjY291bnROdW1iZXIucGFkU3RhcnQoOCwgJzAnKTtcbiAgICAgICAgY29uc3QgYW1vdW50ID0gTWF0aC5yb3VuZChwYXltZW50LmFtb3VudCAqIDEwMCkudG9TdHJpbmcoKS5wYWRTdGFydCgxMSwgJzAnKTtcbiAgICAgICAgY29uc3QgbmFtZSA9IFBheW1lbnRWYWxpZGF0b3Iuc2FuaXRpemVUZXh0KHBheW1lbnQuYmVuZWZpY2lhcnkubmFtZSwgMTgpLnBhZEVuZCgxOCk7XG4gICAgICAgIGNvbnN0IHJlZmVyZW5jZSA9IFBheW1lbnRWYWxpZGF0b3Iuc2FuaXRpemVUZXh0KHBheW1lbnQucGF5bWVudFJlZmVyZW5jZSB8fCAnJywgMTgpLnBhZEVuZCgxOCk7XG5cbiAgICAgICAgdG90YWxBbW91bnQgKz0gTWF0aC5yb3VuZChwYXltZW50LmFtb3VudCAqIDEwMCk7XG5cbiAgICAgICAgLy8gVHJhbnNhY3Rpb24gdHlwZTogOTkgPSBDcmVkaXRcbiAgICAgICAgbGluZXMucHVzaChgJHtzb3J0Q29kZX0ke2FjY291bnROdW1iZXJ9MDA5OSR7YW1vdW50fSR7Y29uZmlnLnNlcnZpY2VVc2VyTnVtYmVyLnBhZEVuZCg2KX0ke3JlZmVyZW5jZX0ke25hbWV9YCk7XG4gICAgICB9KTtcblxuICAgICAgLy8gRU9GMSAtIEVuZCBvZiBGaWxlXG4gICAgICBsaW5lcy5wdXNoKGBFT0YxQSR7Y29uZmlnLnVzZXJOdW1iZXIucGFkRW5kKDYpfVMgIDEgICAgICAgICAgICAgICAgJHtmb3JtYXREYXRlKGJhdGNoLnBheW1lbnREYXRlLCAneXlkZGQnKX0gJHtmb3JtYXREYXRlKGJhdGNoLnBheW1lbnREYXRlLCAneXlkZGQnKX0wMDAwMDAgICBgKTtcblxuICAgICAgLy8gVVRMMSAtIFVzZXIgVHJhaWxlciBMYWJlbFxuICAgICAgY29uc3QgdG90YWxBbW91bnRTdHIgPSB0b3RhbEFtb3VudC50b1N0cmluZygpLnBhZFN0YXJ0KDEzLCAnMCcpO1xuICAgICAgbGluZXMucHVzaChgVVRMMSAke3RvdGFsQW1vdW50U3RyfSR7YmF0Y2gucGF5bWVudHMubGVuZ3RoLnRvU3RyaW5nKCkucGFkU3RhcnQoNywgJzAnKX0gICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgIGApO1xuXG4gICAgICBjb25zdCBjb250ZW50ID0gbGluZXMuam9pbihsaW5lRW5kaW5nKTtcbiAgICAgIGNvbnN0IGZpbGVOYW1lID0gb3B0aW9ucy5maWxlTmFtZSB8fCBgQkFDU18ke2JhdGNoLmJhdGNoTnVtYmVyfV8ke2Zvcm1hdERhdGUobmV3IERhdGUoKSwgJ3l5eXlNTWRkJyl9LnR4dGA7XG5cbiAgICAgIHJldHVybiB7XG4gICAgICAgIHN1Y2Nlc3M6IHRydWUsXG4gICAgICAgIGNvbnRlbnQsXG4gICAgICAgIGZpbGVOYW1lLFxuICAgICAgfTtcbiAgICB9IGNhdGNoIChlcnJvcikge1xuICAgICAgcmV0dXJuIHtcbiAgICAgICAgc3VjY2VzczogZmFsc2UsXG4gICAgICAgIGVycm9yOiBlcnJvciBpbnN0YW5jZW9mIEVycm9yID8gZXJyb3IubWVzc2FnZSA6ICdCQUNTIGdlbmVyYXRpb24gZmFpbGVkJyxcbiAgICAgIH07XG4gICAgfVxuICB9XG5cbiAgLyoqXG4gICAqIEdlbmVyYXRlIEluZGlhbiBiYW5rIGZvcm1hdCAoTkVGVC9SVEdTKVxuICAgKi9cbiAgc3RhdGljIGFzeW5jIGdlbmVyYXRlSW5kaWFuRm9ybWF0KFxuICAgIGJhdGNoOiBQYXltZW50QmF0Y2gsXG4gICAgb3B0aW9uczogRXhwb3J0T3B0aW9uc1xuICApOiBQcm9taXNlPEdlbmVyYXRvclJlc3VsdD4ge1xuICAgIHRyeSB7XG4gICAgICBjb25zdCBsaW5lczogc3RyaW5nW10gPSBbXTtcbiAgICAgIGNvbnN0IGxpbmVFbmRpbmcgPSBvcHRpb25zLmxpbmVFbmRpbmcgPT09ICdDUkxGJyA/ICdcXHJcXG4nIDogJ1xcbic7XG4gICAgICBjb25zdCBmb3JtYXRUeXBlID0gb3B0aW9ucy5mb3JtYXQgPT09ICdSVEdTJyA/ICdSVEdTJyA6ICdORUZUJztcblxuICAgICAgLy8gSGVhZGVyIHJlY29yZFxuICAgICAgbGluZXMucHVzaChbXG4gICAgICAgICdIJywgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAvLyBSZWNvcmQgVHlwZVxuICAgICAgICBmb3JtYXREYXRlKG5ldyBEYXRlKCksICdkZE1NeXl5eScpLCAgICAgICAgICAgLy8gRmlsZSBEYXRlXG4gICAgICAgIGJhdGNoLmJhdGNoTnVtYmVyLnBhZEVuZCgxNiksICAgICAgICAgICAgICAgICAvLyBCYXRjaCBSZWZlcmVuY2VcbiAgICAgICAgYmF0Y2gub3JpZ2luYXRvci5hY2NvdW50TnVtYmVyLnBhZEVuZCgyMCksICAgLy8gRGViaXQgQWNjb3VudFxuICAgICAgICBiYXRjaC5vcmlnaW5hdG9yLmlmc2NDb2RlPy5wYWRFbmQoMTEpIHx8ICcnLnBhZEVuZCgxMSksXG4gICAgICAgIGZvcm1hdFR5cGUucGFkRW5kKDQpLFxuICAgICAgICBiYXRjaC5wYXltZW50cy5sZW5ndGgudG9TdHJpbmcoKS5wYWRTdGFydCg2LCAnMCcpLFxuICAgICAgICBNYXRoLnJvdW5kKGJhdGNoLnRvdGFsQW1vdW50ICogMTAwKS50b1N0cmluZygpLnBhZFN0YXJ0KDE3LCAnMCcpLFxuICAgICAgXS5qb2luKCd8JykpO1xuXG4gICAgICAvLyBEZXRhaWwgcmVjb3Jkc1xuICAgICAgYmF0Y2gucGF5bWVudHMuZm9yRWFjaCgocGF5bWVudCwgaW5kZXgpID0+IHtcbiAgICAgICAgbGluZXMucHVzaChbXG4gICAgICAgICAgJ0QnLCAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAvLyBSZWNvcmQgVHlwZVxuICAgICAgICAgIChpbmRleCArIDEpLnRvU3RyaW5nKCkucGFkU3RhcnQoNiwgJzAnKSwgICAvLyBTZXJpYWwgTnVtYmVyXG4gICAgICAgICAgcGF5bWVudC5iZW5lZmljaWFyeUFjY291bnQuaWZzY0NvZGU/LnBhZEVuZCgxMSkgfHwgJycsXG4gICAgICAgICAgcGF5bWVudC5iZW5lZmljaWFyeUFjY291bnQuYWNjb3VudE51bWJlci5wYWRFbmQoMjApLFxuICAgICAgICAgIE1hdGgucm91bmQocGF5bWVudC5hbW91bnQgKiAxMDApLnRvU3RyaW5nKCkucGFkU3RhcnQoMTcsICcwJyksXG4gICAgICAgICAgUGF5bWVudFZhbGlkYXRvci5zYW5pdGl6ZVRleHQocGF5bWVudC5iZW5lZmljaWFyeS5uYW1lLCA1MCkucGFkRW5kKDUwKSxcbiAgICAgICAgICBQYXltZW50VmFsaWRhdG9yLnNhbml0aXplVGV4dChwYXltZW50LnJlbWl0dGFuY2VJbmZvIHx8IHBheW1lbnQuZGVzY3JpcHRpb24sIDUwKS5wYWRFbmQoNTApLFxuICAgICAgICAgICdDJywgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgLy8gQ3JlZGl0L0RlYml0XG4gICAgICAgICAgcGF5bWVudC5iZW5lZmljaWFyeS5lbWFpbD8ucGFkRW5kKDUwKSB8fCAnJy5wYWRFbmQoNTApLFxuICAgICAgICAgIHBheW1lbnQuYmVuZWZpY2lhcnkucGhvbmU/LnBhZEVuZCgxNSkgfHwgJycucGFkRW5kKDE1KSxcbiAgICAgICAgXS5qb2luKCd8JykpO1xuICAgICAgfSk7XG5cbiAgICAgIC8vIFRyYWlsZXIgcmVjb3JkXG4gICAgICBsaW5lcy5wdXNoKFtcbiAgICAgICAgJ1QnLCAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgIC8vIFJlY29yZCBUeXBlXG4gICAgICAgIGJhdGNoLnBheW1lbnRzLmxlbmd0aC50b1N0cmluZygpLnBhZFN0YXJ0KDYsICcwJyksXG4gICAgICAgIE1hdGgucm91bmQoYmF0Y2gudG90YWxBbW91bnQgKiAxMDApLnRvU3RyaW5nKCkucGFkU3RhcnQoMTcsICcwJyksXG4gICAgICBdLmpvaW4oJ3wnKSk7XG5cbiAgICAgIGNvbnN0IGNvbnRlbnQgPSBsaW5lcy5qb2luKGxpbmVFbmRpbmcpO1xuICAgICAgY29uc3QgZmlsZU5hbWUgPSBvcHRpb25zLmZpbGVOYW1lIHx8IGAke2Zvcm1hdFR5cGV9XyR7YmF0Y2guYmF0Y2hOdW1iZXJ9XyR7Zm9ybWF0RGF0ZShuZXcgRGF0ZSgpLCAneXl5eU1NZGQnKX0udHh0YDtcblxuICAgICAgcmV0dXJuIHtcbiAgICAgICAgc3VjY2VzczogdHJ1ZSxcbiAgICAgICAgY29udGVudCxcbiAgICAgICAgZmlsZU5hbWUsXG4gICAgICB9O1xuICAgIH0gY2F0Y2ggKGVycm9yKSB7XG4gICAgICByZXR1cm4ge1xuICAgICAgICBzdWNjZXNzOiBmYWxzZSxcbiAgICAgICAgZXJyb3I6IGVycm9yIGluc3RhbmNlb2YgRXJyb3IgPyBlcnJvci5tZXNzYWdlIDogJ0luZGlhbiBmb3JtYXQgZ2VuZXJhdGlvbiBmYWlsZWQnLFxuICAgICAgfTtcbiAgICB9XG4gIH1cblxuICAvKipcbiAgICogR2VuZXJhdGUgVUFFIFdQUyAoV2FnZSBQcm90ZWN0aW9uIFN5c3RlbSkgZmlsZVxuICAgKi9cbiAgc3RhdGljIGFzeW5jIGdlbmVyYXRlV1BTKGJhdGNoOiBQYXltZW50QmF0Y2gsIG9wdGlvbnM6IEV4cG9ydE9wdGlvbnMpOiBQcm9taXNlPEdlbmVyYXRvclJlc3VsdD4ge1xuICAgIHRyeSB7XG4gICAgICBjb25zdCBjb25maWcgPSBvcHRpb25zLndwc0NvbmZpZyE7XG4gICAgICBjb25zdCBsaW5lczogc3RyaW5nW10gPSBbXTtcbiAgICAgIGNvbnN0IGxpbmVFbmRpbmcgPSBvcHRpb25zLmxpbmVFbmRpbmcgPT09ICdDUkxGJyA/ICdcXHJcXG4nIDogJ1xcbic7XG5cbiAgICAgIC8vIEhlYWRlciByZWNvcmRcbiAgICAgIGxpbmVzLnB1c2goW1xuICAgICAgICAnSCcsXG4gICAgICAgIGNvbmZpZy5lbXBsb3llcklkLnBhZEVuZCgxMyksXG4gICAgICAgIGNvbmZpZy5iYW5rQ29kZS5wYWRFbmQoNCksXG4gICAgICAgIGZvcm1hdERhdGUobmV3IERhdGUoKSwgJ2RkTU15eXl5JyksXG4gICAgICAgIGNvbmZpZy5zYWxhcnlNb250aC5wYWRTdGFydCgyLCAnMCcpLFxuICAgICAgICBjb25maWcuc2FsYXJ5WWVhcixcbiAgICAgICAgYmF0Y2gucGF5bWVudHMubGVuZ3RoLnRvU3RyaW5nKCkucGFkU3RhcnQoNiwgJzAnKSxcbiAgICAgICAgTWF0aC5yb3VuZChiYXRjaC50b3RhbEFtb3VudCAqIDEwMCkudG9TdHJpbmcoKS5wYWRTdGFydCgxNSwgJzAnKSxcbiAgICAgICAgYmF0Y2guYmF0Y2hOdW1iZXIucGFkRW5kKDIwKSxcbiAgICAgIF0uam9pbignLCcpKTtcblxuICAgICAgLy8gRW1wbG95ZWUgcmVjb3Jkc1xuICAgICAgYmF0Y2gucGF5bWVudHMuZm9yRWFjaCgocGF5bWVudCkgPT4ge1xuICAgICAgICBjb25zdCBlbXBsb3llZSA9IHBheW1lbnQubWV0YWRhdGEgfHwge307XG4gICAgICAgIFxuICAgICAgICBsaW5lcy5wdXNoKFtcbiAgICAgICAgICAnRCcsXG4gICAgICAgICAgZW1wbG95ZWUubGFib3JDYXJkTnVtYmVyPy5wYWRFbmQoMTQpIHx8ICcnLnBhZEVuZCgxNCksXG4gICAgICAgICAgZW1wbG95ZWUuZW1pcmF0ZXNJZD8ucGFkRW5kKDE4KSB8fCAnJy5wYWRFbmQoMTgpLFxuICAgICAgICAgIFBheW1lbnRWYWxpZGF0b3Iuc2FuaXRpemVUZXh0KHBheW1lbnQuYmVuZWZpY2lhcnkubmFtZSwgNTApLFxuICAgICAgICAgIHBheW1lbnQuYmVuZWZpY2lhcnlBY2NvdW50LmliYW4sXG4gICAgICAgICAgTWF0aC5yb3VuZChwYXltZW50LmFtb3VudCAqIDEwMCkudG9TdHJpbmcoKS5wYWRTdGFydCgxNSwgJzAnKSxcbiAgICAgICAgICBlbXBsb3llZS5iYXNpY1NhbGFyeSA/IE1hdGgucm91bmQoZW1wbG95ZWUuYmFzaWNTYWxhcnkgKiAxMDApLnRvU3RyaW5nKCkucGFkU3RhcnQoMTUsICcwJykgOiAnJy5wYWRTdGFydCgxNSwgJzAnKSxcbiAgICAgICAgICBlbXBsb3llZS5hbGxvd2FuY2VzID8gTWF0aC5yb3VuZChlbXBsb3llZS5hbGxvd2FuY2VzICogMTAwKS50b1N0cmluZygpLnBhZFN0YXJ0KDE1LCAnMCcpIDogJycucGFkU3RhcnQoMTUsICcwJyksXG4gICAgICAgICAgZW1wbG95ZWUuZGF5c1dvcmtlZD8udG9TdHJpbmcoKS5wYWRTdGFydCgyLCAnMCcpIHx8ICczMCcsXG4gICAgICAgICAgZW1wbG95ZWUub3ZlcnRpbWVIb3Vycz8udG9TdHJpbmcoKS5wYWRTdGFydCg0LCAnMCcpIHx8ICcwMDAwJyxcbiAgICAgICAgICBlbXBsb3llZS5sZWF2ZUJhbGFuY2U/LnRvU3RyaW5nKCkucGFkU3RhcnQoNCwgJzAnKSB8fCAnMDAwMCcsXG4gICAgICAgIF0uam9pbignLCcpKTtcbiAgICAgIH0pO1xuXG4gICAgICAvLyBUcmFpbGVyIHJlY29yZFxuICAgICAgbGluZXMucHVzaChbXG4gICAgICAgICdUJyxcbiAgICAgICAgYmF0Y2gucGF5bWVudHMubGVuZ3RoLnRvU3RyaW5nKCkucGFkU3RhcnQoNiwgJzAnKSxcbiAgICAgICAgTWF0aC5yb3VuZChiYXRjaC50b3RhbEFtb3VudCAqIDEwMCkudG9TdHJpbmcoKS5wYWRTdGFydCgxNSwgJzAnKSxcbiAgICAgIF0uam9pbignLCcpKTtcblxuICAgICAgY29uc3QgY29udGVudCA9IGxpbmVzLmpvaW4obGluZUVuZGluZyk7XG4gICAgICBjb25zdCBmaWxlTmFtZSA9IG9wdGlvbnMuZmlsZU5hbWUgfHwgYFdQU18ke2NvbmZpZy5lbXBsb3llcklkfV8ke2NvbmZpZy5zYWxhcnlZZWFyfSR7Y29uZmlnLnNhbGFyeU1vbnRofS5jc3ZgO1xuXG4gICAgICByZXR1cm4ge1xuICAgICAgICBzdWNjZXNzOiB0cnVlLFxuICAgICAgICBjb250ZW50LFxuICAgICAgICBmaWxlTmFtZSxcbiAgICAgIH07XG4gICAgfSBjYXRjaCAoZXJyb3IpIHtcbiAgICAgIHJldHVybiB7XG4gICAgICAgIHN1Y2Nlc3M6IGZhbHNlLFxuICAgICAgICBlcnJvcjogZXJyb3IgaW5zdGFuY2VvZiBFcnJvciA/IGVycm9yLm1lc3NhZ2UgOiAnV1BTIGdlbmVyYXRpb24gZmFpbGVkJyxcbiAgICAgIH07XG4gICAgfVxuICB9XG5cbiAgLyoqXG4gICAqIEhlbHBlciB0byBmb3JtYXQgQUNIIHJlY29yZHNcbiAgICovXG4gIHByaXZhdGUgc3RhdGljIGZvcm1hdEFDSFJlY29yZChcbiAgICBmaWVsZHM6IEFycmF5PHtcbiAgICAgIHZhbHVlOiBzdHJpbmc7XG4gICAgICBsZW5ndGg6IG51bWJlcjtcbiAgICAgIHBhZExlZnQ/OiBib29sZWFuO1xuICAgICAgcGFkQ2hhcj86IHN0cmluZztcbiAgICB9PlxuICApOiBzdHJpbmcge1xuICAgIHJldHVybiBmaWVsZHNcbiAgICAgIC5tYXAoKGZpZWxkKSA9PiB7XG4gICAgICAgIGNvbnN0IHBhZENoYXIgPSBmaWVsZC5wYWRDaGFyIHx8ICcgJztcbiAgICAgICAgaWYgKGZpZWxkLnBhZExlZnQpIHtcbiAgICAgICAgICByZXR1cm4gZmllbGQudmFsdWUuc3Vic3RyaW5nKDAsIGZpZWxkLmxlbmd0aCkucGFkU3RhcnQoZmllbGQubGVuZ3RoLCBwYWRDaGFyKTtcbiAgICAgICAgfVxuICAgICAgICByZXR1cm4gZmllbGQudmFsdWUuc3Vic3RyaW5nKDAsIGZpZWxkLmxlbmd0aCkucGFkRW5kKGZpZWxkLmxlbmd0aCwgcGFkQ2hhcik7XG4gICAgICB9KVxuICAgICAgLmpvaW4oJycpO1xuICB9XG59XG5cbmV4cG9ydCBkZWZhdWx0IEZvcm1hdEdlbmVyYXRvcjtcbiJdfQ==