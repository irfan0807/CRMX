/**
 * Excel/CSV File Parser
 * Handles reading and parsing of import files
 */

import * as XLSX from 'xlsx';
import { parse as csvParse } from 'csv-parse/sync';
import { format, parse, isValid } from 'date-fns';
import {
  ImportJob,
  ColumnMapping,
  FieldType,
  ImportPreview,
  ValidationError,
  ValidationWarning,
} from './types';

export interface ParseOptions {
  sheetName?: string;
  headerRow?: number;
  startRow?: number;
  maxPreviewRows?: number;
  dateFormats?: string[];
}

export interface ParseResult {
  headers: string[];
  rows: any[][];
  totalRows: number;
  sheets?: string[];
  selectedSheet?: string;
}

export class FileParser {
  private dateFormats = [
    'yyyy-MM-dd',
    'MM/dd/yyyy',
    'dd/MM/yyyy',
    'yyyy/MM/dd',
    'dd-MM-yyyy',
    'MM-dd-yyyy',
    'dd.MM.yyyy',
    'yyyy.MM.dd',
  ];

  /**
   * Parse an Excel or CSV file
   */
  async parseFile(
    buffer: Buffer,
    fileType: 'xlsx' | 'xls' | 'csv',
    options: ParseOptions = {}
  ): Promise<ParseResult> {
    if (fileType === 'csv') {
      return this.parseCsv(buffer, options);
    } else {
      return this.parseExcel(buffer, options);
    }
  }

  /**
   * Parse Excel file
   */
  private parseExcel(buffer: Buffer, options: ParseOptions): ParseResult {
    const workbook = XLSX.read(buffer, {
      type: 'buffer',
      cellDates: true,
      cellNF: true,
      cellStyles: true,
    });

    const sheets = workbook.SheetNames;
    const selectedSheet = options.sheetName || sheets[0];
    const worksheet = workbook.Sheets[selectedSheet];

    if (!worksheet) {
      throw new Error(`Sheet "${selectedSheet}" not found`);
    }

    const headerRow = options.headerRow ?? 1;
    const startRow = options.startRow ?? headerRow + 1;

    // Get the range
    const range = XLSX.utils.decode_range(worksheet['!ref'] || 'A1');
    
    // Extract headers
    const headers: string[] = [];
    for (let col = range.s.c; col <= range.e.c; col++) {
      const cellAddress = XLSX.utils.encode_cell({ r: headerRow - 1, c: col });
      const cell = worksheet[cellAddress];
      headers.push(cell ? String(cell.v).trim() : `Column ${col + 1}`);
    }

    // Extract data rows
    const rows: any[][] = [];
    const maxRows = options.maxPreviewRows || Infinity;
    
    for (let row = startRow - 1; row <= range.e.r && rows.length < maxRows; row++) {
      const rowData: any[] = [];
      let hasData = false;
      
      for (let col = range.s.c; col <= range.e.c; col++) {
        const cellAddress = XLSX.utils.encode_cell({ r: row, c: col });
        const cell = worksheet[cellAddress];
        
        if (cell) {
          hasData = true;
          rowData.push(this.extractCellValue(cell));
        } else {
          rowData.push(null);
        }
      }
      
      if (hasData) {
        rows.push(rowData);
      }
    }

    return {
      headers,
      rows,
      totalRows: range.e.r - startRow + 2,
      sheets,
      selectedSheet,
    };
  }

  /**
   * Parse CSV file
   */
  private parseCsv(buffer: Buffer, options: ParseOptions): ParseResult {
    const content = buffer.toString('utf-8');
    
    const records = csvParse(content, {
      skip_empty_lines: true,
      trim: true,
      relax_column_count: true,
    });

    if (records.length === 0) {
      throw new Error('CSV file is empty');
    }

    const headerRowIndex = (options.headerRow ?? 1) - 1;
    const startRowIndex = (options.startRow ?? 2) - 1;

    const headers = records[headerRowIndex].map((h: any, i: number) => 
      h ? String(h).trim() : `Column ${i + 1}`
    );

    const maxRows = options.maxPreviewRows || Infinity;
    const rows = records
      .slice(startRowIndex, startRowIndex + maxRows)
      .map((row: any[]) => row.map(cell => this.parseCellValue(cell)));

    return {
      headers,
      rows,
      totalRows: records.length - startRowIndex,
    };
  }

  /**
   * Extract value from Excel cell
   */
  private extractCellValue(cell: XLSX.CellObject): any {
    if (cell.t === 'n' && cell.v !== undefined) {
      // Number - check if it's a date
      if (cell.t === 'n' && cell.w && /^\d{1,2}[\/\-\.]\d{1,2}[\/\-\.]\d{2,4}$/.test(cell.w)) {
        return cell.w;
      }
      return cell.v;
    }
    
    if (cell.t === 'd' && cell.v instanceof Date) {
      return format(cell.v, 'yyyy-MM-dd');
    }
    
    if (cell.t === 'b') {
      return cell.v;
    }
    
    return cell.v !== undefined ? String(cell.v).trim() : null;
  }

  /**
   * Parse a cell value from CSV
   */
  private parseCellValue(value: any): any {
    if (value === null || value === undefined || value === '') {
      return null;
    }

    const strValue = String(value).trim();

    // Try parsing as number
    if (/^-?\d+(\.\d+)?$/.test(strValue)) {
      return parseFloat(strValue);
    }

    // Try parsing as boolean
    if (['true', 'yes', '1'].includes(strValue.toLowerCase())) {
      return true;
    }
    if (['false', 'no', '0'].includes(strValue.toLowerCase())) {
      return false;
    }

    return strValue;
  }

