// Edit, renew and terminate vendor contracts.
'use client';
import { useId, useState } from 'react';
import { VENDOR_PAYMENT_FREQUENCIES } from '@/modules/vendor/schemas/register-common';
import {
  vendorContractInputSchema,
  vendorContractRenewInputSchema,
  vendorContractTerminateInputSchema,
} from '@/modules/vendor/schemas/register-inputs';
import type { VendorContract } from '@/modules/vendor/schemas/register-read-models';
import { paiseToRupeesInput } from '@/modules/vendor/server/presentation';
import { CheckboxInput } from '@/components/ui/choice-controls';
import { ModuleActionForm } from '@/components/ui/module-action-form';
import { SelectInput } from '@/components/ui/select-input';
import { AmountInput, TextAreaInput } from '@/components/ui/specialized-inputs';
import { TextInput } from '@/components/ui/text-input';
import { VendorFilePicker } from './file-controls';
import {
  FREQUENCY_LABELS,
  optionalInteger,
  optionalRupees,
  rupeesOrZero,
  shiftDate,
  text,
  type VendorOption,
} from './register-shared';
import type { VendorActions } from './shared';
import { useVendorPresentation } from './presentation';

export function ContractForm({
  mode,
  contract,
  vendors,
  vendorId,
  today,
  actions,
}: {
  mode: 'new' | 'edit' | 'renew';
  contract?: VendorContract;
  vendors?: VendorOption[];
  vendorId?: string;
  today: string;
  actions: VendorActions;
}) {
  const { t } = useVendorPresentation();
  const id = useId();
  const [uploaded, setUploaded] = useState<string | null>(null);
  const [removeCurrent, setRemoveCurrent] = useState(false);
  const source = contract;
  const startDefault =
    mode === 'edit' && source
      ? source.start_date
      : mode === 'renew' && source
        ? shiftDate(source.end_date, 1)
        : today;
  const endDefault =
    mode === 'edit' && source
      ? source.end_date
      : mode === 'renew'
        ? shiftDate(startDefault, -1, 1)
        : '';
  const currentDocument =
    mode === 'edit' && source && !removeCurrent ? source.document_path : null;
  const terms = (form: FormData) => ({
    scope: text(form, 'scope'),
    startDate: text(form, 'startDate'),
    endDate: text(form, 'endDate'),
    annualValuePaise: rupeesOrZero(form, 'annualValue', 'annualValuePaise'),
    paymentFrequency: text(form, 'paymentFrequency'),
    autoRenew: form.get('autoRenew') === 'on',
    noticeDays: optionalInteger(form, 'noticeDays'),
    documentPath: uploaded ?? currentDocument,
    defaultSanctionedDays: optionalInteger(form, 'defaultSanctionedDays'),
    deductionPerDayPaise: optionalRupees(
      form,
      'deductionPerDay',
      'deductionPerDayPaise',
    ),
  });
  const pickVendor = mode === 'new' && !vendorId;
  return (
    <ModuleActionForm
      action={mode === 'renew' ? actions.renewContract : actions.saveContract}
      idempotent={mode !== 'edit'}
      submitLabel={t(
        mode === 'renew'
          ? 'Save renewal'
          : mode === 'edit'
            ? 'Save contract'
            : 'Add contract',
      )}
      input={(form, clientRequestId) =>
        mode === 'renew'
          ? vendorContractRenewInputSchema.parse({
              predecessorId: source?.id,
              ...terms(form),
              clientRequestId,
            })
          : vendorContractInputSchema.parse({
              contractId: source && mode === 'edit' ? source.id : null,
              vendorId:
                mode === 'edit'
                  ? (source?.vendor_id ?? null)
                  : (vendorId ?? (text(form, 'vendorId') || null)),
              ...terms(form),
              expectedVersion:
                source && mode === 'edit' ? source.version : null,
              clientRequestId,
            })
      }
    >
      {pickVendor ? (
        <SelectInput
          id={`${id}-vendor`}
          name="vendorId"
          label={t('Vendor')}
          required
          defaultValue=""
          options={[
            { value: '', label: t('Choose a vendor') },
            ...(vendors ?? []).map((vendor) => ({
              value: vendor.id,
              label: vendor.name,
            })),
          ]}
        />
      ) : null}
      <TextAreaInput
        id={`${id}-scope`}
        name="scope"
        label={t('Scope')}
        helpText={t('What the vendor provides, for example Security staff.')}
        required
        maxLength={500}
        defaultValue={source?.scope ?? ''}
      />
      <TextInput
        id={`${id}-start`}
        name="startDate"
        type="date"
        label={t('Start date')}
        required
        defaultValue={startDefault}
      />
      <TextInput
        id={`${id}-end`}
        name="endDate"
        type="date"
        label={t('End date')}
        required
        defaultValue={endDefault}
      />
      <AmountInput
        id={`${id}-value`}
        name="annualValue"
        label={t('Annual value')}
        required
        defaultValue={
          source ? paiseToRupeesInput(source.annual_value_paise) : ''
        }
      />
      <SelectInput
        id={`${id}-frequency`}
        name="paymentFrequency"
        label={t('Payment frequency')}
        required
        defaultValue={source?.payment_frequency ?? 'monthly'}
        options={VENDOR_PAYMENT_FREQUENCIES.map((value) => ({
          value,
          label: t(FREQUENCY_LABELS[value]),
        }))}
      />
      <CheckboxInput
        id={`${id}-auto`}
        name="autoRenew"
        label={t('Auto-renews')}
        defaultChecked={source?.auto_renew ?? false}
      />
      <TextInput
        id={`${id}-notice`}
        name="noticeDays"
        type="number"
        min={0}
        max={365}
        label={t('Notice period in days (optional)')}
        defaultValue={source?.notice_days?.toString() ?? ''}
      />
      <TextInput
        id={`${id}-sanctioned`}
        name="defaultSanctionedDays"
        type="number"
        min={1}
        max={31}
        label={t('Default sanctioned days (optional)')}
        helpText={t('For agency staff checks, for example 26 days a month.')}
        defaultValue={source?.default_sanctioned_days?.toString() ?? ''}
      />
      <AmountInput
        id={`${id}-deduction`}
        name="deductionPerDay"
        label={t('Deduction per missing day (optional)')}
        defaultValue={
          source?.deduction_per_day_paise
            ? paiseToRupeesInput(source.deduction_per_day_paise)
            : ''
        }
      />
      {mode === 'edit' && source?.document_path ? (
        <CheckboxInput
          id={`${id}-remove`}
          label={t('Remove the current contract document')}
          checked={removeCurrent}
          onChange={(event) => setRemoveCurrent(event.currentTarget.checked)}
        />
      ) : null}
      <VendorFilePicker
        label={t(
          mode === 'edit' && source?.document_path
            ? 'Replace contract document (optional)'
            : 'Contract document (optional)',
        )}
        prepareUpload={actions.prepareDocumentUpload}
        request={actions.uploadRequest}
        onChange={setUploaded}
      />
    </ModuleActionForm>
  );
}

