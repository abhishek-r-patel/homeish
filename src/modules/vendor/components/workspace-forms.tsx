// Edit vendors, purchase requests and vendor approval settings.
'use client';
import { useId } from 'react';
import { z } from 'zod';
import { ValidationError } from '@/core/errors';
import {
  VENDOR_APPROVALS_MAX,
  VENDOR_QUOTES_MAX,
} from '@/modules/vendor/schemas/common';
import {
  vendorInputSchema,
  vendorRequestInputSchema,
  vendorSettingsInputSchema,
} from '@/modules/vendor/schemas/vendor-inputs';
import type {
  VendorDetail,
  VendorWorkspace,
} from '@/modules/vendor/schemas/vendor-read-models';
import {
  paiseToRupeesInput,
  rupeesToPaise,
} from '@/modules/vendor/server/presentation';
import { ModuleActionForm } from '@/components/ui/module-action-form';
import { SelectInput } from '@/components/ui/select-input';
import { AmountInput, TextAreaInput } from '@/components/ui/specialized-inputs';
import { TextInput } from '@/components/ui/text-input';
import type { VendorActions } from './shared';
import { useVendorPresentation } from './presentation';

export function readRupees(form: FormData, name: string, field: string) {
  const paise = rupeesToPaise(String(form.get(name) ?? ''));
  if (paise === null || paise < 1) {
    throw new ValidationError({
      [field]: 'Enter an amount in rupees, for example 25000 or 1250.50.',
    });
  }
  return paise;
}

export function VendorForm({
  vendor,
  actions,
  onSaved,
}: {
  vendor: VendorDetail['vendor'] | null;
  actions: VendorActions;
  onSaved?: (id: string) => void;
}) {
  const { t } = useVendorPresentation();
  const id = useId();
  const text = (form: FormData, name: string) => String(form.get(name) ?? '');
  return (
    <ModuleActionForm
      action={actions.saveVendor}
      idempotent
      submitLabel={t(vendor ? 'Save vendor' : 'Add vendor')}
      onSaved={(data) => {
        const saved = z.uuid().safeParse(data);
        if (saved.success) onSaved?.(saved.data);
      }}
      input={(form, clientRequestId) =>
        vendorInputSchema.parse({
          vendorId: vendor?.id ?? null,
          name: text(form, 'name'),
          category: text(form, 'category'),
          contactPerson: text(form, 'contactPerson'),
          phone: text(form, 'phone'),
          email: text(form, 'email'),
          gstin: text(form, 'gstin'),
          pan: text(form, 'pan'),
          paymentTermsDays:
            text(form, 'paymentTermsDays').trim() === ''
              ? null
              : Number(form.get('paymentTermsDays')),
          onboardedDate: text(form, 'onboardedDate'),
          notes: text(form, 'notes'),
          expectedVersion: vendor?.version ?? null,
          clientRequestId,
        })
      }
    >
      <TextInput
        id={`${id}-name`}
        name="name"
        label={t('Vendor name')}
        required
        maxLength={120}
        defaultValue={vendor?.name}
        autoComplete="organization"
      />
      <TextInput
        id={`${id}-category`}
        name="category"
        label={t('Category')}
        helpText={t('For example Plumbing, Electrical or Housekeeping.')}
        required
        maxLength={60}
        defaultValue={vendor?.category}
        autoComplete="off"
      />
      <TextInput
        id={`${id}-contact`}
        name="contactPerson"
        label={t('Contact person (optional)')}
        maxLength={120}
        defaultValue={vendor?.contact_person ?? ''}
        autoComplete="off"
      />
      <TextInput
        id={`${id}-phone`}
        name="phone"
        label={t('Phone (optional)')}
        type="tel"
        inputMode="tel"
        maxLength={20}
        defaultValue={vendor?.phone ?? ''}
        autoComplete="off"
      />
      <TextInput
        id={`${id}-email`}
        name="email"
        label={t('Email (optional)')}
        type="email"
        maxLength={254}
        defaultValue={vendor?.email ?? ''}
        autoComplete="off"
      />
      <TextInput
        id={`${id}-gstin`}
        name="gstin"
        label={t('GSTIN (optional)')}
        helpText={t('15 characters, for example 27ABCDE1234F1Z5.')}
        maxLength={20}
        defaultValue={vendor?.gstin ?? ''}
        autoComplete="off"
        className="uppercase"
      />
      <TextInput
        id={`${id}-pan`}
        name="pan"
        label={t('PAN (optional)')}
        helpText={t(
          'Enter the 10-character Indian PAN. It is stored uppercase.',
        )}
        maxLength={10}
        defaultValue={vendor?.pan ?? ''}
        autoComplete="off"
        className="uppercase"
      />
      <TextInput
        id={`${id}-payment-terms`}
        name="paymentTermsDays"
        label={t('Payment terms in days (optional)')}
        helpText={t(
          'Use 0 for due immediately, or leave blank for the five-day bill default.',
        )}
        type="number"
        min={0}
        max={365}
        step={1}
        defaultValue={
          vendor?.payment_terms_days === null ||
          vendor?.payment_terms_days === undefined
            ? ''
            : String(vendor.payment_terms_days)
        }
      />
      <TextInput
        id={`${id}-onboarded-date`}
        name="onboardedDate"
        label={t('Onboarded date (optional)')}
        type="date"
        defaultValue={vendor?.onboarded_date ?? ''}
      />
      <TextAreaInput
        id={`${id}-notes`}
        name="notes"
        label={t('Notes (optional)')}
        maxLength={1000}
        defaultValue={vendor?.notes ?? ''}
      />
    </ModuleActionForm>
  );
}

