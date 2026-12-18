// Verify private pickup sharing falls back to copy without a delivery claim.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { sharePickupNumber } from '@/modules/delivery/pickup-share';

describe('pickup number sharing', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('uses native sharing when available', async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { share });
    await expect(
      sharePickupNumber({
        entryId: '88888888-8888-4888-8888-888888888888',
        desk: 'Main Gate',
        helperEndsAt: '2026-12-18T12:00:00.000Z',
        number: '001204',
        reference: 'AB12',
        unit: 'A · 101',
        record: vi.fn().mockResolvedValue({ ok: true }),
      }),
    ).resolves.toBe('shared');
    expect(share).toHaveBeenCalledWith(
      expect.objectContaining({
        text: expect.stringContaining('Pickup number: 001204'),
      }),
    );
  });

  it('copies only the deliberate share text when native sharing is absent', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    await expect(
      sharePickupNumber({
        entryId: '88888888-8888-4888-8888-888888888888',
        desk: 'Main Gate',
        helperEndsAt: '2026-12-18T12:00:00.000Z',
        number: '001204',
        reference: 'AB12',
        unit: 'A · 101',
        record: vi.fn().mockResolvedValue({ ok: true }),
      }),
    ).resolves.toBe('copied');
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(String(writeText.mock.calls[0]?.[0])).not.toContain('https://');
  });
});
