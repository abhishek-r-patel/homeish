// Delivery input schemas and read shapes shared by server workflows.
import { z } from 'zod';
import { deliverySettingsSchema } from '../../../core/modules/registry-shared';

export const uuid = z.uuid();

export const deliveryInputSchema = z
  .object({
    unitId: uuid,
    guardId: uuid.optional(),
    company: z.string().trim().min(1).max(60),
    deliveryPerson: z.string().trim().max(120).nullable(),
    deliveryType: z.enum(['food', 'parcel', 'grocery', 'other']),
    photoPath: z.string().max(500).nullable(),
    clientRequestId: uuid,
  })
  .strict();

export const decisionSchema = z.enum(['allowed', 'left_at_gate', 'denied']);
export const awayDeliveryDecisionSchema = z.enum([
  'allowed',
  'wait',
  'desk',
  'return',
]);
export const overrideDecisionSchema = z.enum([
  'allowed',
  'left_at_gate',
  'denied',
  'closed',
]);
export const preferenceSchema = z.enum([
  'ask',
  'always_allow',
  'always_leave_at_gate',
]);

export const preAnnounceSchema = z
  .object({
    unitId: uuid,
    platform: z.string().trim().min(1).max(60),
    expectedFrom: z.iso.datetime({ offset: true }),
    expectedTo: z.iso.datetime({ offset: true }),
    clientRequestId: uuid,
  })
  .strict()
  .refine(
    ({ expectedFrom, expectedTo }) => {
      const span = Date.parse(expectedTo) - Date.parse(expectedFrom);
      return span > 0 && span <= 24 * 60 * 60 * 1000;
    },
    {
      path: ['expectedTo'],
      message: 'End within 24 hours after the start.',
    },
  );

export type DeliveryEntry = {
  collected_at: string | null;
  collected_by: string | null;
  custody_format_version?: number | null;
  company: string;
  created_at: string;
  decided_at: string | null;
  decision_source: string | null;
  delivery_person: string | null;
  delivery_type: string;
  handled_by_guard_id: string;
  id: string;
  is_response_overdue?: boolean;
  is_uncollected_overdue?: boolean;
  photo_path: string | null;
  photo_url?: string;
  received_at: string | null;
  respond_by: string | null;
  status: string;
  unit_id: string;
};

export type DeliveryUnitOption = {
  block: string | null;
  canManagePreference?: boolean;
  id: string;
  number: string;
};

export type DeliveryPreference = {
  rule: z.infer<typeof preferenceSchema>;
  society_id: string;
  unit_id: string;
  updated_at: string | null;
};

export type DeliverySettings = z.infer<typeof deliverySettingsSchema> & {
  leave_at_gate_enabled: boolean;
  multiple_desks_enabled: boolean;
  later_damage_photo_enabled: boolean;
  response_timeout_minutes: number;
  uncollected_days: number;
};

export type DeliveryPreAnnouncement = {
  created_at: string;
  expected_from: string;
  expected_to: string;
  id: string;
  platform: string;
  status: 'expected' | 'cancelled';
  unit_id: string;
};
