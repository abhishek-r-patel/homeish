// Save society-level Billing due-date, rounding and email preferences.
'use client';

import { useRef, useState, useTransition } from 'react';
import type { FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { useUiTranslator } from '@/components/ui/language';
import type { BillingSettings } from '@/modules/billing/schemas/validation';
import type { ServerActionResult } from '@/core/actions/server-action';
import { ActionMessage, ordinal, type SettingsAction } from './setup-shared';
export function SocietyBillingPreferencesForm({
  action,
  settings,
  settingsAccess,
  settingsUpdatedAt,
  onDirtyChange,
  onSaved,
}: {
  action: SettingsAction;
  settings: BillingSettings;
  settingsAccess: Readonly<Record<string, boolean>>;
  settingsUpdatedAt: string;
  onDirtyChange: (dirty: boolean) => void;
  onSaved: (message: string) => void;
}) {
  const { locale, translate: t } = useUiTranslator();
  const [result, setResult] = useState<ServerActionResult<unknown> | null>(
    null,
  );
  const [pending, startTransition] = useTransition();
  const feedbackRef = useRef<HTMLDivElement>(null);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const data = new FormData(event.currentTarget);
    data.set('expectedUpdatedAt', settingsUpdatedAt);
    startTransition(async () => {
      try {
        const next = await action(data);
        if (next.ok) {
          setResult(null);
          onDirtyChange(false);
          onSaved(next.message ?? 'Society billing preferences saved.');
        } else {
          setResult(next);
          requestAnimationFrame(() => feedbackRef.current?.focus());
        }
      } catch {
        setResult({
          ok: false,
          code: 'INTEGRATION_FAILED',
          message:
            'Could not reach the server. Your preferences remain here; reconnect and retry.',
        });
        requestAnimationFrame(() => feedbackRef.current?.focus());
      }
    });
  }

  return (
    <form
      className="grid gap-space-4"
      onChange={() => {
        onDirtyChange(true);
      }}
      onSubmit={submit}
    >
      <div ref={feedbackRef} tabIndex={-1}>
        <ActionMessage result={result} />
      </div>
      <fieldset className="grid gap-space-4" disabled={pending}>
        {settingsAccess.due_day_of_month ? (
          <label
            className="grid gap-space-1 text-body-strong"
            htmlFor="billing-due-day"
          >
            {t('Monthly Due Date')}
            <select
              className="min-h-12 rounded-md border border-rule-strong bg-surface px-space-3"
              defaultValue={String(settings.due_day_of_month)}
              id="billing-due-day"
              name="dueDay"
            >
              {Array.from({ length: 31 }, (_, index) => {
                const day = index + 1;
                return (
                  <option key={day} value={day}>
                    {locale === 'hi'
                      ? t('Day {day} of Each Month', { day })
                      : `${ordinal(day)} of Each Month`}
                  </option>
                );
              })}
              <option value="last_day">{t('Last Day of Each Month')}</option>
            </select>
          </label>
        ) : (
          <input
            name="dueDay"
            type="hidden"
            value={String(settings.due_day_of_month)}
          />
        )}
        {settingsAccess.correction_committee_alert ? (
          <label className="flex items-start gap-space-3 text-body-strong">
            <input
              className="mt-space-1 size-5"
              defaultChecked={settings.correction_committee_alert}
              name="correctionCommitteeAlert"
              type="checkbox"
              value="true"
            />
            <span>
              {t('Alert committee after a payment correction')}
              <span className="block text-caption font-normal text-ink-muted">
                {t(
                  'Off by default. An alert is separate from correction authority or approval.',
                )}
              </span>
            </span>
          </label>
        ) : (
          <input
            name="correctionCommitteeAlert"
            type="hidden"
            value={String(settings.correction_committee_alert)}
          />
        )}
        {settingsAccess.waiver_committee_approval ? (
          <label className="flex items-start gap-space-3 text-body-strong">
            <input
              className="mt-space-1 size-5"
              defaultChecked={settings.waiver_committee_approval}
              name="waiverCommitteeApproval"
              type="checkbox"
              value="true"
            />
            <span>
              {t('Require independent committee approval for waivers')}
              <span className="block text-caption font-normal text-ink-muted">
                {t(
                  'Off by default. Pending requests remain visible if this setting is later turned off.',
                )}
              </span>
            </span>
          </label>
        ) : (
          <input
            name="waiverCommitteeApproval"
            type="hidden"
            value={String(settings.waiver_committee_approval)}
          />
        )}
        {settingsAccess.rounding ? (
          <label
            className="grid gap-space-1 text-body-strong"
            htmlFor="billing-rounding"
          >
            {t('Per-square-foot Rounding')}
            <select
              className="min-h-12 rounded-md border border-rule-strong bg-surface px-space-3"
              defaultValue={settings.rounding}
              id="billing-rounding"
              name="rounding"
            >
              <option value="rupee">{t('Nearest Rupee, Half Up')}</option>
              <option value="paise">{t('Nearest Paise, Half Up')}</option>
            </select>
          </label>
        ) : (
          <input name="rounding" type="hidden" value={settings.rounding} />
        )}
        {settingsAccess.bill_email_on_publish ? (
          <label
            className="flex items-start gap-space-3 text-body-strong"
            htmlFor="billing-email-on-publish"
          >
            <input
              className="mt-space-1 size-5"
              defaultChecked={settings.bill_email_on_publish}
              id="billing-email-on-publish"
              name="billEmailOnPublish"
              type="checkbox"
              value="true"
            />
            <span className="grid gap-space-1">
              {t('Email bill PDF when published')}
              <span className="text-caption font-normal text-ink-muted">
                {t(
                  'Email the bill summary and PDF to active unit occupants. Failed delivery is never shown as sent.',
                )}
              </span>
            </span>
          </label>
        ) : (
          <input
            name="billEmailOnPublish"
            type="hidden"
            value={String(settings.bill_email_on_publish)}
          />
        )}
        <p className="text-caption text-ink-muted">
          {t(
            "A numeric due day past the end of a shorter month falls on that month's last day. These preferences affect future bills only.",
          )}
        </p>
        <Button loading={pending} type="submit">
          {t('Save Society Preferences')}
        </Button>
      </fieldset>
    </form>
  );
}
