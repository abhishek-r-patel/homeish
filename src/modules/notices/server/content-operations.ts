// Create, update, publish, pin and withdraw notices while preserving attachment behavior.
import 'server-only';
import { AppError } from '../../../core/errors';
import { sendNotificationPushesForRequest } from '../../../core/privileged/notification-delivery';
import { noticeRpc, readNotice } from './queries';
import {
  getContext,
  parseInput,
  removeReplacedAttachment,
  requireFutureExpiry,
  verifiedAttachment,
} from './operation-context';
import {
  noticeCreateInputSchema,
  noticeAcknowledgeInputSchema,
  noticeDraftInputSchema,
  noticeIdInputSchema,
  noticePinInputSchema,
  noticePublishInputSchema,
  noticeSchema,
  noticeUpdateInputSchema,
  validateNoticeSchedule,
  type Notice,
} from '../schemas/validation';

export async function acknowledgeNotice(
  input: unknown,
  requestId: string,
): Promise<Notice> {
  const { context, societyId } = await getContext(
    'notice:acknowledge',
    true,
    requestId,
  );
  const parsed = parseInput(noticeAcknowledgeInputSchema, input);
  return noticeRpc(
    context,
    'notice_acknowledge',
    {
      p_society_id: societyId,
      p_notice_id: parsed.noticeId,
      p_version_id: parsed.versionId,
      p_request_trace: context.requestId,
    },
    noticeSchema,
    { retryOnDuplicate: true },
  );
}
export async function createNotice(
  input: unknown,
  requestId: string,
): Promise<Notice> {
  const { context, societyId } = await getContext(
    'notice:create',
    true,
    requestId,
  );
  const parsed = parseInput(noticeCreateInputSchema, input);
  requireFutureExpiry(parsed.expiresAt);
  const attachment = await verifiedAttachment(
    context,
    societyId,
    parsed.attachmentPath,
  );
  const notice = await noticeRpc(
    context,
    'notice_create',
    {
      p_society_id: societyId,
      p_title: parsed.title,
      p_body: parsed.body,
      p_title_hi: parsed.titleHi,
      p_body_hi: parsed.bodyHi,
      p_audience: parsed.audience,
      p_block_ids: parsed.blockIds,
      p_pinned: parsed.pinned,
      p_expires_at: parsed.expiresAt,
      p_attachment: attachment,
      p_acknowledgement_requested: parsed.acknowledgementRequested,
      p_client_request_id: parsed.clientRequestId,
      p_request_trace: context.requestId,
    },
    noticeSchema,
    { retryOnDuplicate: true },
  );
  await sendNotificationPushesForRequest(context.requestId);
  return notice;
}

export async function updateNotice(
  input: unknown,
  requestId: string,
): Promise<Notice> {
  const { context, societyId } = await getContext(
    'notice:manage',
    true,
    requestId,
  );
  const parsed = parseInput(noticeUpdateInputSchema, input);
  const current = await readNotice(context, societyId, parsed.noticeId);
  if (!current.can_manage) throw new AppError('FORBIDDEN');
  const currentExpiry =
    current.expires_at === null ? null : Date.parse(current.expires_at);
  const nextExpiry =
    parsed.expiresAt === null ? null : Date.parse(parsed.expiresAt);
  if (nextExpiry !== currentExpiry) requireFutureExpiry(parsed.expiresAt);
  const attachment = await verifiedAttachment(
    context,
    societyId,
    parsed.attachmentPath,
    current.attachment_path,
  );
  const saved = await noticeRpc(
    context,
    'notice_update',
    {
      p_society_id: societyId,
      p_notice_id: parsed.noticeId,
      p_title: parsed.title,
      p_body: parsed.body,
      p_title_hi: parsed.titleHi,
      p_body_hi: parsed.bodyHi,
      p_audience: parsed.audience,
      p_block_ids: parsed.blockIds,
      p_expires_at: parsed.expiresAt,
      p_attachment: attachment,
      p_acknowledgement_requested: parsed.acknowledgementRequested,
      p_expected_updated_at: parsed.expectedUpdatedAt,
      p_request_trace: context.requestId,
    },
    noticeSchema,
  );
  const previousPath = current.attachment_path;
  await removeReplacedAttachment(context, previousPath, saved.attachment_path);
  return saved;
}

