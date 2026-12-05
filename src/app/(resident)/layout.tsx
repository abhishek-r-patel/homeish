// Resident route boundary with its responsive navigation shell.
import { switchPlaceAction, switchSocietyAction } from '@/app/(auth)/actions';
import { LanguageProvider } from '@/components/language-provider';
import { ResidentShell } from '@/components/shell-views';
import { createRequestId } from '@/core/errors';
import { getAllowedQuickActions } from '@/core/home/workspace-operations';
import { getDemoShellNotice } from '@/core/demo/notice';
import { buildRequestContext } from '@/core/tenancy/request-context';
import { getShellData } from '@/core/tenancy/shell-data';
import { isPettyCashCustodian } from '@/modules/expense/server/reconciliation-operations';
import { RouteLoading } from '@/components/ui/feedback';
import { Suspense, type ReactNode } from 'react';

export default function ResidentLayout({
  children,
}: Readonly<{ children: ReactNode }>) {
  return (
    <Suspense fallback={<RouteLoading />}>
      <ResidentLayoutContent>{children}</ResidentLayoutContent>
    </Suspense>
  );
}

async function ResidentLayoutContent({
  children,
}: Readonly<{ children: ReactNode }>) {
  const context = await buildRequestContext(createRequestId());
  const showPettyCash = await isPettyCashCustodian(context);
  const shellData = await getShellData(context);
  const quickActions = await getAllowedQuickActions(context, 'resident');
  const demoNotice = await getDemoShellNotice(context);
  return (
    <LanguageProvider
      hindiEnabled={context.isHindiEnabled}
      initialLocale={context.languagePreference}
      mode="account"
    >
      <ResidentShell
        activeSocietyId={shellData.activeSocietyId ?? undefined}
        demoNextResetDay={demoNotice.nextResetDay}
        enabledModules={[...context.enabledModules]}
        isDemo={demoNotice.isDemo}
        places={shellData.places}
        quickActions={quickActions}
        showPettyCash={showPettyCash}
        societies={shellData.societies}
        societyContact={shellData.societyContact}
        switchPlace={switchPlaceAction}
        switchSociety={switchSocietyAction}
      >
        {children}
      </ResidentShell>
    </LanguageProvider>
  );
}
