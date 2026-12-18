// Gate and display append-only annual interest settings.
'use client';

import {
  acknowledgeBillingInterestAction,
  saveBillingInterestRateAction,
} from '@/app/(admin)/admin/billing/actions';
import { Button } from '@/components/ui/button';
import { useUiTranslator } from '@/components/ui/language';
import { ModuleActionForm } from '@/components/ui/module-action-form';
import { Card } from '@/components/ui/record-display';
import { TextInput } from '@/components/ui/text-input';
import type { BillingInterestSettings } from '@/modules/billing/schemas/validation';
import { useId, useState, useTransition } from 'react';

export function BillingInterestSettings({
  interest,
}: {
  interest: BillingInterestSettings;
}) {
  const id = useId();
  const { translate: t, translateFeedback } = useUiTranslator();
  const [acknowledged, setAcknowledged] = useState(
    interest.acknowledged_at !== null,
  );
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  return (
    <Card title={t('Interest on Overdue Bills')}>
      <div className="grid gap-space-4">
        <p className="text-body">
          {t(
            'Interest is not legal, tax or accounting advice. Review the rate and treatment with an accountant before live use.',
          )}
        </p>
        {!acknowledged ? (
          <div className="grid gap-space-2">
            <p className="text-caption text-ink-muted">
              {t(
                'Off by default. A society administrator must acknowledge this warning before selecting interest.',
              )}
            </p>
            {interest.can_manage ? (
              <Button
                loading={pending}
                onClick={() =>
                  startTransition(async () => {
                    setMessage(null);
                    const result = await acknowledgeBillingInterestAction();
                    if (result.ok) {
                      setAcknowledged(true);
                      setMessage(
                        result.message ?? 'Interest warning acknowledged.',
                      );
                    } else {
                      setMessage(result.message);
                    }
                  })
                }
                variant="secondary"
              >
                {t('Acknowledge Interest Warning')}
              </Button>
            ) : null}
            {message ? (
              <p className="text-caption text-ink-muted" role="status">
                {translateFeedback(message)}
              </p>
            ) : null}
          </div>
        ) : interest.can_manage ? (
          <ModuleActionForm
            action={saveBillingInterestRateAction}
            idempotent
            input={(form) => ({
              mode: form.get('mode'),
              ratePercent: String(form.get('ratePercent') ?? '').trim() || null,
              effectiveDate: form.get('effectiveDate'),
              societyDecisionReference: form.get('societyDecisionReference'),
            })}
            submitLabel={t('Save Interest Mode and Rate')}
          >
            <label className="grid gap-space-1">
              {t('Overdue Charge Mode')}
              <select
                className="min-h-12 rounded-md border border-rule px-space-3"
                defaultValue={interest.current?.mode ?? 'late_fee'}
                name="mode"
              >
                <option value="late_fee">{t('Late Fee Only')}</option>
                <option value="interest">{t('Interest Only')}</option>
                <option value="both">{t('Late Fee and Interest')}</option>
              </select>
            </label>
            <TextInput
              defaultValue={
                interest.current?.rate_basis_points === null ||
                interest.current?.rate_basis_points === undefined
                  ? ''
                  : (interest.current.rate_basis_points / 100).toFixed(2)
              }
              id={`${id}-rate`}
              label={t('Yearly Interest Rate (%)')}
              name="ratePercent"
              inputMode="decimal"
            />
            <TextInput
              id={`${id}-effective`}
              label={t('Effective Date')}
              name="effectiveDate"
              required
              type="date"
            />
            <TextInput
              id={`${id}-decision-reference`}
              label={t('Society Decision Reference')}
              maxLength={200}
              name="societyDecisionReference"
              placeholder={t('For example, AGM resolution 4')}
              required
            />
            <p className="text-caption text-ink-muted">
              {t(
                'Above 0% and at most 24%. This is an app safety limit, not a statement of the lawful rate. Leave the rate blank for Late fee only.',
              )}
            </p>
          </ModuleActionForm>
        ) : (
          <p>
            {interest.current
              ? t('Current mode: {mode}.', {
                  mode:
                    interest.current.mode === 'late_fee'
                      ? 'Late Fee Only'
                      : interest.current.mode === 'interest'
                        ? 'Interest Only'
                        : 'Late Fee and Interest',
                })
              : t('Current mode: Late fee only.')}
          </p>
        )}
        <div className="grid gap-space-2">
          <h3 className="font-semibold">{t('Rate History')}</h3>
          {interest.history.length === 0 ? (
            <p>{t('No interest settings have been recorded.')}</p>
          ) : (
            <ul className="grid gap-space-2">
              {interest.history.map((rate) => (
                <li
                  className="rounded-md border border-rule p-space-3"
                  key={rate.id}
                >
                  <p>
                    {rate.mode === 'late_fee'
                      ? t('Late Fee Only')
                      : `${(rate.rate_basis_points! / 100).toFixed(2)}% · ${t(
                          rate.mode === 'both'
                            ? 'Late Fee and Interest'
                            : 'Interest Only',
                        )}`}
                  </p>
                  <p className="text-caption text-ink-muted">
                    {rate.effective_on} · {rate.created_by_name}
                  </p>
                  <p className="text-caption text-ink-muted">
                    {rate.society_decision_reference ??
                      t('Society decision reference: Not recorded')}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </Card>
  );
}