/** Saves a draft, or a scheduled notice when a posting day is chosen; nobody is notified yet. */
export async function saveNoticeDraft(
  input: unknown,
  requestId: string,
): Promise<Notice> {
  const { context, societyId } = await getContext(
    'notice:create',
    true,
    requestId,
  );
  const parsed = parseInput(noticeDraftInputSchema, input);
  validateNoticeSchedule(parsed.scheduledFor, parsed.expiresAt);
  const current =
    parsed.noticeId === null
      ? null
      : await readNotice(context, societyId, parsed.noticeId);
  if (current && !current.can_manage) throw new AppError('FORBIDDEN');
  const currentExpiry =
    current?.expires_at == null ? null : Date.parse(current.expires_at);
  const nextExpiry =
    parsed.expiresAt === null ? null : Date.parse(parsed.expiresAt);
  if (nextExpiry !== currentExpiry) requireFutureExpiry(parsed.expiresAt);
  const attachment = await verifiedAttachment(
    context,
    societyId,
    parsed.attachmentPath,
    current?.attachment_path ?? null,
  );
  const saved = await noticeRpc(
    context,
    'notice_draft_save',
    {
      p_society_id: societyId,
      p_notice_id: parsed.noticeId,
      p_title: parsed.title,
      p_body: parsed.body,
      p_title_hi: parsed.titleHi,
      p_body_hi: parsed.bodyHi,
      p_audience: parsed.audience,
      p_block_ids: parsed.blockIds,
      p_pinned: parsed.pinned,
      p_expires_at: parsed.expiresAt,
      p_attachment: attachment,
      p_acknowledgement_requested: parsed.acknowledgementRequested,
      p_scheduled_for: parsed.scheduledFor,
      p_post_mode: parsed.postMode,
      p_expected_updated_at: parsed.expectedUpdatedAt,
      p_client_request_id: parsed.clientRequestId,
      p_request_trace: context.requestId,
    },
    noticeSchema,
    { retryOnDuplicate: parsed.noticeId === null },
  );
  if (current) {
    await removeReplacedAttachment(
      context,
      current.attachment_path,
      saved.attachment_path,
    );
  }
  return saved;
}

/** Posts a draft or scheduled notice now with the normal notice notification. */
export async function publishNoticeDraft(
  input: unknown,
  requestId: string,
): Promise<Notice> {
  const { context, societyId } = await getContext(
    'notice:manage',
    true,
    requestId,
  );
  const parsed = parseInput(noticePublishInputSchema, input);
  const notice = await noticeRpc(
    context,
    'notice_draft_publish',
    {
      p_society_id: societyId,
      p_notice_id: parsed.noticeId,
      p_expected_updated_at: parsed.expectedUpdatedAt,
      p_request_trace: context.requestId,
    },
    noticeSchema,
  );
  await sendNotificationPushesForRequest(context.requestId);
  return notice;
}

/** Admins alone save the official planning fields. */
export async function setNoticePinned(
  input: unknown,
  requestId: string,
): Promise<Notice> {
  const { context, societyId } = await getContext(
    'notice:manage',
    true,
    requestId,
  );
  const parsed = parseInput(noticePinInputSchema, input);
  return noticeRpc(
    context,
    'notice_set_pinned',
    {
      p_society_id: societyId,
      p_notice_id: parsed.noticeId,
      p_pinned: parsed.pinned,
      p_request_trace: context.requestId,
    },
    noticeSchema,
  );
}

export async function withdrawNotice(
  input: unknown,
  requestId: string,
): Promise<Notice> {
  const { context, societyId } = await getContext(
    'notice:manage',
    true,
    requestId,
  );
  const parsed = parseInput(noticeIdInputSchema, input);
  return noticeRpc(
    context,
    'notice_withdraw',
    {
      p_society_id: societyId,
      p_notice_id: parsed.noticeId,
      p_request_trace: context.requestId,
    },
    noticeSchema,
  );
}
