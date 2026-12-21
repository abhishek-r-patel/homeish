// Show private household parcel state, sharing and household-only decisions.
'use client';

import {
  cancelDeliveryDisposalAction,
  cancelDeliveryReturnAction,
  decideDeliveryDamageAction,
  replaceDeliveryPickupNumberAction,
  recordDeliveryPickupShareAction,
  reportDeliveryIssueAction,
  requestDeliveryDisposalAction,
  requestDeliveryReturnAction,
  setDeliveryHelperWindowAction,
} from '@/app/(resident)/deliveries/actions';
import { Card } from '@/components/ui/record-display';
import { useUiTranslator } from '@/components/ui/language';
import { DeliveryActionForm } from './action-form';
import { sharePickupNumber } from '../pickup-share';
import type { HouseholdPackage } from '../schemas/custody';
import { useEffect, useState } from 'react';
import Image from 'next/image';

export function HouseholdPackage({
  item,
  unit,
}: {
  item: HouseholdPackage;
  unit: string;
}) {
  const { translate: t, translateFeedback } = useUiTranslator();
  const [shareMessage, setShareMessage] = useState('');
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [renderedAt] = useState(() => Date.now());
  const [requestId] = useState(() => crypto.randomUUID());
  const helperActive =
    item.helperEndsAt !== null && Date.parse(item.helperEndsAt) > renderedAt;
  const helperUntil = new Date(renderedAt + 24 * 60 * 60 * 1000).toISOString();
  useEffect(
    () => () => {
      if (photoUrl) URL.revokeObjectURL(photoUrl);
    },
    [photoUrl],
  );

  async function share() {
    if (
      !helperActive ||
      !item.helperEndsAt ||
      !item.pickupNumber ||
      !item.reference
    ) {
      return;
    }

    try {
      const result = await sharePickupNumber({
        entryId: item.id,
        desk: item.deskName ?? '',
        helperEndsAt: item.helperEndsAt,
        number: item.pickupNumber,
        reference: item.reference,
        unit,
        record: recordDeliveryPickupShareAction,
      });
      setShareMessage(
        result === 'shared' ? 'Share opened' : 'Pickup details copied',
      );
    } catch {
      setShareMessage('Sharing was cancelled. You can try Copy again.');
    }
  }

  async function viewDamage(fileId: string) {
    setShareMessage('');
    try {
      const response = await fetch('/api/deliveries/damage', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ operation: 'view', fileId }),
      });
      if (!response.ok)
        throw new Error('The damage photo could not be opened.');
      setPhotoUrl(URL.createObjectURL(await response.blob()));
    } catch {
      setShareMessage('The damage photo could not be opened. Retry.');
    }
  }

  return (
    <Card
      description={`${item.deskName ?? t('Desk')} · ${item.shelfName ?? ''}`}
      title={`${item.company} · ${unit}`}
    >
      <div className="grid gap-space-3">
        <p className="text-caption text-ink-muted">
          {t(item.status.replaceAll('_', ' '))}
          {item.reference ? ` · ${item.reference}` : ''}
        </p>
        {item.pickupNumber ? (
          <div className="rounded-md border border-rule bg-surface-muted p-space-4">
            <p className="text-caption text-ink-muted">
              {t('Shared Pickup Number')}
            </p>
            <p className="font-mono text-heading font-semibold tracking-[0.24em]">
              {item.pickupNumber.slice(0, 3)} {item.pickupNumber.slice(3)}
            </p>
            <p className="mt-space-2 text-caption text-ink-muted">
              {t(
                'A forwarded copy works until the number is replaced. It cannot be recalled.',
              )}
            </p>
          </div>
        ) : null}
        {item.collectedAt ? (
          <p className="text-body-strong">
            {t('Collected by the recorded name {name} on {date}.', {
              name: item.collectorName ?? '—',
              date: new Date(item.collectedAt).toLocaleString(),
            })}
          </p>
        ) : null}
        {item.status === 'left_at_gate' ? (
          <>
            <DeliveryActionForm
              action={replaceDeliveryPickupNumberAction}
              className="w-fit"
            >
              <input name="entryId" type="hidden" value={item.id} />
              <button
                className="min-h-12 rounded-md border border-rule-strong px-space-4 font-semibold"
                type="submit"
              >
                {t('Replace Number for Everyone')}
              </button>
            </DeliveryActionForm>
            <DeliveryActionForm
              action={setDeliveryHelperWindowAction}
              className="grid gap-space-2"
            >
              <input name="entryId" type="hidden" value={item.id} />
              <input name="clientRequestId" type="hidden" value={requestId} />
              <input
                name="endsAt"
                type="hidden"
                value={helperActive ? '' : helperUntil}
              />
              <button
                className="min-h-12 w-fit rounded-md border border-rule-strong px-space-4 font-semibold"
                type="submit"
              >
                {t(
                  helperActive
                    ? 'Stop Sharing'
                    : 'Allow Someone Else for 24 Hours',
                )}
              </button>
            </DeliveryActionForm>
            {helperActive ? (
              <div className="grid gap-space-2">
                <p className="text-caption text-ink-muted">
                  {t('Helper access ends {date}', {
                    date: new Date(item.helperEndsAt!).toLocaleString(),
                  })}
                </p>
                <button
                  className="min-h-12 w-fit rounded-md bg-brand px-space-4 font-semibold text-white"
                  onClick={() => void share()}
                  type="button"
                >
                  {t('Share Pickup Number')}
                </button>
              </div>
            ) : null}
          </>
        ) : null}

        {item.cases.map((deliveryCase) => (
          <section
            className="rounded-md border border-rule p-space-3"
            key={deliveryCase.id}
          >
            <p className="font-semibold">
              {t(deliveryCase.summary ?? 'Review needed')}
            </p>
            {deliveryCase.kind === 'damage' ? (
              <div className="mt-space-3 flex flex-wrap gap-space-2">
                {deliveryCase.damageFileId ? (
                  <button
                    className="min-h-12 rounded-md border border-rule-strong px-space-4 font-semibold"
                    onClick={() => void viewDamage(deliveryCase.damageFileId!)}
                    type="button"
                  >
                    {t('View Damage Photo')}
                  </button>
                ) : null}
                {(['keep', 'return'] as const).map((decision) => (
                  <DeliveryActionForm
                    action={decideDeliveryDamageAction}
                    key={decision}
                  >
                    <input
                      name="caseId"
                      type="hidden"
                      value={deliveryCase.id}
                    />
                    <input name="decision" type="hidden" value={decision} />
                    <button
                      className="min-h-12 rounded-md border border-rule-strong px-space-4 font-semibold"
                      type="submit"
                    >
                      {t(
                        decision === 'keep'
                          ? 'Keep for Pickup'
                          : 'Return to Courier',
                      )}
                    </button>
                  </DeliveryActionForm>
                ))}
              </div>
            ) : null}
            {deliveryCase.kind === 'return' ? (
              <DeliveryActionForm
                action={cancelDeliveryReturnAction}
                className="mt-space-3 grid gap-space-2"
              >
                <input name="caseId" type="hidden" value={deliveryCase.id} />
                <label className="flex min-h-12 items-center gap-space-2">
                  <input name="keepConfirmed" type="checkbox" />
                  {t(
                    'Keep this parcel if the photo-documented damage choice applies',
                  )}
                </label>
                <button
                  className="min-h-12 w-fit rounded-md border border-rule-strong px-space-4"
                  type="submit"
                >
                  {t('Cancel Return')}
                </button>
              </DeliveryActionForm>
            ) : null}
            {deliveryCase.kind === 'disposal' ? (
              <DeliveryActionForm
                action={cancelDeliveryDisposalAction}
                className="mt-space-3"
              >
                <input name="caseId" type="hidden" value={deliveryCase.id} />
                <button
                  className="min-h-12 rounded-md border border-rule-strong px-space-4"
                  type="submit"
                >
                  {t('Cancel Disposal Request')}
                </button>
              </DeliveryActionForm>
            ) : null}
          </section>
        ))}
        {photoUrl ? (
          <Image
            alt={t('Package damage proof')}
            className="max-h-96 w-full rounded-md object-contain"
            height={384}
            src={photoUrl}
            unoptimized
            width={768}
          />
        ) : null}

        {item.status === 'left_at_gate' ? (
          <details>
            <summary className="min-h-12 cursor-pointer font-semibold">
              {t('Request Return or Report a Problem')}
            </summary>
            <div className="mt-space-3 grid gap-space-4">
              <DeliveryActionForm
                action={requestDeliveryReturnAction}
                className="grid gap-space-2"
              >
                <input name="entryId" type="hidden" value={item.id} />
                <input name="clientRequestId" type="hidden" value={requestId} />
                <label className="grid gap-space-1">
                  {t('Return Reason')}
                  <textarea
                    className="min-h-20 rounded-md border border-rule p-space-3"
                    maxLength={500}
                    name="reason"
                    required
                  />
                </label>
                <button className="min-h-12 w-fit rounded-md border px-space-4">
                  {t('Request Return')}
                </button>
              </DeliveryActionForm>
              {item.deliveryType === 'food' ||
              item.deliveryType === 'grocery' ? (
                <DeliveryActionForm
                  action={requestDeliveryDisposalAction}
                  className="grid gap-space-2"
                >
                  <input name="entryId" type="hidden" value={item.id} />
                  <input
                    name="clientRequestId"
                    type="hidden"
                    value={requestId}
                  />
                  <p className="text-caption text-ink-muted">
                    {t(
                      'Disposal is irreversible. A guard must confirm the actual disposal separately.',
                    )}
                  </p>
                  <label className="grid gap-space-1">
                    {t('Disposal Reason')}
                    <textarea
                      className="min-h-20 rounded-md border border-rule p-space-3"
                      maxLength={500}
                      name="reason"
                      required
                    />
                  </label>
                  <button
                    className="min-h-12 w-fit rounded-md border border-rule-strong px-space-4"
                    type="submit"
                  >
                    {t('Request Disposal')}
                  </button>
                </DeliveryActionForm>
              ) : null}
              <DeliveryActionForm
                action={reportDeliveryIssueAction}
                className="grid gap-space-2"
              >
                <input name="entryId" type="hidden" value={item.id} />
                <input name="kind" type="hidden" value="issue" />
                <label className="grid gap-space-1">
                  {t('Problem')}
                  <textarea
                    className="min-h-20 rounded-md border border-rule p-space-3"
                    maxLength={500}
                    name="reason"
                    required
                  />
                </label>
                <button
                  className="min-h-12 w-fit rounded-md border border-rule-strong px-space-4"
                  type="submit"
                >
                  {t('Report a Problem')}
                </button>
              </DeliveryActionForm>
            </div>
          </details>
        ) : null}
        {shareMessage ? (
          <p aria-live="polite" className="text-caption" role="status">
            {translateFeedback(shareMessage)}
          </p>
        ) : null}
      </div>
    </Card>
  );
}
