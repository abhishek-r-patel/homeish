// Render one resident group feed and post composer.
'use client';
import { EmptyState } from '@/components/ui/feedback';
import { useUiTranslator } from '@/components/ui/language';
import { ModuleActionForm } from '@/components/ui/module-action-form';
import { Card } from '@/components/ui/record-display';
import { TextAreaInput } from '@/components/ui/specialized-inputs';
import { formatLocalizedNumber } from '@/core/i18n/format';
import { communityPostCreateInputSchema } from '@/modules/community/schemas/input-validation';
import {
  type CommunityGroupFeed,
  type CommunityHomeGroup,
  type CommunityMute,
} from '@/modules/community/schemas/read-validation';
import {
  COMMUNITY_PAGE_SIZE,
  COMMUNITY_POST_BODY_MAX,
} from '@/modules/community/schemas/validation-common';
import { excerpt } from '@/modules/community/server/presentation';
import Link from 'next/link';
import { useId, useState } from 'react';
import {
  CommunityPhotoField,
  CommunityThumbnail,
  useCommunityPhotos,
  type CommunityPhotoUrls,
} from './photos';
import {
  COMMUNITY_LINK_CLASS,
  CommunityPageHeader,
  CommunityPager,
  CommunityStatusChip,
} from './shared';

import {
  Byline,
  GroupMembershipForm,
  MuteBanner,
  type CommunityResidentActions,
  type PhotoRequest,
} from './resident-common';
export type CommunityGroupPage = {
  group: CommunityHomeGroup;
  myMute: CommunityMute | null;
  feed: CommunityGroupFeed | null;
  photoUrls: CommunityPhotoUrls;
};

function PostForm({
  groupId,
  actions,
  request,
}: {
  groupId: string;
  actions: CommunityResidentActions;
} & PhotoRequest) {
  const { translate: t } = useUiTranslator();
  const id = useId();
  const [body, setBody] = useState('');
  const photos = useCommunityPhotos({
    prepareUpload: actions.prepareUpload,
    request,
  });
  return (
    <ModuleActionForm
      action={actions.createPost}
      idempotent
      submitLabel={t('Send for review')}
      submitDisabled={photos.uploading}
      onSaved={() => {
        setBody('');
        photos.reset();
      }}
      input={(_form, clientRequestId) =>
        communityPostCreateInputSchema.parse({
          clientRequestId,
          groupId,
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
        helpText={t('Your name and flat are shown with the post.')}
        onChange={(event) => setBody(event.currentTarget.value)}
      />
      <CommunityPhotoField id={`${id}-photos`} state={photos} />
    </ModuleActionForm>
  );
}

export function CommunityGroupView({
  page,
  pageNumber,
  actions,
  request,
}: {
  page: CommunityGroupPage;
  pageNumber: number;
  actions: CommunityResidentActions;
} & PhotoRequest) {
  const { locale, translate: t } = useUiTranslator();
  const { group, feed } = page;
  return (
    <section className="grid min-w-0 gap-space-5">
      <Link className={COMMUNITY_LINK_CLASS} href="/community">
        {t('Back to Community')}
      </Link>
      <CommunityPageHeader
        title={group.name}
        description={group.description ?? undefined}
      />
      {!feed ? (
        <EmptyState
          title={t('Join this group to see its posts')}
          description={t(
            'Only members can read and post in a group. You can leave at any time.',
          )}
          action={<GroupMembershipForm group={group} actions={actions} />}
        />
      ) : (
        <>
          <MuteBanner mute={page.myMute} />
          <Card
            title={t('Write a post')}
            description={t(
              'An administrator checks each post before the group sees it.',
            )}
          >
            <PostForm groupId={group.id} actions={actions} request={request} />
          </Card>
          <section aria-labelledby="group-posts" className="grid gap-space-3">
            <h2 id="group-posts" className="text-heading">
              {t('Posts')}
            </h2>
            {feed.items.length === 0 ? (
              <EmptyState
                title={t('No posts yet')}
                description={t(
                  'Be the first to share something with the group.',
                )}
              />
            ) : (
              <ul className="grid gap-space-3">
                {feed.items.map((item) => (
                  <li key={item.id}>
                    <article className="grid min-w-0 gap-space-2 rounded-md border border-rule p-space-4">
                      <div className="flex flex-wrap items-center gap-space-2">
                        <Byline
                          name={item.authorName}
                          unitLabel={item.authorUnitLabel}
                          at={item.createdAt}
                        />
                        {item.status !== 'approved' ? (
                          <CommunityStatusChip status={item.status} />
                        ) : null}
                      </div>
                      <p className="text-body break-words whitespace-pre-wrap">
                        {excerpt(item.body, 400)}
                      </p>
                      {item.photoPaths.length > 0 ? (
                        <div className="flex flex-wrap gap-space-2">
                          {item.photoPaths.map((path) => (
                            <CommunityThumbnail
                              key={path}
                              path={path}
                              photoUrls={page.photoUrls}
                            />
                          ))}
                        </div>
                      ) : null}
                      <Link
                        className={COMMUNITY_LINK_CLASS}
                        href={`/community/posts/${item.id}`}
                      >
                        {t('Open post')}
                        {item.replyCount > 0
                          ? ` (${t(item.replyCount === 1 ? '{count} reply' : '{count} replies', { count: formatLocalizedNumber(item.replyCount, locale ?? 'en') })})`
                          : ''}
                      </Link>
                    </article>
                  </li>
                ))}
              </ul>
            )}
            <CommunityPager
              page={pageNumber}
              total={feed.total}
              pageSize={COMMUNITY_PAGE_SIZE}
              href={(next) => `/community/groups/${group.id}?page=${next}`}
            />
          </section>
          <GroupMembershipForm group={group} actions={actions} />
        </>
      )}
    </section>
  );
}

// Replies and reports
