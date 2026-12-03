// Validate the six P56 CSV lists into server-safe, all-or-nothing import rows.
import { parseResidentsCsv } from '@/modules/members/server/residents-csv';
import { parseUnitsCsv } from '@/modules/structure/server/units-csv';
import { z } from 'zod';
import { parseAssets } from './asset-import';
import {
  addIssue,
  isUnit,
  parseBoolean,
  readRows,
  rupeesToPaise,
} from './bulk-import-helpers';
import {
  type BulkImportContext,
  type BulkImportKind,
  type BulkImportPreview,
  type BulkImportRow,
} from './bulk-import-shared';

export {
  BULK_IMPORT_KINDS,
  BULK_IMPORT_TEMPLATES,
  MAX_BULK_IMPORT_BYTES,
  MAX_BULK_IMPORT_ROWS,
  type BulkImportContext,
  type BulkImportIssue,
  type BulkImportKind,
  type BulkImportPreview,
  type BulkImportRow,
} from './bulk-import-shared';

function parseOpeningDues(
  csv: string,
  context: BulkImportContext,
): BulkImportPreview {
  const result = readRows(csv, [
    'block',
    'unit',
    'as_on',
    'due_date',
    'amount',
  ]);
  if ('rows' in result) return result;
  const rows: BulkImportRow[] = [];
  const issues = [...result.issues];
  const seenUnits = new Set<string>();
  for (const record of result.records) {
    const rowNumber = Number(record.__row_number__);
    if (record.__row_error__) {
      addIssue(issues, rowNumber, 'row', record.__row_error__);
      continue;
    }
    const unit = context.units.find((item) =>
      isUnit(item, context.blocks, record.block ?? '', record.unit ?? ''),
    );
    const amountPaise = rupeesToPaise(record.amount ?? '');
    if (!unit) addIssue(issues, rowNumber, 'unit', 'Choose an active unit.');
    if (!z.iso.date().safeParse(record.as_on).success) {
      addIssue(issues, rowNumber, 'as_on', 'Use a valid YYYY-MM-DD date.');
    }
    if (!z.iso.date().safeParse(record.due_date).success) {
      addIssue(issues, rowNumber, 'due_date', 'Use a valid YYYY-MM-DD date.');
    }
    if (
      z.iso.date().safeParse(record.as_on).success &&
      z.iso.date().safeParse(record.due_date).success &&
      record.due_date! < record.as_on!
    ) {
      addIssue(
        issues,
        rowNumber,
        'due_date',
        'The due date cannot be before the opening date.',
      );
    }
    if (amountPaise === null) {
      addIssue(
        issues,
        rowNumber,
        'amount',
        'Enter a positive amount with at most two decimal places.',
      );
    }
    if (unit && seenUnits.has(unit.id)) {
      addIssue(
        issues,
        rowNumber,
        'unit',
        'Import opening dues for each unit only once.',
      );
    }
    if (issues.some((issue) => issue.rowNumber === rowNumber) || !unit)
      continue;
    rows.push({
      rowNumber,
      unitId: unit.id,
      asOn: record.as_on!,
      dueDate: record.due_date!,
      amountPaise: amountPaise!,
    });
    seenUnits.add(unit.id);
  }
  return { rows, issues };
}

function parseVehicles(
  csv: string,
  context: BulkImportContext,
): BulkImportPreview {
  const result = readRows(csv, [
    'block',
    'unit',
    'email',
    'vehicle_type',
    'registration_number',
    'tag_number',
  ]);
  if ('rows' in result) return result;
  const rows: BulkImportRow[] = [];
  const issues = [...result.issues];
  const registrations = new Set(context.existingVehicleRegistrations);
  for (const record of result.records) {
    const rowNumber = Number(record.__row_number__);
    if (record.__row_error__) {
      addIssue(issues, rowNumber, 'row', record.__row_error__);
      continue;
    }
    const unit = context.units.find((item) =>
      isUnit(item, context.blocks, record.block ?? '', record.unit ?? ''),
    );
    const resident = context.residents.find(
      (item) =>
        item.unit_id === unit?.id &&
        item.email.toLowerCase() === record.email?.toLowerCase(),
    );
    const registration = (record.registration_number ?? '')
      .replace(/[\s-]/g, '')
      .toUpperCase();
    if (!unit) addIssue(issues, rowNumber, 'unit', 'Choose an active unit.');
    if (!resident) {
      addIssue(
        issues,
        rowNumber,
        'email',
        'Choose an active resident linked to this unit.',
      );
    }
    if (!['car', 'two_wheeler', 'other'].includes(record.vehicle_type ?? '')) {
      addIssue(
        issues,
        rowNumber,
        'vehicle_type',
        'Choose car, two_wheeler, or other.',
      );
    }
    if (!/^[A-Z0-9]{4,16}$/.test(registration)) {
      addIssue(
        issues,
        rowNumber,
        'registration_number',
        'Enter 4–16 letters and digits.',
      );
    } else if (registrations.has(registration)) {
      addIssue(
        issues,
        rowNumber,
        'registration_number',
        'This registration appears more than once in the file.',
      );
    }
    if ((record.tag_number?.length ?? 0) > 40) {
      addIssue(
        issues,
        rowNumber,
        'tag_number',
        'Use no more than 40 characters.',
      );
    }
    if (
      issues.some((issue) => issue.rowNumber === rowNumber) ||
      !unit ||
      !resident
    ) {
      continue;
    }
    registrations.add(registration);
    rows.push({
      rowNumber,
      unitId: unit.id,
      membershipId: resident.membership_id,
      vehicleType: record.vehicle_type!,
      registrationNumber: registration,
      tagNumber: record.tag_number || null,
    });
  }
  return { rows, issues };
}

