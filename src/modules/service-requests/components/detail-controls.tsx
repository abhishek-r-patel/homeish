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
import { MEMBER_LABELS } from '@/modules/members/components/presentation';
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
  { name: 'quality', label: 'Resolution Quality' },
  { name: 'speed', label: 'Response Speed' },
  { name: 'behaviour', label: 'Staff Behaviour' },
] as const;

const fieldClass =
  'min-h-12 w-full min-w-0 rounded-md border border-rule-strong bg-surface px-space-3 text-body focus-visible:outline-2 focus-visible:outline-focus';

export function ServiceRequestDetailControls({
  assignees,
  canClose,
  canManage,
  canReopen,
  canUpdate,
  isRequester,
  requestId,
  status,
  rated,
  vendors = null,
  repairActive = false,
}: {
  assignees: Assignee[];
  canClose: boolean;
  canManage: boolean;
  canReopen: boolean;
  canUpdate: boolean;
  isRequester: boolean;
  requestId: string;
  status: ServiceRequestStatus;
  rated: boolean;
  vendors?: ListedVendor[] | null;
  repairActive?: boolean;
}) {
  const { locale, translate: t } = useUiTranslator();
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
        <Card className="min-w-0" title={t('Assign Request')}>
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
            submitLabel={t('Save Assignment')}
          >
            <label
              className="grid gap-space-1 text-body-strong"
              htmlFor="request-assignee"
            >
              {t('Assign to Member')}
              <select
                className={fieldClass}
                defaultValue=""
                id="request-assignee"
                name="membershipId"
              >
                <option value="">{t('Choose a Member or Use a Vendor')}</option>
                {assignees.map((assignee) => (
                  <option
                    key={assignee.membership_id}
                    value={assignee.membership_id}
                  >
                    {`${assignee.name ?? t('Unnamed Member')} (${assignee.roles
                      .map((role) =>
                        t(
                          locale === 'hi'
                            ? role
                            : (MEMBER_LABELS[role] ?? role),
                        ),
                      )
                      .join(', ')})`}
                  </option>
                ))}
              </select>
            </label>
            <fieldset className="grid gap-space-3 border-0 p-0">
              <legend className="text-body-strong">
                {t('Or Assign to a Vendor')}
              </legend>
              {vendors ? (
                <label
                  className="grid gap-space-1"
                  htmlFor="request-vendor-listed"
                >
                  {t('Choose a Vendor')}
                  <select
                    className={fieldClass}
                    defaultValue=""
                    id="request-vendor-listed"
                    name="vendorId"
                    onChange={(event) =>
                      setSelectedVendorId(event.currentTarget.value)
                    }
                  >
                    <option value="">{t('No Listed Vendor')}</option>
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
                <Banner tone="warning" title={t('Blacklisted Vendor')}>
                  <p>
                    {t(
                      'This assignment can continue, but review the blacklist reason before saving.',
                    )}
                  </p>
                  <p>{selectedVendor.blacklist_reason}</p>
                </Banner>
              ) : null}
              <label className="grid gap-space-1" htmlFor="request-vendor-name">
                {t('Vendor Name')}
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
                {t('Vendor Phone')}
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
              {t('Note (Optional)')}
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
      {canUpdate &&
      !repairActive &&
      ['assigned', 'in_progress', 'reopened'].includes(status) ? (
        <Card className="min-w-0" title={t('Update Status')}>
          <div className="flex flex-wrap gap-space-3">
            {status !== 'in_progress' ? (
              <ServiceRequestActionForm
                action={updateServiceRequestStatusAction}
                className="inline-grid"
                input={() => ({ requestId, status: 'in_progress' })}
                submitLabel={t('Mark in Progress')}
              >
                {null}
              </ServiceRequestActionForm>
            ) : null}
            <ServiceRequestActionForm
              action={updateServiceRequestStatusAction}
              className="inline-grid"
              input={() => ({ requestId, status: 'resolved' })}
              submitLabel={t('Mark Resolved')}
            >
              {null}
            </ServiceRequestActionForm>
          </div>
        </Card>
      ) : null}
      {canManage &&
      !repairActive &&
      ['open', 'assigned', 'in_progress', 'reopened'].includes(status) ? (
        <Card className="min-w-0" title={t('Reject Request')}>
          <ServiceRequestActionForm
            action={rejectServiceRequestAction}
            input={(formData) => ({
              requestId,
              reason: String(formData.get('reason') ?? ''),
            })}
            submitLabel={t('Reject Request')}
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
        <Card className="min-w-0" title={t('Confirm Resolution')}>
          {canClose || canReopen ? (
            <div className="flex flex-wrap gap-space-3">
              {canClose ? (
                <ServiceRequestActionForm
                  action={confirmServiceRequestCloseAction}
                  className="inline-grid"
                  input={() => ({ requestId })}
                  submitLabel={t('Close Request')}
                >
                  {null}
                </ServiceRequestActionForm>
              ) : null}
              {canReopen ? (
                <ServiceRequestActionForm
                  action={reopenServiceRequestAction}
                  input={(formData) => ({
                    requestId,
                    reason: String(formData.get('reason') ?? ''),
                  })}
                  submitLabel={t('Reopen Request')}
                >
                  <label
                    className="grid gap-space-1"
                    htmlFor="request-reopen-resolved"
                  >
                    {t('Not Resolved? Tell Us Why')}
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
              ) : null}
            </div>
          ) : (
            <p className="text-body text-ink-muted">
              {t(
                'The confirmation window has ended. This request will close automatically.',
              )}
            </p>
          )}
        </Card>
      ) : null}
      {isRequester && status === 'closed' ? (
        <>
          {!rated ? (
            <Card className="min-w-0" title={t('Rate the Resolution')}>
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
                submitLabel={t('Submit Rating')}
              >
                <fieldset className="grid min-w-0 gap-space-3 border-0 p-0">
                  <legend className="text-body-strong">
                    {t('Details (Optional; Rate All Three or None)')}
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
                        <option value="">{t('Not Rated')}</option>
                        {[5, 4, 3, 2, 1].map((value) => (
                          <option key={value} value={value}>
                            {t(value === 1 ? '{count} Star' : '{count} Stars', {
                              count: value,
                            })}
                          </option>
                        ))}
                      </select>
                    </label>
                  ))}
                </fieldset>
                <label className="grid gap-space-1" htmlFor="request-rating">
                  {t('Overall Rating')}
                  <select
                    className={fieldClass}
                    defaultValue="5"
                    id="request-rating"
                    name="rating"
                  >
                    {[5, 4, 3, 2, 1].map((value) => (
                      <option key={value} value={value}>
                        {t(value === 1 ? '{count} Star' : '{count} Stars', {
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
                  {t('Comment (Optional)')}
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
          {canReopen ? (
            <Card className="min-w-0" title={t('Reopen Request')}>
              <ServiceRequestActionForm
                action={reopenServiceRequestAction}
                input={(formData) => ({
                  requestId,
                  reason: String(formData.get('reason') ?? ''),
                })}
                submitLabel={t('Reopen Request')}
              >
                <label
                  className="grid gap-space-1"
                  htmlFor="request-reopen-closed"
                >
                  {t('Tell Us Why This Needs More Work')}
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
          ) : null}
        </>
      ) : null}
      {canComment ? (
        <Card className="min-w-0" title={t('Add a Comment')}>
          <ServiceRequestActionForm
            action={addServiceRequestCommentAction}
            input={(formData) => ({
              requestId,
              body: String(formData.get('body') ?? ''),
              clientRequestId: ensureCommentId(),
            })}
            onSuccess={() => setCommentId(crypto.randomUUID())}
            submitLabel={t('Add Comment')}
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
