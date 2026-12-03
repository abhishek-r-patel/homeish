// Visitor input schemas and domain read shapes shared by server workflows.
import { z } from 'zod';

export const uuid = z.uuid();

export const visitorEntrySchema = z
  .object({
    unitId: uuid,
    guardId: uuid.optional(),
    visitorName: z.string().trim().min(1).max(120),
    visitorPhone: z
      .string()
      .trim()
      .regex(/^\+?[0-9]{7,20}$/)
      .nullable(),
    purpose: z.enum(['guest', 'cab', 'service', 'official', 'other']),
    peopleCount: z.number().int().min(1).max(50),
    vehicleNo: z.string().trim().max(20).nullable(),
    photoPath: z.string().max(500).nullable(),
    clientRequestId: uuid,
  })
  .strict();

export const preApprovalSchema = z
  .object({
    unitId: uuid,
    visitorName: z.string().trim().min(1).max(120),
    validFrom: z.iso.datetime({ offset: true }),
    validTo: z.iso.datetime({ offset: true }),
    vehicleNo: z.string().trim().max(20).nullable(),
  })
  .strict()
  .refine((value) => Date.parse(value.validTo) > Date.parse(value.validFrom), {
    path: ['validTo'],
    message: 'End time must be after start time.',
  });

export const frequentVisitorSchema = z
  .object({
    unitId: uuid,
    visitorName: z.string().trim().min(1).max(120),
    vehicleNo: z.string().trim().max(20).nullable(),
  })
  .strict();

export const frequentPreApprovalSchema = z
  .object({
    frequentVisitorId: uuid,
    validFrom: z.iso.datetime({ offset: true }),
    validTo: z.iso.datetime({ offset: true }),
  })
  .strict()
  .refine((value) => Date.parse(value.validTo) > Date.parse(value.validFrom), {
    path: ['validTo'],
    message: 'End time must be after start time.',
  });

export const codeSchema = z.string().regex(/^[0-9]{6}$/);

export const preApprovalShareSchema = z
  .object({
    approvalId: uuid,
    channel: z.enum(['share_sheet', 'copy', 'whatsapp', 'email']),
  })
  .strict();

export type VisitorBlacklistEntry = {
  active: boolean;
  id: string;
  name: string | null;
  phone: string;
  reason: string | null;
};

export type VisitorEntry = {
  checked_in_at: string | null;
  checked_out_at: string | null;
  created_at: string;
  handled_by_guard_id: string;
  id: string;
  is_blacklisted: boolean;
  is_overstay: boolean;
  people_count: number;
  purpose: string;
  respond_by: string | null;
  source: string;
  status: string;
  unit_id: string;
  vehicle_no: string | null;
  visitor_name: string;
  visitor_phone: string | null;
};

export type VisitorPreApproval = {
  code: string;
  id: string;
  is_expired?: boolean;
  society_id: string;
  status: 'active' | 'used' | 'cancelled';
  unit_id: string;
  used_at: string | null;
  valid_from: string;
  valid_to: string;
  vehicle_no: string | null;
  visitor_name: string;
};

export type VisitorFrequentVisitor = {
  id: string;
  last_used_at: string | null;
  unit_id: string;
  vehicle_no: string | null;
  visitor_name: string;
};

export type VisitorUnitOption = {
  block: string | null;
  id: string;
  number: string;
};
