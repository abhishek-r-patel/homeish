// Verify P78 local CSV/PDF parsing, strict limits and exact controls.
import { describe, expect, it } from 'vitest';
import {
  fingerprintStatementRows,
  parseStatementAmount,
  parseStatementDate,
  previewCsvStatement,
  reviewPdfLines,
  sha256Fingerprint,
  statementConfirmInputSchema,
  type StatementMapping,
} from '@/modules/expense/schemas/statement-import';
import { expenseCloseReviewCsv } from '@/modules/expense/server/book-csv-exports';
import { expenseCloseReviewPdf } from '@/modules/expense/server/statement-pdf-exports';
import type { ExpenseCloseReview } from '@/modules/expense/schemas/close-review';

const debitCredit: StatementMapping = {
  dateColumn: 'Date',
  dateFormat: 'dmy',
  amountMode: 'debit_credit',
  debitColumn: 'Debit',
  creditColumn: 'Credit',
  referenceColumn: 'Reference',
  partyColumn: 'Narration',
  balanceColumn: 'Balance',
  hasHeader: true,
};

describe('P78 statement import', () => {
  it('maps CSV debit and credit columns without guessing invalid rows', () => {
    const preview = previewCsvStatement(
      [
        'Date,Reference,Narration,Debit,Credit,Balance',
        '01/11/2026,UTR-1,Deposit,,,not money',
        '02/11/2026,UTR-2,Vendor,6000.00,,112000.00',
        '02/11/2026,UTR-3,Owner,,10000.00,122000.00',
      ].join('\n'),
      debitCredit,
    );
    expect(preview.headers).toContain('Balance');
    expect(preview.rows[0]).toMatchObject({
      direction: null,
      amountPaise: null,
      warnings: expect.arrayContaining(['invalid_amount']),
    });
    expect(preview.rows[1]).toMatchObject({
      direction: 'out',
      amountPaise: 600000,
      runningBalancePaise: 11200000,
    });
    expect(preview.rows[2]).toMatchObject({
      direction: 'in',
      amountPaise: 1000000,
      reference: 'UTR-3',
    });
  });

  it('parses signed rupee amounts, credit/debit suffixes and valid calendar dates', () => {
    expect(parseStatementAmount('₹1,18,000.00')).toBe(11800000);
    expect(parseStatementAmount('(250.25)')).toBe(-25025);
    expect(parseStatementAmount('100.00 CR')).toBe(10000);
    expect(parseStatementAmount('100.00 DR')).toBe(-10000);
    expect(parseStatementAmount('1,20,000.001')).toBeNull();
    expect(parseStatementDate('31/03/2026', 'dmy')).toBe('2026-03-31');
    expect(parseStatementDate('31/02/2026', 'dmy')).toBeNull();
  });

  it('reviews wrapped PDF transaction text page by page and flags missing balances', () => {
    const rows = reviewPdfLines(
      [
        {
          page: 1,
          lines: [
            'Opening balance ₹1,18,000.00',
            '01/11/2026 UTR-ONE ₹1,000.00 ₹1,19,000.00',
          ],
        },
        {
          page: 2,
          lines: ['02/11/2026 UTR-TWO -₹500.00'],
        },
      ],
      { ...debitCredit, amountMode: 'signed' },
    );
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      sourcePage: 1,
      direction: 'in',
      amountPaise: 100000,
      runningBalancePaise: 11900000,
    });
    expect(rows[1]).toMatchObject({
      sourcePage: 2,
      direction: 'out',
      warnings: expect.arrayContaining(['missing_balance']),
    });
  });

  it('creates opaque row and file fingerprints without retaining narration', async () => {
    const row = previewCsvStatement(
      'Date,Reference,Debit,Credit\n01-11-2026,UTR-1,1.00,\n',
      debitCredit,
    ).rows[0]!;
    const [fingerprinted] = await fingerprintStatementRows([row]);
    expect(fingerprinted.rowFingerprint).toMatch(/^[a-f0-9]{64}$/);
    expect(await sha256Fingerprint('secret local sample')).toMatch(
      /^[a-f0-9]{64}$/,
    );
    expect(fingerprinted.rowFingerprint).not.toContain('UTR-1');
  });

  it('rejects unbalanced PDFs and excess source rows', () => {
    const base = {
      accountId: crypto.randomUUID(),
      layoutId: null,
      fileFingerprint: 'a'.repeat(64),
      format: 'pdf' as const,
      controls: {
        pageCount: 1,
        sourceRowCount: 1,
        openingBalancePaise: 11800000,
        creditControlPaise: 100000,
        debitControlPaise: 0,
        closingBalancePaise: 12000000,
      },
      rows: [
        {
          statementDate: '2026-11-01',
          reference: 'UTR-1',
          party: null,
          direction: 'in' as const,
          amountPaise: 100000,
          sourcePage: 1,
          sourceRow: 1,
          runningBalancePaise: 11900000,
          rowFingerprint: 'b'.repeat(64),
          verifiedTransactionId: 'UTR-1',
          duplicateReason: null,
        },
      ],
      excludedRowCount: 0,
      excludedInPaise: 0,
      excludedOutPaise: 0,
      clientRequestId: crypto.randomUUID(),
    };
    expect(() => statementConfirmInputSchema.parse(base)).toThrow();
    expect(() =>
      statementConfirmInputSchema.parse({
        ...base,
        controls: {
          ...base.controls,
          closingBalancePaise: 11900000,
          sourceRowCount: 2001,
        },
      }),
    ).toThrow();
  });

  it('exports a reproducible private review with voucher index and no statement text', async () => {
    const review: ExpenseCloseReview = {
      id: crypto.randomUUID(),
      review_kind: 'month',
      period_start: '2026-11-01',
      period_end: '2026-11-30',
      financial_year_start: null,
      revision: 2,
      status: 'reviewed_with_exceptions',
      checks: { month_closed: true },
      exceptions: [
        {
          code: 'account_difference',
          label: 'Synthetic difference',
          amount_paise: 2000,
        },
      ],
      explanations: { general: 'Later statement evidence is expected.' },
      frozen_inputs: { voucher_cutoff: ['PV/2026-27/4'] },
      reviewed_at: '2026-12-02T09:00:00.000Z',
      reviewed_by: 'Synthetic Admin',
      invalidated_at: null,
      invalidation_reason: null,
    };
    const csv = expenseCloseReviewCsv(review);
    expect(csv).toContain('PV/2026-27/4');
    expect(csv).toContain('Revision');
    expect(csv).not.toContain('raw statement');
    const first = await expenseCloseReviewPdf('Synthetic Society', review);
    const second = await expenseCloseReviewPdf('Synthetic Society', review);
    expect(Buffer.from(first).subarray(0, 5).toString()).toBe('%PDF-');
    expect(first.byteLength).toBe(second.byteLength);
  });
});
