// Verify exact resource math, thresholds and atomic import preview rules.
import { describe, expect, it } from 'vitest';
import {
  convertResourceQuantity,
  meteringResourceBalance,
  meteringResourceForecast,
  meteringResourcePeriodSummary,
  meteringResourceSupplyScenario,
  meteringResourceVariance,
} from '../../src/modules/metering/resource-math';
import type {
  MeteringResource,
  MeteringResourceLog,
} from '../../src/modules/metering/schemas/resources';
import { parseMeteringResourceCsv } from '../../src/modules/metering/server/resource-imports';

const RESOURCE_ID = '7f0b1c2d-3e4f-4a5b-8c6d-7e8f9a0b1c2d';
const resource: MeteringResource = {
  id: RESOURCE_ID,
  label: 'Main tank',
  site: 'Pump room',
  resource_kind: 'water',
  source_kind: 'meter',
  unit: 'litre',
  tank_capacity: '6000',
  threshold_kind: 'percentage',
  threshold_value: '5',
  source_reference: null,
  active: true,
  version: 1,
};
const HEADER = 'source,local_date_time,kind,quantity,unit,reference';

function validRow(day = '19') {
  return `Main tank,2026-12-${day} 09:00,level,600,litre,daily-check`;
}

describe('metering resource math', () => {
  it('explains an opening, receipts and consumption without mistaking missing data for zero', () => {
    const log = (
      id: string,
      entryKind: MeteringResourceLog['entry_kind'],
      quantity: string,
      measurementMode: MeteringResourceLog['measurement_mode'],
      date: string,
    ): MeteringResourceLog =>
      ({
        id,
        resource_id: RESOURCE_ID,
        resource_label: 'Main tank',
        site: 'Pump room',
        resource_unit: 'litre',
        entry_kind: entryKind,
        measurement_mode: measurementMode,
        quantity,
        occurred_at: `${date}T03:30:00.000Z`,
        local_date: date,
        status: 'confirmed',
        reference: null,
        evidence_reference: null,
        reset_reason: null,
        source_reading_id: null,
        supplier_reference: null,
        supersedes_log_id: null,
        review_version: 1,
        created_by: 'd0d55fc3-0751-4b79-86c1-5b3e25942392',
        created_at: `${date}T03:31:00.000Z`,
      }) as MeteringResourceLog;
    const summary = meteringResourcePeriodSummary(resource, [
      log(
        'a0d55fc3-0751-4b79-86c1-5b3e25942392',
        'level',
        '1000',
        'instant',
        '2026-12-01',
      ),
      log(
        'a1d55fc3-0751-4b79-86c1-5b3e25942392',
        'supply',
        '500',
        'interval',
        '2026-12-02',
      ),
      log(
        'a2d55fc3-0751-4b79-86c1-5b3e25942392',
        'consumption',
        '900',
        'interval',
        '2026-12-03',
      ),
      log(
        'a3d55fc3-0751-4b79-86c1-5b3e25942392',
        'level',
        '550',
        'instant',
        '2026-12-04',
      ),
    ]);
    expect(summary).toMatchObject({
      balance: '600',
      actualLevel: '550',
      received: '500',
      consumed: '900',
    });
    expect(summary.variance).toMatchObject({
      absoluteDifference: '50',
      breached: true,
    });
  });

  it('keeps balances exact and exposes shortages instead of inventing zero', () => {
    expect(
      meteringResourceBalance({
        opening: '1000',
        received: '500',
        consumed: '900',
      }),
    ).toEqual({
      opening: '1000',
      received: '500',
      consumed: '900',
      balance: '600',
      shortage: '0',
    });
    expect(
      meteringResourceBalance({
        opening: '100',
        received: '0',
        consumed: '120.125',
      }),
    ).toMatchObject({ balance: '-20.125', shortage: '20.125' });
  });

  it('converts only exact compatible litre and mass units', () => {
    expect(convertResourceQuantity('1.25', 'kilolitre', 'litre')).toBe('1250');
    expect(convertResourceQuantity('0.001', 'litre', 'kilolitre')).toBeNull();
    expect(convertResourceQuantity('2.5', 'tonne', 'kilogram')).toBe('2500');
    expect(convertResourceQuantity('1', 'litre', 'kilogram')).toBeNull();
  });

  it('flags a variance strictly above the configured tolerance', () => {
    expect(
      meteringResourceVariance({
        actual: '550',
        expected: '600',
        thresholdKind: 'percentage',
        threshold: '5',
      }),
    ).toMatchObject({
      absoluteDifference: '50',
      percentageDifference: '8.333',
      breached: true,
    });
    expect(
      meteringResourceVariance({
        actual: '105',
        expected: '100',
        thresholdKind: 'percentage',
        threshold: '5',
      }).breached,
    ).toBe(false);
    expect(
      meteringResourceVariance({
        actual: '0',
        expected: '-100',
        thresholdKind: 'percentage',
        threshold: '50',
      }),
    ).toMatchObject({ percentageDifference: '100', breached: true });
  });

  it('uses an evidenced reset as the fresh comparison baseline', () => {
    const log = (
      id: string,
      entryKind: MeteringResourceLog['entry_kind'],
      quantity: string,
      date: string,
      resetReason: string | null = null,
    ) =>
      ({
        id,
        resource_id: RESOURCE_ID,
        resource_label: 'Main tank',
        site: 'Pump room',
        resource_unit: 'litre',
        entry_kind: entryKind,
        measurement_mode: entryKind === 'level' ? 'cumulative' : 'interval',
        quantity,
        occurred_at: `${date}T03:30:00.000Z`,
        local_date: date,
        status: 'confirmed',
        reference: null,
        evidence_reference: 'reset-evidence',
        reset_reason: resetReason,
        source_reading_id: null,
        supplier_reference: null,
        supersedes_log_id: null,
        review_version: 1,
        created_by: 'd0d55fc3-0751-4b79-86c1-5b3e25942392',
        created_at: `${date}T03:31:00.000Z`,
      }) as MeteringResourceLog;
    expect(
      meteringResourcePeriodSummary(resource, [
        log(
          'a4d55fc3-0751-4b79-86c1-5b3e25942392',
          'level',
          '1000',
          '2026-12-01',
        ),
        log(
          'a5d55fc3-0751-4b79-86c1-5b3e25942392',
          'level',
          '500',
          '2026-12-04',
          'Replacement meter started from a new baseline.',
        ),
        log(
          'a6d55fc3-0751-4b79-86c1-5b3e25942392',
          'supply',
          '100',
          '2026-12-05',
        ),
        log(
          'a7d55fc3-0751-4b79-86c1-5b3e25942392',
          'level',
          '600',
          '2026-12-06',
        ),
      ]),
    ).toMatchObject({
      balance: '600',
      actualLevel: '600',
      received: '100',
      consumed: '0',
      variance: { breached: false },
    });
  });

  it('does not create a forecast from gaps or a finite depletion date from zero use', () => {
    expect(
      meteringResourceForecast({
        usage: '30000',
        completeDays: 0,
        stock: '6000',
      }),
    ).toMatchObject({ demand: null, depletionDays: null });
    expect(
      meteringResourceForecast({
        usage: '30000',
        completeDays: 30,
        horizonDays: 30,
        stock: '6000',
      }),
    ).toMatchObject({
      demand: '30000',
      dailyRate: '1000',
      depletionDays: '6',
    });
    expect(
      meteringResourceForecast({
        usage: '0',
        completeDays: 30,
        stock: '6000',
      }),
    ).toMatchObject({ demand: '0', depletionDays: null });
    expect(
      meteringResourceSupplyScenario({
        stock: '6000',
        dailyRate: '1000',
        horizonDays: 7,
        supplyQuantity: '2000',
        supplyOnDay: 5,
        startsOn: '2026-12-20',
      }),
    ).toMatchObject({
      demand: '7000',
      finalStock: '1000',
      shortage: '0',
      supplyOn: '2026-12-25',
      depletionOn: '2026-12-28',
    });
  });
});

