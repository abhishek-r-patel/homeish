// Record offline money and export Billing reports through admin actions.
'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { DatePicker } from '@/components/ui/date-time-inputs';
import { Dialog } from '@/components/ui/dialog';
import { SelectInput } from '@/components/ui/select-input';
import { AmountInput } from '@/components/ui/specialized-inputs';
import { TextInput } from '@/components/ui/text-input';
import { useUiTranslator } from '@/components/ui/language';
import {
  addBillingFineAction,
  exportBillingReportAction,
  recordBillingPaymentAction,
} from '@/app/(admin)/admin/billing/actions';
import type { BillingReport } from '@/modules/billing/schemas/report-validation';
import {
  ActionResult,
  useBillingAction,
  useBillingFieldError,
} from './action-state';
import { textLinkClass } from './styles';

type UnitOption = { id: string; number: string };

const MODE_OPTIONS = [
  { label: 'Cash', value: 'cash' },
  { label: 'Cheque', value: 'cheque' },
  { label: 'Bank Transfer', value: 'bank_transfer' },
  { label: 'UPI', value: 'upi' },
];

function unitOptions(units: readonly UnitOption[]) {
  return units.map((unit) => ({ label: unit.number, value: unit.id }));
}

export function RecordPaymentButton({
  today,
  units,
}: {
  today: string;
  units: readonly UnitOption[];
}) {
  const { translate: t } = useUiTranslator();
  const fieldError = useBillingFieldError();
  const record = useBillingAction(recordBillingPaymentAction);
  const [open, setOpen] = useState(false);
  const [unitId, setUnitId] = useState('');
  const [amount, setAmount] = useState('');
  const [mode, setMode] = useState('cash');
  const [reference, setReference] = useState('');
  const [paidOn, setPaidOn] = useState(today);
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());

  function reset() {
    setUnitId('');
    setAmount('');
    setMode('cash');
    setReference('');
    setPaidOn(today);
    setRequestId(crypto.randomUUID());
  }

  return (
    <>
      <Button
        onClick={() => {
          record.reset();
          setOpen(true);
        }}
      >
        {t('Record Payment')}
      </Button>
      {record.result?.ok ? <ActionResult result={record.result} /> : null}
      <Dialog
        closeDisabled={record.pending}
        id="billing-record-payment"
        onOpenChange={setOpen}
        open={open}
        title={t('Record Offline Payment')}
      >
        <form
          className="grid gap-space-4"
          onSubmit={(event) => {
            event.preventDefault();
            record.run(
              {
                input: JSON.stringify({
                  unitId,
                  amountRupees: amount,
                  mode,
                  reference: mode === 'cash' ? '' : reference,
                  paidOn,
                  clientRequestId: requestId,
                }),
              },
              () => {
                setOpen(false);
                reset();
              },
            );
          }}
        >
          <SelectInput
            error={fieldError(record.result, 'unitId')}
            id="billing-record-unit"
            label={t('Unit')}
            onChange={(event) => setUnitId(event.currentTarget.value)}
            options={unitOptions(units)}
            placeholder={t('Choose a unit')}
            required
            value={unitId}
          />
          <AmountInput
            error={fieldError(record.result, 'amountRupees')}
            id="billing-record-amount"
            label={t('Amount Received')}
            onChange={(event) => setAmount(event.currentTarget.value)}
            required
            value={amount}
          />
          <SelectInput
            id="billing-record-mode"
            label={t('Payment Mode')}
            onChange={(event) => setMode(event.currentTarget.value)}
            options={MODE_OPTIONS.map((option) => ({
              ...option,
              label: t(option.label),
            }))}
            value={mode}
          />
          {mode !== 'cash' ? (
            <TextInput
              error={fieldError(record.result, 'reference')}
              helpText={t(
                'Cheque number, bank or UPI reference (6 to 30 letters or numbers).',
              )}
              id="billing-record-reference"
              label={t('Reference')}
              maxLength={30}
              onChange={(event) =>
                setReference(event.currentTarget.value.toUpperCase())
              }
              required
              value={reference}
            />
          ) : null}
          <DatePicker
            error={fieldError(record.result, 'paidOn')}
            id="billing-record-date"
            label={t('Paid On')}
            max={today}
            onChange={setPaidOn}
            required
            value={paidOn}
          />
          {record.result && !record.result.ok ? (
            <ActionResult result={record.result} />
          ) : null}
          <div className="flex justify-end gap-space-3">
            <Button
              disabled={record.pending}
              onClick={() => setOpen(false)}
              variant="secondary"
            >
              {t('Close')}
            </Button>
            <Button loading={record.pending} type="submit">
              {t('Record Payment')}
            </Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}

