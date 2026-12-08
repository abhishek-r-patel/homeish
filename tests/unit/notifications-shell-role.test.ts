// Prove the notifications inbox keeps each role's own menus.
import { describe, expect, it } from 'vitest';
import { notificationShellRole } from '../../src/app/notifications/shell-role';

describe('notificationShellRole', () => {
  it('uses the staff menus for people without a home in the society', () => {
    expect(notificationShellRole(['guard'])).toBe('guard');
    expect(notificationShellRole(['hk_supervisor'])).toBe('hk_supervisor');
    expect(notificationShellRole(['committee', 'hk_supervisor'])).toBe(
      'committee',
    );
    expect(notificationShellRole(['admin'])).toBe('admin');
  });

  it('keeps resident menus for anyone who also lives in the society', () => {
    expect(notificationShellRole(['admin', 'resident'])).toBe('resident');
  });
});
