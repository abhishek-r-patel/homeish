// Share typed contracts for the P65 Zoho Desk adapter and its local fake.
import type {
  CreateZohoDeskTicketInput,
  DeleteZohoDeskContactInput,
  FindZohoDeskTicketInput,
  GetZohoDeskTicketInput,
  ListZohoDeskTicketsInput,
  UploadZohoDeskScreenshotsInput,
} from './schemas';

export const ZOHO_DESK_REQUIRED_SCOPES = [
  'Desk.tickets.CREATE',
  'Desk.tickets.READ',
  'Desk.tickets.UPDATE',
  'Desk.contacts.CREATE',
  'Desk.contacts.READ',
  'Desk.search.READ',
  'Desk.contacts.DELETE',
] as const;

export const ZOHO_DESK_FALLBACK_REQUEST_WEIGHTS = {
  attachment_list: 1,
  attachment_upload: 1,
  contact_create: 1,
  contact_delete: 1,
  contact_find: 1,
  oauth_refresh: 1,
  ticket_create: 1,
  ticket_find: 1,
  ticket_get: 1,
  ticket_list: 1,
} as const;

export const ZOHO_DESK_REQUEST_TIMEOUT_MS = 8_000;

export type ZohoDeskOperation = keyof typeof ZOHO_DESK_FALLBACK_REQUEST_WEIGHTS;

export type ZohoDeskFailureCode =
  | 'invalid_input'
  | 'invalid_response'
  | 'network'
  | 'not_configured'
  | 'not_found'
  | 'provider'
  | 'rate_limited'
  | 'timeout'
  | 'unauthorized';

export type ZohoDeskRequestUsage = {
  creditWeight: number;
  operation: ZohoDeskOperation;
  source: 'header' | 'fallback';
  status: number | null;
};

export type ZohoDeskUsage = {
  creditWeight: number;
  requestCount: number;
  requests: ZohoDeskRequestUsage[];
};

export type ZohoDeskTicket = {
  contactId: string | null;
  homeishTicketId: string | null;
  id: string;
  modifiedTime: string | null;
  number: string;
  status: 'open' | 'on_hold' | 'closed';
};

export type ZohoDeskResult<T> =
  | { ok: true; usage: ZohoDeskUsage; value: T }
  | {
      code: ZohoDeskFailureCode;
      ok: false;
      ticket?: ZohoDeskTicket;
      usage: ZohoDeskUsage;
    };

export type CreateZohoDeskTicketResult = ZohoDeskResult<{
  recovered: boolean;
  skippedScreenshots: number;
  ticket: ZohoDeskTicket;
  uploadedScreenshots: number;
}>;

type LoggerContext = Readonly<{
  attempt: number;
  operation: ZohoDeskOperation;
  reason: 'invalid_response' | 'network' | 'provider_response' | 'timeout';
  status: number | null;
}>;

export type ZohoDeskLogger = (event: string, context: LoggerContext) => void;

export type ZohoDeskAdapterOptions = {
  accountsUrl?: string;
  apiBaseUrl?: string;
  clientId?: string;
  clientSecret?: string;
  departmentId?: string;
  fetcher?: typeof fetch;
  logger?: ZohoDeskLogger;
  now?: () => Date;
  orgId?: string;
  refreshToken?: string;
  subjectPrefix?: string;
  timeoutMs?: number;
  tokenExpirySkewMs?: number;
};

export interface ZohoDeskAdapter {
  createTicket(
    input: CreateZohoDeskTicketInput,
  ): Promise<CreateZohoDeskTicketResult>;
  deleteContact(input: DeleteZohoDeskContactInput): Promise<
    ZohoDeskResult<{
      alreadyDeleted: boolean;
      deleted: boolean;
    }>
  >;
  findTicketByHomeishId(
    input: FindZohoDeskTicketInput,
  ): Promise<ZohoDeskResult<ZohoDeskTicket | null>>;
  getTicket(
    input: GetZohoDeskTicketInput,
  ): Promise<ZohoDeskResult<ZohoDeskTicket>>;
  listTicketsChangedSince(input: ListZohoDeskTicketsInput): Promise<
    ZohoDeskResult<{
      nextFrom: number | null;
      pages: number;
      tickets: ZohoDeskTicket[];
    }>
  >;
  uploadMissingScreenshots(input: UploadZohoDeskScreenshotsInput): Promise<
    ZohoDeskResult<{
      skipped: number;
      uploaded: number;
    }>
  >;
}

export type ZohoDeskRequestResult<T> =
  { ok: true; value: T } | { code: ZohoDeskFailureCode; ok: false };
