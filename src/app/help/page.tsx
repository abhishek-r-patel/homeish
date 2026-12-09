// In-app help for every signed-in society role: articles and getting-started paths for enabled modules.
import { HelpBrowser } from '@/components/help/help-browser';
import { HelpCentreLink } from '@/components/help/help-centre-link';
import { LanguageProvider } from '@/components/language-provider';
import { ErrorPanel } from '@/components/ui/feedback';
import { AppError, createRequestId } from '@/core/errors';
import { buildHelpView } from '@/core/help/filter';
import { translateMessage } from '@/core/i18n/messages';
import {
  buildRequestContext,
  type RequestContext,
} from '@/core/tenancy/request-context';

export const metadata = {
  title: 'Help | Homeish',
  robots: { index: false, follow: false },
};

export default async function HelpPage() {
  let context: RequestContext;
  try {
    context = await buildRequestContext(createRequestId());
  } catch (error) {
    if (
      error instanceof AppError &&
      ['UNAUTHENTICATED', 'SESSION_EXPIRED'].includes(error.code)
    ) {
      return (
        <main className="mx-auto grid max-w-content-narrow gap-space-4 p-space-5">
          <ErrorPanel
            message="Sign in to read help for your society."
            title="Help Unavailable"
          />
          <HelpCentreLink className="inline-flex min-h-12 items-center text-brand underline underline-offset-4">
            Help Centre
          </HelpCentreLink>
        </main>
      );
    }
    throw error;
  }
  const view = buildHelpView({
    roles: context.roles,
    enabledModules: context.enabledModules,
    languagePreference: context.languagePreference,
    isHindiEnabled: context.isHindiEnabled,
  });
  const t = (source: string) => translateMessage(view.locale, source);

  return (
    <LanguageProvider
      hindiEnabled={context.isHindiEnabled}
      initialLocale={view.locale}
      mode="account"
    >
      <main className="mx-auto grid min-h-dvh max-w-content-default min-w-0 content-start gap-space-5 px-space-4 py-space-6 [overflow-wrap:anywhere]">
        <h1 className="text-title font-semibold">{t('Help')}</h1>
        <p>
          {t(
            'Short answers for the screens your society uses. Open a link to go straight to the screen.',
          )}
        </p>
        <HelpBrowser requestId={context.requestId} view={view} />
      </main>
    </LanguageProvider>
  );
}
