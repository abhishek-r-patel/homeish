// Enforce module permissions, validate inputs and re-check request attachments.
import 'server-only';

import { serviceRequestRpc } from './queries';
import {
  serviceRequestCategoryInputSchema,
  serviceRequestCategorySchema,
  serviceRequestEscalationSettingsInputSchema,
  serviceRequestEscalationSettingsSchema,
} from '../schemas/record-validation';
import { getContext, parseInput } from './service-helpers';
export async function saveServiceRequestEscalationSettings(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await getContext(
    'request:categories:manage',
    true,
    requestId,
  );
  const settings = parseInput(
    serviceRequestEscalationSettingsInputSchema,
    input,
  );
  return serviceRequestRpc(
    context,
    'request_escalation_settings_save',
    {
      p_society_id: societyId,
      p_delivery: settings.delivery,
      p_expected_updated_at: settings.expectedUpdatedAt,
      p_request_id: context.requestId,
      p_committee_wait_mode: settings.committeeWaitMode ?? null,
      p_committee_waits: settings.committeeWaits ?? null,
    },
    serviceRequestEscalationSettingsSchema,
  );
}

export async function saveServiceRequestCategory(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await getContext(
    'request:categories:manage',
    true,
    requestId,
  );
  const category = parseInput(serviceRequestCategoryInputSchema, input);
  return serviceRequestRpc(
    context,
    'request_category_save',
    {
      p_society_id: societyId,
      p_category_id: category.id,
      p_name: category.name,
      p_sla_hours: category.slaHours,
      p_sort_order: category.sortOrder,
      p_active: category.active,
      p_expected_updated_at: category.expectedUpdatedAt,
      p_request_id: context.requestId,
      p_committee_escalation_days: category.committeeEscalationDays ?? null,
    },
    serviceRequestCategorySchema,
  );
}
