// Review and save audited society payment-account details.
'use client';

import { useRef, useState, useTransition } from 'react';
import type { FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/dialog';
import { TextInput } from '@/components/ui/text-input';
import { useUiTranslator } from '@/components/ui/language';
import {
  paymentDetailsInputSchema,
  type PaymentDetails,
} from '@/modules/billing/schemas/validation';
import type { ServerActionResult } from '@/core/actions/server-action';
import { BillingQrUpload } from './qr-upload';
import {
  ActionMessage,
  validationResult,
  type PaymentAction,
} from './setup-shared';
export function PaymentSettingsForm({
  action,
  details,
  onDirtyChange,
  onSaved,
  societyId,
}: {
  action: PaymentAction;
  details: PaymentDetails | null;
  onDirtyChange: (dirty: boolean) => void;
  onSaved: (message: string) => void;
  societyId: string;
}) {
  const { translate: t, translateFeedback } = useUiTranslator();
  const [qrPath, setQrPath] = useState(details?.qr_path ?? null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState(false);
  const [result, setResult] = useState<ServerActionResult<unknown> | null>(
    null,
  );
  const [confirmation, setConfirmation] = useState<FormData | null>(null);
  const [pending, startTransition] = useTransition();
  const feedbackRef = useRef<HTMLDivElement>(null);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || uploading || uploadError) return;
    const data = new FormData(event.currentTarget);
    const parsed = paymentDetailsInputSchema.safeParse({
      upiId: data.get('upiId'),
      payeeName: data.get('payeeName'),
      qrPath,
      expectedUpdatedAt: details?.updated_at ?? null,
    });
    if (!parsed.success) {
      setResult(validationResult(parsed.error));
      requestAnimationFrame(() => feedbackRef.current?.focus());
      return;
    }
    data.set('qrPath', qrPath ?? '');
    data.set('expectedUpdatedAt', details?.updated_at ?? '');
    setConfirmation(data);
  }

  function save() {
    if (!confirmation || pending) return;
    const data = confirmation;
    startTransition(async () => {
      try {
        const next = await action(data);
        if (next.ok) {
          setResult(null);
          setConfirmation(null);
          onDirtyChange(false);
          onSaved(next.message ?? 'Payment details saved.');
        } else {
          setResult(next);
          setConfirmation(null);
          requestAnimationFrame(() => feedbackRef.current?.focus());
        }
      } catch {
        setConfirmation(null);
        setResult({
          ok: false,
          code: 'INTEGRATION_FAILED',
          message:
            'Could not reach the server. The save may have completed; refresh and review before retrying. Your entered details remain here.',
        });
        requestAnimationFrame(() => feedbackRef.current?.focus());
      }
    });
  }

  return (
    <>
      <form
        className="grid gap-space-4"
        onChange={() => onDirtyChange(true)}
        onSubmit={submit}
      >
        <div ref={feedbackRef} tabIndex={-1}>
          <ActionMessage result={result} />
        </div>
        <fieldset
          className="grid gap-space-4"
          disabled={pending || confirmation !== null}
        >
          <TextInput
            autoCapitalize="none"
            autoComplete="off"
            defaultValue={details?.upi_id ?? ''}
            error={
              result && !result.ok && result.fieldErrors?.upiId
                ? translateFeedback(result.fieldErrors.upiId)
                : undefined
            }
            helpText={t(
              'Format: name@handle, for example society@bank. Check the account in your banking app.',
            )}
            id="billing-upi-id"
            label={t('Society UPI ID')}
            maxLength={100}
            minLength={5}
            name="upiId"
            required
            spellCheck={false}
          />
          <TextInput
            defaultValue={details?.payee_name ?? ''}
            error={
              result && !result.ok && result.fieldErrors?.payeeName
                ? translateFeedback(result.fieldErrors.payeeName)
                : undefined
            }
            id="billing-payee-name"
            label={t('Payee name')}
            maxLength={100}
            minLength={2}
            name="payeeName"
            required
          />
          <BillingQrUpload
            initialPath={details?.qr_path ?? null}
            onChange={(path) => {
              setQrPath(path);
              onDirtyChange(true);
            }}
            onErrorChange={setUploadError}
            onUploadingChange={(active) => {
              setUploading(active);
              if (active) onDirtyChange(true);
            }}
            societyId={societyId}
          />
          <Button
            disabled={uploading || uploadError}
            loading={pending || uploading}
            type="submit"
          >
            {t('Review Payment Details')}
          </Button>
        </fieldset>
      </form>
      <ConfirmDialog
        actionLabel={t('Save Payment Details')}
        description={
          <div className="grid gap-space-2">
            <p>
              {t(
                'Residents will pay this society account directly. Check the UPI ID, payee name and QR image carefully.',
              )}
            </p>
            <p className="break-all font-semibold">
              {String(confirmation?.get('upiId') ?? '')}
            </p>
            <p>{String(confirmation?.get('payeeName') ?? '')}</p>
            <p>
              {t(
                'Every change is recorded. All administrators and committee members will be notified.',
              )}
            </p>
          </div>
        }
        id="billing-payment-details-confirm"
        loading={pending}
        onConfirm={save}
        onOpenChange={(open) => {
          if (!open) setConfirmation(null);
        }}
        open={confirmation !== null}
        title={t('Change society payment details?')}
        variant="primary"
      />
    </>
  );
}
