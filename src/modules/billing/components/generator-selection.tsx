// Render Billing generation period and unit/charge selection steps.
'use client';

import { Button } from '@/components/ui/button';
import { useUiTranslator } from '@/components/ui/language';
import { Card } from '@/components/ui/record-display';
import type { BillingPreview } from '@/modules/billing/schemas/generation-validation';
import type { ChargeType } from '@/modules/billing/schemas/validation';
import Link from 'next/link';
import type { Dispatch, SetStateAction } from 'react';

type GeneratorUnit = { id: string; number: string; areaSqft: string | null };
type GeneratorInput = {
  periodStart: string;
  unitIds: string[];
  chargeTypeIds: string[];
  customAmounts: {
    unitId: string;
    chargeTypeId: string;
    amountRupees: string;
  }[];
};

type SelectionProps = {
  step: number;
  periodStart: string;
  setPeriodStart: Dispatch<SetStateAction<string>>;
  unitIds: string[];
  setUnitIds: Dispatch<SetStateAction<string[]>>;
  chargeTypeIds: string[];
  setChargeTypeIds: Dispatch<SetStateAction<string[]>>;
  customAmounts: Record<string, string>;
  setCustomAmounts: Dispatch<SetStateAction<Record<string, string>>>;
  charges: ChargeType[];
  units: GeneratorUnit[];
  selectedCustomCharges: ChargeType[];
  setPreview: Dispatch<SetStateAction<BillingPreview | null>>;
  setInput: Dispatch<SetStateAction<GeneratorInput | null>>;
  setStep: Dispatch<SetStateAction<number>>;
  pending: boolean;
  showPreview: () => void;
  toggleValue: (
    value: string,
    current: string[],
    setCurrent: (next: string[]) => void,
  ) => void;
};

