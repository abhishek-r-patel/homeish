// Render the Billing setup tabs and guarded unsaved-change dialogs.
'use client';

import type { Dispatch, ReactNode, SetStateAction } from 'react';
import type { ChargeType } from '@/modules/billing/schemas/validation';
import { Banner } from '@/components/ui/feedback';
import { Tabs } from '@/components/ui/tabs';
import { ConfirmDialog, Dialog } from '@/components/ui/dialog';
import { useUiTranslator } from '@/components/ui/language';
import { ChargeForm } from './setup-charge-form';
import type { ChargeAction, SetupTab } from './setup-shared';

type Navigation = { href: string; replace: boolean };

export function BillingSetupShell({
  embedded,
  canManage,
  suspended,
  tab,
  changeTab,
  chargesPanel,
  paymentPanel,
  rulesPanel,
  editing,
  setEditing,
  chargePending,
  setChargePending,
  chargeDirty,
  setChargeDirty,
  discardCharge,
  setDiscardCharge,
  chargeAction,
  charges,
  onChargeSaved,
  navigation,
  setNavigation,
  onLeave,
  cleanupPath,
  setCleanupPath,
  cleanupError,
  cleaning,
  removeUnusedQr,
}: {
  embedded: boolean;
  canManage: boolean;
  suspended: boolean;
  tab: SetupTab;
  changeTab: (id: string) => void;
  chargesPanel: ReactNode;
  paymentPanel: ReactNode;
  rulesPanel: ReactNode;
  editing: ChargeType | null | undefined;
  setEditing: Dispatch<SetStateAction<ChargeType | null | undefined>>;
  chargePending: boolean;
  setChargePending: Dispatch<SetStateAction<boolean>>;
  chargeDirty: boolean;
  setChargeDirty: Dispatch<SetStateAction<boolean>>;
  discardCharge: boolean;
  setDiscardCharge: Dispatch<SetStateAction<boolean>>;
  chargeAction: ChargeAction;
  charges: ChargeType[];
  onChargeSaved: () => void;
  navigation: Navigation | null;
  setNavigation: Dispatch<SetStateAction<Navigation | null>>;
  onLeave: () => void;
  cleanupPath: string | null;
  setCleanupPath: Dispatch<SetStateAction<string | null>>;
  cleanupError: string | undefined;
  cleaning: boolean;
  removeUnusedQr: () => void;
}) {
  const { translate: t, translateFeedback } = useUiTranslator();
  return (
    <section className="grid gap-space-5">
      {embedded ? null : (
        <>
          <header className="grid gap-space-2">
            <h1 className="text-title font-semibold">{t('Billing Setup')}</h1>
            <p className="text-body text-ink-muted">
              {t("Manage charge types and the society's payment details.")}
            </p>
          </header>
          {!canManage ? (
            <Banner tone="info">
              {t(
                suspended
                  ? 'This society is suspended. Billing information is read-only.'
                  : 'Read-only access. Only administrators can change billing setup.',
              )}
            </Banner>
          ) : null}
        </>
      )}
      {embedded ? (
        tab === 'payment-settings' ? (
          paymentPanel
        ) : (
          <>
            {chargesPanel}
            {rulesPanel}
          </>
        )
      ) : (
        <>
          {' '}
          <Tabs
            items={[
              {
                id: 'charge-types',
                label: t('Charge Types'),
                panel: chargesPanel,
              },
              {
                id: 'payment-settings',
                label: t('Payment Settings'),
                panel: paymentPanel,
              },
            ]}
            label={t('Billing Setup')}
            onChange={changeTab}
            value={tab}
          />
          {rulesPanel}
        </>
      )}
      <Dialog
        closeDisabled={chargePending}
        id="billing-charge-edit"
        onOpenChange={(open) => {
          if (!open) {
            if (chargeDirty) setDiscardCharge(true);
            else setEditing(undefined);
          }
        }}
        open={editing !== undefined}
        title={t(editing ? 'Edit Charge Type' : 'Add Charge Type')}
      >
        {editing !== undefined ? (
          <ChargeForm
            action={chargeAction}
            charge={editing}
            charges={charges}
            key={editing?.id ?? 'new'}
            onDirtyChange={setChargeDirty}
            onPendingChange={setChargePending}
            onSaved={onChargeSaved}
          />
        ) : null}
      </Dialog>
      <ConfirmDialog
        actionLabel={t('Leave Without Saving')}
        description={t('Your payment-setting changes will be discarded.')}
        id="billing-leave-unsaved"
        onConfirm={onLeave}
        onOpenChange={(open) => {
          if (!open) setNavigation(null);
        }}
        open={navigation !== null}
        title={t('Leave Without Saving?')}
      />
      <ConfirmDialog
        actionLabel={t('Discard Changes')}
        description={t('Your unsaved charge-type changes will be discarded.')}
        id="billing-charge-discard"
        onConfirm={() => {
          setChargeDirty(false);
          setDiscardCharge(false);
          setEditing(undefined);
        }}
        onOpenChange={setDiscardCharge}
        open={discardCharge}
        title={t('Discard Charge Changes?')}
      />
      <ConfirmDialog
        actionLabel={t('Remove Unused Image')}
        description={t(
          'This removes an image that is not saved in the current society payment settings. Another administrator may still be preparing it.',
        )}
        error={cleanupError ? translateFeedback(cleanupError) : undefined}
        id="billing-qr-cleanup"
        loading={cleaning}
        onConfirm={removeUnusedQr}
        onOpenChange={(open) => {
          if (!open) setCleanupPath(null);
        }}
        open={cleanupPath !== null}
        title={t('Remove Unused QR Image?')}
      />
    </section>
  );
}
