// Extract selectable text from a local PDF with a matching local PDF.js worker.
'use client';

import type { StatementPreviewRow } from '@/modules/expense/schemas/statement-import';
import {
  MAX_STATEMENT_BYTES,
  MAX_STATEMENT_PAGES,
  reviewPdfLines,
  type StatementMapping,
} from '@/modules/expense/schemas/statement-import';

export type PdfExtraction = {
  pageCount: number;
  rows: StatementPreviewRow[];
  pages: { page: number; lines: string[] }[];
};

export class StatementPdfError extends Error {
  constructor(
    readonly code: 'password_required' | 'password_incorrect' | 'unsupported',
    message: string,
  ) {
    super(message);
  }
}

export async function extractStatementPdf(
  file: File,
  mapping: StatementMapping,
  password = '',
): Promise<PdfExtraction> {
  if (file.size > MAX_STATEMENT_BYTES)
    throw new StatementPdfError(
      'unsupported',
      'Choose a PDF that is 10 MiB or smaller.',
    );
  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = '/pdfjs/pdf.worker.min.mjs';
  const bytes = new Uint8Array(await file.arrayBuffer());
  const loading = pdfjs.getDocument({
    data: bytes.slice(),
    password: password || undefined,
    enableXfa: false,
    disableAutoFetch: true,
    disableStream: true,
    stopAtErrors: true,
  });
  try {
    const document = await loading.promise;
    if (document.numPages > MAX_STATEMENT_PAGES)
      throw new StatementPdfError(
        'unsupported',
        'Choose a PDF with no more than 100 pages.',
      );
    const pages: PdfExtraction['pages'] = [];
    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
      const page = await document.getPage(pageNumber);
      const content = await page.getTextContent();
      const positioned = content.items.filter((item) => 'str' in item);
      const byLine = new Map<
        string,
        { y: number; text: string; x: number }[]
      >();
      for (const item of positioned) {
        if (!item.str.trim()) continue;
        const x = item.transform[4] ?? 0;
        const y = item.transform[5] ?? 0;
        const key = y.toFixed(1);
        const words = byLine.get(key) ?? [];
        words.push({ x, y, text: item.str });
        byLine.set(key, words);
      }
      const lines = [...byLine.values()]
        .sort((left, right) => (right[0]?.y ?? 0) - (left[0]?.y ?? 0))
        .map((words) =>
          words
            .sort((left, right) => left.x - right.x)
            .map((word) => word.text.trim())
            .join(' ')
            .replace(/\s+/g, ' '),
        )
        .filter(Boolean);
      pages.push({ page: pageNumber, lines });
      page.cleanup();
    }
    const rows = reviewPdfLines(pages, mapping);
    if (rows.length === 0)
      throw new StatementPdfError(
        'unsupported',
        'The selectable text in this PDF could not be read. Use CSV or enter the rows manually.',
      );
    return { pageCount: document.numPages, pages, rows };
  } catch (error) {
    const name = error instanceof Error ? error.name : '';
    const message = error instanceof Error ? error.message : '';
    if (name === 'PasswordException' || /password/i.test(message)) {
      throw new StatementPdfError(
        password ? 'password_incorrect' : 'password_required',
        password
          ? 'That password did not open the statement. Try again or cancel.'
          : 'This statement is password-protected. Enter its password locally.',
      );
    }
    if (error instanceof StatementPdfError) throw error;
    throw new StatementPdfError(
      'unsupported',
      'The selectable text in this PDF could not be read. Use CSV or enter the rows manually.',
    );
  } finally {
    bytes.fill(0);
    await loading.destroy();
  }
}
