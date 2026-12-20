// Verify P81 validation, PDF output and browser ZIP limits without a database.
import { describe, expect, it } from 'vitest';
import {
  committeeAppointmentSaveInputSchema,
  committeeGapReassignInputSchema,
  committeeItemSaveInputSchema,
  committeeReleasePrepareInputSchema,
  committeeTransferOpenInputSchema,
  type CommitteeReceipt,
} from '@/core/toolkit/committee-schemas';
import {
  committeeReceiptIndexPdf,
  committeeReceiptPdf,
} from '@/core/toolkit/committee-receipt';
import {
  buildVerifiedCommitteeArchive,
  uniqueArchiveNames,
} from '@/core/toolkit/committee-zip';
import { notificationPath } from '@/core/notifications/links';

const UUID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

function receipt(): CommitteeReceipt {
  return {
    id: UUID,
    transfer_id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    receipt_number: 'HO/2026-2027/0001',
    transfer_status: 'transferred_with_exceptions',
    inventory_version: 3,
    issued_at: '2026-09-30T10:00:00.000Z',
    body: {
      title: 'Treasurer handover',
      term_id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
      cutoff_on: '2026-09-30',
      status: 'transferred_with_exceptions',
      inventory_version: 3,
      parties: [
        {
          membership_id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
          member_name: 'Ravi Shah',
          post_name: 'Treasurer',
          party_role: 'incoming',
          management_role: 'admin',
          access_confirmed_at: '2026-09-30T09:00:00.000Z',
        },
      ],
      sections: [
        {
          section_key: 'finance',
          title: 'Books and money',
          responsible_membership_id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
          safe_summary: { period: 'April to September' },
          state: 'received',
          items: [
            {
              safe_title: 'Reviewed Accounts ledger',
              source_kind: 'expense',
              source_version: 'close-v4',
              safe_summary: { status: 'closed' },
              availability: 'available',
              omission_reason: null,
            },
          ],
        },
      ],
      gaps: [
        {
          id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
          section_id: 'ffffffff-ffff-4fff-8fff-ffffffffffff',
          owner_membership_id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
          reason: 'Recover the signed contract reference',
          due_on: '2026-10-07',
          status: 'open',
          resolution_kind: null,
          resolution_note: null,
          resolved_at: null,
        },
      ],
    },
  };
}

describe('committee handover validation', () => {
  it('requires dated outgoing and successor parties', () => {
    expect(
      committeeTransferOpenInputSchema.safeParse({
        termId: UUID,
        title: 'Treasurer handover',
        cutoffOn: '2026-06-30',
        parties: [
          {
            appointmentId: UUID,
            membershipId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
            partyRole: 'incoming',
          },
        ],
        clientRequestId: UUID,
      }).success,
    ).toBe(false);
  });

  it('requires an outgoing review date and keeps vacancy holderless', () => {
    const outgoing = {
      appointmentId: null,
      termId: UUID,
      postName: 'Treasurer',
      holderMembershipId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      managementRole: 'admin',
      state: 'outgoing',
      authorityKind: 'replacement',
      authorityReference: 'Approved resolution dated 2026-07-01',
      startsOn: '2026-07-01',
      endsOn: '2026-08-31',
      overlapReviewOn: null,
      note: null,
      expectedVersion: null,
      clientRequestId: UUID,
    };
    expect(
      committeeAppointmentSaveInputSchema.safeParse(outgoing).success,
    ).toBe(false);
    expect(
      committeeAppointmentSaveInputSchema.safeParse({
        ...outgoing,
        holderMembershipId: null,
        state: 'vacant',
        authorityKind: 'vacancy',
        overlapReviewOn: null,
      }).success,
    ).toBe(true);
  });

  it('explains unavailable inventory without weakening the release limit', () => {
    const item = {
      itemId: null,
      sectionId: UUID,
      sourceKind: 'document',
      sourceId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      safeTitle: 'Bank mandate',
      safeSummary: {},
      sourceVersion: '4',
      availability: 'restricted',
      omissionReason: null,
      expectedVersion: null,
      clientRequestId: UUID,
    };
    expect(committeeItemSaveInputSchema.safeParse(item).success).toBe(false);
    expect(
      committeeReleasePrepareInputSchema.safeParse({
        transferId: UUID,
        receiptId: UUID,
        recipientPartyId: UUID,
        selectedInventoryIds: Array.from({ length: 26 }, () => UUID),
        includeReceipt: true,
        includeIndex: true,
        clientRequestId: UUID,
      }).success,
    ).toBe(false);
  });

  it('requires a new active owner, reason and current gap version for reassignment', () => {
    expect(
      committeeGapReassignInputSchema.safeParse({
        gapId: UUID,
        ownerMembershipId: UUID,
        reason: 'Reassigned with the signed mandate.',
        expectedVersion: 2,
        clientRequestId: UUID,
      }).success,
    ).toBe(true);
    expect(
      committeeGapReassignInputSchema.safeParse({
        gapId: UUID,
        ownerMembershipId: UUID,
        reason: 'x',
        expectedVersion: 2,
        clientRequestId: UUID,
      }).success,
    ).toBe(false);
  });
});

describe('committee handover PDFs and ZIP integrity', () => {
  it('renders a receipt and index as PDF bytes', async () => {
    const view = receipt();
    const pdf = await committeeReceiptPdf(view);
    const index = await committeeReceiptIndexPdf(view, [
      'HO-2026-2027-0001.pdf',
      'reviewed-ledger.pdf',
    ]);
    expect(new TextDecoder().decode(pdf.slice(0, 5))).toBe('%PDF-');
    expect(new TextDecoder().decode(index.slice(0, 5))).toBe('%PDF-');
  });

  it('renames repeated files and verifies the completed ZIP byte-for-byte', async () => {
    const source = [
      { name: 'contract.pdf', bytes: new Uint8Array([1, 2, 3]) },
      { name: 'contract.pdf', bytes: new Uint8Array([4, 5, 6]) },
      { name: 'receipt.pdf', bytes: new Uint8Array([7, 8, 9]) },
    ];
    expect(uniqueArchiveNames(source).map((entry) => entry.name)).toEqual([
      'contract.pdf',
      'contract-1.pdf',
      'receipt.pdf',
    ]);
    const archive = await buildVerifiedCommitteeArchive(source);
    expect(archive.byteLength).toBeGreaterThan(0);
  });

  it('rejects more than 25 files without creating an archive', async () => {
    await expect(
      buildVerifiedCommitteeArchive(
        Array.from({ length: 26 }, (_, index) => ({
          name: `${index}.txt`,
          bytes: new Uint8Array([index]),
        })),
      ),
    ).rejects.toThrow('between 1 and 25');
  });

  it('rejects selected originals over 25,000,000 bytes', async () => {
    await expect(
      buildVerifiedCommitteeArchive([
        { name: 'too-large.pdf', bytes: new Uint8Array(25_000_001) },
      ]),
    ).rejects.toThrow('exceed 25 MB');
  });

  it('links committee notifications to the private society screen', () => {
    const isId = () => true;
    expect(notificationPath('committee_handover', UUID, isId)).toBe(
      `/admin/society-profile?handover=${UUID}`,
    );
    expect(notificationPath('committee_handover_gap', UUID, isId)).toBe(
      '/admin/society-profile',
    );
  });
});
