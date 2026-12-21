// Preview bounded resource CSV rows and let the database recheck the live set at confirmation.
import { parseCsvRecords } from '../../../core/csv/parse';
import { ValidationError } from '../../../core/errors';
import type {
  MeteringResource,
  MeteringResourceImportRow,
  MeteringResourceLog,
} from '../schemas/resources';
import {
  meteringResourceImportRowSchema,
  type MeteringResourceUnit,
} from '../schemas/resources';

export const MAX_METERING_RESOURCE_CSV_BYTES = 512 * 1024;
export const MAX_METERING_RESOURCE_CSV_ROWS = 500;

export type MeteringResourceImportIssue = {
  rowNumber: number;
  field: string;
  message: string;
};

export type MeteringResourceImportPreview = {
  rows: MeteringResourceImportRow[];
  issues: MeteringResourceImportIssue[];
};

function localTimestamp(value: string) {
  const match = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})$/.exec(value.trim());
  if (!match) return null;
  const instant = new Date(`${match[1]}T${match[2]}:00+05:30`);
  if (!Number.isFinite(instant.getTime())) return null;
  return instant.toISOString();
}

function quantityThousandths(value: string) {
  const [whole, fraction = ''] = value.split('.');
  return BigInt(whole ?? '0') * BigInt(1000) + BigInt(fraction.padEnd(3, '0'));
}

