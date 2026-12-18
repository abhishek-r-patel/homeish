// Verify P71B inspection configuration, issue identity and recheck contracts.
import { describe, expect, it } from 'vitest';
import {
  serviceRequestInspectionPointInputSchema,
  serviceRequestRecheckInputSchema,
  serviceRequestRoundCheckInputSchema,
} from '@/modules/service-requests/schemas/report-validation';

const id = '4f05ab7e-17d6-4d74-8a8b-3b37304c8700';

describe('inspection rechecks', () => {
  it('pairs point versions and permits an optional zone and expected time', () => {
    expect(
      serviceRequestInspectionPointInputSchema.safeParse({
        id: null,
        name: 'Lobby',
        locationNote: null,
        sortOrder: 1,
        active: true,
        areaId: id,
        expectedTime: '17:30',
        selfRecheckAllowed: false,
        expectedVersion: null,
      }).success,
    ).toBe(true);
    expect(
      serviceRequestInspectionPointInputSchema.safeParse({
        id,
        name: 'Lobby',
        locationNote: null,
        sortOrder: 1,
        active: true,
        areaId: null,
        expectedTime: '25:00',
        selfRecheckAllowed: false,
        expectedVersion: 1,
      }).success,
    ).toBe(false);
    expect(
      serviceRequestInspectionPointInputSchema.safeParse({
        id,
        name: 'Lobby',
        locationNote: null,
        sortOrder: 1,
        active: true,
        areaId: null,
        expectedTime: null,
        selfRecheckAllowed: false,
        expectedVersion: null,
      }).success,
    ).toBe(false);
  });

  it('requires an explicit open root only for Same Unresolved Issue', () => {
    const base = {
      pointId: id,
      result: 'issue',
      note: 'The light failed.',
      action: 'none',
      categoryId: null,
      priority: null,
      linkRequestId: null,
      clientRequestId: id,
    };
    expect(serviceRequestRoundCheckInputSchema.safeParse(base).success).toBe(
      true,
    );
    expect(
      serviceRequestRoundCheckInputSchema.safeParse({
        ...base,
        issueAction: 'same',
        rootIssueId: null,
      }).success,
    ).toBe(false);
    expect(
      serviceRequestRoundCheckInputSchema.safeParse({
        ...base,
        issueAction: 'same',
        rootIssueId: id,
      }).success,
    ).toBe(true);
    expect(
      serviceRequestRoundCheckInputSchema.safeParse({
        ...base,
        issueAction: 'new',
        rootIssueId: id,
      }).success,
    ).toBe(false);
  });

  it('requires bounded recheck reasons and a stable retry identity', () => {
    const base = {
      issueId: id,
      recheckId: null,
      result: 'pass',
      fixerDescription: 'Electrician',
      reason: 'The lamp remained on.',
      independenceConfirmed: true,
      clientRequestId: id,
    };
    expect(serviceRequestRecheckInputSchema.safeParse(base).success).toBe(true);
    expect(
      serviceRequestRecheckInputSchema.safeParse({ ...base, reason: '' })
        .success,
    ).toBe(false);
    expect(
      serviceRequestRecheckInputSchema.safeParse({
        ...base,
        clientRequestId: 'repeat-me',
      }).success,
    ).toBe(false);
  });
});
