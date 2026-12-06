// Show developer Billing rules and editable society preferences.
'use client';

import { Banner } from '@/components/ui/feedback';
import { useUiTranslator } from '@/components/ui/language';
import { Card } from '@/components/ui/record-display';
import {
  rupeesFromPaise,
  type BillingSettings,
} from '@/modules/billing/schemas/validation';
import { billingMoney } from './presentation';
import { SocietyBillingPreferencesForm } from './setup-preferences-form';
import type { SettingsAction } from './setup-shared';

export function BillingSetupRules({
  canManage,
  settings,
  settingsAccess,
  settingsUpdatedAt,
  settingsAction,
  settingsMessage,
  onDirtyChange,
  onSaved,
}: {
  canManage: boolean;
  settings: BillingSettings;
  settingsAccess: Readonly<Record<string, boolean>>;
  settingsUpdatedAt: string;
  settingsAction: SettingsAction;
  settingsMessage: string | null;
  onDirtyChange: (dirty: boolean) => void;
  onSaved: (message: string) => void;
}) {
  const { locale, translate: t, translateFeedback } = useUiTranslator();
  return (
    <>
      <Card
        description={t(
          'Configured by the platform developer. These rules will apply when bills and reminders are processed.',
        )}
        title={t('Billing Rules')}
      >
        <dl className="grid gap-space-2 text-body">
          <div>
            <dt className="inline font-semibold">{t('Grace Period')}: </dt>
            <dd className="inline">
              {t(settings.grace_days === 1 ? '{count} day' : '{count} days', {
                count: settings.grace_days,
              })}
            </dd>
          </div>
          <div>
            <dt className="inline font-semibold">{t('Late Fee')}: </dt>
            <dd className="inline">
              {settings.late_fee
                ? settings.late_fee.type === 'flat'
                  ? locale === 'hi'
                    ? billingMoney(settings.late_fee.value, locale)
                    : `INR ${rupeesFromPaise(settings.late_fee.value)}`
                  : `${settings.late_fee.value}%`
                : t('Off')}
            </dd>
          </div>
          <div>
            <dt className="inline font-semibold">{t('Reminders')}: </dt>
            <dd className="inline">
              {t(
                '{before} days before due, {onDue}then every {after} days overdue',
                {
                  before: settings.reminders.before_due_days,
                  onDue: settings.reminders.on_due
                    ? t('on the due date, ')
                    : '',
                  after: settings.reminders.overdue_every_days,
                },
              )}
            </dd>
          </div>
          <div>
            <dt className="inline font-semibold">{t('Review Alert')}: </dt>
            <dd className="inline">
              {t('After {count} days awaiting confirmation', {
                count: settings.pending_confirmation_alert_days,
              })}
            </dd>
          </div>
        </dl>
      </Card>
      <Card
        description={t(
          'Choose when future bills are due and how per-square-foot charges are rounded.',
        )}
        title={t('Society Billing Preferences')}
      >
        {settingsMessage ? (
          <Banner tone="success">{translateFeedback(settingsMessage)}</Banner>
        ) : null}
        {canManage &&
        Object.values(settingsAccess).some((allowed) => allowed) ? (
          <SocietyBillingPreferencesForm
            action={settingsAction}
            key={settingsUpdatedAt}
            onDirtyChange={onDirtyChange}
            onSaved={onSaved}
            settings={settings}
            settingsAccess={settingsAccess}
            settingsUpdatedAt={settingsUpdatedAt}
          />
        ) : (
          <dl className="grid gap-space-2 text-body">
            <div>
              <dt className="inline font-semibold">
                {t('Monthly Due Date')}:{' '}
              </dt>
              <dd className="inline">
                {settings.due_day_of_month === 'last_day'
                  ? t('Last day of each month')
                  : t('Day {day} of each month', {
                      day: settings.due_day_of_month,
                    })}
              </dd>
            </div>
            <div>
              <dt className="inline font-semibold">
                {t('Per-square-foot Rounding')}:{' '}
              </dt>
              <dd className="inline">
                {t(
                  settings.rounding === 'rupee'
                    ? 'Nearest rupee, half up'
                    : 'Nearest paise, half up',
                )}
              </dd>
            </div>
            <div>
              <dt className="inline font-semibold">
                {t('Email Bill PDF When Published')}:{' '}
              </dt>
              <dd className="inline">
                {settings.bill_email_on_publish ? t('Enabled') : t('Disabled')}
              </dd>
            </div>
          </dl>
        )}
      </Card>
    </>
  );
}
