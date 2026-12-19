// Validate P78 local statement mappings, reviewed rows and strict import limits.
import { z } from 'zod';
import { parseCsvRecords } from '@/core/csv/parse';

export const MAX_STATEMENT_BYTES = 10 * 1024 * 1024;
export const MAX_STATEMENT_ROWS = 2000;
export const MAX_STATEMENT_PAGES = 100;

export const statementMappingSchema = z
  .object({
    dateColumn: z.string().trim().min(1).max(80),
    dateFormat: z.enum(['dmy', 'ymd', 'mdy']),
    amountMode: z.enum(['signed', 'debit_credit']),
    amountColumn: z.string().trim().max(80).optional(),
    debitColumn: z.string().trim().max(80).optional(),
    creditColumn: z.string().trim().max(80).optional(),
    referenceColumn: z.string().trim().max(80).optional(),
    partyColumn: z.string().trim().max(80).optional(),
    balanceColumn: z.string().trim().max(80).optional(),
    hasHeader: z.boolean(),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.amountMode === 'signed' && !value.amountColumn) {
      context.addIssue({
        code: 'custom',
        path: ['amountColumn'],
        message: 'Choose the signed amount column.',
      });
    }
    if (
      value.amountMode === 'debit_credit' &&
      (!value.debitColumn || !value.creditColumn)
    ) {
      context.addIssue({
        code: 'custom',
        path: ['debitColumn'],
        message: 'Choose both the debit and credit columns.',
      });
    }
  });

export const statementReviewedRowSchema = z
  .object({
    statementDate: z.iso.date(),
    reference: z.string().trim().max(80).nullable(),
    party: z.string().trim().max(120).nullable(),
    direction: z.enum(['in', 'out']),
    amountPaise: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
    sourcePage: z.number().int().min(0).max(MAX_STATEMENT_PAGES),
    sourceRow: z.number().int().min(1).max(MAX_STATEMENT_ROWS),
    runningBalancePaise: z
      .number()
      .int()
      .min(-Number.MAX_SAFE_INTEGER)
      .max(Number.MAX_SAFE_INTEGER)
      .nullable(),
    rowFingerprint: z.string().regex(/^[a-f0-9]{64}$/),
    verifiedTransactionId: z.string().trim().min(1).max(120).nullable(),
    duplicateReason: z.string().trim().min(1).max(500).nullable(),
  })
  .strict();

export const statementLayoutInputSchema = z
  .object({
    accountId: z.uuid(),
    name: z.string().trim().min(2).max(120),
    format: z.enum(['csv', 'pdf']),
    mapping: statementMappingSchema,
    clientRequestId: z.uuid(),
  })
  .strict();

export const statementConfirmInputSchema = z
  .object({
    accountId: z.uuid(),
    layoutId: z.uuid().nullable(),
    fileFingerprint: z.string().regex(/^[a-f0-9]{64}$/),
    format: z.enum(['csv', 'pdf']),
    controls: z
      .object({
        pageCount: z.number().int().min(0).max(MAX_STATEMENT_PAGES),
        sourceRowCount: z.number().int().min(1).max(MAX_STATEMENT_ROWS),
        openingBalancePaise: z
          .number()
          .int()
          .min(-Number.MAX_SAFE_INTEGER)
          .max(Number.MAX_SAFE_INTEGER)
          .nullable(),
        creditControlPaise: z
          .number()
          .int()
          .nonnegative()
          .max(Number.MAX_SAFE_INTEGER)
          .nullable(),
        debitControlPaise: z
          .number()
          .int()
          .nonnegative()
          .max(Number.MAX_SAFE_INTEGER)
          .nullable(),
        closingBalancePaise: z
          .number()
          .int()
          .min(-Number.MAX_SAFE_INTEGER)
          .max(Number.MAX_SAFE_INTEGER)
          .nullable(),
      })
      .strict(),
    rows: z.array(statementReviewedRowSchema).max(MAX_STATEMENT_ROWS),
    excludedRowCount: z.number().int().min(0).max(MAX_STATEMENT_ROWS),
    excludedInPaise: z
      .number()
      .int()
      .nonnegative()
      .max(Number.MAX_SAFE_INTEGER),
    excludedOutPaise: z
      .number()
      .int()
      .nonnegative()
      .max(Number.MAX_SAFE_INTEGER),
    clientRequestId: z.uuid(),
  })
  .strict()
  .superRefine((value, context) => {
    if (
      value.rows.length + value.excludedRowCount >
      value.controls.sourceRowCount
    )
      context.addIssue({
        code: 'custom',
        path: ['excludedRowCount'],
        message: 'Selected and excluded rows cannot exceed the source.',
      });
    if (value.format === 'pdf') {
      const controls = value.controls;
      if (
        controls.pageCount < 1 ||
        controls.openingBalancePaise === null ||
        controls.creditControlPaise === null ||
        controls.debitControlPaise === null ||
        controls.closingBalancePaise === null ||
        controls.openingBalancePaise +
          controls.creditControlPaise -
          controls.debitControlPaise !==
          controls.closingBalancePaise
      )
        context.addIssue({
          code: 'custom',
          path: ['controls'],
          message: 'Check every PDF page and balance the printed controls.',
        });
    }
  });

