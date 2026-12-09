// Admin route boundary with its responsive navigation shell.
import { switchPlaceAction, switchSocietyAction } from '@/app/(auth)/actions';
import { LanguageProvider } from '@/components/language-provider';
import { AdminShell, CommitteeShell } from '@/components/shell-views';
import { getAuditHistoryAccess } from '@/core/audit/history';
import { createRequestId } from '@/core/errors';
import { getAllowedQuickActions } from '@/core/home/workspace-operations';
import { getDemoShellNotice } from '@/core/demo/notice';
import { PERMISSION_MAPS } from '@/core/permissions';
import { buildRequestContext } from '@/core/tenancy/request-context';
import { getShellData } from '@/core/tenancy/shell-data';
import { RouteLoading } from '@/components/ui/feedback';
import { Suspense, type ReactNode } from 'react';
import { AdminAccessDenied } from './admin-access-denied';

export default function AdminLayout({
  children,
}: Readonly<{ children: ReactNode }>) {
  return (
    <Suspense fallback={<RouteLoading />}>
      <AdminLayoutContent>{children}</AdminLayoutContent>
    </Suspense>
  );
}

async function AdminLayoutContent({
  children,
}: Readonly<{ children: ReactNode }>) {
  const context = await buildRequestContext(createRequestId());
  if (!context.roles.some((role) => role === 'admin' || role === 'committee')) {
    return (
      <AdminAccessDenied
        locale={context.languagePreference}
        returnHref={context.roles.includes('resident') ? '/home' : '/'}
      />
    );
  }
  const Shell = context.roles.includes('admin') ? AdminShell : CommitteeShell;
  const [shellData, quickActions, auditAccess] = await Promise.all([
    getShellData(context),
    getAllowedQuickActions(
      context,
      context.roles.includes('admin') ? 'admin' : 'committee',
    ),
    getAuditHistoryAccess(),
  ]);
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
        permissionMaps={
          context.roles.includes('committee') && !auditAccess.canView
            ? {
                ...PERMISSION_MAPS,
                core: {
                  ...PERMISSION_MAPS.core,
                  'audit:read': [],
                },
              }
            : undefined
        }
        places={shellData.places}
        quickActions={quickActions}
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
