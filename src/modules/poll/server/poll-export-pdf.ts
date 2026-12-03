// Render completed poll snapshots as paginated, font-safe A4 PDF files.
import {
  PDFDocument,
  StandardFonts,
  rgb,
  type PDFFont,
  type PDFPage,
} from 'pdf-lib';
import { ValidationError } from '../../../core/errors';
import type { PollExport } from '../schemas/validation';
import { projectPollResults } from './results';
import {
  pollExportFormatIst,
  pollExportPercentage,
  pollExportResultSnapshot,
} from './poll-export-common';

const PAGE_WIDTH = 595.28;
const PAGE_HEIGHT = 841.89;
const MARGIN = 42;
const BOTTOM = 42;
const LINE_GAP = 5;

type PdfWriter = {
  document: PDFDocument;
  page: PDFPage;
  regular: PDFFont;
  bold: PDFFont;
  y: number;
};

function assertSupportedText(text: string, font: PDFFont) {
  const supported = new Set(font.getCharacterSet());
  if (
    [...text].some((character) => !supported.has(character.codePointAt(0)!))
  ) {
    throw new ValidationError({
      export:
        'This report contains text the PDF format cannot display. Use the CSV export instead.',
    });
  }
}

function nextPage(writer: PdfWriter) {
  writer.page = writer.document.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
  writer.y = PAGE_HEIGHT - MARGIN;
}

function splitLongWord(
  word: string,
  font: PDFFont,
  size: number,
  width: number,
) {
  const parts: string[] = [];
  let part = '';
  for (const character of word) {
    const next = part + character;
    if (part && font.widthOfTextAtSize(next, size) > width) {
      parts.push(part);
      part = character;
    } else {
      part = next;
    }
  }
  if (part) parts.push(part);
  return parts;
}

function wrapText(text: string, font: PDFFont, size: number, width: number) {
  const lines: string[] = [];
  for (const paragraph of text.split(/\r?\n/)) {
    let line = '';
    for (const rawWord of paragraph.split(/\s+/).filter(Boolean)) {
      const words =
        font.widthOfTextAtSize(rawWord, size) > width
          ? splitLongWord(rawWord, font, size, width)
          : [rawWord];
      for (const word of words) {
        const next = line ? `${line} ${word}` : word;
        if (line && font.widthOfTextAtSize(next, size) > width) {
          lines.push(line);
          line = word;
        } else {
          line = next;
        }
      }
    }
    lines.push(line);
  }
  return lines;
}

function writeText(
  writer: PdfWriter,
  text: string,
  options: { bold?: boolean; size?: number; indent?: number } = {},
) {
  const size = options.size ?? 10;
  const font = options.bold ? writer.bold : writer.regular;
  const indent = options.indent ?? 0;
  const width = PAGE_WIDTH - MARGIN * 2 - indent;
  const lineHeight = size + LINE_GAP;
  for (const line of wrapText(text, font, size, width)) {
    if (writer.y - lineHeight < BOTTOM) nextPage(writer);
    writer.page.drawText(line, {
      x: MARGIN + indent,
      y: writer.y,
      size,
      font,
      color: rgb(0.1, 0.1, 0.1),
    });
    writer.y -= lineHeight;
  }
}

function writeSection(writer: PdfWriter, title: string) {
  writer.y -= LINE_GAP;
  writeText(writer, title, { bold: true, size: 12 });
}

function formatOutcome(
  outcome:
    | { kind: 'no_votes' }
    | { kind: 'no_winner' }
    | { kind: 'tie'; labels: string[] }
    | { kind: 'tie'; names: string[] }
    | { kind: 'winner'; label: string }
    | { kind: 'winner'; name: string },
) {
  if (outcome.kind === 'no_votes') return 'No votes were submitted.';
  if (outcome.kind === 'no_winner')
    return 'No candidate received a vote. None of the above does not win.';
  if (outcome.kind === 'tie')
    return `Tie: ${'labels' in outcome ? outcome.labels.join(', ') : outcome.names.join(', ')}`;
  return `Winner: ${'label' in outcome ? outcome.label : outcome.name}`;
}

