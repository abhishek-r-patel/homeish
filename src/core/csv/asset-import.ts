// Validate bulk-imported asset rows into server-safe records.
import { z } from 'zod';
import { addIssue, readRows, rupeesToPaise } from './bulk-import-helpers';
import type {
  BulkImportContext,
  BulkImportPreview,
  BulkImportRow,
} from './bulk-import-shared';

export function parseAssets(
  csv: string,
  context: BulkImportContext,
): BulkImportPreview {
  const result = readRows(csv, [
    'category',
    'name',
    'location',
    'make',
    'model',
    'serial_number',
    'purchase_date',
    'purchase_cost',
    'supplier',
    'warranty_end_date',
    'status',
    'notes',
  ]);
  if ('rows' in result) return result;
  const rows: BulkImportRow[] = [];
  const issues = [...result.issues];
  for (const record of result.records) {
    const rowNumber = Number(record.__row_number__);
    if (record.__row_error__) {
      addIssue(issues, rowNumber, 'row', record.__row_error__);
      continue;
    }
    const category = context.assetCategories.find(
      (item) => item.name === record.category,
    );
    const cost = record.purchase_cost
      ? rupeesToPaise(record.purchase_cost)
      : null;
    if (!category) {
      addIssue(issues, rowNumber, 'category', 'Choose an active category.');
    }
    if (!record.name || record.name.length > 120) {
      addIssue(issues, rowNumber, 'name', 'Enter a name up to 120 characters.');
    }
    if (!record.location || record.location.length > 120) {
      addIssue(
        issues,
        rowNumber,
        'location',
        'Enter a location up to 120 characters.',
      );
    }
    for (const field of ['purchase_date', 'warranty_end_date'] as const) {
      if (record[field] && !z.iso.date().safeParse(record[field]).success) {
        addIssue(issues, rowNumber, field, 'Use a valid YYYY-MM-DD date.');
      }
    }
    if (record.purchase_cost && cost === null) {
      addIssue(
        issues,
        rowNumber,
        'purchase_cost',
        'Enter a positive amount with at most two decimal places.',
      );
    }
    if (
      record.purchase_date &&
      record.warranty_end_date &&
      record.warranty_end_date < record.purchase_date
    ) {
      addIssue(
        issues,
        rowNumber,
        'warranty_end_date',
        'The warranty cannot end before purchase.',
      );
    }
    if (!['active', 'under_repair', 'retired'].includes(record.status ?? '')) {
      addIssue(
        issues,
        rowNumber,
        'status',
        'Choose active, under_repair, or retired.',
      );
    }
    if ((record.notes?.length ?? 0) > 1000) {
      addIssue(
        issues,
        rowNumber,
        'notes',
        'Use no more than 1,000 characters.',
      );
    }
    if (issues.some((issue) => issue.rowNumber === rowNumber) || !category) {
      continue;
    }
    rows.push({
      rowNumber,
      categoryId: category.id,
      name: record.name!,
      location: record.location!,
      make: record.make || null,
      model: record.model || null,
      serialNumber: record.serial_number || null,
      purchaseDate: record.purchase_date || null,
      purchaseCostPaise: cost,
      supplier: record.supplier || null,
      warrantyEndDate: record.warranty_end_date || null,
      status: record.status!,
      notes: record.notes || null,
    });
  }
  return { rows, issues };
}
