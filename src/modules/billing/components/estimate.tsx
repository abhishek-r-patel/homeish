// Preview recurring charges without creating a unit or bill.
'use client';

import { estimateBillingAction } from '@/app/(admin)/admin/billing/actions';
import { Button } from '@/components/ui/button';
import { useUiTranslator } from '@/components/ui/language';
import { Card } from '@/components/ui/record-display';
import { TextInput } from '@/components/ui/text-input';
import type { ChargeType } from '@/modules/billing/schemas/validation';
import type { FormEvent } from 'react';
import { ActionResult, useBillingAction } from './action-state';
import { billingMoney } from './presentation';

export function BillingEstimatePanel({
  charges,
  units = [],
}: {
  charges: ChargeType[];
  units?: { id: string; number: string; areaSqft: string }[];
}) {
  const { translate: t, locale } = useUiTranslator();
  const estimate = useBillingAction(estimateBillingAction);
  const result = estimate.result?.ok ? estimate.result.data : undefined;
  const custom = charges.filter((charge) => charge.method === 'custom');

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    estimate.run({
      input: JSON.stringify({
        areaSqft: data.get('areaSqft'),
        occupancy: data.get('occupancy'),
        months: Number(data.get('months') ?? 1),
        unitId: String(data.get('unitId') ?? '') || null,
        periodStart: data.get('periodMonth')
          ? `${data.get('periodMonth')}-01`
          : null,
        customAmounts: custom.flatMap((charge) => {
          const amountRupees = data.get(charge.id);
          return typeof amountRupees === 'string' && amountRupees.trim()
            ? [{ chargeTypeId: charge.id, amountRupees }]
            : [];
        }),
      }),
    });
  }

  return (
    <Card
      title={t('Charge Estimate')}
      description={t('An estimate only. No bill or unit is created.')}
    >
      {!charges.length ? (
        <p>{t('No active charge types.')}</p>
      ) : (
        <form
          className="grid gap-space-4"
          onSubmit={submit}
          onChange={estimate.reset}
        >
          <fieldset className="grid gap-space-4" disabled={estimate.pending}>
            <label className="grid gap-space-1 text-body-strong">
              {t('Adopted Rate Estimate (Optional)')}
              <select
                className="min-h-12 rounded-md border border-rule-strong bg-surface px-space-3"
                name="unitId"
              >
                <option value="">{t('Use ordinary unsaved estimate')}</option>
                {units.map((unit) => (
                  <option key={unit.id} value={unit.id}>
                    {unit.number}
                  </option>
                ))}
              </select>
            </label>
            <TextInput
              id="billing-estimate-period"
              label={t('Adopted Billing Month')}
              name="periodMonth"
              type="month"
            />
            <TextInput
              id="billing-estimate-area"
              label={t('Area (Sq Ft)')}
              name="areaSqft"
              inputMode="decimal"
              maxLength={9}
              required
            />
            <label className="grid gap-space-1 text-body-strong">
              {t('Preview Months')}
              <select
                className="min-h-12 rounded-md border border-rule-strong bg-surface px-space-3"
                name="months"
                defaultValue="1"
              >
                {Array.from({ length: 12 }, (_, index) => index + 1).map(
                  (months) => (
                    <option key={months} value={months}>
                      {months}
                    </option>
                  ),
                )}
              </select>
            </label>
            <label className="grid gap-space-1 text-body-strong">
              {t('Occupancy')}
              <select
                className="min-h-12 rounded-md border border-rule-strong bg-surface px-space-3"
                name="occupancy"
              >
                <option value="owner">{t('Owner-occupied')}</option>
                <option value="tenant">{t('Tenant-occupied')}</option>
                <option value="vacant">{t('Vacant')}</option>
              </select>
            </label>
            {custom.length ? (
              <p>
                {t(
                  'Custom amounts are optional. Leave blank to exclude the charge.',
                )}
              </p>
            ) : null}
            {custom.map((charge) => (
              <TextInput
                key={charge.id}
                id={`billing-estimate-${charge.id}`}
                label={t('{charge} (INR)', { charge: charge.name })}
                name={charge.id}
                inputMode="decimal"
                maxLength={32}
              />
            ))}
          </fieldset>
          <div>
            <Button loading={estimate.pending} type="submit">
              {t('Calculate Estimate')}
            </Button>
          </div>
        </form>
      )}
      <div className="mt-space-4" aria-live="polite">
        <ActionResult result={estimate.result} />
        {result ? (
          <div className="grid gap-space-3">
            <h3 className="text-body-strong">
              {t('Estimated total')}: {billingMoney(result.total_paise, locale)}
            </h3>
            {!result.lines.length ? (
              <p>{t('No charges apply to this estimate.')}</p>
            ) : null}
            <ul className="grid gap-space-2">
              {result.lines.map((line) => (
                <li key={line.charge_type_id}>
                  {line.charge_name}: {billingMoney(line.amount_paise, locale)}
                </li>
              ))}
            </ul>
            {result.fund_breakdown.length ? (
              <div className="grid gap-space-2">
                <h3 className="text-body-strong">{t('Fund Breakdown')}</h3>
                <p className="text-caption text-ink-muted">
                  {t(
                    'Preview assumes rates and occupancy stay unchanged for {months} months.',
                    { months: result.months },
                  )}
                </p>
                <ul className="grid gap-space-2">
                  {result.fund_breakdown.map((fund) => (
                    <li
                      key={fund.fund_id ?? 'unallocated'}
                      className="flex flex-wrap justify-between gap-space-2"
                    >
                      <span>{fund.fund_name ?? t('Unallocated')}</span>
                      <span>{billingMoney(fund.preview_paise, locale)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            {result.skipped.length ? (
              <div>
                <h3 className="text-body-strong">{t('Omitted Charges')}</h3>
                <ul>
                  {result.skipped.map((line) => (
                    <li key={line.charge_type_id}>
                      {line.charge_name}:{' '}
                      {t(
                        {
                          not_eligible: 'Occupancy does not match',
                          not_applicable: 'Base charge does not apply',
                          rounds_to_zero: 'Rounds to zero',
                          no_amount: 'No custom amount entered',
                          base_excluded: 'Base charge was omitted',
                        }[line.reason],
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </Card>
  );
}