export async function pollExportPdf(
  exportData: PollExport,
): Promise<Uint8Array> {
  const document = await PDFDocument.create();
  document.setTitle(exportData.vote.title);
  document.setProducer('Homeish');
  document.setCreator('Homeish');
  const regular = await document.embedFont(StandardFonts.Helvetica);
  const bold = await document.embedFont(StandardFonts.HelveticaBold);
  const projection = projectPollResults(pollExportResultSnapshot(exportData));

  const text = [
    exportData.societyName,
    exportData.vote.title,
    exportData.vote.votingType,
    exportData.vote.opensAt ?? '',
    exportData.vote.closesAt ?? '',
    exportData.vote.completedAt ?? '',
    exportData.vote.completionMode ?? '',
    ...(projection.votingType === 'public'
      ? [
          ...projection.options.map(({ label }) => label),
          ...(exportData.responses ?? []).flatMap((response) => [
            response.unitLabel,
            response.representativeName,
            ...response.optionIds.map(
              (id) =>
                exportData.options?.find((option) => option.id === id)?.label ??
                '',
            ),
          ]),
        ]
      : projection.offices.flatMap((office) => [
          office.name,
          ...office.candidates.map(({ name }) => name),
          ...(exportData.roster ?? []).flatMap(
            ({ unitLabel, representativeName }) => [
              unitLabel,
              representativeName,
            ],
          ),
        ])),
  ];
  for (const value of text) assertSupportedText(value, regular);

  const writer: PdfWriter = {
    document,
    page: document.addPage([PAGE_WIDTH, PAGE_HEIGHT]),
    regular,
    bold,
    y: PAGE_HEIGHT - MARGIN,
  };
  writeText(writer, exportData.societyName, { bold: true, size: 16 });
  writeText(writer, exportData.vote.title, { bold: true, size: 13 });
  writeText(
    writer,
    `${exportData.vote.votingType === 'public' ? 'Public poll' : 'Private election'} · Completed ${pollExportFormatIst(exportData.vote.completedAt) ?? 'date unavailable'} (Asia/Kolkata)`,
  );
  writeText(
    writer,
    `Opening: ${pollExportFormatIst(exportData.vote.opensAt) ?? 'Not scheduled'} · Closing: ${pollExportFormatIst(exportData.vote.closesAt) ?? 'Not available'} (Asia/Kolkata)`,
  );
  writeSection(writer, 'Participation');
  writeText(writer, `Eligible units: ${exportData.eligible}`);
  writeText(writer, `Submitted ballots: ${exportData.submitted}`);
  writeText(
    writer,
    `Turnout: ${pollExportPercentage(projection.turnoutPercent)}`,
  );

  if (projection.votingType === 'public') {
    writeSection(writer, 'Option totals');
    for (const option of projection.options) {
      writeText(
        writer,
        `${option.label}: ${option.count} selections · ${pollExportPercentage(option.submittedPercent)} of submitted · ${pollExportPercentage(option.eligiblePercent)} of eligible`,
        { indent: 8 },
      );
    }
    writeText(writer, formatOutcome(projection.outcome), { bold: true });
    writeSection(writer, 'Named responses');
    const labels = new Map(
      (exportData.options ?? []).map(({ id, label }) => [id, label]),
    );
    for (const response of exportData.responses ?? []) {
      const choices = response.optionIds
        .map((id) => labels.get(id))
        .filter((label): label is string => label !== undefined);
      writeText(
        writer,
        `${response.unitLabel} · ${response.representativeName} · ${choices.join(', ')}`,
        { indent: 8 },
      );
    }
    if (exportData.responses === null)
      writeText(writer, 'Named responses are no longer retained.');
  } else {
    writeSection(writer, 'Election results');
    for (const office of projection.offices) {
      writeText(writer, office.name, { bold: true });
      for (const candidate of office.candidates) {
        writeText(
          writer,
          `${candidate.name}: ${candidate.count} · ${pollExportPercentage(candidate.submittedPercent)} of submitted · ${pollExportPercentage(candidate.eligiblePercent)} of eligible`,
          { indent: 8 },
        );
      }
      writeText(
        writer,
        `None of the above: ${office.notaCount} · ${pollExportPercentage(office.notaSubmittedPercent)} of submitted · ${pollExportPercentage(office.notaEligiblePercent)} of eligible`,
        { indent: 8 },
      );
      writeText(writer, formatOutcome(office.outcome), { bold: true });
    }
    nextPage(writer);
    writeSection(writer, 'Submitted-voter roster');
    writeText(
      writer,
      'This roster is separate from results and contains no choices or submission times.',
    );
    for (const voter of exportData.roster ?? []) {
      writeText(writer, `${voter.unitLabel} · ${voter.representativeName}`, {
        indent: 8,
      });
    }
    if (exportData.roster === null)
      writeText(writer, 'The voter roster is no longer retained.');
  }
  return document.save();
}
