// Share Billing setup form actions and safe feedback rendering.
'use client';

import type { z } from 'zod';
import type { ServerActionResult } from '@/core/actions/server-action';
import { Banner } from '@/components/ui/feedback';
import { useUiTranslator } from '@/components/ui/language';
import type {
  ChargeType,
  PaymentDetails,
} from '@/modules/billing/schemas/validation';
import { billingSettingsSchema } from '@/modules/billing/schemas/validation';
export type ChargeAction = (
  data: FormData,
) => Promise<ServerActionResult<ChargeType>>;
export type PaymentAction = (
  data: FormData,
) => Promise<ServerActionResult<PaymentDetails>>;
export type SettingsAction = (data: FormData) => Promise<
  ServerActionResult<{
    settings: z.infer<typeof billingSettingsSchema>;
    updated_at: string;
  }>
>;
export type SetupTab = 'charge-types' | 'payment-settings';

export const methodLabels = {
  fixed: 'Fixed per unit',
  per_sqft: 'Per square foot',
  custom: 'Custom per unit',
  percent_of_charge: 'Percentage of Maintenance',
} as const;
export const eligibilityLabels = {
  all: 'All units',
  owner: 'Owner-occupied',
  tenant: 'Tenant-occupied',
} as const;

export function ordinal(day: number): string {
  const mod100 = day % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${day}th`;
  switch (day % 10) {
    case 1:
      return `${day}st`;
    case 2:
      return `${day}nd`;
    case 3:
      return `${day}rd`;
    default:
      return `${day}th`;
  }
}

export function ActionMessage({
  result,
}: {
  result: ServerActionResult<unknown> | null;
}) {
  const { translate: t, translateFeedback } = useUiTranslator();
  if (!result) return null;
  return (
    <Banner tone={result.ok ? 'success' : 'danger'}>
      <p>{result.message ? translateFeedback(result.message) : null}</p>
      {!result.ok && result.fieldErrors ? (
        <ul className="mt-space-2 list-inside list-disc">
          {Object.entries(result.fieldErrors).map(([field, message]) => (
            <li key={field}>{translateFeedback(message)}</li>
          ))}
        </ul>
      ) : null}
      {!result.ok && result.code === 'CONFLICT' ? (
        <p>
          {t(
            'These details changed or the charge name already exists. Refresh and review before saving again.',
          )}
        </p>
      ) : null}
      {!result.ok && result.referenceId ? (
        <p>
          {t('Reference ID')}: <code>{result.referenceId}</code>
        </p>
      ) : null}
    </Banner>
  );
}

export function validationResult(error: z.ZodError): ServerActionResult<never> {
  return {
    ok: false,
    code: 'VALIDATION_FAILED',
    message: 'Check the highlighted details before saving.',
    fieldErrors: Object.fromEntries(
      error.issues.map((issue) => [
        String(issue.path[0] ?? 'form'),
        issue.message,
      ]),
    ),
  };
}
