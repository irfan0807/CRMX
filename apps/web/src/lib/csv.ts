import { downloadFile } from './utils';

/** Text that a spreadsheet would run as a formula gets a leading quote, so it stays text. */
function cell(value: unknown): string {
  let text = value === null || value === undefined ? '' : String(value);
  if (typeof value !== 'number' && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function toCsv(headers: string[], rows: unknown[][]): string {
  return [headers, ...rows].map((row) => row.map(cell).join(',')).join('\r\n');
}

/** Saves rows as a CSV file. The leading mark makes Excel read names in any script correctly. */
export function downloadCsv(filename: string, headers: string[], rows: unknown[][]): void {
  downloadFile(new Blob(['\uFEFF', toCsv(headers, rows)], { type: 'text/csv;charset=utf-8' }), filename);
}

/** Reads every page of a paged list, up to a limit, so an export holds more than what is on screen. */
export async function fetchAll<T>(
  load: (page: number) => Promise<{ data: { data?: T[]; meta?: { totalPages?: number } } }>,
  maxPages = 100,
): Promise<T[]> {
  const rows: T[] = [];
  for (let page = 1; page <= maxPages; page++) {
    const { data } = await load(page);
    rows.push(...(data.data || []));
    if (page >= (data.meta?.totalPages || 1)) break;
  }
  return rows;
}
