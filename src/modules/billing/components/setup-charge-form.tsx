// Create and edit one Billing charge type without touching published bills.
'use client';

import { useRef, useState, useTransition } from 'react';
import type { FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { TextInput } from '@/components/ui/text-input';
import { useUiTranslator } from '@/components/ui/language';
import {
  chargeFormSchema,
  rupeesFromPaise,
  type ChargeType,
} from '@/modules/billing/schemas/validation';
import {
  ActionMessage,
  eligibilityLabels,
  methodLabels,
  validationResult,
  type ChargeAction,
} from './setup-shared';
import type { ServerActionResult } from '@/core/actions/server-action';
export function ChargeForm({
  action,
  charge,
  charges,
  onDirtyChange,
  onPendingChange,
  onSaved,
}: {
  action: ChargeAction;
  charge: ChargeType | null;
  charges: ChargeType[];
  onDirtyChange: (dirty: boolean) => void;
  onPendingChange: (pending: boolean) => void;
  onSaved: () => void;
}) {
  const { translate: t, translateFeedback } = useUiTranslator();
  const [method, setMethod] = useState<ChargeType['method']>(
    charge?.method ?? 'fixed',
  );
  const [result, setResult] = useState<ServerActionResult<unknown> | null>(
    null,
  );
  const [pending, startTransition] = useTransition();
  const feedbackRef = useRef<HTMLDivElement>(null);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const data = new FormData(event.currentTarget);
    const input = {
      id: charge?.id ?? null,
      name: data.get('name'),
      method,
      amountRupees: data.get('amountRupees') ?? '',
      eligibility: data.get('eligibility'),
      percentRate: data.get('percentRate') ?? '',
      baseChargeTypeId: data.get('baseChargeTypeId') || null,
      active: data.get('active') === 'on',
      expectedUpdatedAt: charge?.updated_at ?? null,
    };
    const parsed = chargeFormSchema.safeParse(input);
    if (!parsed.success) {
      setResult(validationResult(parsed.error));
      requestAnimationFrame(() => feedbackRef.current?.focus());
      return;
    }
    data.set('id', charge?.id ?? '');
    data.set('expectedUpdatedAt', charge?.updated_at ?? '');
    data.set('method', method);
    data.set('amountRupees', String(input.amountRupees));
    data.set('active', String(input.active));
    onPendingChange(true);
    startTransition(async () => {
      try {
        const next = await action(data);
        setResult(next);
        if (next.ok) onSaved();
        else requestAnimationFrame(() => feedbackRef.current?.focus());
      } catch {
        setResult({
          ok: false,
          code: 'INTEGRATION_FAILED',
          message:
            'Could not reach the server. Your charge details remain here; reconnect and retry.',
        });
        requestAnimationFrame(() => feedbackRef.current?.focus());
      } finally {
        onPendingChange(false);
      }
    });
  }

  return (
    <form
      className="grid gap-space-4"
      onChange={() => onDirtyChange(true)}
      onSubmit={submit}
    >
      <div ref={feedbackRef} tabIndex={-1}>
        <ActionMessage result={result} />
      </div>
      <fieldset className="grid gap-space-4" disabled={pending}>
        <TextInput
          defaultValue={charge?.name ?? ''}
          error={
            result && !result.ok && result.fieldErrors?.name
              ? translateFeedback(result.fieldErrors.name)
              : undefined
          }
          id="billing-charge-name"
          label={t('Charge Name')}
          maxLength={120}
          minLength={2}
          name="name"
          required
        />
        <label
          className="grid gap-space-1 text-body-strong"
          htmlFor="billing-charge-method"
        >
          {t('Calculation Method')}
          <select
            className="min-h-12 rounded-md border border-rule-strong bg-surface px-space-3"
            id="billing-charge-method"
            onChange={(event) => {
              const next = event.currentTarget.value;
              if (
                next === 'fixed' ||
                next === 'per_sqft' ||
                next === 'custom' ||
                next === 'percent_of_charge'
              )
                setMethod(next);
            }}
            value={method}
          >
            {Object.entries(methodLabels).map(([value, label]) => (
              <option key={value} value={value}>
                {t(label)}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-space-1 text-body-strong">
          {t('Apply To')}
          <select
            className="min-h-12 rounded-md border border-rule-strong bg-surface px-space-3"
            defaultValue={charge?.eligibility ?? 'all'}
            name="eligibility"
          >
            {Object.entries(eligibilityLabels).map(([key, label]) => (
              <option key={key} value={key}>
                {t(label)}
              </option>
            ))}
          </select>
        </label>
        {method === 'percent_of_charge' ? (
          <>
            <label className="grid gap-space-1 text-body-strong">
              {t('Base Charge')}
              <select
                className="min-h-12 rounded-md border border-rule-strong bg-surface px-space-3"
                defaultValue={charge?.base_charge_type_id ?? ''}
                name="baseChargeTypeId"
                required
              >
                <option value="">{t('Choose a Base Charge')}</option>
                {charges
                  .filter(
                    (base) =>
                      base.id !== charge?.id &&
                      base.method !== 'percent_of_charge' &&
                      (base.active || base.id === charge?.base_charge_type_id),
                  )
                  .map((base) => (
                    <option key={base.id} value={base.id}>
                      {base.name}
                    </option>
                  ))}
              </select>
            </label>
            <TextInput
              id="billing-charge-percent"
              name="percentRate"
              label={t('Percentage Rate (%)')}
              inputMode="decimal"
              maxLength={6}
              required
              defaultValue={
                charge?.percent_basis_points
                  ? rupeesFromPaise(charge.percent_basis_points)
                  : ''
              }
            />
          </>
        ) : method === 'custom' ? (
          <p className="text-body text-ink-muted">
            {t("Enter each unit's amount when generating bills.")}
          </p>
        ) : (
          <TextInput
            defaultValue={
              charge?.amount_paise ? rupeesFromPaise(charge.amount_paise) : ''
            }
            error={
              result && !result.ok
                ? result.fieldErrors?.amountRupees
                  ? translateFeedback(result.fieldErrors.amountRupees)
                  : undefined
                : undefined
            }
            helpText={t(
              'Use up to two decimal places. Amounts are stored exactly in paise.',
            )}
            id="billing-charge-amount"
            inputMode="decimal"
            label={
              method === 'per_sqft'
                ? t('Rate per Square Foot (INR)')
                : t('Amount per Unit (INR)')
            }
            maxLength={32}
            name="amountRupees"
            required
          />
        )}
        <label className="flex min-h-12 items-center gap-space-2 text-body">
          <input
            defaultChecked={charge?.active ?? true}
            name="active"
            type="checkbox"
          />
          {t('Active for Future Bill Generation')}
        </label>
        <p className="text-caption text-ink-muted">
          {t(
            'Changes apply to future bills only. Published bills are never edited.',
          )}
        </p>
        <Button loading={pending} type="submit">
          {t(charge ? 'Save Charge Type' : 'Create Charge Type')}
        </Button>
      </fieldset>
    </form>
  );
}
