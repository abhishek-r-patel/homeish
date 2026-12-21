// Render P81 handover receipts and release indexes as private, non-stored PDFs.
import {
  PDFDocument,
  StandardFonts,
  rgb,
  type PDFFont,
  type PDFPage,
} from 'pdf-lib';
import { ValidationError } from '../errors';
import type { CommitteeReceipt } from './committee-schemas';

const PAGE_WIDTH = 595.28;
const PAGE_HEIGHT = 841.89;
const MARGIN = 46;
const BOTTOM = 42;
const LINE_HEIGHT = 14;

interface Writer {
  document: PDFDocument;
  page: PDFPage;
  regular: PDFFont;
  bold: PDFFont;
  y: number;
}

function cleanText(value: string) {
  return value.replace(/\t/g, '  ').replace(/\r/g, '');
}

function assertSupported(value: string, font: PDFFont) {
  const supported = new Set(font.getCharacterSet());
  if (
    [...cleanText(value)].some(
      (character) =>
        character !== '\n' && !supported.has(character.codePointAt(0)!),
    )
  ) {
    throw new ValidationError(
      {
        handover:
          'Use English text without emoji for the handover PDF. The screen can still retain the Hindi record.',
      },
      'The handover PDF could not be made.',
    );
  }
}

function nextPage(writer: Writer) {
  writer.page = writer.document.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
  writer.y = PAGE_HEIGHT - MARGIN;
}

function lines(value: string, font: PDFFont, width: number) {
  const output: string[] = [];
  for (const paragraph of cleanText(value).split('\n')) {
    let line = '';
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      if (line && font.widthOfTextAtSize(next, 10) > width) {
        output.push(line);
        line = word;
      } else {
        line = next;
      }
    }
    output.push(line);
  }
  return output;
}

function text(writer: Writer, value: string, options?: { bold?: boolean }) {
  const font = options?.bold ? writer.bold : writer.regular;
  for (const line of lines(value, font, PAGE_WIDTH - MARGIN * 2)) {
    if (writer.y - LINE_HEIGHT < BOTTOM) nextPage(writer);
    writer.page.drawText(line, {
      x: MARGIN,
      y: writer.y,
      size: 10,
      font,
      color: rgb(0.1, 0.1, 0.1),
    });
    writer.y -= LINE_HEIGHT;
  }
}

function heading(writer: Writer, value: string) {
  writer.y -= 4;
  text(writer, value, { bold: true });
  writer.y -= 2;
}

function formatSummary(value: unknown) {
  if (value === null || value === undefined || value === '') return 'Not added';
  if (typeof value === 'object') {
    return Object.entries(value)
      .map(([key, item]) => `${key}: ${String(item)}`)
      .join(' | ');
  }
  return String(value);
}

async function writerFor(title: string): Promise<Writer> {
  const document = await PDFDocument.create();
  document.setTitle(title);
  document.setCreator('Homeish');
  document.setProducer('Homeish');
  const regular = await document.embedFont(StandardFonts.Helvetica);
  const bold = await document.embedFont(StandardFonts.HelveticaBold);
  return {
    document,
    page: document.addPage([PAGE_WIDTH, PAGE_HEIGHT]),
    regular,
    bold,
    y: PAGE_HEIGHT - MARGIN,
  };
}

function footer(writer: Writer) {
  const pages = writer.document.getPages();
  pages.forEach((page, index) => {
    page.drawText(
      `Homeish committee handover · Page ${index + 1} of ${pages.length}`,
      {
        x: MARGIN,
        y: 22,
        size: 8,
        font: writer.regular,
        color: rgb(0.4, 0.4, 0.4),
      },
    );
  });
}

export function committeeReceiptFileName(receipt: CommitteeReceipt) {
  return `${receipt.receipt_number.replaceAll('/', '-')}.pdf`;
}

