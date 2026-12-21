// Link and explain permitted AMC stop and vendor order/invoice evidence.
'use client';

import { linkRepairEvidenceAction } from '@/app/(resident)/requests/actions';
import { useUiTranslator } from '@/components/ui/language';
import { Card } from '@/components/ui/record-display';
import type { RepairDetail } from '@/modules/service-requests/schemas/repair-validation';
import { useId, useState } from 'react';
import { ServiceRequestActionForm } from './action-form';

type SourceChoices = {
  amc: { id: string; title: string; contract: string }[];
  vendor_lines: {
    id: string;
    title: string;
    order_number: string;
    invoices: {
      allocation_id: string;
      invoice_number: string;
      amount_paise: number;
    }[];
  }[];
};

export function RepairEvidence({
  repair,
  choices,
}: {
  repair: RepairDetail;
  choices: SourceChoices;
}) {
  const { translate: t } = useUiTranslator();
  const prefix = useId();
  const [kind, setKind] = useState<'amc_stop' | 'vendor_order_line'>(
    choices.amc.length ? 'amc_stop' : 'vendor_order_line',
  );
  const [lineId, setLineId] = useState('');
  const selectedLine = choices.vendor_lines.find(({ id }) => id === lineId);
  const className =
    'min-h-12 w-full min-w-0 rounded-md border border-rule-strong bg-surface px-space-3';

  return (
    <Card className="min-w-0" title={t('Repair Source Evidence')}>
      {choices.amc.length || choices.vendor_lines.length ? (
        <ServiceRequestActionForm
          action={linkRepairEvidenceAction}
          idempotent
          input={(formData) => ({
            repairId: repair.id,
            sourceKind: kind,
            sourceId: String(formData.get('sourceId') ?? ''),
            invoiceAllocationId:
              kind === 'vendor_order_line'
                ? String(formData.get('invoiceAllocationId') ?? '') || null
                : null,
            expectedVersion: repair.version,
          })}
          submitLabel={t('Link Source Evidence')}
        >
          <label className="grid gap-space-1" htmlFor={`${prefix}-kind`}>
            {t('Source Type')}
            <select
              className={className}
              id={`${prefix}-kind`}
              onChange={(event) =>
                setKind(
                  event.currentTarget.value as 'amc_stop' | 'vendor_order_line',
                )
              }
              value={kind}
            >
              {choices.amc.length ? (
                <option value="amc_stop">{t('AMC Service Stop')}</option>
              ) : null}
              {choices.vendor_lines.length ? (
                <option value="vendor_order_line">
                  {t('Vendor Order Line')}
                </option>
              ) : null}
            </select>
          </label>
          <label className="grid gap-space-1" htmlFor={`${prefix}-source`}>
            {t('Permitted Source')}
            <select
              className={className}
              defaultValue=""
              id={`${prefix}-source`}
              name="sourceId"
              onChange={(event) => setLineId(event.currentTarget.value)}
              required
            >
              <option value="">{t('Choose a Source')}</option>
              {kind === 'amc_stop'
                ? choices.amc.map((source) => (
                    <option key={source.id} value={source.id}>
                      {source.contract} · {source.title}
                    </option>
                  ))
                : choices.vendor_lines.map((source) => (
                    <option key={source.id} value={source.id}>
                      {source.order_number} · {source.title}
                    </option>
                  ))}
            </select>
          </label>
          {kind === 'vendor_order_line' ? (
            <label className="grid gap-space-1" htmlFor={`${prefix}-invoice`}>
              {t('Matched Invoice Evidence (Optional)')}
              <select
                className={className}
                defaultValue=""
                id={`${prefix}-invoice`}
                name="invoiceAllocationId"
              >
                <option value="">{t('Not checked yet')}</option>
                {selectedLine?.invoices.map((invoice) => (
                  <option
                    key={invoice.allocation_id}
                    value={invoice.allocation_id}
                  >
                    {invoice.invoice_number} · ₹{invoice.amount_paise / 100}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <p className="text-caption text-ink-muted">
            {t(
              'Linking evidence does not change AMC, vendor, expense, payment or stock status. Missing source data stays Not checked.',
            )}
          </p>
        </ServiceRequestActionForm>
      ) : (
        <p className="text-body text-ink-muted">
          {t(
            'No permitted AMC stop or vendor order line is currently available.',
          )}
        </p>
      )}
      {repair.sources.length ? (
        <ul className="grid gap-space-3">
          {repair.sources.map((source) => (
            <li
              className="grid gap-space-1 rounded-md border border-rule p-space-3"
              key={source.id}
            >
              <p className="text-body-strong">
                {source.title} ·{' '}
                {source.source_kind === 'amc_stop'
                  ? t('AMC Stop')
                  : t('Vendor Order Line')}
              </p>
              <p className="text-caption text-ink-muted">
                {!source.source_available
                  ? t('Not checked: source unavailable')
                  : source.source_changed
                    ? t('Source changed — review required')
                    : t('Source basis unchanged')}
              </p>
              {source.source_kind === 'vendor_order_line' ? (
                <p className="text-caption text-ink-muted">
                  {!source.invoice_available
                    ? t('Invoice: Not checked')
                    : source.invoice_changed
                      ? t('Invoice evidence changed — review required')
                      : `${t('Invoice')} ${source.invoice_number} · ₹${(source.invoice_amount_paise ?? 0) / 100}`}
                </p>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </Card>
  );
}
