// Show one purchase request with quotes, approvals and lifecycle actions.
'use client';
import { ActionMenu } from '@/components/ui/action-menu';
import { Banner } from '@/components/ui/feedback';
import { Card } from '@/components/ui/record-display';
import {
  vendorRequestCancelInputSchema,
  vendorRequestRejectInputSchema,
} from '@/modules/vendor/schemas/vendor-inputs';
import type { VendorRequestDetail } from '@/modules/vendor/schemas/vendor-read-models';
import {
  VENDOR_EXPENSE_DRAFT_LABELS,
  VENDOR_REQUEST_STATUS_LABELS,
} from '@/modules/vendor/server/presentation';
import { VendorFileLink } from './file-controls';
import { useVendorPresentation } from './presentation';
import { OverrideForm, QuoteForm, ReasonForm } from './request-forms';
import {
  VENDOR_ACTIONS,
  VENDOR_BASE_HREF,
  VendorQuickAction,
  type VendorActions,
} from './shared';
import { PurchaseRequestForm } from './workspace-forms';

function Lifecycle({ detail }: { detail: VendorRequestDetail }) {
  const { t, time } = useVendorPresentation();
  const request = detail.request;
  const rows: [string, string][] = [
    [
      'Raised',
      `${time(request.created_at)}${request.created_by_name ? t(' by {name}', { name: request.created_by_name }) : ''}`,
    ],
  ];
  if (request.submitted_at) {
    rows.push(['Submitted', time(request.submitted_at)]);
  }
  if (request.decided_at) {
    rows.push([
      request.status === 'rejected' ? 'Rejected' : 'Approved',
      `${time(request.decided_at)}${request.decided_by_name ? t(' by {name}', { name: request.decided_by_name }) : ''}`,
    ]);
  }
  if (request.rejection_reason) {
    rows.push(['Reason for rejection', request.rejection_reason]);
  }
  if (request.cancelled_at) {
    rows.push([
      'Cancelled',
      `${time(request.cancelled_at)}${request.cancelled_by_name ? t(' by {name}', { name: request.cancelled_by_name }) : ''}${request.cancel_reason ? `: ${request.cancel_reason}` : ''}`,
    ]);
  }
  return (
    <dl className="grid gap-space-2 text-body">
      {rows.map(([label, value]) => (
        <div key={label} className="grid gap-space-1">
          <dt className="text-caption text-ink-muted">{t(label)}</dt>
          <dd className="break-words">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function PurchaseRequestView({
  detail,
  actions = VENDOR_ACTIONS,
}: {
  detail: VendorRequestDetail;
  actions?: VendorActions;
}) {
  const {
    t,
    translateFeedback,
    money,
    time,
    quoteRule,
    quoteBasis,
    approvals,
  } = useVendorPresentation();
  const request = detail.request;
  const rule = detail.rule;
  const draft = request.status === 'draft';
  const selected = detail.quotes.find((quote) => quote.selected) ?? null;
  const canSubmit = detail.can_edit && rule.met && selected !== null;
  return (
    <section className="grid min-w-0 gap-space-5">
      <header className="grid gap-space-2">
        <a
          href={VENDOR_BASE_HREF}
          className="inline-flex min-h-12 w-fit items-center text-brand underline"
        >
          {t('Back to Vendors and Purchases')}
        </a>
        <h1 className="text-title font-semibold">{request.title}</h1>
        <p className="text-body text-ink-muted">
          {t(VENDOR_REQUEST_STATUS_LABELS[request.status])} ·{' '}
          {t('Estimated {amount}', {
            amount: money(request.estimated_amount_paise),
          })}
          {request.category ? ` · ${request.category}` : ''}
        </p>
        {request.description ? (
          <p className="whitespace-pre-line text-body">{request.description}</p>
        ) : null}
      </header>

      <Card title={t('Quote Rule')} description={quoteBasis(rule)}>
        <div className="grid gap-space-3">
          <p className="text-body-strong">{quoteRule(rule)}</p>
          {request.quote_override_reason ? (
            <Banner tone="warning" title={t('Quote Rule Overridden')}>
              {request.quote_override_reason}
              {request.quote_override_by_name
                ? ` (${request.quote_override_by_name})`
                : ''}
            </Banner>
          ) : null}
          {detail.can_override ? (
            <OverrideForm detail={detail} actions={actions} />
          ) : null}
        </div>
      </Card>

      <Card
        title={t('Quotes')}
        description={t(
          draft
            ? 'Quotes can change only while the request is a draft. Each vendor quotes once.'
            : 'Quotes are locked after submission. Cancel and raise a new request to change them.',
        )}
      >
        <div className="grid gap-space-4">
          {detail.quotes.length > 0 ? (
            <ul className="grid gap-space-3">
              {detail.quotes.map((quote) => (
                <li
                  key={quote.id}
                  className="grid gap-space-2 rounded-md border border-rule p-space-3"
                >
                  <p className="text-body-strong">
                    {quote.vendor_name} · {money(quote.amount_paise)}
                    {quote.selected ? t(' · Selected') : ''}
                  </p>
                  {quote.blacklisted ? (
                    <Banner tone="warning" title={t('Blacklisted Vendor')}>
                      <p>
                        {t(
                          'This vendor was blacklisted. The quote remains unchanged.',
                        )}
                      </p>
                      <p>{quote.blacklist_reason}</p>
                    </Banner>
                  ) : null}
                  {quote.note ? (
                    <p className="text-body">{quote.note}</p>
                  ) : null}
                  {quote.file_path ? (
                    <VendorFileLink
                      path={quote.file_path}
                      label={t('Quote from {name}', {
                        name: quote.vendor_name,
                      })}
                      fileLink={actions.fileLink}
                    />
                  ) : null}
                  {detail.can_edit ? (
                    quote.selected ? (
                      <VendorQuickAction
                        action={actions.removeQuote}
                        input={{ quoteId: quote.id }}
                        label={t('Remove Quote from {name}', {
                          name: quote.vendor_name,
                        })}
                        confirmMessage={t('Remove this quote?')}
                      />
                    ) : (
                      <div className="flex flex-wrap gap-space-3">
                        <ActionMenu
                          items={[
                            {
                              formId: `select-${quote.id}`,
                              label: t('Select {name}', {
                                name: quote.vendor_name,
                              }),
                            },
                            {
                              destructive: true,
                              formId: `remove-${quote.id}`,
                              label: t('Remove Quote from {name}', {
                                name: quote.vendor_name,
                              }),
                            },
                          ]}
                          name={quote.vendor_name}
                        />
                        <VendorQuickAction
                          action={actions.selectQuote}
                          input={{
                            purchaseRequestId: request.id,
                            quoteId: quote.id,
                            expectedVersion: request.version,
                          }}
                          label={t('Select {name}', {
                            name: quote.vendor_name,
                          })}
                          formId={`select-${quote.id}`}
                          hideSubmitButton
                        />
                        <VendorQuickAction
                          action={actions.removeQuote}
                          input={{ quoteId: quote.id }}
                          label={t('Remove Quote from {name}', {
                            name: quote.vendor_name,
                          })}
                          confirmMessage={t('Remove this quote?')}
                          formId={`remove-${quote.id}`}
                          hideSubmitButton
                        />
                      </div>
                    )
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-body text-ink-muted">{t('No quotes yet.')}</p>
          )}
          {detail.can_edit ? (
            <QuoteForm detail={detail} actions={actions} />
          ) : null}
        </div>
      </Card>

      <Card
        title={t('Approvals')}
        description={
          request.status === 'draft'
            ? t(
                '{approvals} needed after submission. The person who raised a request cannot approve it.',
                { approvals: approvals(0, detail.approvals_required) },
              )
            : approvals(detail.approvals.length, detail.approvals_required)
        }
      >
        <div className="grid gap-space-3">
          {detail.approvals.length > 0 ? (
            <ul className="grid gap-space-2">
              {detail.approvals.map((approval) => (
                <li key={approval.created_at} className="text-body">
                  {approval.approver_name ?? t('A member')} (
                  {t(
                    approval.approver_role === 'admin'
                      ? 'Administrator'
                      : 'Committee',
                  )}
                  ) · {time(approval.created_at)}
                </li>
              ))}
            </ul>
          ) : null}
          {detail.approved_by_me ? (
            <p className="text-body text-ink-muted">
              {t('You have approved this.')}
            </p>
          ) : null}
          {detail.approval_blocked_reason ? (
            <p className="text-body text-ink-muted">
              {translateFeedback(detail.approval_blocked_reason)}
            </p>
          ) : null}
          {detail.can_approve ? (
            <VendorQuickAction
              action={actions.approve}
              input={{ purchaseRequestId: request.id }}
              label={t('Approve')}
              confirmMessage={t('Approve this purchase of {amount}?', {
                amount: money(rule.basis_amount_paise),
              })}
              confirmVariant="primary"
            />
          ) : null}
          {detail.can_reject ? (
            <ReasonForm
              label={t('Reason for Rejecting')}
              submitLabel={t('Reject')}
              confirmMessage={t(
                'Reject this request? The requester is notified with your reason.',
              )}
              required
              action={actions.reject}
              parse={(reason) =>
                vendorRequestRejectInputSchema.parse({
                  purchaseRequestId: request.id,
                  reason,
                })
              }
            />
          ) : null}
        </div>
      </Card>

      {request.status === 'approved' ? (
        <Card title={t('Expense Draft')}>
          <div className="grid gap-space-3">
            <p className="text-body">
              {t(
                request.expense_draft_status
                  ? VENDOR_EXPENSE_DRAFT_LABELS[request.expense_draft_status]
                  : 'No expense draft was requested.',
              )}
              {request.expense_status === 'posted'
                ? t(' The expense has been posted.')
                : request.expense_status === 'rejected'
                  ? t(' The expense was rejected in Expenses.')
                  : ''}
            </p>
            {detail.can_retry_expense ? (
              <VendorQuickAction
                action={actions.retryExpense}
                input={{ purchaseRequestId: request.id }}
                label={t('Retry the Expense Draft')}
              />
            ) : null}
          </div>
        </Card>
      ) : null}

      <Card title={t('History')}>
        <Lifecycle detail={detail} />
      </Card>

      {detail.can_edit ? (
        <>
          <Card
            title={t('Submit for Approval')}
            description={t(
              canSubmit
                ? 'Approvers are notified. Quotes are locked after this.'
                : 'Select a quote and collect the quotes the rule needs first.',
            )}
          >
            {canSubmit ? (
              <VendorQuickAction
                action={actions.submit}
                input={{
                  purchaseRequestId: request.id,
                  expectedVersion: request.version,
                }}
                label={t('Submit for Approval')}
                confirmMessage={t(
                  'Submit this request? Quotes cannot change afterwards.',
                )}
                confirmVariant="primary"
              />
            ) : null}
          </Card>
          <Card title={t('Edit Draft')}>
            <PurchaseRequestForm request={request} actions={actions} />
          </Card>
        </>
      ) : null}

      {detail.can_cancel ? (
        <Card title={t('Cancel Request')}>
          <ReasonForm
            label={t('Reason (Optional)')}
            submitLabel={t('Cancel Request')}
            confirmMessage={t('Cancel this request? It cannot be reopened.')}
            required={false}
            action={actions.cancel}
            parse={(reason) =>
              vendorRequestCancelInputSchema.parse({
                purchaseRequestId: request.id,
                reason,
              })
            }
          />
        </Card>
      ) : null}
    </section>
  );
}
