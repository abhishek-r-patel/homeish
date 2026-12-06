// Turn admin home records into display labels and links without exposing anything the feed does not carry.
import type { AdminActivityItem } from './admin-validation';

// Keep in step with the allow-list in admin_home_admin_actions (DATABASE §3.13).
export const ADMIN_ACTION_LABELS = {
  'billing.payment.confirm': 'Payment Confirmed',
  'billing.payment.reject': 'Payment Rejected',
  'billing.bills.generate': 'Bills Generated',
  'notice.publish': 'Notice Published',
  'members.approve': 'Registration Approved',
  'members.reject': 'Registration Rejected',
  'members.deactivate': 'Member Deactivated',
  'members.changeRoles': 'Member Roles Changed',
  'building_layout.save': 'Building Layout Saved',
  'society_profile.update': 'Society Profile Updated',
  'society.update_gate_settings': 'Gate Settings Updated',
  'society.update_language_availability': 'Language Settings Updated',
  'settings.update': 'Module Settings Updated',
  'amc.settings.update': 'AMC Settings Updated',
  'billing.settings.update': 'Billing Settings Updated',
  'delivery.settings.update': 'Delivery Settings Updated',
  'expense.settings.update': 'Expense Settings Updated',
  'sos.settings.update': 'SOS Settings Updated',
  'staff.settings.update': 'Staff Settings Updated',
  'tenancy.settings.update': 'Tenancy Settings Updated',
  'visitor.settings.update': 'Visitor Settings Updated',
} as const satisfies Record<string, string>;

export function adminActionLabel(action: string): string {
  return Object.hasOwn(ADMIN_ACTION_LABELS, action)
    ? ADMIN_ACTION_LABELS[action as keyof typeof ADMIN_ACTION_LABELS]
    : 'Society change recorded';
}

export const ADMIN_ACTIVITY_LABELS = {
  request_opened: 'Request Raised',
  request_resolved: 'Request Resolved',
  notice_published: 'Notice Published',
  meeting_scheduled: 'Meeting Scheduled',
  meeting_held: 'Meeting Held',
  registration: 'New Registration',
} as const satisfies Record<AdminActivityItem['kind'], string>;

export function adminActivityLink(item: AdminActivityItem): string {
  switch (item.kind) {
    case 'request_opened':
    case 'request_resolved':
      return `/requests/${item.id}`;
    case 'notice_published':
      return `/admin/notices/${item.id}`;
    case 'meeting_scheduled':
    case 'meeting_held':
      return `/admin/meetings/${item.id}`;
    case 'registration':
      return '/admin/members';
  }
}
