// Wrap housekeeping supervisor pages (inventory, request logging, daily checks) in one shell.
import { switchPlaceAction, switchSocietyAction } from '@/app/(auth)/actions';
import { LanguageProvider } from '@/components/language-provider';
import {
  AdminShell,
  CommitteeShell,
  HousekeepingShell,
} from '@/components/shell-views';
import { createRequestId } from '@/core/errors';
import { getAllowedQuickActions } from '@/core/home/workspace-operations';
import { getDemoShellNotice } from '@/core/demo/notice';
import {
  authorizeRequest,
  type AuthorizationRequirement,
} from '@/core/permissions/authorize';
import { buildRequestContext } from '@/core/tenancy/request-context';
import { getShellData } from '@/core/tenancy/shell-data';
import { isPettyCashCustodian } from '@/modules/expense/server/reconciliation-operations';
import { RouteLoading } from '@/components/ui/feedback';
import { Suspense, type ReactNode } from 'react';

export default function HousekeepingLayout({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <Suspense fallback={<RouteLoading />}>
      <HousekeepingLayoutContent>{children}</HousekeepingLayoutContent>
    </Suspense>
  );
}

async function HousekeepingLayoutContent({
  children,
}: {
  children: ReactNode;
}) {
  const context = await buildRequestContext(createRequestId());
  const inventory: AuthorizationRequirement = {
    moduleKey: 'housekeeping',
    permission: 'stock:list',
  };
  // Supervisors may use the request pages even when inventory is switched off.
  const requirements: AuthorizationRequirement[] = [
    inventory,
    { moduleKey: 'service_request', permission: 'request:log' },
    { moduleKey: 'service_request', permission: 'request:rounds' },
    { moduleKey: 'staff', permission: 'staff:summary' },
  ];
  const allowed = requirements.some((requirement) => {
    try {
      authorizeRequest(context, requirement);
      return true;
    } catch {
      return false;
    }
  });
  if (!allowed) authorizeRequest(context, inventory);
  const Shell = context.roles.includes('admin')
    ? AdminShell
    : context.roles.includes('committee')
      ? CommitteeShell
      : HousekeepingShell;
  const showPettyCash =
    Shell === HousekeepingShell && (await isPettyCashCustodian(context));
  const shellData = await getShellData(context);
  const quickActions = await getAllowedQuickActions(
    context,
    context.roles.includes('hk_supervisor')
      ? 'hk_supervisor'
      : context.roles.includes('admin')
        ? 'admin'
        : 'committee',
  );
  const demoNotice = await getDemoShellNotice(context);
  return (
    <LanguageProvider
      hindiEnabled={context.isHindiEnabled}
      initialLocale={context.languagePreference}
      mode="account"
    >
      <Shell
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
      </Shell>
    </LanguageProvider>
  );
}
