// Validate the P65 Zoho Desk adapter boundary without exposing provider data.
import { z } from 'zod';

const uuid = z.uuid();
const requestId = z.string().trim().min(1).max(128);
const zohoId = z.string().trim().regex(/^\d+$/).max(64);
const ticketContextText = z.string().trim().min(1).max(4_000);

export const ZOHO_DESK_HOMEISH_ID_FIELD = 'cf_homeish_ticket_id';
export const ZOHO_DESK_MAX_SCREENSHOTS = 3;
export const ZOHO_DESK_MAX_SCREENSHOT_BYTES = 5 * 1024 * 1024;

export const zohoDeskScreenshotSchema = z
  .object({
    contentType: z.enum(['image/jpeg', 'image/png']),
    data: z
      .instanceof(Uint8Array)
      .refine((data) => data.byteLength > 0 && data.byteLength <= 5_242_880),
    name: z
      .string()
      .trim()
      .min(1)
      .max(100)
      .regex(/^[^/\\]+\.(?:jpg|jpeg|png)$/i),
  })
  .strict()
  .refine(
    (file) =>
      (file.contentType === 'image/jpeg' &&
        /\.(?:jpg|jpeg)$/i.test(file.name)) ||
      (file.contentType === 'image/png' && /\.png$/i.test(file.name)),
  );

export const createZohoDeskTicketInputSchema = z
  .object({
    category: z.string().trim().min(1).max(120),
    contactEmail: z.email().max(254),
    contactName: z.string().trim().min(1).max(200),
    description: ticketContextText,
    homeishTicketId: uuid,
    requestId,
    screenshots: z
      .array(zohoDeskScreenshotSchema)
      .max(ZOHO_DESK_MAX_SCREENSHOTS)
      .default([]),
    subject: z.string().trim().min(1).max(120),
  })
  .strict();

export const findZohoDeskTicketInputSchema = z
  .object({
    homeishTicketId: uuid,
    requestId,
  })
  .strict();

export const getZohoDeskTicketInputSchema = z
  .object({
    requestId,
    ticketId: zohoId,
  })
  .strict();

export const uploadZohoDeskScreenshotsInputSchema = z
  .object({
    requestId,
    screenshots: z
      .array(zohoDeskScreenshotSchema)
      .max(ZOHO_DESK_MAX_SCREENSHOTS),
    ticketId: zohoId,
  })
  .strict()
  .refine(
    (input) =>
      new Set(input.screenshots.map((screenshot) => screenshot.name)).size ===
      input.screenshots.length,
  );

export const listZohoDeskTicketsInputSchema = z
  .object({
    from: z.int().min(0).max(100_000).default(0),
    maxPages: z.int().min(1).max(20).default(20),
    modifiedSince: z.iso.datetime({ offset: true }),
    modifiedThrough: z.iso.datetime({ offset: true }).optional(),
    pageSize: z.int().min(1).max(50).default(50),
    requestId,
  })
  .strict()
  .refine(
    (input) =>
      input.modifiedThrough === undefined ||
      Date.parse(input.modifiedThrough) >= Date.parse(input.modifiedSince),
  );

export const deleteZohoDeskContactInputSchema = z
  .object({
    contactId: zohoId,
    requestId,
  })
  .strict();

const providerId = z
  .union([z.string().regex(/^\d+$/), z.number().int().nonnegative().safe()])
  .transform(String);
const providerTimestamp = z.iso
  .datetime({ offset: true })
  .nullable()
  .optional();

export const zohoDeskTokenResponseSchema = z.object({
  access_token: z.string().min(1),
  expires_in: z.coerce.number().int().positive(),
});

export const zohoDeskTicketResponseSchema = z
  .object({
    cf: z.record(z.string(), z.unknown()).nullable().optional(),
    contactId: providerId.nullable().optional(),
    customFields: z.record(z.string(), z.unknown()).nullable().optional(),
    id: providerId,
    modifiedTime: providerTimestamp,
    status: z.string().trim().min(1).max(120).optional(),
    statusType: z.enum(['Open', 'On Hold', 'Closed']).nullable().optional(),
    ticketNumber: providerId,
  })
  .transform((ticket) => ({
    contactId: ticket.contactId ?? null,
    id: ticket.id,
    modifiedTime: ticket.modifiedTime ?? null,
    number: ticket.ticketNumber,
    status: ticket.status ?? null,
    statusType: ticket.statusType ?? null,
    homeishTicketId:
      ticket.cf?.[ZOHO_DESK_HOMEISH_ID_FIELD] === undefined
        ? (ticket.customFields?.[ZOHO_DESK_HOMEISH_ID_FIELD] ?? null)
        : ticket.cf[ZOHO_DESK_HOMEISH_ID_FIELD],
  }))
  .transform((ticket) => ({
    ...ticket,
    homeishTicketId:
      typeof ticket.homeishTicketId === 'string'
        ? ticket.homeishTicketId
        : ticket.homeishTicketId === null
          ? null
          : String(ticket.homeishTicketId),
  }));

export const zohoDeskTicketListResponseSchema = z.object({
  data: z.array(zohoDeskTicketResponseSchema),
});

export const zohoDeskAttachmentListResponseSchema = z.object({
  data: z.array(
    z.object({
      name: z.string().trim().min(1).max(100),
    }),
  ),
});

export const zohoDeskAttachmentResponseSchema = z.object({
  name: z.string().trim().min(1).max(100),
});

const zohoDeskContactSchema = z.object({
  email: z.email().max(254),
  id: providerId,
});
export const zohoDeskContactListResponseSchema = z.object({
  data: z.array(zohoDeskContactSchema),
});
export const zohoDeskContactResponseSchema = zohoDeskContactSchema;

export type CreateZohoDeskTicketInput = z.infer<
  typeof createZohoDeskTicketInputSchema
>;
export type DeleteZohoDeskContactInput = z.infer<
  typeof deleteZohoDeskContactInputSchema
>;
export type FindZohoDeskTicketInput = z.infer<
  typeof findZohoDeskTicketInputSchema
>;
export type GetZohoDeskTicketInput = z.infer<
  typeof getZohoDeskTicketInputSchema
>;
export type ListZohoDeskTicketsInput = z.infer<
  typeof listZohoDeskTicketsInputSchema
>;
export type UploadZohoDeskScreenshotsInput = z.infer<
  typeof uploadZohoDeskScreenshotsInputSchema
>;
export type ZohoDeskScreenshot = z.infer<typeof zohoDeskScreenshotSchema>;
export type ZohoDeskTicketResponse = z.infer<
  typeof zohoDeskTicketResponseSchema
>;