export async function committeeReceiptPdf(receipt: CommitteeReceipt) {
  const writer = await writerFor(
    `Committee handover ${receipt.receipt_number}`,
  );
  const body = receipt.body;
  const allText = [
    receipt.receipt_number,
    body.title,
    ...body.parties.flatMap((party) => [party.member_name, party.post_name]),
    ...body.sections.flatMap((section) => [
      section.title,
      formatSummary(section.safe_summary),
      ...section.items.flatMap((item) => [
        item.safe_title,
        formatSummary(item.safe_summary),
        item.omission_reason ?? '',
      ]),
    ]),
    ...body.gaps.flatMap((gap) => [gap.reason, gap.resolution_note ?? '']),
  ];
  allText.forEach((value) => assertSupported(value, writer.regular));
  text(writer, `Committee handover receipt ${receipt.receipt_number}`, {
    bold: true,
  });
  text(writer, `${body.title} · Cutoff ${body.cutoff_on}`);
  text(
    writer,
    `Status: ${body.status.replaceAll('_', ' ')} · Issued ${receipt.issued_at.slice(0, 10)}`,
  );
  text(writer, `Inventory version ${body.inventory_version}`);
  heading(writer, 'Named parties');
  for (const party of body.parties) {
    text(
      writer,
      `${party.post_name}: ${party.member_name} · ${party.party_role} · ${party.management_role}`,
    );
  }
  heading(writer, 'Section receipt');
  for (const section of body.sections) {
    text(writer, `${section.title} · ${section.state}`, { bold: true });
    text(writer, `Summary: ${formatSummary(section.safe_summary)}`);
    for (const item of section.items) {
      text(
        writer,
        `- ${item.safe_title} · ${item.availability}${
          item.source_version ? ` · source ${item.source_version}` : ''
        }`,
      );
      text(writer, `  ${formatSummary(item.safe_summary)}`);
      if (item.omission_reason)
        text(writer, `  Exclusion: ${item.omission_reason}`);
    }
  }
  heading(writer, 'Open or resolved exceptions');
  if (body.gaps.length === 0) {
    text(writer, 'None.');
  } else {
    for (const gap of body.gaps) {
      text(
        writer,
        `${gap.status === 'open' ? 'Open' : 'Resolved'} by ${gap.due_on}: ${gap.reason}`,
      );
      if (gap.resolution_note) {
        text(
          writer,
          `${gap.resolution_kind ?? 'Resolution'}: ${gap.resolution_note}`,
        );
      }
    }
  }
  writer.y -= 8;
  text(
    writer,
    'This receipt records the dated handover snapshot. It does not grant access, prove ownership, replace source records or recall downloaded copies.',
    { bold: true },
  );
  footer(writer);
  return writer.document.save();
}

export async function committeeReceiptIndexPdf(
  receipt: CommitteeReceipt,
  includedFileNames: readonly string[],
) {
  const writer = await writerFor(
    `Committee handover index ${receipt.receipt_number}`,
  );
  const body = receipt.body;
  const content = [
    receipt.receipt_number,
    body.title,
    ...includedFileNames,
    ...body.sections.flatMap((section) =>
      section.items.map((item) => `${section.title}: ${item.safe_title}`),
    ),
  ];
  content.forEach((value) => assertSupported(value, writer.regular));
  text(writer, `Committee handover evidence index`, { bold: true });
  text(writer, `${receipt.receipt_number} · ${body.title}`);
  text(
    writer,
    `Cutoff ${body.cutoff_on} · Inventory ${body.inventory_version}`,
  );
  heading(writer, 'Included files');
  if (includedFileNames.length === 0) text(writer, 'None.');
  else
    includedFileNames.forEach((name, index) =>
      text(writer, `${index + 1}. ${name}`),
    );
  heading(writer, 'Excluded or unavailable records');
  const unavailable = body.sections.flatMap((section) =>
    section.items
      .filter((item) => item.availability !== 'available')
      .map(
        (item) =>
          `${section.title} · ${item.safe_title}: ${item.availability} · ${item.omission_reason ?? 'No reason recorded'}`,
      ),
  );
  if (unavailable.length === 0) text(writer, 'None recorded.');
  else unavailable.forEach((value) => text(writer, `- ${value}`));
  heading(writer, 'Release checks');
  text(writer, 'The recipient and live source permissions were rechecked.');
  text(writer, 'A receipt or index does not acknowledge the handover.');
  footer(writer);
  return writer.document.save();
}
