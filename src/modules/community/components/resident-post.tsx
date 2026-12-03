// Render one resident post, edit controls and replies.
'use client';
import { useUiTranslator } from '@/components/ui/language';
import { ModuleActionForm } from '@/components/ui/module-action-form';
import { TextAreaInput } from '@/components/ui/specialized-inputs';
import {
  communityPostIdInputSchema,
  communityPostUpdateInputSchema,
} from '@/modules/community/schemas/input-validation';
import { type CommunityPostDetail } from '@/modules/community/schemas/read-validation';
import { COMMUNITY_POST_BODY_MAX } from '@/modules/community/schemas/validation-common';
import Link from 'next/link';
import { useId, useState } from 'react';
import {
  CommunityPhotoField,
  CommunityPhotoGallery,
  useCommunityPhotos,
  type CommunityPhotoUrls,
} from './photos';
import { COMMUNITY_LINK_CLASS, CommunityStatusChip } from './shared';

import {
  Byline,
  ModerationNote,
  MutedNote,
  RepliesSection,
  ReportForm,
  type CommunityResidentActions,
  type PhotoRequest,
} from './resident-common';
function PostEditForm({
  post,
  version,
  photoPaths,
  photoUrls,
  actions,
  request,
}: {
  post: CommunityPostDetail['post'];
  version: number;
  photoPaths: readonly string[];
  photoUrls: CommunityPhotoUrls;
  actions: CommunityResidentActions;
} & PhotoRequest) {
  const { translate: t } = useUiTranslator();
  const id = useId();
  const [body, setBody] = useState(post.body);
  const photos = useCommunityPhotos({
    prepareUpload: actions.prepareUpload,
    request,
    initialPaths: photoPaths,
  });
  return (
    <details className="min-w-0 rounded-md border border-rule p-space-3">
      <summary className="min-h-12 cursor-pointer content-center text-body-strong focus-visible:outline-2 focus-visible:outline-focus">
        {t('Edit post')}
      </summary>
      <div className="mt-space-3">
        <ModuleActionForm
          action={actions.updatePost}
          submitLabel={t('Save changes')}
          submitDisabled={photos.uploading}
          input={() =>
            communityPostUpdateInputSchema.parse({
              postId: post.id,
              expectedVersion: version,
              body,
              photoPaths: photos.paths(),
            })
          }
        >
          <TextAreaInput
            id={`${id}-body`}
            label={t('Your post')}
            required
            rows={4}
            maxLength={COMMUNITY_POST_BODY_MAX}
            value={body}
            onChange={(event) => setBody(event.currentTarget.value)}
          />
          <CommunityPhotoField
            id={`${id}-photos`}
            state={photos}
            photoUrls={photoUrls}
          />
        </ModuleActionForm>
      </div>
    </details>
  );
}

export function CommunityPostView({
  detail,
  photoUrls,
  actions,
  request,
}: {
  detail: CommunityPostDetail;
  photoUrls: CommunityPhotoUrls;
  actions: CommunityResidentActions;
} & PhotoRequest) {
  const { translate: t } = useUiTranslator();
  const { post } = detail;
  const paths = [...detail.photos]
    .sort((a, b) => a.position - b.position)
    .map((photo) => photo.path);
  const canWithdraw =
    post.mine && ['pending', 'approved', 'hidden'].includes(post.status);
  const mute = detail.myMute ?? null;
  const editable = post.mine && post.status === 'pending' && post.version;
  const reportable =
    !post.mine && post.status === 'approved' && !detail.reportedByMe;
  return (
    <section className="grid min-w-0 gap-space-5">
      <Link
        className={COMMUNITY_LINK_CLASS}
        href={post.groupId ? `/community/groups/${post.groupId}` : '/community'}
      >
        {post.groupName
          ? t('Back to {name}', { name: post.groupName })
          : t('Back to Community')}
      </Link>
      <article className="grid min-w-0 gap-space-3">
        <div className="flex flex-wrap items-center gap-space-2">
          <h1 className="text-title font-semibold break-words">
            {post.groupName
              ? t('Post in {name}', { name: post.groupName })
              : t('Post')}
          </h1>
          {post.status !== 'approved' ? (
            <CommunityStatusChip status={post.status} />
          ) : null}
        </div>
        <Byline
          name={post.authorName}
          unitLabel={post.authorUnitLabel}
          at={post.createdAt}
        />
        {post.mine ? (
          <ModerationNote status={post.status} reason={post.moderationReason} />
        ) : null}
        <p className="text-body break-words whitespace-pre-wrap">{post.body}</p>
        <CommunityPhotoGallery
          paths={paths}
          photoUrls={photoUrls}
          label={t('Post photos')}
        />
      </article>
      {editable && post.version && (!mute || mute.canEditPending) ? (
        <PostEditForm
          post={post}
          version={post.version}
          photoPaths={paths}
          photoUrls={photoUrls}
          actions={actions}
          request={request}
        />
      ) : null}
      {editable && mute && !mute.canEditPending ? (
        <MutedNote mute={mute} action="edit this post" />
      ) : null}
      {canWithdraw ? (
        <ModuleActionForm
          action={actions.withdrawPost}
          submitLabel={t('Delete my post')}
          confirmMessage={t(
            'Delete your post? Its replies and photos are deleted too.',
          )}
          input={() => communityPostIdInputSchema.parse({ postId: post.id })}
        >
          {null}
        </ModuleActionForm>
      ) : null}
      {reportable && (!mute || mute.canReport) ? (
        <ReportForm
          targetType="post"
          targetId={post.id}
          action={actions.report}
          noun="post"
        />
      ) : null}
      {reportable && mute && !mute.canReport ? (
        <MutedNote mute={mute} action="report this post" />
      ) : null}
      {detail.reportedByMe ? (
        <p className="text-caption text-ink-muted">
          {t('Your flat has reported this post.')}
        </p>
      ) : null}
      {post.status === 'approved' || detail.replies.length > 0 ? (
        <RepliesSection
          targetType="post"
          targetId={post.id}
          replies={detail.replies}
          canReply={detail.canReply}
          closedText="Replies are not open for this post."
          actions={actions}
          myMute={mute}
        />
      ) : null}
    </section>
  );
}

// Marketplace
