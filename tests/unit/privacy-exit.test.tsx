// Verify privacy scope, hold limits and release inventory boundaries.
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { vi } from 'vitest';
import { PrivacyNominationControls } from '../../src/components/toolkit/privacy-exit';
import {
  exitInventoryItemInputSchema,
  exitDrillInputSchema,
  exitReleaseInputSchema,
  preservationHoldInputSchema,
  privacyCaseInputSchema,
  preservationHoldExtendInputSchema,
} from '../../src/core/schemas/privacy-exit';

const ID = '7f0b1c2d-3e4f-4a5b-8c6d-7e8f9a0b1c2d';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));

describe('privacy and exit boundaries', () => {
  it('keeps one privacy request scoped to one kind and active society input', () => {
    expect(
      privacyCaseInputSchema.parse({
        caseKind: 'directory_protection',
        subjectType: 'identity',
        reasonCategory: 'privacy',
        narrative: 'Protect the current identity listing.',
        scope: { flatId: ID },
        clientRequestId: ID,
      }).caseKind,
    ).toBe('directory_protection');
  });

  it('requires a source, reason and finite hold date', () => {
    expect(
      preservationHoldInputSchema.safeParse({
        sourceKind: 'staff_attendance',
        sourceId: ID,
        reason: 'Hold one completed attendance row.',
        endsOn: '2027-01-18',
        clientRequestId: ID,
      }).success,
    ).toBe(true);
    expect(
      preservationHoldExtendInputSchema.safeParse({
        holdId: ID,
        newEndDate: '2027-03-18',
        reason: 'Reasoned evidence extension.',
        expectedVersion: 1,
      }).success,
    ).toBe(true);
  });

  it('requires byte and checksum proof for ready exit files', () => {
    expect(
      exitInventoryItemInputSchema.safeParse({
        sourceKind: 'document',
        sourceId: ID,
        sourceVersion: 'v1',
        sourceName: 'Society register',
        bucket: 'document-files',
        objectPath: `${ID}/society-register.pdf`,
        byteCount: 10,
        checksum: 'a'.repeat(64),
        inclusionState: 'ready',
        exclusionReason: null,
        clientRequestId: ID,
      }).success,
    ).toBe(true);
    expect(
      exitInventoryItemInputSchema.safeParse({
        sourceKind: 'document',
        sourceId: ID,
        sourceVersion: 'v1',
        sourceName: 'Society register',
        bucket: null,
        objectPath: null,
        byteCount: null,
        checksum: null,
        inclusionState: 'missing',
        exclusionReason: null,
        clientRequestId: ID,
      }).success,
    ).toBe(false);
  });

  it('requires explicit destination confirmation before a seven-day release', () => {
    expect(
      exitReleaseInputSchema.safeParse({
        requestId: ID,
        destinationConfirmed: false,
      }).success,
    ).toBe(false);
  });

  it('records savings from synthetic images without claiming production savings', () => {
    expect(
      exitDrillInputSchema.safeParse({
        triggerKind: 'quarterly',
        syntheticItemCount: 2,
        syntheticOriginalBytes: 100,
        syntheticSavedBytes: 30,
        outcome: 'passed',
        discrepancy: null,
      }).success,
    ).toBe(true);
    expect(
      exitDrillInputSchema.safeParse({
        triggerKind: 'quarterly',
        syntheticItemCount: 2,
        syntheticOriginalBytes: 100,
        syntheticSavedBytes: 101,
        outcome: 'failed',
        discrepancy: 'Synthetic savings exceeded the original test size.',
      }).success,
    ).toBe(false);
  });

  it('shows a decision form only to an accepted Directory nominee', () => {
    const markup = renderToStaticMarkup(
      <PrivacyNominationControls
        workspace={{
          cases: [
            {
              id: ID,
              case_kind: 'directory_protection',
              subject_type: 'identity',
              reason_category: 'privacy',
              narrative: 'Keep this scope private.',
              status: 'reviewing',
              close_outcome: null,
              opened_at: '2027-01-20T00:00:00+05:30',
              closed_at: null,
              version: 3,
              is_mine: false,
            },
          ],
          nominations: [
            {
              id: '8f0b1c2d-3e4f-4a5b-8c6d-7e8f9a0b1c2d',
              case_id: ID,
              status: 'accepted',
              version: 2,
            },
          ],
        }}
        respondAction={async () => ({ ok: true })}
        decideAction={async () => ({ ok: true })}
      />,
    );

    expect(markup).toContain('Accepted private reviewer case');
    expect(markup).toContain('Save Private Case Decision');
    expect(markup).not.toContain('Save Nomination Response');
  });
});
