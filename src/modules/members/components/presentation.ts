// Fixed labels for membership roles, relationships and access states.
export const MEMBER_LABELS: Readonly<Record<string, string>> = {
  admin: 'Administrator',
  committee: 'Committee',
  guard: 'Guard',
  hk_supervisor: 'Housekeeping Supervisor',
  resident: 'Resident',
  owner: 'Owner',
  tenant: 'Tenant',
  family: 'Family',
  invited: 'Invited',
  pending: 'Pending',
  pending_approval: 'Pending Approval',
  active: 'Active',
  rejected: 'Rejected',
  deactivated: 'Deactivated',
  ended: 'Ended',
};
