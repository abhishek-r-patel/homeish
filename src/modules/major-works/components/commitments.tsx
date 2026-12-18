// Keep project commitments separate from posted spend and resident-visible project data.
'use client';
import {
  linkMajorWorksOrderAction,
  saveMajorWorksCommitmentEventAction,
  saveMajorWorksVariationAction,
} from '@/app/(admin)/admin/major-works/actions';
import { Banner } from '@/components/ui/feedback';
import { ModuleActionForm } from '@/components/ui/module-action-form';
import { SelectInput } from '@/components/ui/select-input';
import { TextAreaInput } from '@/components/ui/specialized-inputs';
import { TextInput } from '@/components/ui/text-input';
import { formatLocalizedCurrency } from '@/core/i18n/format';
import { translateMessage } from '@/core/i18n/messages';
import {
  majorWorksCommitmentEventInputSchema,
  majorWorksOrderLinkInputSchema,
  majorWorksVariationInputSchema,
  type MajorWorksCommitments,
} from '@/modules/major-works/schemas/commitments';
import { useId } from 'react';
import { readRupees } from '@/modules/vendor/components/workspace-forms';

function signedPaise(value: string) {
  const cleaned = value.replace(/[₹,\s]/g, '');
  if (!/^-?\d{1,13}(\.\d{1,2})?$/.test(cleaned)) return Number.NaN;
  return Math.round(Number(cleaned) * 100);
}

function text(form: FormData, name: string) {
  return String(form.get(name) ?? '');
}

function CommitmentEventForm({
  order,
  kind,
}: {
  order: MajorWorksCommitments['projects'][number]['orders'][number];
  kind:
    | 'certificate'
    | 'certificate_correction'
    | 'hold'
    | 'hold_release'
    | 'warranty';
}) {
  const id = useId();
  const parentEvents =
    kind === 'certificate_correction' || kind === 'hold'
      ? order.events.filter((event) =>
          ['certificate', 'certificate_correction'].includes(event.event_kind),
        )
      : kind === 'hold_release'
        ? order.events.filter((event) => event.event_kind === 'hold')
        : [];
  const labels = {
    certificate: 'Record Certificate',
    certificate_correction: 'Correct Certificate',
    hold: 'Record Holdback',
    hold_release: 'Release Holdback',
    warranty: 'Record Warranty',
  };
  return (
    <ModuleActionForm
      action={saveMajorWorksCommitmentEventAction}
      idempotent
      submitLabel={labels[kind]}
      input={(form, clientRequestId) =>
        majorWorksCommitmentEventInputSchema.parse({
          orderLinkId: order.link_id,
          eventKind: kind,
          parentEventId: parentEvents.length
            ? text(form, 'parentEventId')
            : null,
          amountPaise:
            kind === 'warranty'
              ? 0
              : kind === 'certificate_correction'
                ? signedPaise(text(form, 'amount'))
                : readRupees(form, 'amount', 'amountPaise'),
          eventOn: kind === 'warranty' ? null : text(form, 'eventOn'),
          evidenceReference: text(form, 'evidence'),
          reason: kind === 'warranty' ? null : text(form, 'reason'),
          warrantyEndOn:
            kind === 'warranty' ? text(form, 'warrantyEndOn') : null,
          obligation: kind === 'warranty' ? text(form, 'obligation') : null,
          clientRequestId,
        })
      }
    >
      {parentEvents.length ? (
        <SelectInput
          id={`${id}-parent`}
          name="parentEventId"
          label={kind === 'hold_release' ? 'Open Holdback' : 'Certificate'}
          required
          options={parentEvents.map((event) => ({
            value: event.id,
            label: `${event.event_on ?? ''} · ${event.evidence_reference}`,
          }))}
        />
      ) : null}
      {kind !== 'warranty' ? (
        <>
          <TextInput
            id={`${id}-amount`}
            name="amount"
            label={
              kind === 'certificate_correction'
                ? 'Correction Amount in Rupees (+/-)'
                : 'Amount in Rupees'
            }
            inputMode="decimal"
            required
          />
          <TextInput
            id={`${id}-date`}
            name="eventOn"
            type="date"
            label="Evidence Date"
            required
          />
          <TextAreaInput
            id={`${id}-reason`}
            name="reason"
            label="Reason"
            minLength={5}
            maxLength={1000}
            required
          />
        </>
      ) : (
        <>
          <TextInput
            id={`${id}-warranty-end`}
            name="warrantyEndOn"
            type="date"
            label="Warranty End Date"
            required
          />
          <TextAreaInput
            id={`${id}-obligation`}
            name="obligation"
            label="Warranty Obligation"
            maxLength={2000}
            required
          />
        </>
      )}
      <TextInput
        id={`${id}-evidence`}
        name="evidence"
        label="Evidence Reference"
        maxLength={200}
        required
      />
    </ModuleActionForm>
  );
}

