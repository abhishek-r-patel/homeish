// Share CSV size, row and field validation helpers across bulk parsers.
import {
  MAX_BULK_IMPORT_BYTES,
  MAX_BULK_IMPORT_ROWS,
  type BulkImportContext,
  type BulkImportIssue,
  type BulkImportPreview,
} from './bulk-import-shared';
import { parseCsvRecords } from './parse';

export function fileIssue(message: string): BulkImportPreview {
  return { rows: [], issues: [{ rowNumber: 1, field: 'file', message }] };
}

export function readRows(
  csv: string,
  requiredHeaders: readonly string[],
):
  | { records: Array<Record<string, string>>; issues: BulkImportIssue[] }
  | BulkImportPreview {
  if (new TextEncoder().encode(csv).byteLength > MAX_BULK_IMPORT_BYTES) {
    return fileIssue('CSV files must be 512 KB or smaller.');
  }
  let parsed: string[][];
  try {
    parsed = parseCsvRecords(csv);
  } catch (error) {
    return fileIssue(
      error instanceof Error ? error.message : 'CSV format is invalid.',
    );
  }
  if (parsed.length < 2) {
    return fileIssue('Add a header and at least one data row.');
  }
  if (parsed.length - 1 > MAX_BULK_IMPORT_ROWS) {
    return fileIssue(
      `Import no more than ${MAX_BULK_IMPORT_ROWS} rows at a time.`,
    );
  }
  const headers = parsed[0]?.map((header) => header.trim().toLowerCase()) ?? [];
  if (headers[0]?.startsWith('\uFEFF')) headers[0] = headers[0].slice(1);
  if (
    headers.length !== requiredHeaders.length ||
    requiredHeaders.some((header) => !headers.includes(header)) ||
    new Set(headers).size !== headers.length
  ) {
    return {
      rows: [],
      issues: [
        {
          rowNumber: 1,
          field: 'header',
          message: `Use the template columns: ${requiredHeaders.join(', ')}.`,
        },
      ],
    };
  }
  const indexes = new Map(headers.map((header, index) => [header, index]));
  const records = parsed.slice(1).map((values, index) => {
    const record: Record<string, string> = {};
    // Keys come from the fixed template; the file's header order only picks columns.
    for (const header of requiredHeaders) {
      record[header] = values[indexes.get(header) ?? -1]?.trim() ?? '';
    }
    if (values.length !== headers.length) {
      record.__row_error__ = 'This row has a different number of columns.';
    }
    record.__row_number__ = String(index + 2);
    return record;
  });
  return { records, issues: [] };
}

export function isUnit(
  unit: BulkImportContext['units'][number],
  blocks: BulkImportContext['blocks'],
  blockName: string,
  number: string,
) {
  const block = blockName
    ? blocks.find((item) => item.name === blockName)
    : undefined;
  return unit.number === number && unit.block_id === (block?.id ?? null);
}

export function parseBoolean(value: string): boolean | null {
  if (['yes', 'true'].includes(value.toLowerCase())) return true;
  if (['no', 'false'].includes(value.toLowerCase())) return false;
  if (!value) return false;
  return null;
}

export function rupeesToPaise(value: string): number | null {
  if (!/^\d+(\.\d{1,2})?$/.test(value)) return null;
  const amount = Math.round(Number(value) * 100);
  return amount > 0 && Number.isSafeInteger(amount) ? amount : null;
}

export function addIssue(
  issues: BulkImportIssue[],
  rowNumber: number,
  field: string,
  message: string,
) {
  issues.push({ rowNumber, field, message });
}