function parseStaff(
  csv: string,
  context: BulkImportContext,
): BulkImportPreview {
  const result = readRows(csv, [
    'staff_type',
    'block',
    'unit',
    'full_name',
    'phone',
    'job_role',
    'police_verified',
    'id_type',
    'id_last_four',
  ]);
  if ('rows' in result) return result;
  const rows: BulkImportRow[] = [];
  const issues = [...result.issues];
  const phones = new Set(context.existingDomesticStaffPhones);
  for (const record of result.records) {
    const rowNumber = Number(record.__row_number__);
    if (record.__row_error__) {
      addIssue(issues, rowNumber, 'row', record.__row_error__);
      continue;
    }
    const domestic = record.staff_type === 'domestic';
    const unit = domestic
      ? context.units.find((item) =>
          isUnit(item, context.blocks, record.block ?? '', record.unit ?? ''),
        )
      : undefined;
    const policeVerified = parseBoolean(record.police_verified ?? '');
    if (!['domestic', 'society'].includes(record.staff_type ?? '')) {
      addIssue(issues, rowNumber, 'staff_type', 'Choose domestic or society.');
    }
    if (domestic && !unit) {
      addIssue(issues, rowNumber, 'unit', 'Choose an active unit.');
    }
    if (!record.full_name || record.full_name.length > 120) {
      addIssue(
        issues,
        rowNumber,
        'full_name',
        'Enter a name up to 120 characters.',
      );
    }
    if (!/^\+?[0-9]{10,15}$/.test(record.phone ?? '')) {
      addIssue(issues, rowNumber, 'phone', 'Enter a valid phone number.');
    } else if (domestic && phones.has(record.phone!)) {
      addIssue(
        issues,
        rowNumber,
        'phone',
        'This domestic staff phone is already in use.',
      );
    }
    if (!record.job_role || record.job_role.length > 80) {
      addIssue(
        issues,
        rowNumber,
        'job_role',
        'Enter a role up to 80 characters.',
      );
    }
    if (policeVerified === null) {
      addIssue(issues, rowNumber, 'police_verified', 'Use yes or no.');
    }
    const idType = record.id_type || null;
    const idLastFour = record.id_last_four || null;
    if (
      (idType === null) !== (idLastFour === null) ||
      (idType !== null &&
        !['aadhaar', 'pan', 'voter_id', 'passport', 'other'].includes(
          idType,
        )) ||
      (idLastFour !== null && !/^[A-Za-z0-9]{4}$/.test(idLastFour))
    ) {
      addIssue(
        issues,
        rowNumber,
        'id_last_four',
        'Enter a supported ID type and four characters together.',
      );
    }
    if (issues.some((issue) => issue.rowNumber === rowNumber)) continue;
    rows.push({
      rowNumber,
      staffType: record.staff_type!,
      unitId: unit?.id ?? null,
      fullName: record.full_name!,
      phone: record.phone!,
      jobRole: record.job_role!,
      policeVerified: policeVerified!,
      idType,
      idLastFour,
    });
    if (domestic) phones.add(record.phone!);
  }
  return { rows, issues };
}

export function parseBulkImport(
  kind: BulkImportKind,
  csv: string,
  context: BulkImportContext,
): BulkImportPreview {
  if (kind === 'units') {
    const preview = parseUnitsCsv(
      csv,
      context.blocks,
      context.units.map(({ block_id, number }) => ({ block_id, number })),
    );
    return {
      rows: preview.rows.map((row) => ({ ...row })),
      issues: preview.issues,
    };
  }
  if (kind === 'residents') {
    const preview = parseResidentsCsv(
      csv,
      context.units,
      context.blocks,
      context.existingResidentEmails,
    );
    return {
      rows: preview.rows.map((row) => ({ ...row })),
      issues: preview.issues,
    };
  }
  if (kind === 'opening_dues') return parseOpeningDues(csv, context);
  if (kind === 'vehicles') return parseVehicles(csv, context);
  if (kind === 'staff') return parseStaff(csv, context);
  return parseAssets(csv, context);
}
