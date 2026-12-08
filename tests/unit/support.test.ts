// Verify the Homeish support form boundary rejects ambiguous and excess input.
import { describe, expect, it } from 'vitest';
import { createSupportTicketInputSchema } from '../../src/core/support/support-schemas';

function input() {
  return {
    category: 'bug',
    subject: ' Screen stopped responding ',
    description: ' A button remains disabled after refresh. ',
    context: {
      screen: '/bills',
      module: 'billing',
      appVersion: '0.1.0',
      browser: 'Synthetic Browser',
      referenceId: null,
    },
    filePaths: [],
    forUserId: null,
    forGuard: false,
    clientRequestId: 'c0d55fc3-0751-4b79-86c1-5b3e25942392',
  };
}

describe('Homeish support input', () => {
  it('trims user text and returns only the allow-listed technical details', () => {
    const result = createSupportTicketInputSchema.parse(input());
    expect(result.subject).toBe('Screen stopped responding');
    expect(result.description).toBe('A button remains disabled after refresh.');
    expect(result.context).toEqual(input().context);
  });

  it('refuses a named beneficiary and a guard-marked ticket together', () => {
    const result = createSupportTicketInputSchema.safeParse({
      ...input(),
      forUserId: '11111111-1111-4111-8111-111111111111',
      forGuard: true,
    });
    expect(result.success).toBe(false);
  });

  it('limits screenshots and rejects unexpected technical fields', () => {
    expect(
      createSupportTicketInputSchema.safeParse({
        ...input(),
        filePaths: ['1', '2', '3', '4'],
      }).success,
    ).toBe(false);
    expect(
      createSupportTicketInputSchema.safeParse({
        ...input(),
        context: { ...input().context, email: 'private@example.test' },
      }).success,
    ).toBe(false);
  });
});