export function AddFineForm({
  today,
  units,
}: {
  today: string;
  units: readonly UnitOption[];
}) {
  const { translate: t } = useUiTranslator();
  const fieldError = useBillingFieldError();
  const fine = useBillingAction(addBillingFineAction);
  const [unitId, setUnitId] = useState('');
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [fineDate, setFineDate] = useState(today);

  return (
    <form
      className="grid max-w-content-narrow gap-space-4"
      onSubmit={(event) => {
        event.preventDefault();
        fine.run({ unitId, amountRupees: amount, reason, fineDate }, () => {
          setUnitId('');
          setAmount('');
          setReason('');
          setFineDate(today);
        });
      }}
    >
      <SelectInput
        error={fieldError(fine.result, 'unitId', 'unit_id')}
        id="billing-fine-unit"
        label={t('Unit')}
        onChange={(event) => setUnitId(event.currentTarget.value)}
        options={unitOptions(units)}
        placeholder={t('Choose a unit')}
        required
        value={unitId}
      />
      <AmountInput
        error={fieldError(fine.result, 'amountRupees', 'amount_paise')}
        id="billing-fine-amount"
        label={t('Fine Amount')}
        onChange={(event) => setAmount(event.currentTarget.value)}
        required
        value={amount}
      />
      <TextInput
        error={fieldError(fine.result, 'reason')}
        helpText={t('Shown to residents on the bill.')}
        id="billing-fine-reason"
        label={t('Reason')}
        maxLength={160}
        onChange={(event) => setReason(event.currentTarget.value)}
        required
        value={reason}
      />
      <DatePicker
        error={fieldError(fine.result, 'fineDate', 'fine_date')}
        id="billing-fine-date"
        label={t('Fine Date')}
        max={today}
        onChange={setFineDate}
        required
        value={fineDate}
      />
      <ActionResult result={fine.result} />
      <div>
        <Button loading={fine.pending} type="submit">
          {t('Add Fine')}
        </Button>
      </div>
    </form>
  );
}

const REPORT_LABELS: Record<BillingReport, string> = {
  dues_by_unit: 'Dues by Unit',
  collections: 'Collections',
  defaulters: 'Defaulters',
  collections_by_mode: 'Collections by Payment Mode',
  block_totals: 'Wing Totals',
  bill_status: 'Bill Status Summary',
  unapplied_credit: 'Unapplied Advance Credit',
};

export function ReportExportButtons({
  from,
  to,
}: {
  from: string;
  to: string;
}) {
  const { translate: t } = useUiTranslator();
  const exporter = useBillingAction(exportBillingReportAction);
  const [running, setRunning] = useState<BillingReport | null>(null);
  const data = exporter.result?.ok ? exporter.result.data : undefined;

  return (
    <div className="grid gap-space-3">
      <div className="flex flex-wrap gap-space-3">
        {(Object.keys(REPORT_LABELS) as BillingReport[]).map((report) => (
          <Button
            disabled={exporter.pending && running !== report}
            key={report}
            loading={exporter.pending && running === report}
            onClick={() => {
              setRunning(report);
              exporter.run({ report, from, to });
            }}
            variant="secondary"
          >
            {t('Export {report} CSV', { report: t(REPORT_LABELS[report]) })}
          </Button>
        ))}
      </div>
      <p className="text-caption text-ink-muted">
        {t('CSV exports remain in English.')}
      </p>
      <ActionResult result={exporter.result} />
      {data ? (
        <a
          className={textLinkClass}
          download
          href={`/api/exports/${data.job_id}`}
        >
          {t(
            data.row_count === 1
              ? 'Download {report} CSV ({count} Row)'
              : 'Download {report} CSV ({count} Rows)',
            { report: t(REPORT_LABELS[data.report]), count: data.row_count },
          )}
        </a>
      ) : null}
    </div>
  );
}
