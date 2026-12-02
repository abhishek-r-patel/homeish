// Render the resident listing form and listing detail flow.
'use client';
import { RadioGroup } from '@/components/ui/choice-controls';
import { Banner } from '@/components/ui/feedback';
import { useUiTranslator } from '@/components/ui/language';
import { ModuleActionForm } from '@/components/ui/module-action-form';
import { AmountInput, TextAreaInput } from '@/components/ui/specialized-inputs';
import { TextInput } from '@/components/ui/text-input';
import { ValidationError } from '@/core/errors';
import {
  communityListingCreateInputSchema,
  communityListingIdInputSchema,
  communityListingUpdateInputSchema,
} from '@/modules/community/schemas/input-validation';
import {
  type CommunityListingDetail,
  type CommunityMyMute,
} from '@/modules/community/schemas/read-validation';
import {
  COMMUNITY_LISTING_DESCRIPTION_MAX,
  COMMUNITY_LISTING_TITLE_MAX,
  COMMUNITY_LISTING_TYPES,
  type CommunityListingType,
} from '@/modules/community/schemas/validation-common';
import {
  COMMUNITY_LISTING_TYPE_LABELS,
  canRenewListing,
  listingStateFromFlags,
  paiseFromRupeeText,
  rupeeTextFromPaise,
} from '@/modules/community/server/presentation';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useId, useState } from 'react';
import { z } from 'zod';
import {
  CommunityPhotoField,
  CommunityPhotoGallery,
  useCommunityPhotos,
  type CommunityPhotoUrls,
} from './photos';
import {
  COMMUNITY_LINK_CLASS,
  CommunityPageHeader,
  CommunityStatusChip,
  formatCommunityDateTime,
  formatCommunityPrice,
} from './shared';

import {
  Byline,
  ModerationNote,
  MutedNote,
  RepliesSection,
  ReportForm,
  text,
  type CommunityResidentActions,
  type PhotoRequest,
} from './resident-common';
const listingCreatedSchema = z.object({ listingId: z.uuid() });

export function CommunityListingForm({
  listing,
  photoPaths = [],
  photoUrls = {},
  actions,
  request,
  navigate = true,
}: {
  listing?: CommunityListingDetail['listing'] & { version: number };
  photoPaths?: readonly string[];
  photoUrls?: CommunityPhotoUrls;
  actions: CommunityResidentActions;
  navigate?: boolean;
} & PhotoRequest) {
  const { translate: t } = useUiTranslator();
  const id = useId();
  const router = useRouter();
  const [type, setType] = useState<CommunityListingType>(
    listing?.listingType ?? 'sale',
  );
  const photos = useCommunityPhotos({
    prepareUpload: actions.prepareUpload,
    request,
    initialPaths: photoPaths,
  });

  function listingInput(form: FormData) {
    const priceText = text(form, 'price').trim();
    let pricePaise: number | null = null;
    if (type === 'sale' && priceText) {
      pricePaise = paiseFromRupeeText(priceText);
      if (pricePaise === null) {
        throw new ValidationError({
          pricePaise: 'Enter the price in rupees, for example 1500 or 1500.50.',
        });
      }
    }
    return {
      listingType: type,
      title: text(form, 'title'),
      description: text(form, 'description'),
      pricePaise,
      contactPhone: text(form, 'contactPhone'),
    };
  }

  return (
    <ModuleActionForm
      action={listing ? actions.updateListing : actions.createListing}
      idempotent={!listing}
      submitLabel={t(listing ? 'Save changes' : 'Send for review')}
      submitDisabled={photos.uploading}
      onSaved={(data) => {
        const created = listingCreatedSchema.safeParse(data);
        if (!listing && navigate && created.success) {
          router.push(`/community/marketplace/${created.data.listingId}`);
        }
      }}
      input={(form, clientRequestId) =>
        listing
          ? communityListingUpdateInputSchema.parse({
              listingId: listing.id,
              expectedVersion: listing.version,
              listing: listingInput(form),
              photoPaths: photos.paths(),
            })
          : communityListingCreateInputSchema.parse({
              clientRequestId,
              listing: listingInput(form),
              photoPaths: photos.paths(),
            })
      }
    >
      <RadioGroup
        id={`${id}-type`}
        name={`${id}-type`}
        label={t('What kind of listing is it?')}
        value={type}
        onChange={(value) =>
          setType(
            (COMMUNITY_LISTING_TYPES as readonly string[]).includes(value)
              ? (value as CommunityListingType)
              : 'sale',
          )
        }
        options={COMMUNITY_LISTING_TYPES.map((value) => ({
          value,
          label: t(COMMUNITY_LISTING_TYPE_LABELS[value]),
        }))}
      />
      <TextInput
        id={`${id}-title`}
        name="title"
        label={t('Title')}
        required
        maxLength={COMMUNITY_LISTING_TITLE_MAX}
        defaultValue={listing?.title ?? ''}
        autoComplete="off"
      />
      <TextAreaInput
        id={`${id}-description`}
        name="description"
        label={t('Description (optional)')}
        rows={4}
        maxLength={COMMUNITY_LISTING_DESCRIPTION_MAX}
        defaultValue={listing?.description ?? ''}
      />
      {type === 'sale' ? (
        <AmountInput
          id={`${id}-price`}
          name="price"
          label={t('Price (optional)')}
          defaultValue={rupeeTextFromPaise(listing?.pricePaise ?? null)}
          helpText={t(
            'In rupees. Enter 0 to show it as free. Payment is between you and the buyer.',
          )}
        />
      ) : null}
      <TextInput
        id={`${id}-phone`}
        name="contactPhone"
        label={t('Phone number to share (optional)')}
        type="tel"
        inputMode="tel"
        autoComplete="tel"
        maxLength={16}
        defaultValue={listing?.contactPhone ?? ''}
        helpText={t(
          'Shown to residents of your society with the listing. Leave it empty to be contacted through replies only.',
        )}
      />
      <CommunityPhotoField
        id={`${id}-photos`}
        state={photos}
        photoUrls={photoUrls}
      />
      <p className="text-caption text-ink-muted">
        {t(
          'An administrator checks each listing before neighbours see it. Your name and flat are shown with it.',
        )}
      </p>
    </ModuleActionForm>
  );
}

