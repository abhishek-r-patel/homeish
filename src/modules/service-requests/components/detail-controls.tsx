// Render request actions permitted to the current requester or assignee.
'use client';

import {
  addServiceRequestCommentAction,
  assignServiceRequestAction,
  confirmServiceRequestCloseAction,
  rateServiceRequestAction,
  rejectServiceRequestAction,
  reopenServiceRequestAction,
  updateServiceRequestStatusAction,
} from '@/app/(resident)/requests/actions';
import { Banner } from '@/components/ui/feedback';
import { useUiTranslator } from '@/components/ui/language';
import { Card } from '@/components/ui/record-display';
import type { ServiceRequestStatus } from '@/modules/service-requests/schemas/validation';
import { useState } from 'react';
import { ServiceRequestActionForm } from './action-form';

type Assignee = {
  membership_id: string;
  name: string | null;
  roles: string[];
};

type ListedVendor = {
  id: string;
  name: string;
  phone: string | null;
  blacklisted: boolean;
  blacklist_reason: string | null;
};

const FEEDBACK_SCORES = [
  { name: 'quality', label: 'Resolution quality' },
  { name: 'speed', label: 'Response speed' },
  { name: 'behaviour', label: 'Staff behaviour' },
] as const;

const fieldClass =
  'min-h-12 w-full min-w-0 rounded-md border border-rule-strong bg-surface px-space-3 text-body focus-visible:outline-2 focus-visible:outline-focus';

