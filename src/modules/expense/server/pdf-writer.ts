// Share the paged PDF writer used by authorized Accounts exports.
import {
  PDFDocument,
  StandardFonts,
  rgb,
  type PDFFont,
  type PDFPage,
} from 'pdf-lib';
import { pdfSafeText } from '@/modules/billing/server/documents';
export const PAGE_WIDTH = 595.28;
export const PAGE_HEIGHT = 841.89;
export const MARGIN = 48;
export type Writer = {
  document: PDFDocument;
  page: PDFPage;
  font: PDFFont;
  bold: PDFFont;
  y: number;
};

export function line(
  writer: Writer,
  left: string,
  right = '',
  options: { bold?: boolean; size?: number } = {},
) {
  const size = options.size ?? 10;
  if (writer.y - size - 6 < MARGIN) {
    writer.page = writer.document.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
    writer.y = PAGE_HEIGHT - MARGIN;
  }
  const font = options.bold ? writer.bold : writer.font;
  const safeLeft = pdfSafeText(left).slice(0, 90);
  const safeRight = pdfSafeText(right);
  writer.page.drawText(safeLeft, {
    x: MARGIN,
    y: writer.y,
    size,
    font,
    color: rgb(0.1, 0.1, 0.1),
  });
  if (safeRight)
    writer.page.drawText(safeRight, {
      x: PAGE_WIDTH - MARGIN - font.widthOfTextAtSize(safeRight, size),
      y: writer.y,
      size,
      font,
      color: rgb(0.1, 0.1, 0.1),
    });
  writer.y -= size + 6;
}

export function section(writer: Writer, title: string) {
  writer.y -= 6;
  paragraph(writer, title, { bold: true, size: 12 });
}

export function paragraph(
  writer: Writer,
  text: string,
  options: { bold?: boolean; size?: number } = {},
) {
  const size = options.size ?? 10;
  const font = options.bold ? writer.bold : writer.font;
  const words = pdfSafeText(text).trim().split(/\s+/);
  const width = PAGE_WIDTH - MARGIN * 2;
  let current = '';
  const write = (value: string) => {
    if (writer.y - size - 6 < MARGIN) {
      writer.page = writer.document.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
      writer.y = PAGE_HEIGHT - MARGIN;
    }
    writer.page.drawText(value, {
      x: MARGIN,
      y: writer.y,
      size,
      font,
      color: rgb(0.1, 0.1, 0.1),
    });
    writer.y -= size + 6;
  };
  for (const word of words) {
    if (font.widthOfTextAtSize(word, size) > width) {
      if (current) {
        write(current);
        current = '';
      }
      for (const character of word) {
        const candidate = `${current}${character}`;
        if (font.widthOfTextAtSize(candidate, size) > width && current) {
          write(current);
          current = character;
        } else {
          current = candidate;
        }
      }
      continue;
    }
    const candidate = current ? `${current} ${word}` : word;
    if (current && font.widthOfTextAtSize(candidate, size) > width) {
      write(current);
      current = word;
    } else {
      current = candidate;
    }
  }
  if (current) write(current);
}

export async function expensePdfWriter(title: string, societyName: string) {
  const document = await PDFDocument.create();
  document.setTitle(pdfSafeText(title));
  document.setProducer('Homeish');
  document.setCreator('Homeish');
  const writer: Writer = {
    document,
    page: document.addPage([PAGE_WIDTH, PAGE_HEIGHT]),
    font: await document.embedFont(StandardFonts.Helvetica),
    bold: await document.embedFont(StandardFonts.HelveticaBold),
    y: PAGE_HEIGHT - MARGIN,
  };
  line(writer, societyName, '', { bold: true, size: 16 });
  return { document, writer };
}