export function CommunityNewListingView({
  actions,
  request,
  navigate,
}: {
  actions: CommunityResidentActions;
  navigate?: boolean;
} & PhotoRequest) {
  const { translate: t } = useUiTranslator();
  return (
    <section className="grid min-w-0 gap-space-5">
      <Link className={COMMUNITY_LINK_CLASS} href="/community/marketplace">
        {t('Back to Marketplace')}
      </Link>
      <CommunityPageHeader title={t('New listing')} />
      <CommunityListingForm
        actions={actions}
        request={request}
        navigate={navigate}
      />
    </section>
  );
}

// Listing detail

function ListingAuthorActions({
  listing,
  actions,
  mute,
}: {
  listing: CommunityListingDetail['listing'];
  actions: CommunityResidentActions;
  mute: CommunityMyMute | null;
}) {
  const { translate: t } = useUiTranslator();
  const state = listingStateFromFlags(listing);
  const input = () =>
    communityListingIdInputSchema.parse({ listingId: listing.id });
  const renewBlocked =
    canRenewListing(state) && mute !== null && !mute.canRenew;
  return (
    <div className="grid min-w-0 gap-space-3">
      <div className="grid min-w-0 gap-space-3 medium:grid-cols-3">
        {state === 'live' ? (
          <ModuleActionForm
            action={actions.closeListing}
            submitLabel={t('Mark as closed')}
            confirmMessage={t(
              'Close this listing? It leaves the marketplace and no new replies can be sent.',
            )}
            input={input}
          >
            {null}
          </ModuleActionForm>
        ) : null}
        {canRenewListing(state) && !renewBlocked ? (
          <ModuleActionForm
            action={actions.renewListing}
            submitLabel={t('Renew for 30 days')}
            input={input}
          >
            {null}
          </ModuleActionForm>
        ) : null}
        {['pending', 'approved', 'hidden'].includes(listing.status) ? (
          <ModuleActionForm
            action={actions.withdrawListing}
            submitLabel={t('Delete listing')}
            confirmMessage={t(
              'Delete this listing? Its replies and photos are deleted too.',
            )}
            input={input}
          >
            {null}
          </ModuleActionForm>
        ) : null}
      </div>
      {renewBlocked && mute ? (
        <MutedNote mute={mute} action="renew this listing" />
      ) : null}
    </div>
  );
}

