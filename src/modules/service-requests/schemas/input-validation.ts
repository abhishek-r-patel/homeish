// Validate service-request create and lifecycle mutation inputs.

import { z } from 'zod';
import {
  serviceRequestIntakeSourceSchema,
  serviceRequestPrioritySchema,
} from './validation';

const uuid = z.uuid();
const score = z.number().int().min(1).max(5);
const requestAttachmentInputSchema = z
  .object({ path: z.string().min(1).max(500) })
  .strict();
export const serviceRequestCreateInputSchema = z
  .object({
    categoryId: uuid,
    locationType: z.enum(['unit', 'common_area']),
    unitId: uuid.nullable(),
    description: z.string().trim().min(1).max(2000),
    priority: serviceRequestPrioritySchema,
    attachments: z.array(requestAttachmentInputSchema).max(3),
    clientRequestId: uuid,
  })
  .strict()
  .superRefine((input, context) => {
    if (
      (input.locationType === 'unit' && input.unitId === null) ||
      (input.locationType === 'common_area' && input.unitId !== null)
    ) {
      context.addIssue({
        code: 'custom',
        path: ['unitId'],
        message: 'Choose a unit only for a unit request.',
      });
    }
  });

export const serviceRequestLogInputSchema = z
  .object({
    categoryId: uuid,
    locationType: z.enum(['unit', 'common_area']),
    unitId: uuid.nullable(),
    description: z.string().trim().min(1).max(2000),
    priority: serviceRequestPrioritySchema,
    intakeSource: serviceRequestIntakeSourceSchema,
    clientRequestId: uuid,
  })
  .strict()
  .superRefine((input, context) => {
    if (
      (input.locationType === 'unit' && input.unitId === null) ||
      (input.locationType === 'common_area' && input.unitId !== null)
    ) {
      context.addIssue({
        code: 'custom',
        path: ['unitId'],
        message: 'Choose a unit only for a unit request.',
      });
    }
  });

export const serviceRequestAssignInputSchema = z
  .object({
    requestId: uuid,
    membershipId: uuid.nullable(),
    vendorId: uuid.nullable().optional(),
    vendorName: z.string().trim().max(120).nullable(),
    vendorPhone: z.string().trim().max(20).nullable(),
    note: z.string().trim().max(500).nullable(),
  })
  .strict()
  .superRefine((input, context) => {
    const isMember = input.membershipId !== null;
    const isListedVendor = Boolean(input.vendorId);
    const isVendor = input.vendorName !== null || input.vendorPhone !== null;
    if ([isMember, isListedVendor, isVendor].filter(Boolean).length !== 1) {
      context.addIssue({
        code: 'custom',
        path: ['membershipId'],
        message: 'Choose one member or vendor assignment.',
      });
    }
    if (isVendor) {
      if (!input.vendorName || input.vendorName.length < 1) {
        context.addIssue({
          code: 'custom',
          path: ['vendorName'],
          message: 'Enter the vendor name.',
        });
      }
      if (
        !input.vendorPhone ||
        !/^[+0-9][0-9 -]{6,19}$/.test(input.vendorPhone)
      ) {
        context.addIssue({
          code: 'custom',
          path: ['vendorPhone'],
          message: 'Enter a valid vendor phone number.',
        });
      }
    }
  });

export const serviceRequestIdInputSchema = z
  .object({ requestId: uuid })
  .strict();
export const serviceRequestStatusInputSchema = z
  .object({
    requestId: uuid,
    status: z.enum(['in_progress', 'resolved']),
  })
  .strict();
export const serviceRequestReasonInputSchema = z
  .object({ requestId: uuid, reason: z.string().trim().min(2).max(500) })
  .strict();
export const serviceRequestRateInputSchema = z
  .object({
    requestId: uuid,
    rating: score,
    comment: z.string().trim().max(500).nullable(),
    quality: score.nullable().optional(),
    speed: score.nullable().optional(),
    behaviour: score.nullable().optional(),
  })
  .strict()
  .superRefine((input, context) => {
    const given = [input.quality, input.speed, input.behaviour].filter(
      (value) => value !== null && value !== undefined,
    ).length;
    if (given !== 0 && given !== 3) {
      context.addIssue({
        code: 'custom',
        path: ['quality'],
        message: 'Rate all three details, or leave all three empty.',
      });
    }
  });
export const serviceRequestPriorityChangeInputSchema = z
  .object({
    requestId: uuid,
    priority: serviceRequestPrioritySchema,
    reason: z.string().trim().min(2).max(400),
  })
  .strict();
export const serviceRequestHoldInputSchema = z
  .object({ requestId: uuid, reason: z.string().trim().min(1).max(500) })
  .strict();
export const serviceRequestFollowUpInputSchema = z
  .object({ requestId: uuid, followUp: z.enum(['needed', 'done']).nullable() })
  .strict();
export const serviceRequestEscalationRespondInputSchema = z
  .object({
    requestId: uuid,
    level: z.enum(['admin', 'committee']),
    responseStatus: z.enum(['action_taken', 'resolved', 'further_escalated']),
    note: z.string().trim().max(1000).nullable(),
  })
  .strict();
export const serviceRequestCommentInputSchema = z
  .object({
    requestId: uuid,
    body: z.string().trim().min(1).max(2000),
    clientRequestId: uuid,
  })
  .strict();
