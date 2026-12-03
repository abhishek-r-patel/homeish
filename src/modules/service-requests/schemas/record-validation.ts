// Validate service-request records, categories, details and escalation state.

import { z } from 'zod';
import {
  serviceRequestIntakeSourceSchema,
  serviceRequestPrioritySchema,
  serviceRequestStatusSchema,
} from './validation';

const uuid = z.uuid();
const timestamp = z.iso.datetime({ offset: true });
const score = z.number().int().min(1).max(5);
export const serviceRequestCategorySchema = z.object({
  id: uuid,
  society_id: uuid,
  created_at: timestamp,
  created_by: uuid.nullable(),
  updated_at: timestamp,
  updated_by: uuid.nullable(),
  name: z.string(),
  sla_hours: z.number().int().nullable(),
  sort_order: z.number().int(),
  active: z.boolean(),
  committee_escalation_days: z.number().int().min(1).max(30),
});

export const DEFAULT_COMMITTEE_ESCALATION_DAYS = 2;

export const serviceRequestCategoryInputSchema = z
  .object({
    id: uuid.nullable(),
    name: z.string().trim().min(2).max(80),
    slaHours: z.number().int().min(1).max(8760).nullable(),
    committeeEscalationDays: z.number().int().min(1).max(30).optional(),
    sortOrder: z.number().int().min(0).max(10000),
    active: z.boolean(),
    expectedUpdatedAt: timestamp.nullable(),
  })
  .strict()
  .superRefine((input, context) => {
    if ((input.id === null) !== (input.expectedUpdatedAt === null)) {
      context.addIssue({
        code: 'custom',
        path: ['expectedUpdatedAt'],
        message: 'Reload this category before saving changes.',
      });
    }
  });

export const serviceRequestSchema = z.object({
  id: uuid,
  society_id: uuid,
  created_at: timestamp,
  created_by: uuid,
  updated_at: timestamp,
  updated_by: uuid.nullable(),
  category_id: uuid,
  location_type: z.enum(['unit', 'common_area']),
  unit_id: uuid.nullable(),
  description: z.string(),
  priority: serviceRequestPrioritySchema,
  status: serviceRequestStatusSchema,
  assigned_membership_id: uuid.nullable(),
  assigned_vendor_name: z.string().nullable(),
  assigned_vendor_phone: z.string().nullable(),
  sla_due_at: timestamp.nullable(),
  resolved_at: timestamp.nullable(),
  closed_at: timestamp.nullable(),
  reject_reason: z.string().nullable(),
  rating: z.number().int().min(1).max(5).nullable(),
  rating_comment: z.string().nullable(),
  client_request_id: uuid,
  on_hold_since: timestamp.nullable(),
  on_hold_reason: z.string().nullable(),
  held_seconds: z.number().int().nonnegative(),
  rating_quality: score.nullable(),
  rating_speed: score.nullable(),
  rating_behaviour: score.nullable(),
  feedback_follow_up: z.enum(['needed', 'done']).nullable(),
  intake_source: serviceRequestIntakeSourceSchema,
  assigned_vendor_id: uuid.nullable(),
});

export const serviceRequestSummarySchema = serviceRequestSchema.extend({
  category_name: z.string(),
  unit_number: z.string().nullable(),
  requester_name: z.string().nullable(),
  assignee_name: z.string().nullable(),
  is_overdue: z.boolean(),
  upvote_count: z.number().int().nonnegative(),
  has_upvoted: z.boolean(),
  escalation_level: z.enum(['none', 'admin', 'committee']),
  held_days: z.number().int().nonnegative().nullable(),
});

export const serviceRequestEscalationDeliverySchema = z.enum([
  'in_app',
  'in_app_email',
]);

export const serviceRequestCommitteeWaitModeSchema = z.enum([
  'per_category',
  'per_priority',
]);
const committeeWait = z.number().int().min(1).max(30);
const committeeWaitsSchema = z
  .object({
    critical: committeeWait,
    high: committeeWait,
    medium: committeeWait,
    low: committeeWait,
  })
  .strict();

export const serviceRequestEscalationSettingsSchema = z.object({
  delivery: serviceRequestEscalationDeliverySchema,
  committee_wait_mode: serviceRequestCommitteeWaitModeSchema,
  committee_waits: committeeWaitsSchema,
  updated_at: timestamp.nullable(),
});

