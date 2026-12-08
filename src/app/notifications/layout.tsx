// Frame the shared notifications inbox with the signed-in person's own role menus.
import { switchPlaceAction, switchSocietyAction } from '@/app/(auth)/actions';
import { LanguageProvider } from '@/components/language-provider';
import { SocietyShell } from '@/components/shell-views';
import { AppError, createRequestId } from '@/core/errors';
import { getAllowedQuickActions } from '@/core/home/workspace-operations';
import { getDemoShellNotice } from '@/core/demo/notice';
import {
  buildRequestContext,
  type RequestContext,
} from '@/core/tenancy/request-context';
import { getShellData } from '@/core/tenancy/shell-data';
import { isPettyCashCustodian } from '@/modules/expense/server/reconciliation-operations';
import { RouteLoading } from '@/components/ui/feedback';
import { Suspense, type ReactNode } from 'react';
import { redirect } from 'next/navigation';
import { notificationShellRole } from './shell-role';

export default function NotificationsLayout({
  children,
}: Readonly<{ children: ReactNode }>) {
  return (
    <Suspense fallback={<RouteLoading />}>
      <NotificationsLayoutContent>{children}</NotificationsLayoutContent>
    </Suspense>
  );
}

async function NotificationsLayoutContent({
  children,
}: Readonly<{ children: ReactNode }>) {
  let context: RequestContext;
  try {
    context = await buildRequestContext(createRequestId());
  } catch (error) {
    if (
      error instanceof AppError &&
      ['UNAUTHENTICATED', 'SESSION_EXPIRED'].includes(error.code)
    ) {
      redirect('/login');
    }
    throw error;
  }
  const role = notificationShellRole(context.roles);
  const showPettyCash =
    (role === 'resident' || role === 'hk_supervisor') &&
    (await isPettyCashCustodian(context));
  const shellData = await getShellData(context);
  const quickActions = await getAllowedQuickActions(context, role);
  const demoNotice = await getDemoShellNotice(context);
  return (
    <LanguageProvider
      hindiEnabled={context.isHindiEnabled}
      initialLocale={context.languagePreference}
      mode="account"
    >
      <SocietyShell
        activeSocietyId={shellData.activeSocietyId ?? undefined}
        demoNextResetDay={demoNotice.nextResetDay}
        enabledModules={[...context.enabledModules]}
        isDemo={demoNotice.isDemo}
        places={shellData.places}
        quickActions={quickActions}
        role={role}
        showPettyCash={showPettyCash}
        societies={shellData.societies}
        societyContact={shellData.societyContact}
        switchPlace={switchPlaceAction}
        switchSociety={switchSocietyAction}
      >
        {children}
      </SocietyShell>
    </LanguageProvider>
  );
}