export function BillingGeneratorSelection(props: SelectionProps) {
  const {
    step,
    periodStart,
    setPeriodStart,
    unitIds,
    setUnitIds,
    chargeTypeIds,
    setChargeTypeIds,
    customAmounts,
    setCustomAmounts,
    charges,
    units,
    selectedCustomCharges,
    setPreview,
    setInput,
    setStep,
    pending,
    showPreview,
    toggleValue,
  } = props;
  const { translate: t } = useUiTranslator();
  return (
    <>
      {step === 1 ? (
        <Card
          description={t('A billing period is one calendar month.')}
          title={t('1. Choose a billing period')}
        >
          <label className="grid max-w-sm gap-space-1 text-body-strong">
            {t('Billing month')}
            <input
              className="min-h-12 rounded-md border border-rule-strong bg-surface px-space-3 text-body"
              onChange={(event) => {
                const value = event.currentTarget.value;
                if (/^\d{4}-\d{2}$/.test(value)) {
                  setPeriodStart(`${value}-01`);
                  setPreview(null);
                  setInput(null);
                }
              }}
              type="month"
              value={periodStart.slice(0, 7)}
            />
          </label>
          <Button
            className="mt-space-4"
            onClick={() => setStep(2)}
            type="button"
          >
            {t('Choose Units and Charges')}
          </Button>
        </Card>
      ) : null}
      {step === 2 ? (
        <Card
          description={t(
            'Select active units and charge types. Custom charges need an amount for each selected unit.',
          )}
          title={t('2. Select units and charges')}
        >
          <div className="grid gap-space-4">
            <fieldset className="grid gap-space-2">
              <legend className="text-body-strong">{t('Units')}</legend>
              <div className="flex flex-wrap gap-space-2">
                <Button
                  onClick={() => {
                    setUnitIds(units.map(({ id }) => id));
                    setPreview(null);
                    setInput(null);
                  }}
                  type="button"
                  variant="secondary"
                >
                  {t('Select All Units')}
                </Button>
                <Button
                  onClick={() => {
                    setUnitIds([]);
                    setPreview(null);
                    setInput(null);
                  }}
                  type="button"
                  variant="secondary"
                >
                  {t('Clear Units')}
                </Button>
              </div>
              {units.length ? (
                <ul className="grid gap-space-2 sm:grid-cols-2">
                  {units.map((unit) => (
                    <li
                      key={unit.id}
                      className="flex flex-wrap items-center justify-between gap-space-2"
                    >
                      <label className="flex min-h-12 items-center gap-space-2">
                        <input
                          checked={unitIds.includes(unit.id)}
                          onChange={() =>
                            toggleValue(unit.id, unitIds, setUnitIds)
                          }
                          type="checkbox"
                        />
                        {unit.number}
                        {unit.areaSqft
                          ? t(' - {area} sq ft', { area: unit.areaSqft })
                          : ''}
                      </label>
                      <Link
                        className="inline-flex min-h-12 items-center text-body text-brand underline"
                        href={`/admin/billing/units/${unit.id}`}
                        target="_blank"
                        rel="noopener"
                        aria-label={t(
                          'Review move-in dates for {unit} (opens in a new tab)',
                          { unit: unit.number },
                        )}
                      >
                        {t('Move-in dates')}
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-body text-ink-muted">
                  {t('No active units are available.')}
                </p>
              )}
            </fieldset>
            <fieldset className="grid gap-space-2">
              <legend className="text-body-strong">{t('Charge types')}</legend>
              {charges.length ? (
                <ul className="grid gap-space-2 sm:grid-cols-2">
                  {charges.map((charge) => (
                    <li key={charge.id}>
                      <label className="flex min-h-12 items-center gap-space-2">
                        <input
                          checked={chargeTypeIds.includes(charge.id)}
                          onChange={() =>
                            toggleValue(
                              charge.id,
                              chargeTypeIds,
                              setChargeTypeIds,
                            )
                          }
                          type="checkbox"
                        />
                        {charge.name} (
                        {t(
                          {
                            fixed: 'Fixed per unit',
                            per_sqft: 'Per square foot',
                            custom: 'Custom per unit',
                            percent_of_charge: 'Percentage of Maintenance',
                          }[charge.method],
                        )}
                        )
                      </label>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-body text-ink-muted">
                  {t('Add an active charge type before generating bills.')}
                </p>
              )}
            </fieldset>
            {selectedCustomCharges.length ? (
              <fieldset className="grid gap-space-3">
                <legend className="text-body-strong">
                  {t('Custom amounts (INR)')}
                </legend>
                {selectedCustomCharges.map((charge) =>
                  unitIds.map((unitId) => {
                    const unit = units.find((item) => item.id === unitId);
                    const key = `${unitId}:${charge.id}`;
                    return (
                      <label
                        className="grid max-w-sm gap-space-1 text-body-strong"
                        key={key}
                      >
                        {t('{charge} - Unit {unit}', {
                          charge: charge.name,
                          unit: unit?.number ?? '',
                        })}
                        <input
                          className="min-h-12 rounded-md border border-rule-strong bg-surface px-space-3 text-body"
                          inputMode="decimal"
                          onChange={(event) => {
                            setCustomAmounts((current) => ({
                              ...current,
                              [key]: event.currentTarget.value,
                            }));
                            setPreview(null);
                            setInput(null);
                          }}
                          value={customAmounts[key] ?? ''}
                        />
                      </label>
                    );
                  }),
                )}
              </fieldset>
            ) : null}
            <Button
              disabled={!units.length || !charges.length}
              onClick={() => setStep(1)}
              type="button"
              variant="secondary"
            >
              {t('Back to Period')}
            </Button>
            <Button
              disabled={
                pending || unitIds.length === 0 || chargeTypeIds.length === 0
              }
              loading={pending}
              onClick={showPreview}
              type="button"
            >
              {t('Preview Bills')}
            </Button>
          </div>
        </Card>
      ) : null}
    </>
  );
}