export function ServiceRequestDetailControls({
  assignees,
  canManage,
  canUpdate,
  isRequester,
  requestId,
  status,
  rated,
  vendors = null,
}: {
  assignees: Assignee[];
  canManage: boolean;
  canUpdate: boolean;
  isRequester: boolean;
  requestId: string;
  status: ServiceRequestStatus;
  rated: boolean;
  vendors?: ListedVendor[] | null;
}) {
  const { translate: t } = useUiTranslator();
  const [commentId, setCommentId] = useState('');
  const [selectedVendorId, setSelectedVendorId] = useState('');
  const selectedVendor = vendors?.find(
    (vendor) => vendor.id === selectedVendorId,
  );
  function ensureCommentId() {
    if (commentId) return commentId;
    const id = crypto.randomUUID();
    setCommentId(id);
    return id;
  }
  const canComment = canManage || canUpdate || isRequester;

  return (
    <div className="grid gap-space-4">
      {canManage &&
      ['open', 'assigned', 'in_progress', 'reopened'].includes(status) ? (
        <Card className="min-w-0" title={t('Assign request')}>
          <ServiceRequestActionForm
            action={assignServiceRequestAction}
            input={(formData) => {
              const membershipId = String(formData.get('membershipId') ?? '');
              const vendorId = String(formData.get('vendorId') ?? '');
              const vendorName = String(
                formData.get('vendorName') ?? '',
              ).trim();
              const vendorPhone = String(
                formData.get('vendorPhone') ?? '',
              ).trim();
              const isVendor = !vendorId && Boolean(vendorName || vendorPhone);
              return {
                requestId,
                membershipId:
                  vendorId || isVendor ? null : membershipId || null,
                vendorId: vendorId || null,
                vendorName: isVendor ? vendorName || null : null,
                vendorPhone: isVendor ? vendorPhone || null : null,
                note: String(formData.get('note') ?? '').trim() || null,
              };
            }}
            submitLabel={t('Save assignment')}
          >
            <label
              className="grid gap-space-1 text-body-strong"
              htmlFor="request-assignee"
            >
              {t('Assign to member')}
              <select
                className={fieldClass}
                defaultValue=""
                id="request-assignee"
                name="membershipId"
              >
                <option value="">{t('Choose a member or use a vendor')}</option>
                {assignees.map((assignee) => (
                  <option
                    key={assignee.membership_id}
                    value={assignee.membership_id}
                  >
                    {assignee.name ?? t('Unnamed member')} (
                    {assignee.roles.map((role) => t(role)).join(', ')})
                  </option>
                ))}
              </select>
            </label>
            <fieldset className="grid gap-space-3 border-0 p-0">
              <legend className="text-body-strong">
                {t('Or assign to a vendor')}
              </legend>
              {vendors ? (
                <label
                  className="grid gap-space-1"
                  htmlFor="request-vendor-listed"
                >
                  {t('Choose a vendor')}
                  <select
                    className={fieldClass}
                    defaultValue=""
                    id="request-vendor-listed"
                    name="vendorId"
                    onChange={(event) =>
                      setSelectedVendorId(event.currentTarget.value)
                    }
                  >
                    <option value="">{t('No listed vendor')}</option>
                    {vendors.map((vendor) => (
                      <option key={vendor.id} value={vendor.id}>
                        {vendor.name}
                        {vendor.phone ? ` · ${vendor.phone}` : ''}
                        {vendor.blacklisted ? ` · ${t('Blacklisted')}` : ''}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
              {selectedVendor?.blacklisted ? (
                <Banner tone="warning" title={t('Blacklisted vendor')}>
                  <p>
                    {t(
                      'This assignment can continue, but review the blacklist reason before saving.',
                    )}
                  </p>
                  <p>{selectedVendor.blacklist_reason}</p>
                </Banner>
              ) : null}
              <label className="grid gap-space-1" htmlFor="request-vendor-name">
                {t('Vendor name')}
                <input
                  className={fieldClass}
                  id="request-vendor-name"
                  maxLength={120}
                  name="vendorName"
                />
              </label>
              <label
                className="grid gap-space-1"
                htmlFor="request-vendor-phone"
              >
                {t('Vendor phone')}
                <input
                  className={fieldClass}
                  id="request-vendor-phone"
                  maxLength={20}
                  name="vendorPhone"
                />
              </label>
            </fieldset>
            <label
              className="grid gap-space-1"
              htmlFor="request-assignment-note"
            >
              {t('Note (optional)')}
              <textarea
                className={fieldClass}
                id="request-assignment-note"
                maxLength={500}
                name="note"
              />
            </label>
          </ServiceRequestActionForm>
        </Card>
      ) : null}
      {canUpdate && ['assigned', 'in_progress', 'reopened'].includes(status) ? (
        <Card className="min-w-0" title={t('Update status')}>
          <div className="flex flex-wrap gap-space-3">
            {status !== 'in_progress' ? (
              <ServiceRequestActionForm
                action={updateServiceRequestStatusAction}
                className="inline-grid"
                input={() => ({ requestId, status: 'in_progress' })}
                submitLabel={t('Mark in progress')}
              >
                {null}
              </ServiceRequestActionForm>
            ) : null}
            <ServiceRequestActionForm
              action={updateServiceRequestStatusAction}
              className="inline-grid"
              input={() => ({ requestId, status: 'resolved' })}
              submitLabel={t('Mark resolved')}
            >
              {null}
            </ServiceRequestActionForm>
          </div>
        </Card>
      ) : null}
      {canManage &&
      ['open', 'assigned', 'in_progress', 'reopened'].includes(status) ? (
        <Card className="min-w-0" title={t('Reject request')}>
          <ServiceRequestActionForm
            action={rejectServiceRequestAction}
            input={(formData) => ({
              requestId,
              reason: String(formData.get('reason') ?? ''),
            })}
            submitLabel={t('Reject request')}
          >
            <label className="grid gap-space-1" htmlFor="request-reject-reason">
              {t('Reason')}
              <textarea
                className={fieldClass}
                id="request-reject-reason"
                maxLength={500}
                minLength={2}
                name="reason"
                required
              />
            </label>
          </ServiceRequestActionForm>
        </Card>
      ) : null}
      {isRequester && status === 'resolved' ? (
        <Card className="min-w-0" title={t('Confirm resolution')}>
          <div className="flex flex-wrap gap-space-3">
            <ServiceRequestActionForm
              action={confirmServiceRequestCloseAction}
              className="inline-grid"
              input={() => ({ requestId })}
              submitLabel={t('Close request')}
            >
              {null}
            </ServiceRequestActionForm>
            <ServiceRequestActionForm
              action={reopenServiceRequestAction}
              input={(formData) => ({
                requestId,
                reason: String(formData.get('reason') ?? ''),
              })}
              submitLabel={t('Reopen request')}
            >
              <label
                className="grid gap-space-1"
                htmlFor="request-reopen-resolved"
              >
                {t('Not resolved? Tell us why')}
                <textarea
                  className={fieldClass}
                  id="request-reopen-resolved"
                  maxLength={500}
                  minLength={2}
                  name="reason"
                  required
                />
              </label>
            </ServiceRequestActionForm>
          </div>
        </Card>
      ) : null}
      {isRequester && status === 'closed' ? (
        <>
          {!rated ? (
            <Card className="min-w-0" title={t('Rate the resolution')}>
              <ServiceRequestActionForm
                action={rateServiceRequestAction}
                input={(formData) => {
                  const score = (name: string) => {
                    const value = String(formData.get(name) ?? '');
                    return value ? Number(value) : null;
                  };
                  return {
                    requestId,
                    rating: Number(formData.get('rating')),
                    comment:
                      String(formData.get('comment') ?? '').trim() || null,
                    quality: score('quality'),
                    speed: score('speed'),
                    behaviour: score('behaviour'),
                  };
                }}
                submitLabel={t('Submit rating')}
              >
                <fieldset className="grid min-w-0 gap-space-3 border-0 p-0">
                  <legend className="text-body-strong">
                    {t('Details (optional; rate all three or none)')}
                  </legend>
                  {FEEDBACK_SCORES.map((score) => (
                    <label
                      className="grid gap-space-1"
                      htmlFor={`request-rating-${score.name}`}
                      key={score.name}
                    >
                      {t(score.label)}
                      <select
                        className={fieldClass}
                        defaultValue=""
                        id={`request-rating-${score.name}`}
                        name={score.name}
                      >
                        <option value="">{t('Not rated')}</option>
                        {[5, 4, 3, 2, 1].map((value) => (
                          <option key={value} value={value}>
                            {t(value === 1 ? '{count} star' : '{count} stars', {
                              count: value,
                            })}
                          </option>
                        ))}
                      </select>
                    </label>
                  ))}
                </fieldset>
                <label className="grid gap-space-1" htmlFor="request-rating">
                  {t('Overall rating')}
                  <select
                    className={fieldClass}
                    defaultValue="5"
                    id="request-rating"
                    name="rating"
                  >
                    {[5, 4, 3, 2, 1].map((value) => (
                      <option key={value} value={value}>
                        {t(value === 1 ? '{count} star' : '{count} stars', {
                          count: value,
                        })}
                      </option>
                    ))}
                  </select>
                </label>
                <label
                  className="grid gap-space-1"
                  htmlFor="request-rating-comment"
                >
                  {t('Comment (optional)')}
                  <textarea
                    className={fieldClass}
                    id="request-rating-comment"
                    maxLength={500}
                    name="comment"
                  />
                </label>
              </ServiceRequestActionForm>
            </Card>
          ) : null}
          <Card className="min-w-0" title={t('Reopen request')}>
            <ServiceRequestActionForm
              action={reopenServiceRequestAction}
              input={(formData) => ({
                requestId,
                reason: String(formData.get('reason') ?? ''),
              })}
              submitLabel={t('Reopen request')}
            >
              <label
                className="grid gap-space-1"
                htmlFor="request-reopen-closed"
              >
                {t('Tell us why this needs more work')}
                <textarea
                  className={fieldClass}
                  id="request-reopen-closed"
                  maxLength={500}
                  minLength={2}
                  name="reason"
                  required
                />
              </label>
            </ServiceRequestActionForm>
          </Card>
        </>
      ) : null}
      {canComment ? (
        <Card className="min-w-0" title={t('Add a comment')}>
          <ServiceRequestActionForm
            action={addServiceRequestCommentAction}
            input={(formData) => ({
              requestId,
              body: String(formData.get('body') ?? ''),
              clientRequestId: ensureCommentId(),
            })}
            onSuccess={() => setCommentId(crypto.randomUUID())}
            submitLabel={t('Add comment')}
          >
            <input name="clientRequestId" type="hidden" value={commentId} />
            <label className="grid gap-space-1" htmlFor="request-comment">
              {t('Comment')}
              <textarea
                className={fieldClass}
                id="request-comment"
                maxLength={2000}
                minLength={1}
                name="body"
                required
              />
            </label>
          </ServiceRequestActionForm>
        </Card>
      ) : null}
    </div>
  );
}
