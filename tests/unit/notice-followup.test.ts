// Verify connected P72 permissions and the narrow input contracts shared by each surface.
import { describe, expect, it } from 'vitest';
import { hasPermission } from '../../src/core/permissions';
import { noticeAcknowledgeInputSchema } from '../../src/modules/notices/schemas/validation';
import {
  noticeSuggestionAnswerSaveSchema,
  noticeSuggestionOutcomeSchema,
} from '../../src/modules/notices/schemas/followup';
import {
  pollAdvisoryPublishInputSchema,
  pollAdvisorySaveInputSchema,
} from '../../src/modules/poll/schemas/poll-inputs';
import {
  sosContactCheckInputSchema,
  sosContactInputSchema,
} from '../../src/modules/sos/schemas/validation';

const id = '6a696d6f-774c-41d1-ae47-6254d4a8f4cf';
const version = '5a696d6f-774c-41d1-ae47-6254d4a8f4cf';
const timestamp = '2026-12-18T09:00:00+05:30';

describe('P72 connected follow-up contracts', () => {
  it('keeps acknowledgement, suggestion review and release roles narrow', () => {
    expect(hasPermission(['resident'], 'notice', 'notice:acknowledge')).toBe(
      true,
    );
    expect(hasPermission(['resident'], 'notice', 'notice:suggest')).toBe(true);
    expect(
      hasPermission(['committee'], 'notice', 'notice:suggestion:review'),
    ).toBe(true);
    expect(
      hasPermission(['committee'], 'notice', 'notice:suggestion:release'),
    ).toBe(false);
    expect(
      hasPermission(['committee'], 'poll', 'poll:advisory_response:draft'),
    ).toBe(true);
    expect(
      hasPermission(['committee'], 'poll', 'poll:advisory_response:publish'),
    ).toBe(false);
  });

  it('requires the exact notice version and complete private actions', () => {
    expect(
      noticeAcknowledgeInputSchema.safeParse({
        noticeId: id,
        versionId: version,
      }).success,
    ).toBe(true);
    expect(
      noticeAcknowledgeInputSchema.safeParse({ noticeId: id }).success,
    ).toBe(false);
    expect(
      noticeSuggestionAnswerSaveSchema.safeParse({
        suggestionId: id,
        text: '  ',
        expectedUpdatedAt: null,
      }).success,
    ).toBe(false);
    expect(
      noticeSuggestionOutcomeSchema.safeParse({
        suggestionId: id,
        title: 'Parking reminder',
        body: 'Keep the marked area clear.',
        explicitPrivacyConfirmation: false,
        clientRequestId: version,
      }).success,
    ).toBe(false);
  });

  it('requires stale-safe contact and poll response inputs', () => {
    expect(
      sosContactInputSchema.safeParse({
        contactId: id,
        expectedRevision: null,
        label: 'Ambulance',
        phone: '108',
        sortOrder: 10,
      }).success,
    ).toBe(false);
    expect(
      sosContactCheckInputSchema.parse({
        contactId: id,
        expectedRevision: 2,
        checkedOn: '2026-12-18',
        result: 'needs_attention',
        privateNote: '  Check the published number.  ',
      }).privateNote,
    ).toBe('Check the published number.');
    expect(
      pollAdvisorySaveInputSchema.parse({
        voteId: id,
        text: ' The committee will review the result. ',
        expectedUpdatedAt: null,
      }).text,
    ).toBe('The committee will review the result.');
    expect(
      pollAdvisoryPublishInputSchema.safeParse({
        voteId: id,
        expectedUpdatedAt: timestamp,
      }).success,
    ).toBe(true);
  });
});
