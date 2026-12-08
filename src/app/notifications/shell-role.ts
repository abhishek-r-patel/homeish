// Choose which role's menus frame the shared notifications inbox.
import type { SocietyRole } from '@/core/permissions';

// Resident comes first so anyone who lives in the society keeps the menus they had before.
const SHELL_ORDER: readonly SocietyRole[] = [
  'resident',
  'admin',
  'committee',
  'guard',
  'hk_supervisor',
];

export function notificationShellRole(
  roles: readonly SocietyRole[],
): SocietyRole {
  return SHELL_ORDER.find((role) => roles.includes(role)) ?? 'resident';
}
