// Verify P79 validation boundaries before any transition database write.
import { describe, expect, it } from 'vitest';
import {
  tenancySettingsInputSchema,
  tenancySettingsSchema,
} from '../../src/modules/tenancy/schemas/moves/validation';
import {
  transitionAcknowledgeInputSchema,
  transitionFollowupAssignInputSchema,
  transitionRenewalInputSchema,
} from '../../src/modules/tenancy/schemas/moves/transition-validation';
import { ownershipReportInputSchema } from '../../src/modules/tenancy/schemas/transfers/validation';

const id = '00000000-0000-4000-8000-000000000901';

describe('household transition validation', () => {
  it('keeps formal ownership and an optional NOC as defaults', () => {
    expect(tenancySettingsSchema.parse({})).toEqual({});
    expect(
      tenancySettingsInputSchema.parse({
        policeVerificationRequired: false,
        verificationTrackingEnabled: false,
        clearanceHandoverBasis: 'bills',
        clearanceAgreementEvidence: 'admin_note',
        transferRecordMode: 'formal',
        handoverFinalNocRequired: false,
      }),
    ).toMatchObject({
      transferRecordMode: 'formal',
      handoverFinalNocRequired: false,
    });
  });

  it('requires a named admin, reason and current source for follow-ups', () => {
    expect(
      transitionFollowupAssignInputSchema.safeParse({
        moveId: id,
        caseId: null,
        sourceType: 'parcels',
        sourceId: id,
        assignedMembershipId: id,
        reason: '   ',
        dueOn: '2027-01-10',
        actionId: null,
        expectedVersion: null,
        clientRequestId: id,
      }).success,
    ).toBe(false);
    expect(
      transitionFollowupAssignInputSchema.safeParse({
        moveId: id,
        caseId: null,
        sourceType: 'parcels',
        sourceId: id,
        assignedMembershipId: id,
        reason: 'Ask the outgoing household to collect the parcel.',
        dueOn: '2027-01-10',
        actionId: null,
        expectedVersion: null,
        clientRequestId: id,
      }).success,
    ).toBe(true);
  });

  it('lets a signed-in party acknowledge while admins use outside references', () => {
    expect(
      transitionAcknowledgeInputSchema.safeParse({
        actionId: id,
        expectedVersion: 1,
        membershipId: null,
        outsideReference: null,
      }).success,
    ).toBe(true);
    expect(
      transitionAcknowledgeInputSchema.safeParse({
        actionId: id,
        expectedVersion: 1,
        membershipId: id,
        outsideReference: '19 Dec 2026 email',
      }).success,
    ).toBe(false);
  });

  it('rejects reversed renewal dates and accepts exact private-file metadata', () => {
    const proposal = {
      renewalId: null,
      occupancyId: id,
      startsOn: '2027-02-01',
      expiresOn: '2028-01-31',
      agreementType: 'rental' as const,
      agreementPath: `${id}/renewals/${id}/${id}.pdf`,
      contentType: 'application/pdf' as const,
      sizeBytes: 1024,
      expectedVersion: null,
      clientRequestId: id,
    };
    expect(transitionRenewalInputSchema.safeParse(proposal).success).toBe(true);
    expect(
      transitionRenewalInputSchema.safeParse({
        ...proposal,
        expiresOn: '2027-01-31',
      }).success,
    ).toBe(false);
  });

  it('requires a dated external record and attestation without a sale deed', () => {
    expect(
      ownershipReportInputSchema.safeParse({
        caseId: id,
        expectedVersion: 2,
        actualDate: '2027-01-05',
        documentReference: 'Registry receipt 481',
        attestation: 'Checked by the society administrator.',
        clientRequestId: id,
      }).success,
    ).toBe(true);
    expect(
      ownershipReportInputSchema.safeParse({
        caseId: id,
        expectedVersion: 2,
        actualDate: '2027-01-05',
        documentReference: '',
        attestation: '',
        clientRequestId: id,
      }).success,
    ).toBe(false);
  });
});