  /**
   * Convert raw row data to mapped object
   */
  mapRowToObject(
    row: any[],
    headers: string[],
    mappings: ColumnMapping[]
  ): Record<string, any> {
    const result: Record<string, any> = {};

    for (const mapping of mappings) {
      const sourceIndex = mapping.sourceColumnIndex;
      let value = row[sourceIndex];

      // Apply transformation
      if (value !== null && value !== undefined) {
        value = this.transformValue(value, mapping);
      }

      // Apply default value if needed
      if ((value === null || value === undefined) && mapping.defaultValue !== undefined) {
        value = mapping.defaultValue;
      }

      // Set nested field if needed
      this.setNestedValue(result, mapping.targetField, value);
    }

    return result;
  }

  /**
   * Transform value based on field type and transformation rules
   */
  private transformValue(value: any, mapping: ColumnMapping): any {
    // Apply custom transformation first
    if (mapping.transformation) {
      value = this.applyTransformation(value, mapping.transformation);
    }

    // Convert to target type
    return this.convertToType(value, mapping.targetFieldType);
  }

  /**
   * Apply field transformation
   */
  private applyTransformation(value: any, transformation: any): any {
    switch (transformation.type) {
      case 'uppercase':
        return String(value).toUpperCase();
      
      case 'lowercase':
        return String(value).toLowerCase();
      
      case 'trim':
        return String(value).trim();
      
      case 'format':
        // Apply format string (e.g., for dates)
        if (transformation.format && value instanceof Date) {
          return format(value, transformation.format);
        }
        return value;
      
      default:
        return value;
    }
  }

  /**
   * Convert value to target field type
   */
  private convertToType(value: any, type: FieldType): any {
    if (value === null || value === undefined) {
      return null;
    }

    switch (type) {
      case 'string':
        return String(value);
      
      case 'number':
      case 'decimal':
      case 'currency':
      case 'percentage':
        const num = parseFloat(String(value).replace(/[^0-9.-]/g, ''));
        return isNaN(num) ? null : num;
      
      case 'integer':
        const int = parseInt(String(value).replace(/[^0-9-]/g, ''), 10);
        return isNaN(int) ? null : int;
      
      case 'date':
      case 'datetime':
        return this.parseDate(value);
      
      case 'boolean':
        if (typeof value === 'boolean') return value;
        const str = String(value).toLowerCase();
        if (['true', 'yes', '1', 'x'].includes(str)) return true;
        if (['false', 'no', '0', ''].includes(str)) return false;
        return null;
      
      case 'email':
        const email = String(value).toLowerCase().trim();
        return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : value;
      
      case 'phone':
        return String(value).replace(/[^\d+\-\s()]/g, '').trim();
      
      default:
        return value;
    }
  }

  /**
   * Parse date from various formats
   */
  private parseDate(value: any): Date | null {
    if (value instanceof Date && isValid(value)) {
      return value;
    }

    if (typeof value === 'number') {
      // Excel serial date
      const date = new Date((value - 25569) * 86400 * 1000);
      return isValid(date) ? date : null;
    }

    const strValue = String(value).trim();
    
    // Try each date format
    for (const fmt of this.dateFormats) {
      try {
        const parsed = parse(strValue, fmt, new Date());
        if (isValid(parsed)) {
          return parsed;
        }
      } catch {
        continue;
      }
    }

    // Try native Date parsing
    const nativeDate = new Date(strValue);
    return isValid(nativeDate) ? nativeDate : null;
  }

  /**
   * Set nested value in object (supports dot notation)
   */
  private setNestedValue(obj: any, path: string, value: any): void {
    const keys = path.split('.');
    let current = obj;
    
    for (let i = 0; i < keys.length - 1; i++) {
      const key = keys[i];
      if (!(key in current)) {
        current[key] = {};
      }
      current = current[key];
    }
    
    current[keys[keys.length - 1]] = value;
  }

  /**
   * Auto-detect column mappings based on header names
   */
  suggestMappings(
    headers: string[],
    templateColumns: Array<{ name: string; field: string; type: FieldType; required: boolean }>
  ): ColumnMapping[] {
    const mappings: ColumnMapping[] = [];
    
    for (const column of templateColumns) {
      const matchIndex = this.findBestMatch(headers, column.name, column.field);
      
      if (matchIndex !== -1) {
        mappings.push({
          sourceColumn: headers[matchIndex],
          sourceColumnIndex: matchIndex,
          targetField: column.field,
          targetFieldType: column.type,
          required: column.required,
        });
      }
    }
    
    return mappings;
  }

  /**
   * Find best matching header for a field
   */
  private findBestMatch(headers: string[], columnName: string, fieldName: string): number {
    const normalize = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
    
    const normalizedName = normalize(columnName);
    const normalizedField = normalize(fieldName);
    
    // Exact match on column name
    let index = headers.findIndex(h => normalize(h) === normalizedName);
    if (index !== -1) return index;
    
    // Exact match on field name
    index = headers.findIndex(h => normalize(h) === normalizedField);
    if (index !== -1) return index;
    
    // Partial match on column name
    index = headers.findIndex(h => normalize(h).includes(normalizedName) || normalizedName.includes(normalize(h)));
    if (index !== -1) return index;
    
    // Partial match on field name
    index = headers.findIndex(h => normalize(h).includes(normalizedField) || normalizedField.includes(normalize(h)));
    if (index !== -1) return index;
    
    return -1;
  }
}