export const serviceRequestEscalationSettingsInputSchema = z
  .object({
    delivery: serviceRequestEscalationDeliverySchema,
    committeeWaitMode: serviceRequestCommitteeWaitModeSchema.optional(),
    committeeWaits: committeeWaitsSchema.nullable().optional(),
    expectedUpdatedAt: timestamp.nullable(),
  })
  .strict();

export const serviceRequestUpvoteInputSchema = z
  .object({ requestId: uuid, upvoted: z.boolean() })
  .strict();
export const serviceRequestUpvoteSchema = z.object({
  request_id: uuid,
  upvote_count: z.number().int().nonnegative(),
  has_upvoted: z.boolean(),
});

export const serviceRequestCommentSchema = z.object({
  id: uuid,
  society_id: uuid,
  created_at: timestamp,
  created_by: uuid,
  request_id: uuid,
  body: z.string(),
  client_request_id: uuid,
  author_name: z.string().nullable().optional(),
});

export const serviceRequestAttachmentSchema = z.object({
  id: uuid,
  society_id: uuid,
  created_at: timestamp,
  created_by: uuid,
  request_id: uuid,
  comment_id: uuid.nullable(),
  storage_path: z.string(),
  content_type: z.enum(['image/jpeg', 'image/png']),
  size_bytes: z.number().int(),
});

export const serviceRequestEventSchema = z.object({
  id: z.union([z.number().int(), z.string()]),
  society_id: uuid,
  created_at: timestamp,
  created_by: uuid.nullable(),
  request_id: uuid,
  event_type: z.enum([
    'created',
    'assigned',
    'reassigned',
    'status_changed',
    'rejected',
    'confirmed',
    'reopened',
    'rated',
    'commented',
    'auto_closed',
    'escalated',
    'priority_changed',
    'held',
    'released',
  ]),
  from_status: serviceRequestStatusSchema.nullable(),
  to_status: serviceRequestStatusSchema.nullable(),
  note: z.string().nullable(),
  actor_name: z.string().nullable().optional(),
});

export const serviceRequestEscalationResponseStatusSchema = z.enum([
  'pending_response',
  'action_taken',
  'resolved',
  'further_escalated',
]);

export const serviceRequestEscalationStepSchema = z.object({
  level: z.enum(['admin', 'committee']),
  escalated_on: z.iso.date(),
  response_status: serviceRequestEscalationResponseStatusSchema,
  responded_at: timestamp.nullable(),
  responder_name: z.string().nullable(),
  response_note: z.string().nullable(),
  days_to_respond: z.number().int().nullable(),
});

export const serviceRequestDetailSchema = z.object({
  request: serviceRequestSummarySchema,
  comments: z.array(serviceRequestCommentSchema),
  attachments: z.array(serviceRequestAttachmentSchema),
  events: z.array(serviceRequestEventSchema),
  escalations: z.array(serviceRequestEscalationStepSchema),
});

export const serviceRequestAssigneeSchema = z.object({
  membership_id: uuid,
  user_id: uuid,
  name: z.string().nullable(),
  roles: z.array(z.string()),
});

export const serviceRequestDashboardSchema = z.object({
  total_open: z.number().int(),
  overdue: z.number().int(),
  by_status: z.record(z.string(), z.number().int()),
  by_category: z.array(
    z.object({
      category_id: uuid,
      category: z.string(),
      total: z.number().int(),
      avg_resolution_hours: z.number().nullable(),
      avg_rating: z.number().nullable(),
    }),
  ),
});

export type ServiceRequest = z.infer<typeof serviceRequestSchema>;
export type ServiceRequestSummary = z.infer<typeof serviceRequestSummarySchema>;
export type ServiceRequestCategory = z.infer<
  typeof serviceRequestCategorySchema
>;
export type ServiceRequestDashboard = z.infer<
  typeof serviceRequestDashboardSchema
>;
export type ServiceRequestEscalationLevel =
  ServiceRequestSummary['escalation_level'];
export type ServiceRequestEscalationDelivery = z.infer<
  typeof serviceRequestEscalationDeliverySchema
>;
export type ServiceRequestEscalationSettings = z.infer<
  typeof serviceRequestEscalationSettingsSchema
>;
export type ServiceRequestEscalationStep = z.infer<
  typeof serviceRequestEscalationStepSchema
>;
