// Preview and confirm society bills without calculating money in the browser.
'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import {
  generateBillingBillsAction,
  previewBillingBillsAction,
} from '@/app/(admin)/admin/billing/actions';
import type { ServerActionResult } from '@/core/actions/server-action';
import type { ChargeType } from '@/modules/billing/schemas/validation';
import type { BillingPreview } from '@/modules/billing/schemas/generation-validation';
import { ConfirmDialog } from '@/components/ui/dialog';
import { Banner } from '@/components/ui/feedback';
import { useUiTranslator } from '@/components/ui/language';
import { todayInIndia } from '@/lib/india-time';
import { billingDate, billingMoney } from './presentation';
import { ActionResult } from './action-state';
import { BillingGeneratorPreview } from './generator-preview';
import { BillingGeneratorSelection } from './generator-selection';

type GeneratorUnit = {
  id: string;
  number: string;
  areaSqft: string | null;
};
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
type PreviewAction = (
  data: FormData,
) => Promise<ServerActionResult<BillingPreview>>;
type GenerateAction = (data: FormData) => Promise<
  ServerActionResult<{
    job_id: string;
    period_start: string;
    due_date: string;
    generated_bill_count: number;
    generated_line_count: number;
    already_generated_count: number;
    total_paise: string;
  }>
>;

function currentPeriod(): string {
  return `${todayInIndia().slice(0, 7)}-01`;
}

function GeneratorMessage({
  result,
}: {
  result: ServerActionResult<unknown> | null;
}) {
  const { translate: t } = useUiTranslator();
  return (
    <>
      <ActionResult result={result} />
      {result && !result.ok && result.code === 'CONFLICT' ? (
        <Banner tone="danger">
          {t(
            'Refresh the preview and verify the bill details before retrying.',
          )}
        </Banner>
      ) : null}
    </>
  );
}

