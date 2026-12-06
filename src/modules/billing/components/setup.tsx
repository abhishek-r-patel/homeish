// Provide charge configuration and confirmed, audited payment-detail changes.
'use client';

import {
  saveBillingChargeAction,
  updateBillingPaymentDetailsAction,
  updateBillingSettingsAction,
} from '@/app/(admin)/admin/billing/actions';
import { Button } from '@/components/ui/button';
import { Banner } from '@/components/ui/feedback';
import { useUiTranslator } from '@/components/ui/language';
import { Card } from '@/components/ui/record-display';
import {
  rupeesFromPaise,
  type BillingInterestSettings,
  type BillingSettings,
  type ChargeType,
  type PaymentDetails,
} from '@/modules/billing/schemas/validation';
import Image from 'next/image';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState, useTransition } from 'react';
import { BillingInterestSettings as InterestSettings } from './interest-settings';
import { billingMoney, billingTimestamp } from './presentation';
import { PaymentSettingsForm } from './setup-payment-form';
import { BillingSetupRules } from './setup-rules';
import {
  eligibilityLabels,
  methodLabels,
  type ChargeAction,
  type PaymentAction,
  type SettingsAction,
  type SetupTab,
} from './setup-shared';
import { BillingSetupShell } from './setup-shell';
export type BillingSetupProps = {
  canManage: boolean;
  charges: ChargeType[];
  paymentDetails: PaymentDetails | null;
  pendingQrPaths: string[];
  qrUrl: string | null;
  settings: BillingSettings;
  settingsAccess?: Readonly<Record<string, boolean>>;
  settingsUpdatedAt: string;
  interest: BillingInterestSettings;
  societyId: string;
  suspended: boolean;
  timezone: string;
  chargeAction?: ChargeAction;
  embedded?: boolean;
  paymentAction?: PaymentAction;
  settingsAction?: SettingsAction;
};