export function MajorWorksCommitmentsView({
  locale,
  projectId,
  data,
}: {
  locale: 'en' | 'hi';
  projectId: string;
  data: MajorWorksCommitments;
}) {
  const id = useId();
  const t = (source: string, values?: Record<string, string | number>) =>
    translateMessage(locale, source, values);
  const money = (value: number) =>
    formatLocalizedCurrency(BigInt(value), locale);
  const project = data.projects.find((item) => item.project_id === projectId);
  if (!project) return null;
  return (
    <section className="grid gap-space-4 border-t border-rule pt-space-4">
      <div className="flex flex-wrap justify-between gap-space-2">
        <h3 className="text-body-strong">{t('Commitment Evidence')}</h3>
        <span className="text-caption text-ink-muted">
          {project.needs_review
            ? t('Needs review')
            : t('Available {amount}', {
                amount: money(project.available_paise ?? 0),
              })}
        </span>
      </div>
      <dl className="grid gap-space-2 medium:grid-cols-4">
        <div>
          <dt className="text-caption text-ink-muted">{t('Ceiling')}</dt>
          <dd>{money(project.ceiling_paise)}</dd>
        </div>
        <div>
          <dt className="text-caption text-ink-muted">{t('Committed')}</dt>
          <dd>{money(project.committed_paise)}</dd>
        </div>
        <div>
          <dt className="text-caption text-ink-muted">{t('Gap')}</dt>
          <dd>{project.gap_paise === null ? '—' : money(project.gap_paise)}</dd>
        </div>
        <div>
          <dt className="text-caption text-ink-muted">{t('Posted Spend')}</dt>
          <dd>{money(project.posted_spend_paise)}</dd>
        </div>
      </dl>
      {project.needs_review ? (
        <Banner title={t('Funding Balance Needs Review')} tone="warning">
          {t(
            'Some accepted work lacks a complete certification basis. No definitive available balance is shown.',
          )}
        </Banner>
      ) : null}
      {project.orders.length ? (
        <div className="grid gap-space-3">
          {project.orders.map((order) => (
            <div
              className="grid gap-space-3 rounded-md border border-rule p-space-3"
              key={order.link_id}
            >
              <strong>{order.order_number}</strong>
              <p className="text-caption text-ink-muted">
                {t(
                  'Revised {revised} · accepted {accepted} · certified {certified} · open hold {held}',
                  {
                    revised: money(order.revised_commitment_paise),
                    accepted:
                      order.accepted_value_paise === null
                        ? t('unknown')
                        : money(order.accepted_value_paise),
                    certified: money(order.certified_paise),
                    held: money(order.open_hold_paise),
                  },
                )}
              </p>
              {order.events.length ? (
                <ul className="grid gap-space-1 text-caption">
                  {order.events.map((event) => (
                    <li key={event.id}>
                      {t(event.event_kind)} ·{' '}
                      {event.event_kind === 'warranty'
                        ? `${event.warranty_end_on ?? ''}: ${event.obligation ?? ''}`
                        : money(event.amount_paise)}{' '}
                      · {event.evidence_reference}
                    </li>
                  ))}
                </ul>
              ) : null}
              {data.can_manage ? (
                <details className="rounded-md border border-rule p-space-3">
                  <summary className="min-h-12 cursor-pointer content-center">
                    {t('Record Commitment Evidence')}
                  </summary>
                  <div className="mt-space-3 grid gap-space-4">
                    <ModuleActionForm
                      action={saveMajorWorksVariationAction}
                      idempotent
                      submitLabel={t('Record Signed Variation')}
                      input={(form, clientRequestId) =>
                        majorWorksVariationInputSchema.parse({
                          orderLinkId: order.link_id,
                          amountPaise: signedPaise(text(form, 'variation')),
                          eventOn: text(form, 'eventOn'),
                          evidenceReference: text(form, 'evidence'),
                          reason: text(form, 'reason'),
                          clientRequestId,
                        })
                      }
                    >
                      <TextInput
                        id={`${id}-${order.link_id}-variation`}
                        name="variation"
                        label={t('Signed Variation in Rupees (+/-)')}
                        inputMode="decimal"
                        required
                      />
                      <TextInput
                        id={`${id}-${order.link_id}-variation-date`}
                        name="eventOn"
                        type="date"
                        label={t('Approval Date')}
                        required
                      />
                      <TextInput
                        id={`${id}-${order.link_id}-variation-reference`}
                        name="evidence"
                        label={t('Approval Reference')}
                        maxLength={200}
                        required
                      />
                      <TextAreaInput
                        id={`${id}-${order.link_id}-variation-reason`}
                        name="reason"
                        label={t('Reason')}
                        minLength={5}
                        maxLength={1000}
                        required
                      />
                    </ModuleActionForm>
                    <CommitmentEventForm order={order} kind="certificate" />
                    <CommitmentEventForm
                      order={order}
                      kind="certificate_correction"
                    />
                    <CommitmentEventForm order={order} kind="hold" />
                    <CommitmentEventForm order={order} kind="hold_release" />
                    <CommitmentEventForm order={order} kind="warranty" />
                  </div>
                </details>
              ) : null}
            </div>
          ))}
        </div>
      ) : (
        <p className="text-caption text-ink-muted">
          {t('No vendor order is linked to this project.')}
        </p>
      )}
      {data.can_manage && data.available_orders.length ? (
        <details className="rounded-md border border-rule p-space-3">
          <summary className="min-h-12 cursor-pointer content-center">
            {t('Link a Vendor Order')}
          </summary>
          <ModuleActionForm
            action={linkMajorWorksOrderAction}
            idempotent
            submitLabel={t('Link Order')}
            input={(form, clientRequestId) =>
              majorWorksOrderLinkInputSchema.parse({
                projectId,
                workOrderId: text(form, 'workOrderId'),
                clientRequestId,
              })
            }
          >
            <SelectInput
              id={`${id}-order`}
              name="workOrderId"
              label={t('Vendor Work Order')}
              required
              options={data.available_orders.map((order) => ({
                value: order.id,
                label: `${order.number} · ${order.vendor_name} · ${order.description} · ${money(order.value_paise)}`,
              }))}
            />
          </ModuleActionForm>
        </details>
      ) : null}
    </section>
  );
}