export function SettingsForm({
  workspace,
  actions,
}: {
  workspace: VendorWorkspace & { can_edit_settings?: boolean };
  actions: VendorActions;
}) {
  const { t } = useVendorPresentation();
  const id = useId();
  const settings = workspace.settings;
  const counts = (min: number, max: number) =>
    Array.from({ length: max - min + 1 }, (_, index) => {
      const value = String(min + index);
      return { value, label: value };
    });
  return (
    <ModuleActionForm
      action={actions.saveSettings}
      submitLabel={t('Save approval settings')}
      input={(form) =>
        vendorSettingsInputSchema.parse({
          quoteThresholdPaise:
            String(form.get('threshold') ?? '').trim() === '0'
              ? 0
              : readRupees(form, 'threshold', 'quoteThresholdPaise'),
          quotesAboveThreshold: Number(form.get('quotes')),
          approvalsRequired: Number(form.get('approvals')),
        })
      }
    >
      <AmountInput
        id={`${id}-threshold`}
        name="threshold"
        label={t('Quote threshold')}
        helpText={t('Below this amount one quote is enough.')}
        required
        defaultValue={paiseToRupeesInput(settings.quote_threshold_paise)}
      />
      <SelectInput
        id={`${id}-quotes`}
        name="quotes"
        label={t('Quotes needed at or above the threshold')}
        required
        defaultValue={String(settings.quotes_above_threshold)}
        options={counts(1, VENDOR_QUOTES_MAX)}
      />
      <SelectInput
        id={`${id}-approvals`}
        name="approvals"
        label={t('Approvals needed')}
        helpText={t(
          'Distinct admin or committee members. With 0, an admin approves alone. The person who raised a request never approves it.',
        )}
        required
        defaultValue={String(settings.approvals_required)}
        options={counts(0, VENDOR_APPROVALS_MAX)}
      />
    </ModuleActionForm>
  );
}

export function PurchaseRequestForm({
  request,
  actions,
  onSaved,
}: {
  request: {
    id: string;
    title: string;
    description: string | null;
    category: string | null;
    estimated_amount_paise: number;
    version: number;
  } | null;
  actions: VendorActions;
  onSaved?: (id: string) => void;
}) {
  const { t } = useVendorPresentation();
  const id = useId();
  return (
    <ModuleActionForm
      action={actions.saveRequest}
      idempotent
      submitLabel={t(request ? 'Save request' : 'Create draft request')}
      onSaved={(data) => {
        const saved = z.uuid().safeParse(data);
        if (saved.success) onSaved?.(saved.data);
      }}
      input={(form, clientRequestId) =>
        vendorRequestInputSchema.parse({
          purchaseRequestId: request?.id ?? null,
          title: String(form.get('title') ?? ''),
          description: String(form.get('description') ?? ''),
          category: String(form.get('category') ?? ''),
          estimatedAmountPaise: readRupees(
            form,
            'estimate',
            'estimatedAmountPaise',
          ),
          expectedVersion: request?.version ?? null,
          clientRequestId,
        })
      }
    >
      <TextInput
        id={`${id}-title`}
        name="title"
        label={t('What do you want to buy?')}
        required
        maxLength={120}
        defaultValue={request?.title}
        autoComplete="off"
      />
      <TextAreaInput
        id={`${id}-description`}
        name="description"
        label={t('Details (optional)')}
        maxLength={2000}
        defaultValue={request?.description ?? ''}
      />
      <TextInput
        id={`${id}-category`}
        name="category"
        label={t('Category (optional)')}
        helpText={t(
          'Used to pick the expense category when the request is approved.',
        )}
        maxLength={60}
        defaultValue={request?.category ?? ''}
        autoComplete="off"
      />
      <AmountInput
        id={`${id}-estimate`}
        name="estimate"
        label={t('Estimated amount')}
        required
        defaultValue={
          request ? paiseToRupeesInput(request.estimated_amount_paise) : ''
        }
      />
    </ModuleActionForm>
  );
}
