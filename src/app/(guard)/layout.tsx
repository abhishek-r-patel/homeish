// Guard route boundary with its action-home frame.
import { switchPlaceAction, switchSocietyAction } from '@/app/(auth)/actions';
import { LanguageProvider } from '@/components/language-provider';
import { GuardShell } from '@/components/shell-views';
import { createRequestId } from '@/core/errors';
import { getAllowedQuickActions } from '@/core/home/workspace-operations';
import { buildRequestContext } from '@/core/tenancy/request-context';
import { getShellData } from '@/core/tenancy/shell-data';
import { HandledByControl } from '@/modules/guards/components/handled-by-control';
import { getGuardDutyState } from '@/modules/guards/server/operations';
import type { ReactNode } from 'react';

export default async function GuardLayout({
  children,
}: Readonly<{ children: ReactNode }>) {
  const guardState = await getGuardDutyState();
  const context = await buildRequestContext(createRequestId());
  const [shellData, quickActions] = await Promise.all([
    getShellData(context),
    getAllowedQuickActions(context, 'guard'),
  ]);
  return (
    <LanguageProvider
      hindiEnabled={guardState.isHindiEnabled}
      initialLocale={guardState.languagePreference}
      mode="account"
    >
      <GuardShell
        activeSocietyId={shellData.activeSocietyId ?? undefined}
        places={shellData.places}
        quickActions={quickActions}
        societies={shellData.societies}
        switchPlace={switchPlaceAction}
        switchSociety={switchSocietyAction}
      >
        <HandledByControl state={guardState} />
        {children}
      </GuardShell>
    </LanguageProvider>
  );
}