export function BillingSetup({
  canManage,
  charges,
  paymentDetails,
  pendingQrPaths,
  qrUrl,
  settings,
  settingsAccess = {
    due_day_of_month: true,
    rounding: true,
    bill_email_on_publish: true,
  },
  settingsUpdatedAt,
  interest,
  societyId,
  suspended,
  timezone,
  chargeAction = saveBillingChargeAction,
  embedded = false,
  paymentAction = updateBillingPaymentDetailsAction,
  settingsAction = updateBillingSettingsAction,
}: BillingSetupProps) {
  const { locale, translate: t, translateFeedback } = useUiTranslator();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const tab: SetupTab =
    searchParams.get('tab') === 'payment-settings'
      ? 'payment-settings'
      : 'charge-types';
  const [editing, setEditing] = useState<ChargeType | null | undefined>(
    undefined,
  );
  const [dirty, setDirty] = useState(false);
  const [chargeDirty, setChargeDirty] = useState(false);
  const [chargePending, setChargePending] = useState(false);
  const [discardCharge, setDiscardCharge] = useState(false);
  const [navigation, setNavigation] = useState<{
    href: string;
    replace: boolean;
  } | null>(null);
  const [savedMessage, setSavedMessage] = useState<string | null>(null);
  const [paymentMessage, setPaymentMessage] = useState<string | null>(null);
  const [settingsMessage, setSettingsMessage] = useState<string | null>(null);
  const [cleanupPath, setCleanupPath] = useState<string | null>(null);
  const [cleanupError, setCleanupError] = useState<string | undefined>();
  const [cleaning, startCleanup] = useTransition();

  useEffect(() => {
    function beforeUnload(event: BeforeUnloadEvent) {
      if (!dirty && !chargeDirty) return;
      event.preventDefault();
      event.returnValue = '';
    }
    function beforeLink(event: MouseEvent) {
      if (
        !dirty ||
        event.defaultPrevented ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        event.altKey ||
        event.button !== 0
      )
        return;
      const target = event.target;
      const anchor = target instanceof Element ? target.closest('a') : null;
      if (!anchor || anchor.target || anchor.hasAttribute('download')) return;
      const url = new URL(anchor.href);
      if (!['http:', 'https:'].includes(url.protocol)) return;
      if (url.pathname === location.pathname && url.search === location.search)
        return;
      event.preventDefault();
      event.stopPropagation();
      setNavigation({
        href:
          url.origin === location.origin
            ? `${url.pathname}${url.search}${url.hash}`
            : url.href,
        replace: false,
      });
    }
    window.addEventListener('beforeunload', beforeUnload);
    document.addEventListener('click', beforeLink, true);
    return () => {
      window.removeEventListener('beforeunload', beforeUnload);
      document.removeEventListener('click', beforeLink, true);
    };
  }, [chargeDirty, dirty]);

  function changeTab(id: string) {
    if (id !== 'charge-types' && id !== 'payment-settings') return;
    if (id === tab) return;
    const query = new URLSearchParams(searchParams);
    query.set('tab', id);
    const href = `${pathname}?${query.toString()}`;
    if (dirty) {
      setNavigation({ href, replace: true });
      return;
    }
    router.replace(href, { scroll: false });
  }

  function removeUnusedQr() {
    if (!cleanupPath) return;
    const path = cleanupPath;
    setCleanupError(undefined);
    startCleanup(async () => {
      try {
        const response = await fetch('/api/files/upload-url', {
          method: 'DELETE',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ bucket: 'society-assets', path }),
        });
        if (!response.ok)
          throw new Error(
            'The unused QR image could not be removed. It may now be in use; refresh and review.',
          );
        setCleanupPath(null);
        router.refresh();
      } catch {
        setCleanupError(
          'The unused QR image could not be removed. Check your connection, then refresh and review before retrying.',
        );
      }
    });
  }

  const chargesPanel = (
    <>
      <Card
        description={t(
          'Configure charges before generating bills. Deactivating a charge keeps its history.',
        )}
        title={t('Charge Types')}
      >
        {savedMessage ? (
          <Banner tone="success">{translateFeedback(savedMessage)}</Banner>
        ) : null}
        {canManage ? (
          <div className="mb-space-4 flex flex-wrap gap-space-2">
            <Button onClick={() => setEditing(null)}>
              {t('Add Charge Type')}
            </Button>
            <Button
              onClick={() => router.push('/admin/billing/generate')}
              variant="secondary"
            >
              {t('Generate Bills')}
            </Button>
          </div>
        ) : null}
        {charges.length ? (
          <ul className="grid gap-space-3">
            {charges.map((charge) => (
              <li
                className="flex flex-wrap items-center justify-between gap-space-3 rounded-md border border-rule p-space-4"
                key={charge.id}
              >
                <div className="grid min-w-0 gap-space-1">
                  <h3 className="break-words text-body-strong">
                    {charge.name}
                  </h3>
                  <p className="text-caption text-ink-muted">
                    {t(methodLabels[charge.method])}
                    {charge.percent_basis_points !== null
                      ? ` (${rupeesFromPaise(charge.percent_basis_points)}%)`
                      : ''}
                    {charge.amount_paise !== null
                      ? ` - ${locale === 'hi' ? billingMoney(charge.amount_paise, locale) : `INR ${rupeesFromPaise(charge.amount_paise)}`}`
                      : ''}
                  </p>
                  <p className="text-caption">
                    <span>{t(charge.active ? 'Active' : 'Inactive')}</span> ·{' '}
                    <span>{t(eligibilityLabels[charge.eligibility])}</span>
                  </p>
                </div>
                {canManage ? (
                  <Button
                    aria-label={t('Edit {name}', { name: charge.name })}
                    onClick={() => setEditing(charge)}
                    variant="secondary"
                  >
                    {t('Edit')}
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-body text-ink-muted">
            {t(
              "No charge types yet. An administrator can add the society's first charge.",
            )}
          </p>
        )}
      </Card>
      <InterestSettings interest={interest} />
    </>
  );

  const paymentPanel = (
    <Card
      description={t(
        'Residents pay the society directly. Homeish never receives or holds the money.',
      )}
      title={t('Payment Settings')}
    >
      {paymentMessage ? (
        <Banner tone="success">{translateFeedback(paymentMessage)}</Banner>
      ) : null}
      {paymentDetails ? (
        <div className="mb-space-4 grid gap-space-2">
          <p className="break-all text-body-strong">{paymentDetails.upi_id}</p>
          <p className="text-body">{paymentDetails.payee_name}</p>
          <p className="text-caption text-ink-muted">
            {t('UPI details last changed on')}{' '}
            <time dateTime={paymentDetails.updated_at}>
              {billingTimestamp(paymentDetails.updated_at, timezone, locale)}
            </time>{' '}
            {t('by {name}', { name: paymentDetails.updated_by_name })}
          </p>
          {qrUrl ? (
            <Image
              alt={t('Society UPI QR image')}
              className="size-48 rounded-md border border-rule object-contain p-space-2"
              height={192}
              src={qrUrl}
              unoptimized
              width={192}
            />
          ) : null}
        </div>
      ) : (
        <p className="mb-space-4 text-body text-ink-muted">
          {t(
            'The society has not added payment details. Do not send money until an administrator configures and verifies the account.',
          )}
        </p>
      )}
      {canManage ? (
        <PaymentSettingsForm
          action={paymentAction}
          details={paymentDetails}
          key={paymentDetails?.updated_at ?? 'new'}
          onDirtyChange={(value) => {
            setDirty(value);
            if (value) setPaymentMessage(null);
          }}
          onSaved={(message) => {
            setPaymentMessage(message);
            router.refresh();
          }}
          societyId={societyId}
        />
      ) : null}
      {canManage && pendingQrPaths.length > 0 ? (
        <div className="mt-space-4 grid gap-space-2">
          <p className="text-caption text-ink-muted">
            {t(
              'Unattached QR uploads are not used for payments. Remove an unused upload before uploading another.',
            )}
          </p>
          {pendingQrPaths.map((path, index) => (
            <Button
              key={path}
              onClick={() => {
                setCleanupError(undefined);
                setCleanupPath(path);
              }}
              variant="secondary"
            >
              {t('Remove Unused QR Image {number}', { number: index + 1 })}
            </Button>
          ))}
        </div>
      ) : null}
    </Card>
  );

  const rulesPanel = (
    <BillingSetupRules
      canManage={canManage}
      onDirtyChange={setDirty}
      onSaved={(message) => {
        setSettingsMessage(message);
        router.refresh();
      }}
      settings={settings}
      settingsAccess={settingsAccess}
      settingsAction={settingsAction}
      settingsMessage={settingsMessage}
      settingsUpdatedAt={settingsUpdatedAt}
    />
  );

  function leaveAfterSavingCheck() {
    if (!navigation) return;
    setDirty(false);
    if (navigation.replace) {
      router.replace(navigation.href, { scroll: false });
    } else {
      router.push(navigation.href);
    }
    setNavigation(null);
  }

  return (
    <BillingSetupShell
      canManage={canManage}
      changeTab={changeTab}
      chargeAction={chargeAction}
      chargeDirty={chargeDirty}
      chargePending={chargePending}
      charges={charges}
      chargesPanel={chargesPanel}
      cleanupError={cleanupError}
      cleanupPath={cleanupPath}
      cleaning={cleaning}
      discardCharge={discardCharge}
      editing={editing}
      embedded={embedded}
      navigation={navigation}
      onChargeSaved={() => {
        setChargeDirty(false);
        setEditing(undefined);
        setSavedMessage('Charge type saved. Published bills are unchanged.');
        router.refresh();
      }}
      onLeave={leaveAfterSavingCheck}
      paymentPanel={paymentPanel}
      removeUnusedQr={removeUnusedQr}
      rulesPanel={rulesPanel}
      setChargeDirty={setChargeDirty}
      setChargePending={setChargePending}
      setCleanupPath={setCleanupPath}
      setDiscardCharge={setDiscardCharge}
      setEditing={setEditing}
      setNavigation={setNavigation}
      suspended={suspended}
      tab={tab}
    />
  );
}