export function TerminateForm({
  contract,
  today,
  actions,
}: {
  contract: VendorContract;
  today: string;
  actions: VendorActions;
}) {
  const { t } = useVendorPresentation();
  const id = useId();
  const defaultDate =
    today < contract.start_date
      ? contract.start_date
      : today > contract.end_date
        ? contract.end_date
        : today;
  return (
    <ModuleActionForm
      action={actions.terminateContract}
      submitLabel={t('End contract early')}
      confirmMessage={t(
        'End this contract early? It stays in the register with the reason.',
      )}
      input={(form) =>
        vendorContractTerminateInputSchema.parse({
          contractId: contract.id,
          terminatedOn: text(form, 'terminatedOn'),
          reason: text(form, 'reason'),
          expectedVersion: contract.version,
        })
      }
    >
      <TextInput
        id={`${id}-date`}
        name="terminatedOn"
        type="date"
        label={t('End date')}
        min={contract.start_date}
        max={contract.end_date}
        required
        defaultValue={defaultDate}
      />
      <TextAreaInput
        id={`${id}-reason`}
        name="reason"
        label={t('Reason for ending early')}
        helpText={t('This reason is recorded in the audit log.')}
        required
        maxLength={500}
      />
    </ModuleActionForm>
  );
}

export function contractChip(status: VendorContract['status']) {
  return status === 'terminated'
    ? ('contract.terminated' as const)
    : (`amc.${status}` as const);
}