export type StatementMapping = z.infer<typeof statementMappingSchema>;
export type StatementReviewedRow = z.infer<typeof statementReviewedRowSchema>;
export type StatementConfirmInput = z.infer<typeof statementConfirmInputSchema>;

export type StatementPreviewRow = {
  sourcePage: number;
  sourceRow: number;
  sourceLine: string;
  sourceDate: string;
  sourceAmount: string;
  sourceBalance: string | null;
  statementDate: string | null;
  reference: string | null;
  party: string | null;
  direction: 'in' | 'out' | null;
  amountPaise: number | null;
  runningBalancePaise: number | null;
  rowFingerprint: string | null;
  verifiedTransactionId: string | null;
  warnings: string[];
};

export function parseStatementAmount(source: string): number | null {
  const cleaned = source
    .replaceAll('₹', '')
    .replaceAll('Rs.', '')
    .replaceAll('Rs', '')
    .replaceAll(',', '')
    .trim();
  if (!cleaned || /^[-+]?0(?:\.0{1,2})?$/.test(cleaned)) return 0;
  const negative = cleaned.startsWith('-') || /^\(.*\)$/.test(cleaned);
  const normalized = cleaned.replace(/[()+-]/g, '').replace(/\s+(CR|DR)$/i, '');
  if (!/^\d+(?:\.\d{1,2})?$/.test(normalized)) return null;
  const [whole = '0', fraction = ''] = normalized.split('.');
  const paise = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  if (!Number.isSafeInteger(paise)) return null;
  const creditSuffix = /\bCR\b/i.test(cleaned);
  const debitSuffix = /\bDR\b/i.test(cleaned);
  return (negative || debitSuffix) && !creditSuffix ? -paise : paise;
}

export function parseStatementDate(
  source: string,
  format: StatementMapping['dateFormat'],
): string | null {
  const cleaned = source.trim().replaceAll('/', '-').replaceAll('.', '-');
  const match = cleaned.match(/^(\d{1,4})-(\d{1,2})-(\d{1,4})$/);
  if (!match) return null;
  let year: number;
  let month: number;
  let day: number;
  if (format === 'ymd') {
    year = Number(match[1]);
    month = Number(match[2]);
    day = Number(match[3]);
  } else if (format === 'mdy') {
    month = Number(match[1]);
    day = Number(match[2]);
    year = Number(match[3]);
  } else {
    day = Number(match[1]);
    month = Number(match[2]);
    year = Number(match[3]);
  }
  if (year < 100) year += 2000;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() + 1 !== month ||
    date.getUTCDate() !== day
  )
    return null;
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function columnIndex(
  headers: string[],
  row: string[],
  column: string | undefined,
): number {
  if (!column) return -1;
  const byHeader = headers.findIndex(
    (header) => header.trim().toLowerCase() === column.trim().toLowerCase(),
  );
  if (byHeader >= 0) return byHeader;
  const numeric = /^\d+$/.test(column) ? Number(column) - 1 : -1;
  return numeric >= 0 && numeric < row.length ? numeric : -1;
}

export function previewCsvStatement(
  source: string,
  mapping: StatementMapping,
): { rows: StatementPreviewRow[]; headers: string[] } {
  const records = parseCsvRecords(source);
  if (records.length === 0) throw new Error('The CSV is empty.');
  const headers = mapping.hasHeader
    ? (records.shift() ?? []).map((header) => header.trim())
    : records[0]!.map((_, index) => String(index + 1));
  if (records.length > MAX_STATEMENT_ROWS)
    throw new Error('The CSV has more than 2,000 transaction rows.');
  const rows = records.map((record, index) => {
    const get = (column?: string) => {
      const selected = columnIndex(headers, record, column);
      return selected >= 0 ? (record[selected] ?? '').trim() : '';
    };
    const sourceDate = get(mapping.dateColumn);
    const sourceBalance = mapping.balanceColumn
      ? get(mapping.balanceColumn)
      : null;
    const statementDate = parseStatementDate(sourceDate, mapping.dateFormat);
    let amount: number | null = null;
    let sourceAmount = '';
    if (mapping.amountMode === 'signed') {
      sourceAmount = get(mapping.amountColumn);
      amount = parseStatementAmount(sourceAmount);
    } else {
      const debitSource = get(mapping.debitColumn);
      const creditSource = get(mapping.creditColumn);
      const debit = debitSource ? parseStatementAmount(debitSource) : null;
      const credit = creditSource ? parseStatementAmount(creditSource) : null;
      if (debit && credit) amount = null;
      else if (debit === null && credit === null) amount = null;
      else if (debit !== null && debit !== 0) {
        amount = -debit;
        sourceAmount = get(mapping.debitColumn);
      } else if (credit !== null && credit !== 0) {
        amount = credit;
        sourceAmount = get(mapping.creditColumn);
      } else amount = 0;
    }
    const runningBalancePaise = sourceBalance
      ? parseStatementAmount(sourceBalance)
      : null;
    const warnings: string[] = [];
    if (!statementDate) warnings.push('invalid_date');
    if (amount === null) warnings.push('invalid_amount');
    if (amount === 0) warnings.push('zero_amount');
    if (sourceBalance && runningBalancePaise === null)
      warnings.push('invalid_balance');
    const reference = get(mapping.referenceColumn) || null;
    const direction: 'in' | 'out' | null =
      amount !== null && amount > 0
        ? 'in'
        : amount !== null && amount < 0
          ? 'out'
          : null;
    return {
      sourcePage: 0,
      sourceRow: index + 1 + (mapping.hasHeader ? 1 : 0),
      sourceLine: record.join(' | '),
      sourceDate,
      sourceAmount,
      sourceBalance,
      statementDate,
      reference,
      party: get(mapping.partyColumn) || null,
      direction,
      amountPaise: amount === null ? null : Math.abs(amount),
      runningBalancePaise,
      rowFingerprint: null,
      verifiedTransactionId: reference
        ? `${statementDate ?? sourceDate}:${reference}`
        : null,
      warnings,
    };
  });
  return { rows, headers };
}