export function parseMeteringResourceCsv(
  csv: string,
  resources: readonly MeteringResource[],
  existingLogs: readonly MeteringResourceLog[],
): MeteringResourceImportPreview {
  const issues: MeteringResourceImportIssue[] = [];
  if (
    new TextEncoder().encode(csv).byteLength > MAX_METERING_RESOURCE_CSV_BYTES
  ) {
    return {
      rows: [],
      issues: [
        {
          rowNumber: 1,
          field: 'file',
          message: 'CSV files must be 512 KB or smaller.',
        },
      ],
    };
  }
  let records: string[][];
  try {
    records = parseCsvRecords(csv);
  } catch (error) {
    return {
      rows: [],
      issues: [
        {
          rowNumber: 1,
          field: 'file',
          message:
            error instanceof Error ? error.message : 'CSV format is invalid.',
        },
      ],
    };
  }
  if (records.length < 2) {
    return {
      rows: [],
      issues: [
        {
          rowNumber: 1,
          field: 'file',
          message: 'Add a header and at least one resource row.',
        },
      ],
    };
  }
  if (records.length - 1 > MAX_METERING_RESOURCE_CSV_ROWS) {
    return {
      rows: [],
      issues: [
        {
          rowNumber: 1,
          field: 'file',
          message: 'Import no more than 500 resource rows at a time.',
        },
      ],
    };
  }
  const headers =
    records[0]?.map((header) => header.trim().toLowerCase()) ?? [];
  if (headers[0]?.startsWith('\uFEFF')) headers[0] = headers[0].slice(1);
  const required = [
    'source',
    'local_date_time',
    'kind',
    'quantity',
    'unit',
    'reference',
  ];
  if (
    required.some((header) => !headers.includes(header)) ||
    headers.length !== required.length ||
    new Set(headers).size !== headers.length
  ) {
    return {
      rows: [],
      issues: [
        {
          rowNumber: 1,
          field: 'header',
          message:
            'Use the columns source, local_date_time, kind, quantity, unit, reference.',
        },
      ],
    };
  }
  const column = new Map(headers.map((header, index) => [header, index]));
  const byName = new Map(
    resources
      .filter(({ active }) => active)
      .flatMap((resource) => [
        [resource.label.toLowerCase(), resource] as const,
        [
          `${resource.site} / ${resource.label}`.toLowerCase(),
          resource,
        ] as const,
        [resource.id, resource] as const,
      ]),
  );
  const liveKeys = new Set(
    existingLogs
      .filter(({ status }) => status === 'confirmed' || status === 'submitted')
      .map(
        ({ resource_id, entry_kind, occurred_at }) =>
          `${resource_id}\u0000${entry_kind}\u0000${occurred_at}`,
      ),
  );
  const seenKeys = new Set(liveKeys);
  const latestCumulativeByResource = new Map<
    string,
    { occurredAt: string; quantity: string }
  >();
  for (const log of existingLogs
    .filter(
      ({ status, entry_kind, measurement_mode }) =>
        status === 'confirmed' &&
        entry_kind === 'level' &&
        measurement_mode === 'cumulative',
    )
    .sort((left, right) => left.occurred_at.localeCompare(right.occurred_at))) {
    latestCumulativeByResource.set(log.resource_id, {
      occurredAt: log.occurred_at,
      quantity: log.quantity,
    });
  }
  const rows: MeteringResourceImportRow[] = [];
  for (const [index, values] of records.slice(1).entries()) {
    const rowNumber = index + 2;
    if (values.length !== headers.length) {
      issues.push({
        rowNumber,
        field: 'row',
        message: 'This row has a different number of columns than the header.',
      });
    }
    const cell = (header: string) =>
      values[column.get(header) ?? -1]?.trim() ?? '';
    const source = cell('source');
    const resource = byName.get(source.toLowerCase()) ?? null;
    if (!resource) {
      issues.push({
        rowNumber,
        field: 'source',
        message:
          'Source must match an active resource label, site/label or ID.',
      });
    }
    const occurredAt = localTimestamp(cell('local_date_time'));
    if (!occurredAt) {
      issues.push({
        rowNumber,
        field: 'local_date_time',
        message: 'Use YYYY-MM-DD HH:mm in society local time.',
      });
    }
    const entryKind = cell('kind');
    const quantity = cell('quantity').replace(/,/g, '');
    const unit = cell('unit').toLowerCase() as MeteringResourceUnit;
    const rowInput = {
      rowNumber,
      resourceId: resource?.id ?? '00000000-0000-4000-8000-000000000000',
      source,
      occurredAt: occurredAt ?? '2000-01-01T00:00:00.000Z',
      entryKind,
      measurementMode: entryKind === 'level' ? 'cumulative' : 'interval',
      quantity,
      unit,
      reference: cell('reference') || null,
      evidenceReference: null,
      resetReason: null,
      supplierReference: null,
    };
    const parsed = meteringResourceImportRowSchema.safeParse(rowInput);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        issues.push({
          rowNumber,
          field: String(issue.path[0] ?? 'row'),
          message: issue.message,
        });
      }
    } else if (resource && resource.unit !== parsed.data.unit) {
      issues.push({
        rowNumber,
        field: 'unit',
        message: `Use ${resource.unit} for this resource. Convert the source before import.`,
      });
    } else if (resource) {
      const key = `${resource.id}\u0000${parsed.data.entryKind}\u0000${parsed.data.occurredAt}`;
      if (seenKeys.has(key)) {
        issues.push({
          rowNumber,
          field: 'local_date_time',
          message: 'A resource reading already exists at this time and kind.',
        });
      } else if (
        parsed.data.entryKind === 'level' &&
        parsed.data.measurementMode === 'cumulative'
      ) {
        const previous = latestCumulativeByResource.get(resource.id);
        if (
          previous &&
          parsed.data.occurredAt > previous.occurredAt &&
          quantityThousandths(parsed.data.quantity) <
            quantityThousandths(previous.quantity)
        ) {
          issues.push({
            rowNumber,
            field: 'quantity',
            message:
              'A lower cumulative level needs evidenced reset handling in the resource diary.',
          });
        } else {
          latestCumulativeByResource.set(resource.id, {
            occurredAt: parsed.data.occurredAt,
            quantity: parsed.data.quantity,
          });
          seenKeys.add(key);
          rows.push(parsed.data);
        }
      } else {
        seenKeys.add(key);
        rows.push(parsed.data);
      }
    }
  }
  return { rows, issues };
}

export function requireValidMeteringResourceImport(
  preview: MeteringResourceImportPreview,
) {
  if (preview.issues.length > 0 || preview.rows.length === 0) {
    throw new ValidationError({
      csv: 'Fix every row error before saving the resource import.',
    });
  }
  return preview.rows;
}
