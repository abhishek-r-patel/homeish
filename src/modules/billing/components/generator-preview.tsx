// Render the exact Billing preview before the publish confirmation.
'use client';

import { Button } from '@/components/ui/button';
import { Banner } from '@/components/ui/feedback';
import { useUiTranslator } from '@/components/ui/language';
import { Card } from '@/components/ui/record-display';
import type { BillingPreview } from '@/modules/billing/schemas/generation-validation';
import type { Dispatch, SetStateAction } from 'react';
import { billingDate, billingMoney, billingPeriod } from './presentation';

export function BillingGeneratorPreview({
  preview,
  step,
  rounding,
  pending,
  setStep,
  setConfirming,
}: {
  preview: BillingPreview | null;
  step: number;
  rounding: 'paise' | 'rupee';
  pending: boolean;
  setStep: Dispatch<SetStateAction<number>>;
  setConfirming: Dispatch<SetStateAction<boolean>>;
}) {
  const { locale, translate: t } = useUiTranslator();
  return (
    <>
      {preview && step === 3 ? (
        <Card
          description={t(
            'Review the due date and exact calculated amounts. Already-generated charges are excluded from the new total.',
          )}
          title={t('3. Review Bill Preview')}
        >
          <dl className="mb-space-4 grid gap-space-2 text-body">
            <div>
              <dt className="inline font-semibold">{t('Billing Period')}: </dt>
              <dd className="inline">
                {billingPeriod(preview.period_start, locale)}
              </dd>
            </div>
            <div>
              <dt className="inline font-semibold">{t('Due Date')}: </dt>
              <dd className="inline">
                {billingDate(preview.due_date, locale)}
              </dd>
            </div>
            <div>
              <dt className="inline font-semibold">{t('Selected Units')}: </dt>
              <dd className="inline">{preview.unit_count}</dd>
            </div>
            <div>
              <dt className="inline font-semibold">{t('New Charges')}: </dt>
              <dd className="inline">
                {t(
                  preview.new_line_count === 1
                    ? '{count} line, {amount}'
                    : '{count} lines, {amount}',
                  {
                    count: preview.new_line_count,
                    amount: billingMoney(preview.new_total_paise, locale),
                  },
                )}
              </dd>
            </div>
            <div>
              <dt className="inline font-semibold">{t('Area Rounding')}: </dt>
              <dd className="inline">
                {t(
                  rounding === 'rupee'
                    ? 'Nearest rupee, half up'
                    : 'Nearest paise, half up',
                )}
              </dd>
            </div>
          </dl>
          <ul className="grid gap-space-2">
            {preview.lines.map((line) => (
              <li
                className="flex flex-wrap justify-between gap-space-2 border-b border-rule py-space-2"
                key={`${line.unit_id}:${line.charge_type_id}`}
              >
                <span>
                  {line.unit_number} - {line.charge_name}
                  {line.already_generated ? t(' (already generated)') : ''}
                </span>
                <span>{billingMoney(line.amount_paise, locale)}</span>
              </li>
            ))}
          </ul>
          {preview.skipped.length ? (
            <div className="mt-space-4">
              <h3 className="text-body-strong">{t('Omitted Charges')}</h3>
              <ul className="grid gap-space-2">
                {preview.skipped.map((line) => (
                  <li key={`${line.unit_id}:${line.charge_type_id}`}>
                    {line.unit_number} - {line.charge_name}:{' '}
                    {t(
                      {
                        not_eligible: 'Occupancy does not match',
                        not_applicable: 'Base charge does not apply',
                        rounds_to_zero: 'Rounds to zero',
                      }[line.reason],
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {preview.new_line_count === 0 ? (
            <Banner tone="info">
              {t(
                preview.skipped.length
                  ? 'There are no new charges to bill for this selection.'
                  : 'All selected unit and charge combinations already have bills.',
              )}
            </Banner>
          ) : null}
          <div className="mt-space-4 flex flex-wrap gap-space-2">
            <Button
              onClick={() => setStep(2)}
              type="button"
              variant="secondary"
            >
              {t('Back to Units and Charges')}
            </Button>
            {preview.new_line_count ? (
              <Button
                disabled={pending}
                onClick={() => {
                  setStep(4);
                  setConfirming(true);
                }}
                type="button"
              >
                {t('Review and Generate')}
              </Button>
            ) : null}
          </div>
        </Card>
      ) : null}
    </>
  );
}