export function CommunityListingView({
  detail,
  photoUrls,
  actions,
  request,
}: {
  detail: CommunityListingDetail;
  photoUrls: CommunityPhotoUrls;
  actions: CommunityResidentActions;
} & PhotoRequest) {
  const { locale, translate: t } = useUiTranslator();
  const { listing } = detail;
  const state = listingStateFromFlags(listing);
  const price = formatCommunityPrice(listing.pricePaise, locale);
  const mute = detail.myMute ?? null;
  const editable =
    listing.mine && listing.status === 'pending' && listing.version;
  const reportable =
    !listing.mine && listing.status === 'approved' && !detail.reportedByMe;
  const paths = [...detail.photos]
    .sort((a, b) => a.position - b.position)
    .map((photo) => photo.path);
  return (
    <section className="grid min-w-0 gap-space-5">
      <Link className={COMMUNITY_LINK_CLASS} href="/community/marketplace">
        {t('Back to Marketplace')}
      </Link>
      <article className="grid min-w-0 gap-space-3">
        <div className="flex flex-wrap items-center gap-space-2">
          <h1 className="text-title font-semibold break-words">
            {listing.title}
          </h1>
          {state !== 'live' ? <CommunityStatusChip status={state} /> : null}
        </div>
        <p className="text-body-strong">
          {t(COMMUNITY_LISTING_TYPE_LABELS[listing.listingType])}
          {price ? ` · ${price}` : ''}
        </p>
        <Byline
          name={listing.authorName}
          unitLabel={listing.authorUnitLabel}
          at={listing.approvedAt ?? listing.createdAt}
        />
        {listing.mine ? (
          <ModerationNote
            status={listing.status}
            reason={listing.moderationReason}
          />
        ) : null}
        {state === 'expired' ? (
          <Banner title={t('This listing has expired')} tone="info">
            {t('It is no longer shown in the marketplace.')}
            {listing.mine
              ? ` ${t('Renew it to show it for another 30 days.')}`
              : ''}
          </Banner>
        ) : null}
        {state === 'closed' ? (
          <Banner title={t('This listing is closed')} tone="info">
            {t('The poster has marked it as done.')}
          </Banner>
        ) : null}
        {state === 'live' && listing.expiresAt ? (
          <p className="text-caption text-ink-muted">
            {t('Shown until {date} IST.', {
              date: formatCommunityDateTime(listing.expiresAt, locale),
            })}
          </p>
        ) : null}
        {listing.description ? (
          <p className="text-body break-words whitespace-pre-wrap">
            {listing.description}
          </p>
        ) : null}
        {listing.contactPhone ? (
          <p className="text-body">
            {t('Phone:')}{' '}
            <a
              className={COMMUNITY_LINK_CLASS}
              href={`tel:${listing.contactPhone.replaceAll(' ', '')}`}
            >
              {listing.contactPhone}
            </a>
          </p>
        ) : null}
        <CommunityPhotoGallery
          paths={paths}
          photoUrls={photoUrls}
          label={t('Listing photos')}
        />
      </article>
      {editable && listing.version && (!mute || mute.canEditPending) ? (
        <details className="min-w-0 rounded-md border border-rule p-space-3">
          <summary className="min-h-12 cursor-pointer content-center text-body-strong focus-visible:outline-2 focus-visible:outline-focus">
            {t('Edit listing')}
          </summary>
          <div className="mt-space-3">
            <CommunityListingForm
              listing={{ ...listing, version: listing.version }}
              photoPaths={paths}
              photoUrls={photoUrls}
              actions={actions}
              request={request}
            />
          </div>
        </details>
      ) : null}
      {editable && mute && !mute.canEditPending ? (
        <MutedNote mute={mute} action="edit this listing" />
      ) : null}
      {listing.mine ? (
        <ListingAuthorActions listing={listing} actions={actions} mute={mute} />
      ) : null}
      {reportable && (!mute || mute.canReport) ? (
        <ReportForm
          targetType="listing"
          targetId={listing.id}
          action={actions.report}
          noun="listing"
        />
      ) : null}
      {reportable && mute && !mute.canReport ? (
        <MutedNote mute={mute} action="report this listing" />
      ) : null}
      {detail.reportedByMe ? (
        <p className="text-caption text-ink-muted">
          {t('Your flat has reported this listing.')}
        </p>
      ) : null}
      {listing.status === 'approved' || detail.replies.length > 0 ? (
        <RepliesSection
          targetType="listing"
          targetId={listing.id}
          replies={detail.replies}
          canReply={detail.canReply}
          closedText={
            state === 'closed' || state === 'expired'
              ? 'Replies are closed because this listing is no longer active.'
              : 'Replies are not open for this listing.'
          }
          actions={actions}
          myMute={mute}
        />
      ) : null}
    </section>
  );
}

// My items
