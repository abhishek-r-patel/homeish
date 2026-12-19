// Render numbered-certificate text without relabelling an immutable issued artifact.
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { AppError } from '../../../../core/errors';
import { certificateText } from './presentation';
import type {
  CertificatePreparation,
  ClearanceHandoverDetail,
} from '../../schemas/transfers/validation';
import type { CertificateApplicationPreparation } from '../../schemas/transfers/application-validation';

export async function tenancyCertificatePdf(
  preparation: Extract<CertificatePreparation, { status: 'prepared' }>,
  handover: ClearanceHandoverDetail | null,
  responsibleName: string | null,
  approvingAdminName: string | null,
) {
  const document = await PDFDocument.create();
  document.setTitle(
    preparation.kind === 'clearance'
      ? 'Clearance NOC'
      : preparation.kind === 'conditional'
        ? 'Conditional NOC'
        : 'Not-checked NOC',
  );
  document.setCreator('Homeish');
  document.setProducer('Homeish');
  document.setCreationDate(new Date(preparation.prepared_at));
  document.setModificationDate(new Date(preparation.prepared_at));
  const font = await document.embedFont(StandardFonts.Helvetica);
  const bold = await document.embedFont(StandardFonts.HelveticaBold);
  const text = certificateText(preparation, {
    approval_reference: handover?.handover.approval_reference ?? null,
    approved_at: handover?.handover.approved_at ?? null,
    responsible_name:
      responsibleName ??
      (handover?.handover.responsible_transfer_party_id
        ? (preparation.parties.find(
            (party) =>
              party.membership_id ===
              handover.handover.responsible_membership_id,
          )?.name ?? handover.handover.responsible_role)
        : (handover?.handover.responsible_role ?? null)),
    approving_admin: approvingAdminName,
  });
  const page = document.addPage([595.28, 841.89]);
  const supported = new Set(font.getCharacterSet());
  for (const value of [text, preparation.signatory_name]) {
    for (const character of value.normalize('NFC')) {
      const codePoint = character.codePointAt(0);
      if (codePoint === undefined || !supported.has(codePoint)) {
        throw new AppError('VALIDATION_FAILED', {
          message:
            'The certificate contains text the current PDF font cannot render faithfully. No certificate was issued.',
        });
      }
    }
  }
  page.drawText('Society clearance certificate', {
    x: 48,
    y: 790,
    size: 16,
    font: bold,
  });
  let line = '';
  let y = 750;
  for (const word of text.normalize('NFC').split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (font.widthOfTextAtSize(next, 11) > 499 && line) {
      page.drawText(line, { x: 48, y, size: 11, font });
      y -= 17;
      line = word;
    } else {
      line = next;
    }
  }
  if (line) page.drawText(line, { x: 48, y, size: 11, font });
  return document.save();
}

const APPLICATION_TITLES = {
  residence: 'Proof of residence',
  address: 'Address letter',
  sale: 'Sale record letter',
  lease: 'Lease record letter',
  property: 'Property letter',
  bank_address: 'Bank address letter',
  status: 'Account status letter',
  clearance: 'No-dues certificate',
  parking: 'Parking allocation letter',
  renovation: 'Renovation application letter',
  other: 'Requested tenancy letter',
} as const;

export async function tenancyApplicationCertificatePdf(
  preparation: Extract<
    CertificateApplicationPreparation,
    { status: 'prepared' }
  >,
) {
  const document = await PDFDocument.create();
  document.setTitle(APPLICATION_TITLES[preparation.purpose]);
  document.setCreator('Homeish');
  document.setProducer('Homeish');
  document.setCreationDate(new Date(preparation.prepared_at));
  document.setModificationDate(new Date(preparation.prepared_at));
  const regular = await document.embedFont(StandardFonts.Helvetica);
  const bold = await document.embedFont(StandardFonts.HelveticaBold);
  const dues =
    preparation.dues === null
      ? 'This letter does not state or check dues.'
      : preparation.dues.status === 'cleared'
        ? `A fresh dues check on ${preparation.as_of_date} found no amount outstanding.`
        : preparation.dues.status === 'owed'
          ? `A dated status check on ${preparation.as_of_date} found an outstanding balance.`
          : 'Dues were not checked because Billing is unavailable.';
  const validity = preparation.expires_on
    ? `This dated statement is valid through ${preparation.expires_on}.`
    : 'No expiry was set. This is not a promise that the facts remain true later.';
  const body = [
    `Society: ${preparation.unit.society_name}`,
    `Unit: ${preparation.unit.number}`,
    `Applicant: ${preparation.applicant.name}`,
    `Purpose: ${APPLICATION_TITLES[preparation.purpose]}`,
    `As of: ${preparation.as_of_date}`,
    dues,
    validity,
    'This private document records only the requested factual application. It is not permission to sell, transfer title, renovate or enter the society.',
    `Issued by ${preparation.issuer_name}, ${preparation.issuer_designation}.`,
  ].join('\n\n');
  for (const text of [
    preparation.unit.society_name,
    preparation.unit.number,
    preparation.applicant.name,
    preparation.issuer_name,
    preparation.issuer_designation,
    body,
  ]) {
    for (const character of text.normalize('NFC').replaceAll('\n', ' ')) {
      if (!regular.getCharacterSet().includes(character.codePointAt(0)!)) {
        throw new AppError('VALIDATION_FAILED', {
          message:
            'The current PDF font cannot faithfully render this application certificate.',
        });
      }
    }
  }
  const page = document.addPage([595.28, 841.89]);
  page.drawText(APPLICATION_TITLES[preparation.purpose], {
    x: 48,
    y: 790,
    size: 16,
    font: bold,
  });
  let y = 748;
  for (const paragraph of body.split('\n\n')) {
    let line = '';
    for (const word of paragraph.normalize('NFC').split(/\s+/)) {
      const next = line ? `${line} ${word}` : word;
      if (regular.widthOfTextAtSize(next, 11) > 499 && line) {
        page.drawText(line, { x: 48, y, size: 11, font: regular });
        y -= 17;
        line = word;
      } else {
        line = next;
      }
    }
    if (line) {
      page.drawText(line, { x: 48, y, size: 11, font: regular });
      y -= 17;
    }
    y -= 8;
  }
  return document.save();
}
