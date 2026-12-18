// Read notice board, detail, reach and planned views through permission-checked queries.
import 'server-only';
import { z } from 'zod';
import { hasPermission } from '../../../core/permissions';
import { noticeRpc, readNotice, readNotices } from './queries';
import { getContext, isManager, parseInput } from './operation-context';
import {
  noticePlanProposalsSchema,
  noticeReachInputSchema,
  noticeReachSchema,
  noticeViewSchema,
} from '../schemas/validation';
export async function getNoticeBoard(view: unknown = 'current') {
  const parsedView = parseInput(noticeViewSchema, view);
  const { context, societyId } = await getContext(
    parsedView === 'current'
      ? 'notice:list'
      : parsedView === 'planned'
        ? 'notice:create'
        : 'notice:archive',
  );
  const notices = await readNotices(context, societyId, {
    view: parsedView,
    limit: 100,
  });
  return {
    notices,
    view: parsedView,
    canCreate: isManager(context),
    canSeeArchive: isManager(context),
    canReviewSuggestions: hasPermission(
      context.roles,
      'notice',
      'notice:suggestion:review',
    ),
    canReleaseSuggestions: hasPermission(
      context.roles,
      'notice',
      'notice:suggestion:release',
    ),
  };
}

export async function getNoticeComposeOptions() {
  const { context, societyId } = await getContext('notice:create');
  const { data, error } = await context.db
    .from('blocks')
    .select('id, name')
    .eq('society_id', societyId)
    .eq('active', true)
    .order('name');
  if (error) {
    throw new Error('Could not load the blocks for notices.', {
      cause: error,
    });
  }
  return { blocks: data };
}

export async function getNoticeReach(input: unknown) {
  const parsed = parseInput(noticeReachInputSchema, input);
  const { context, societyId } = await getContext('notice:create');
  return noticeRpc(
    context,
    'notice_reach_get',
    {
      p_society_id: societyId,
      p_audience: parsed.audience,
      p_block_ids: parsed.blockIds,
    },
    noticeReachSchema,
  );
}

export async function getNoticeDetail(noticeId: string) {
  const id = parseInput(z.uuid(), noticeId);
  const { context, societyId } = await getContext('notice:list');
  const notice = await readNotice(context, societyId, id);
  let attachmentUrl: string | null = null;
  if (notice.attachment_path) {
    const { data, error } = await context.db.storage
      .from('notice-files')
      .createSignedUrl(notice.attachment_path, 300);
    if (error || !data) {
      throw new Error('The notice attachment could not be loaded.', {
        cause: error,
      });
    }
    attachmentUrl = data.signedUrl;
  }
  return {
    notice,
    attachmentUrl,
    canSeeAdminWorkspace: isManager(context),
    canManagePlan:
      hasPermission(context.roles, 'notice', 'notice:plan') &&
      context.societyStatus !== 'suspended',
    canProposePlan:
      hasPermission(context.roles, 'notice', 'notice:propose_plan') &&
      context.societyStatus !== 'suspended',
    proposals: isManager(context)
      ? await noticeRpc(
          context,
          'notice_plan_proposals_get',
          { p_society_id: societyId, p_notice_id: id },
          noticePlanProposalsSchema,
        )
      : [],
  };
}

export async function markNoticeRead(noticeId: string) {
  const id = parseInput(z.uuid(), noticeId);
  const { context, societyId } = await getContext('notice:list');
  await noticeRpc(
    context,
    'notice_mark_read',
    { p_society_id: societyId, p_notice_id: id },
    z.unknown(),
  );
}
