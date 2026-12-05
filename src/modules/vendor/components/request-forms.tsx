// Edit quotes, quote-rule overrides and request decision reasons.
'use client';
import { useId, useState } from 'react';
import {
  vendorQuoteInputSchema,
  vendorQuoteOverrideInputSchema,
} from '@/modules/vendor/schemas/vendor-inputs';
import type { VendorRequestDetail } from '@/modules/vendor/schemas/vendor-read-models';
import { Banner } from '@/components/ui/feedback';
import { ModuleActionForm } from '@/components/ui/module-action-form';
import { SelectInput } from '@/components/ui/select-input';
import { AmountInput, TextAreaInput } from '@/components/ui/specialized-inputs';
import { VendorFilePicker } from './file-controls';
import { VendorQuickAction, type VendorActions } from './shared';
import { readRupees } from './workspace-forms';
import { useVendorPresentation } from './presentation';

export function QuoteForm({
  detail,
  actions,
}: {
  detail: VendorRequestDetail;
  actions: VendorActions;
}) {
  const { t } = useVendorPresentation();
  const id = useId();
  const [path, setPath] = useState<string | null>(null);
  const [selectedVendorId, setSelectedVendorId] = useState('');
  const quoted = new Set(detail.quotes.map((quote) => quote.vendor_id));
  const vendors = detail.vendors.filter((vendor) => !quoted.has(vendor.id));
  const selectedVendor = vendors.find(
    (vendor) => vendor.id === selectedVendorId,
  );
  if (vendors.length === 0) {
    return (
      <p className="text-body text-ink-muted">
        {t(
          'Every active vendor has quoted. An admin can add vendors from the Vendors list.',
        )}
      </p>
    );
  }
  return (
    <ModuleActionForm
      action={actions.addQuote}
      idempotent
      submitLabel={t('Add Quote')}
      input={(form, clientRequestId) =>
        vendorQuoteInputSchema.parse({
          purchaseRequestId: detail.request.id,
          vendorId: form.get('vendorId'),
          amountPaise: readRupees(form, 'amount', 'amountPaise'),
          note: String(form.get('note') ?? ''),
          filePath: path,
          clientRequestId,
        })
      }
    >
      <SelectInput
        id={`${id}-vendor`}
        name="vendorId"
        label={t('Vendor')}
        required
        onChange={(event) => setSelectedVendorId(event.currentTarget.value)}
        options={vendors.map((vendor) => ({
          value: vendor.id,
          label: vendor.blacklisted
            ? `${vendor.name} · ${t('Blacklisted')}`
            : vendor.name,
        }))}
      />
      {selectedVendor?.blacklisted ? (
        <Banner tone="warning" title={t('Blacklisted Vendor')}>
          <p>
            {t(
              'This quote can still be added, but review the blacklist reason before continuing.',
            )}
          </p>
          <p>{selectedVendor.blacklist_reason}</p>
        </Banner>
      ) : null}
      <AmountInput
        id={`${id}-amount`}
        name="amount"
        label={t('Quoted Amount')}
        required
      />
      <TextAreaInput
        id={`${id}-note`}
        name="note"
        label={t('Note (Optional)')}
        maxLength={500}
      />
      <VendorFilePicker
        label={t('Quote File (Optional)')}
        prepareUpload={actions.prepareQuoteUpload}
        request={actions.uploadRequest}
        onChange={setPath}
      />
    </ModuleActionForm>
  );
}

export function OverrideForm({
  detail,
  actions,
}: {
  detail: VendorRequestDetail;
  actions: VendorActions;
}) {
  const { t } = useVendorPresentation();
  const request = detail.request;
  if (request.quote_override_reason) {
    return (
      <VendorQuickAction
        action={actions.overrideRule}
        input={{
          purchaseRequestId: request.id,
          reason: null,
          expectedVersion: request.version,
        }}
        label={t('Remove the Override')}
      />
    );
  }
  return (
    <ModuleActionForm
      action={actions.overrideRule}
      submitLabel={t('Override the Quote Rule')}
      confirmMessage={t(
        'Override the quote rule for this request? Your reason is recorded in the audit log.',
      )}
      confirmReason={{
        field: 'reason',
        helpText: t('For example: only one supplier stocks this part.'),
        label: t('Reason for Overriding'),
        maxLength: 500,
        minLength: 5,
      }}
      confirmVariant="primary"
      input={(form) =>
        vendorQuoteOverrideInputSchema.parse({
          purchaseRequestId: request.id,
          reason: String(form.get('reason') ?? ''),
          expectedVersion: request.version,
        })
      }
    >
      {null}
    </ModuleActionForm>
  );
}

export function ReasonForm({
  label,
  submitLabel,
  confirmMessage,
  required,
  action,
  parse,
}: {
  label: string;
  submitLabel: string;
  confirmMessage: string;
  required: boolean;
  action: VendorActions['reject'];
  parse: (reason: string) => unknown;
}) {
  const id = useId();
  return (
    <ModuleActionForm
      action={action}
      submitLabel={submitLabel}
      confirmMessage={confirmMessage}
      confirmReason={
        required
          ? {
              field: 'reason',
              label,
              maxLength: 500,
            }
          : undefined
      }
      input={(form) => parse(String(form.get('reason') ?? ''))}
    >
      {required ? null : (
        <TextAreaInput
          id={`${id}-reason`}
          name="reason"
          label={label}
          maxLength={500}
        />
      )}
    </ModuleActionForm>
  );
}