export function reviewPdfLines(
  pages: readonly { page: number; lines: string[] }[],
  mapping: StatementMapping,
): StatementPreviewRow[] {
  if (pages.length === 0 || pages.length > MAX_STATEMENT_PAGES)
    throw new Error('Choose a PDF with 1 to 100 readable pages.');
  const datePattern =
    mapping.dateFormat === 'ymd'
      ? /(\d{4}[./-]\d{1,2}[./-]\d{1,2})/
      : /(\d{1,2}[./-]\d{1,2}[./-]\d{2,4})/;
  let sourceRow = 0;
  return pages.flatMap((page) =>
    page.lines.flatMap((line) => {
      const match = line.match(datePattern);
      if (!match) return [];
      sourceRow += 1;
      const date = match[1] ?? '';
      const statementDate = parseStatementDate(date, mapping.dateFormat);
      const amounts = [
        ...line.matchAll(/-?₹?\s*[\d,]+\.\d{2}(?:\s*(?:CR|DR))?/gi),
      ].map((item) => item[0].trim());
      let amountPaise: number | null = null;
      let runningBalancePaise: number | null = null;
      let uncertainDirection = false;
      if (mapping.amountMode === 'signed') {
        amountPaise = parseStatementAmount(amounts[0] ?? '');
        if (amounts.length > 1)
          runningBalancePaise = parseStatementAmount(amounts.at(-1) ?? '');
      } else {
        const candidates = amounts
          .map(parseStatementAmount)
          .filter((value): value is number => value !== null && value > 0);
        const isCredit = /\bCR\b/i.test(line);
        const isDebit =
          /\bDR\b/i.test(line) || amounts[0]?.trim().startsWith('-');
        if (isCredit === isDebit) uncertainDirection = true;
        else amountPaise = (candidates[0] ?? 0) * (isDebit ? -1 : 1);
        if (candidates.length > 1)
          runningBalancePaise = candidates.at(-1) ?? null;
      }
      const direction: 'in' | 'out' | null =
        amountPaise !== null && amountPaise > 0
          ? 'in'
          : amountPaise !== null && amountPaise < 0
            ? 'out'
            : null;
      const reference =
        line
          .slice((match.index ?? 0) + date.length)
          .replace(/-?₹?\s*[\d,]+\.\d{2}(?:\s*(?:CR|DR))?/gi, '')
          .trim()
          .slice(0, 80) || null;
      const warnings: string[] = [];
      if (!statementDate) warnings.push('invalid_date');
      if (uncertainDirection) warnings.push('uncertain_direction');
      if (amountPaise === null || amountPaise === 0)
        warnings.push('invalid_amount');
      if (runningBalancePaise === null) warnings.push('missing_balance');
      return [
        {
          sourcePage: page.page,
          sourceRow,
          sourceLine: line,
          sourceDate: date,
          sourceAmount: amounts[0] ?? '',
          sourceBalance: amounts.length > 1 ? (amounts.at(-1) ?? null) : null,
          statementDate,
          reference,
          party: null,
          direction,
          amountPaise: amountPaise === null ? null : Math.abs(amountPaise),
          runningBalancePaise,
          rowFingerprint: null,
          verifiedTransactionId: reference
            ? `${statementDate ?? date}:${reference}`
            : null,
          warnings,
        },
      ];
    }),
  );
}

export async function sha256Fingerprint(
  input: string | ArrayBuffer,
): Promise<string> {
  const data =
    typeof input === 'string' ? new TextEncoder().encode(input) : input;
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
}

export async function fingerprintStatementRows(
  rows: StatementPreviewRow[],
): Promise<StatementPreviewRow[]> {
  return Promise.all(
    rows.map(async (row) => ({
      ...row,
      rowFingerprint: await sha256Fingerprint(
        [
          row.sourcePage,
          row.sourceRow,
          row.statementDate ?? row.sourceDate,
          row.reference ?? '',
          row.direction ?? '',
          row.amountPaise ?? '',
        ].join('\n'),
      ),
    })),
  );
}
