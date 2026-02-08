/**
 * Bank File Format Generators
 * Generates payment files in various formats (SEPA, ACH, BACS, etc.)
 */
import { PaymentBatch, ExportOptions } from './types';
export interface GeneratorResult {
    success: boolean;
    content?: string;
    fileName?: string;
    error?: string;
}
export declare class FormatGenerator {
    /**
     * Generate file based on format
     */
    static generate(batch: PaymentBatch, options: ExportOptions): Promise<GeneratorResult>;
    /**
     * Generate SEPA Credit Transfer XML (pain.001.001.03)
     */
    static generateSEPACreditTransfer(batch: PaymentBatch, options: ExportOptions): Promise<GeneratorResult>;
    /**
     * Generate ACH NACHA file
     */
    static generateACH(batch: PaymentBatch, options: ExportOptions): Promise<GeneratorResult>;
    /**
     * Generate BACS Standard 18 file
     */
    static generateBACS(batch: PaymentBatch, options: ExportOptions): Promise<GeneratorResult>;
    /**
     * Generate Indian bank format (NEFT/RTGS)
     */
    static generateIndianFormat(batch: PaymentBatch, options: ExportOptions): Promise<GeneratorResult>;
    /**
     * Generate UAE WPS (Wage Protection System) file
     */
    static generateWPS(batch: PaymentBatch, options: ExportOptions): Promise<GeneratorResult>;
    /**
     * Helper to format ACH records
     */
    private static formatACHRecord;
}
export default FormatGenerator;
