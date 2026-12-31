import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import { EMPLOYEE_TEMPLATE, FileParser, ImportService, ImportValidator } from '../src';

const csv = 'Employee ID,First Name,Last Name,Email,Hire Date\nE1,Asha,Rao,asha@example.test,2024-02-01\n\nE2,Dev,Nair,dev@example.test,2024-03-01\n';

describe('reading files', () => {
  it('reads a CSV file and skips empty lines', async () => {
    const result = await new FileParser().parseFile(Buffer.from(csv), 'csv');
    expect(result.headers).toEqual(['Employee ID', 'First Name', 'Last Name', 'Email', 'Hire Date']);
    expect(result.rows).toHaveLength(2);
    expect(result.rows[1][3]).toBe('dev@example.test');
  });

  it('reads the chosen sheet of an Excel file', async () => {
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([['Notes'], ['ignore me']]), 'Notes');
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([['Employee ID', 'Salary'], ['E1', 52000]]), 'People');
    const buffer = XLSX.write(book, { type: 'buffer', bookType: 'xlsx' });
    const parser = new FileParser();

    const result = await parser.parseFile(buffer, 'xlsx', { sheetName: 'People' });
    expect(result.sheets).toEqual(['Notes', 'People']);
    expect(result.rows).toEqual([['E1', 52000]]);
    await expect(parser.parseFile(buffer, 'xlsx', { sheetName: 'Missing' })).rejects.toThrow(/not found/);
  });
});

describe('checking rows', () => {
  const row = (over = {}) => ({ employeeId: 'E1', firstName: 'Asha', lastName: 'Rao', email: 'asha@example.test', hireDate: '2024-02-01', ...over });

  it('accepts complete rows', async () => {
    const result = await new ImportValidator().validateAll([row(), row({ employeeId: 'E2', email: 'dev@example.test' })], 'EMPLOYEES', EMPLOYEE_TEMPLATE);
    expect(result).toMatchObject({ isValid: true, validRows: 2, invalidRows: 0 });
  });

  it('names the row and the column that are wrong', async () => {
    const result = await new ImportValidator().validateAll([row(), row({ employeeId: 'E2', email: 'not an address' })], 'EMPLOYEES', EMPLOYEE_TEMPLATE);
    expect(result.isValid).toBe(false);
    expect(result.validRows).toBe(1);
    expect(result.errors.some((e: any) => e.row === 2 && /email/i.test(JSON.stringify(e)))).toBe(true);
  });

  it('catches the same employee number twice', async () => {
    const result = await new ImportValidator().validateAll([row(), row({ email: 'other@example.test' })], 'EMPLOYEES', EMPLOYEE_TEMPLATE);
    expect(result.isValid).toBe(false);
    expect(JSON.stringify(result.errors)).toMatch(/unique/i);
  });
});

describe('import jobs', () => {
  it('refuses files that are too big or of the wrong kind', async () => {
    const service = new ImportService({ maxFileSize: 1000, allowedFileTypes: ['csv'] });
    await expect(service.createJob('t', 'u', 'EMPLOYEES', 'a.csv', 2000, 'csv', '')).rejects.toThrow(/size/);
    await expect(service.createJob('t', 'u', 'EMPLOYEES', 'a.xlsx', 10, 'xlsx', '')).rejects.toThrow(/not allowed/);
  });

  it('shows a preview with the columns matched up', async () => {
    const service = new ImportService();
    const job = await service.createJob('t', 'u', 'EMPLOYEES', 'a.csv', csv.length, 'csv', '');
    const preview = await service.getPreview(job.id, Buffer.from(csv));
    expect(JSON.stringify(preview)).toContain('employeeId');
    await expect(service.getPreview('unknown', Buffer.from(csv))).rejects.toThrow(/not found/);
  });
});