describe('metering resource CSV preview', () => {
  it('returns 197 ready rows and 3 row errors without saving anything', () => {
    const valid = Array.from({ length: 197 }, (_, index) => {
      const date = new Date(Date.UTC(2026, 0, 1 + index));
      const datePart = date.toISOString().slice(0, 10);
      return `Main tank,${datePart} 09:00,level,600,litre,row-${index}`;
    });
    const invalid = [
      'Main tank,2026-08-01 09:00,level,600,kilolitre,wrong-unit',
      'Missing,2026-08-02 09:00,level,2,litre,missing-source',
      'Main tank,2026-08-03 09:00,unknown,2,litre,bad-kind',
    ];
    const preview = parseMeteringResourceCsv(
      [HEADER, ...valid, ...invalid].join('\n'),
      [resource],
      [],
    );
    expect(preview.rows).toHaveLength(197);
    expect(preview.issues).toHaveLength(3);
  });

  it('rejects 501 rows and marks live duplicates as row errors', () => {
    const tooMany = Array.from({ length: 501 }, () => validRow()).join('\n');
    expect(
      parseMeteringResourceCsv([HEADER, tooMany].join('\n'), [resource], [])
        .issues[0]?.message,
    ).toContain('500');

    const liveLog = {
      resource_id: RESOURCE_ID,
      entry_kind: 'level',
      occurred_at: '2026-12-19T03:30:00.000Z',
      status: 'confirmed',
    } as MeteringResourceLog;
    const duplicate = parseMeteringResourceCsv(
      `${HEADER}\n${validRow()}`,
      [resource],
      [liveLog],
    );
    expect(duplicate.rows).toHaveLength(0);
    expect(duplicate.issues[0]?.message).toContain('already exists');

    const cumulativeReset = parseMeteringResourceCsv(
      `${HEADER}\nMain tank,2026-12-20 09:00,level,500,litre,lower`,
      [resource],
      [
        {
          resource_id: RESOURCE_ID,
          entry_kind: 'level',
          measurement_mode: 'cumulative',
          quantity: '600',
          occurred_at: '2026-12-19T03:30:00.000Z',
          status: 'confirmed',
        } as MeteringResourceLog,
      ],
    );
    expect(cumulativeReset.rows).toHaveLength(0);
    expect(cumulativeReset.issues[0]?.message).toContain('evidenced reset');
  });
});
