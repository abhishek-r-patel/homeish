// Map notification entities to the in-app page that shows them.
const ENTITY_PATHS: Readonly<Record<string, string>> = {
  billing_bill: '/bills',
  delivery_entry: '/deliveries',
  notice: '/notices',
  service_request: '/requests',
  visitor_entry: '/visitors',
  tenancy_move: '/tenancy',
  tenancy_admin: '/admin/tenancy',
  tenancy_transition_move: '/admin/tenancy',
  tenancy_transition_case: '/admin/tenancy/transfers',
  vendor_purchase_request: '/admin/vendors/requests',
  poll: '/polls',
  meeting: '/meetings',
  meeting_admin: '/admin/meetings',
  event: '/events',
  event_admin: '/admin/events',
  community_post: '/community/posts',
  community_listing: '/community/marketplace',
};

const FIXED_PATHS: Readonly<Record<string, string>> = {
  delivery_entry: '/deliveries',
  amenity_booking: '/amenities',
  amc: '/admin/amc',
  vendor_contract: '/admin/vendors',
  expense: '/admin/expenses',
  housekeeping: '/housekeeping',
  billing_payment: '/bills?tab=payments',
  billing_payment_details: '/admin/billing?tab=payment-settings',
  billing_payment_review: '/admin/billing?tab=payments',
  staff_arrangement: '/staff',
  tenancy_schedule: '/guard/tenancy',
  tenancy_permit: '/tenancy',
  parking: '/parking',
  parking_admin: '/admin/parking',
  parking_guard: '/guard/parking',
  patrol_admin: '/admin/patrol',
  patrol_guard: '/guard/patrol',
  metering: '/metering',
  metering_admin: '/admin/metering',
  metering_guard: '/guard/metering',
  sos_alert: '/sos',
  sos_admin: '/admin/sos',
  sos_guard: '/guard/sos',
  document: '/documents',
  document_admin: '/admin/documents',
  home_services_admin: '/admin/home-services',
  meeting_action: '/meetings/actions',
  duty_admin: '/admin/duties',
  duty_guard: '/guard/duties',
  duty_supervisor: '/housekeeping/duties',
  inspection_admin: '/admin/requests?tab=rounds',
  inspection_supervisor: '/housekeeping/rounds',
  meeting_action_admin: '/admin/meetings/actions',
  community_admin: '/admin/community',
  committee_action_plan: '/action-plans',
  committee_handover_gap: '/admin/society-profile',
  committee_custody: '/admin/society-profile',
  preservation_hold: '/admin/settings#data-cleanup',
  privacy_case: '/profile#privacy-requests',
  owner_residence_decision: '/admin/structure',
  gate_activity_share: '/gate-activity',
  gate_activity_weekly: '/admin/gate-activity?days=7',
  gate_activity_correction: '/gate-activity',
  directory_privacy_case: '/directory',
  away_schedule: '/away',
  away_helper_request: '/away',
  away_turnover: '/away',
};

export function notificationPath(
  entityType: string | null,
  entityId: string | null,
  isEntityId: (value: string) => boolean,
): string | null {
  if (entityType && FIXED_PATHS[entityType]) return FIXED_PATHS[entityType];
  if (!entityId || !isEntityId(entityId)) return null;
  if (entityType === 'committee_handover') {
    return `/admin/society-profile?handover=${encodeURIComponent(entityId)}`;
  }
  const path = entityType ? ENTITY_PATHS[entityType] : undefined;
  return path ? `${path}/${encodeURIComponent(entityId)}` : null;
}