export function BillingGenerator({
  charges,
  units,
  rounding,
  previewAction = previewBillingBillsAction,
  generateAction = generateBillingBillsAction,
}: {
  charges: ChargeType[];
  units: GeneratorUnit[];
  rounding: 'paise' | 'rupee';
  previewAction?: PreviewAction;
  generateAction?: GenerateAction;
}) {
  const { locale, translate: t } = useUiTranslator();
  const router = useRouter();
  const [periodStart, setPeriodStart] = useState(currentPeriod);
  const [unitIds, setUnitIds] = useState<string[]>([]);
  const [chargeTypeIds, setChargeTypeIds] = useState<string[]>(
    charges.map(({ id }) => id),
  );
  const [customAmounts, setCustomAmounts] = useState<Record<string, string>>(
    {},
  );
  const [step, setStep] = useState(1);
  const [input, setInput] = useState<GeneratorInput | null>(null);
  const [preview, setPreview] = useState<BillingPreview | null>(null);
  const [result, setResult] = useState<ServerActionResult<unknown> | null>(
    null,
  );
  const [confirming, setConfirming] = useState(false);
  const [pending, startTransition] = useTransition();

  function toggleValue(
    value: string,
    current: string[],
    setCurrent: (next: string[]) => void,
  ) {
    setCurrent(
      current.includes(value)
        ? current.filter((item) => item !== value)
        : [...current, value],
    );
    setPreview(null);
    setInput(null);
    setResult(null);
  }

  function selectedInput(): GeneratorInput {
    return {
      periodStart,
      unitIds,
      chargeTypeIds,
      customAmounts: unitIds.flatMap((unitId) =>
        chargeTypeIds.flatMap((chargeTypeId) => {
          const charge = charges.find((item) => item.id === chargeTypeId);
          const amountRupees = customAmounts[`${unitId}:${chargeTypeId}`] ?? '';
          return charge?.method === 'custom' && amountRupees !== ''
            ? [{ unitId, chargeTypeId, amountRupees }]
            : [];
        }),
      ),
    };
  }

  function showPreview() {
    if (pending) return;
    const nextInput = selectedInput();
    const formData = new FormData();
    formData.set('input', JSON.stringify(nextInput));
    setResult(null);
    startTransition(async () => {
      try {
        const next = await previewAction(formData);
        setResult(next);
        if (next.ok && next.data) {
          setInput(nextInput);
          setPreview(next.data);
          setStep(3);
        }
      } catch {
        setResult({
          ok: false,
          code: 'INTEGRATION_FAILED',
          message:
            'The preview could not be loaded. Check your connection and retry.',
        });
      }
    });
  }

  function generate() {
    if (!input || !preview || pending) return;
    const formData = new FormData();
    formData.set('input', JSON.stringify(input));
    formData.set('previewHash', preview.preview_hash);
    setConfirming(false);
    startTransition(async () => {
      try {
        const next = await generateAction(formData);
        setResult(next);
        if (next.ok) {
          if (next.data) {
            router.push(`/admin/billing/generate/${next.data.job_id}/complete`);
          } else {
            setPreview(null);
            setInput(null);
            setStep(1);
            router.refresh();
          }
        } else {
          setStep(3);
        }
      } catch {
        setResult({
          ok: false,
          code: 'INTEGRATION_FAILED',
          message:
            'Bill generation could not be confirmed. Refresh and review before retrying.',
        });
        setStep(3);
      }
    });
  }

  const selectedCustomCharges = charges.filter(
    (charge) => chargeTypeIds.includes(charge.id) && charge.method === 'custom',
  );

  return (
    <section className="grid gap-space-5">
      <header className="grid gap-space-2">
        <h1 className="text-title font-semibold">{t('Generate Bills')}</h1>
        <p className="text-body text-ink-muted">
          {t(
            'Review every amount before publishing. Published bills are immutable; corrections use ledger entries.',
          )}
        </p>
      </header>
      <GeneratorMessage result={result} />
      <ol aria-label={t('Bill generation steps')} className="grid gap-space-2">
        {['Billing period', 'Units and charges', 'Review', 'Generate'].map(
          (label, index) => (
            <li
              aria-current={step === index + 1 ? 'step' : undefined}
              className={
                step === index + 1 ? 'font-semibold text-ink' : 'text-ink-muted'
              }
              key={label}
            >
              {index + 1}. {t(label)}
            </li>
          ),
        )}
      </ol>
      <BillingGeneratorSelection
        step={step}
        periodStart={periodStart}
        setPeriodStart={setPeriodStart}
        unitIds={unitIds}
        setUnitIds={setUnitIds}
        chargeTypeIds={chargeTypeIds}
        setChargeTypeIds={setChargeTypeIds}
        customAmounts={customAmounts}
        setCustomAmounts={setCustomAmounts}
        charges={charges}
        units={units}
        selectedCustomCharges={selectedCustomCharges}
        setPreview={setPreview}
        setInput={setInput}
        setStep={setStep}
        pending={pending}
        showPreview={showPreview}
        toggleValue={toggleValue}
      />
      <BillingGeneratorPreview
        preview={preview}
        step={step}
        rounding={rounding}
        pending={pending}
        setStep={setStep}
        setConfirming={setConfirming}
      />
      <ConfirmDialog
        actionLabel={t('Generate Bills')}
        description={
          preview
            ? t(
                '{count} new charge lines, totaling {amount}, due on {date}. Residents in selected units will be notified.',
                {
                  count: preview.new_line_count,
                  amount: billingMoney(preview.new_total_paise, locale),
                  date: billingDate(preview.due_date, locale),
                },
              )
            : t('Review the bill preview before generating.')
        }
        id="billing-generate-confirm"
        loading={pending}
        onConfirm={generate}
        onOpenChange={setConfirming}
        open={confirming}
        title={t('Publish These Bills?')}
        variant="primary"
      />
    </section>
  );
}
