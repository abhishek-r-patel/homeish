// Verify the complete guest-pass share message and its public edge cases.
import { describe, expect, it } from 'vitest';
import { buildGuestPassShareText } from '../../src/modules/visitor/guest-pass-share';

const details = {
  id: 'f3bda3d7-1ce6-4b4f-a3cf-26f5cb7af85f',
  code: '123456',
  societyName: 'Green Meadows',
  timezone: 'Asia/Kolkata',
  validFrom: '2026-12-02T04:30:00.000Z',
  validTo: '2026-12-02T15:30:00.000Z',
  visitorName: 'Aarav Mehta',
};

function interpolate(source: string, values?: Record<string, unknown>) {
  return source.replace(/\{(\w+)\}/g, (_, key: string) =>
    String(values?.[key] ?? `{${key}}`),
  );
}

describe('visitor guest-pass share', () => {
  it('includes the visitor, society, IST window and single-use code', () => {
    const text = buildGuestPassShareText(details, 'en', interpolate);

    expect(text).toContain('Guest pass for Aarav Mehta at Green Meadows.');
    expect(text).toContain('10:00 am');
    expect(text).toContain('9:00 pm');
    expect(text).toContain('Single-use entry code: 123456');
  });

  it('uses the Hindi labels when Hindi is active', () => {
    const translations: Record<string, string> = {
      'Guest pass for {visitor} at {society}.':
        '{society} में {visitor} के लिए मेहमान पास।',
      'Valid from: {date}': 'मान्य शुरू: {date}',
      'Valid until: {date}': 'मान्य अंत: {date}',
      'Single-use entry code: {code}': 'एक बार का कोड: {code}',
    };
    const text = buildGuestPassShareText(details, 'hi', (source, values) =>
      interpolate(translations[source] ?? source, values),
    );

    expect(text).toContain('Green Meadows में Aarav Mehta');
    expect(text).toContain('मान्य शुरू');
    expect(text).toContain('एक बार का कोड: 123456');
  });
});
