// Collect a Homeish app-support ticket for any allowed signed-in society role.
import Link from 'next/link';
import { createSupportTicketAction } from './actions';
import { SupportContactForm } from '@/components/support/contact-form';
import { HelpCentreLink } from '@/components/help/help-centre-link';
import { LanguageProvider } from '@/components/language-provider';
import { Banner, ErrorPanel } from '@/components/ui/feedback';
import { Card } from '@/components/ui/record-display';
import { AppError } from '@/core/errors';
import { getSupportWorkspace } from '@/core/support/operations';
import { getRequestLocale } from '@/core/i18n/request-locale';
import { serverEnvironment } from '@/core/config/server-env';

export const metadata = {
  title: 'Contact Support | Homeish',
  robots: { index: false, follow: false },
};

export default async function SupportPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  if (serverEnvironment.routing.APP_DEPLOYMENT === 'demo') {
    return (
      <main className="mx-auto grid max-w-content-narrow gap-space-4 p-space-5">
        <ErrorPanel
          message="Support tickets are not available in the public demo. Please use the Help articles."
          title="Demo Support Is Read-Only"
        />
        <HelpCentreLink className="inline-flex min-h-12 items-center text-brand underline underline-offset-4">
          Help Centre
        </HelpCentreLink>
      </main>
    );
  }
  let workspace: Awaited<ReturnType<typeof getSupportWorkspace>>;
  try {
    workspace = await getSupportWorkspace();
  } catch (error) {
    if (
      error instanceof AppError &&
      ['UNAUTHENTICATED', 'SESSION_EXPIRED'].includes(error.code)
    ) {
      return (
        <main className="mx-auto grid max-w-content-narrow gap-space-4 p-space-5">
          <ErrorPanel
            message="Sign in to contact Homeish support."
            title="Contact Support Is Unavailable"
          />
          <HelpCentreLink className="inline-flex min-h-12 items-center text-brand underline underline-offset-4">
            Help Centre
          </HelpCentreLink>
        </main>
      );
    }
    if (error instanceof AppError && error.code === 'FORBIDDEN') {
      return (
        <main className="mx-auto grid max-w-content-narrow gap-space-4 p-space-5">
          <ErrorPanel
            message="Guards cannot create support tickets. Ask your society admin or committee member to raise one for you."
            title="Contact Support Is Unavailable"
          />
          <HelpCentreLink className="inline-flex min-h-12 items-center text-brand underline underline-offset-4">
            Help Centre
          </HelpCentreLink>
        </main>
      );
    }
    throw error;
  }
  const locale = await getRequestLocale();
  const query = await searchParams;
  const referenceId =
    typeof query.reference === 'string' ? query.reference.slice(0, 128) : '';
  const visibilityLabel = {
    private: 'Only you and Homeish support',
    summary: 'Your society admin or committee can see its number and status',
    full: 'Your society admin or committee can see this ticket',
  }[workspace.support_ticket_visibility];

  return (
    <LanguageProvider
      hindiEnabled={false}
      initialLocale={locale}
      mode="account"
    >
      <main className="mx-auto grid min-h-dvh max-w-content-narrow min-w-0 content-start gap-space-5 px-space-4 py-space-6">
        <header className="grid gap-space-2">
          <Link className="text-body text-brand underline" href="/help">
            Back to Help
          </Link>
          <h1 className="text-title font-semibold">Contact Support</h1>
          <p className="text-body text-ink-muted">
            Report an app problem or ask how to do something. One ticket number
            is used for the whole conversation.
          </p>
          <Link
            className="w-fit min-h-12 content-center text-brand underline"
            href="/support/tickets"
          >
            My support tickets
          </Link>
        </header>
        {workspace.serviceRequestsEnabled ? (
          <Banner tone="info">
            Problem in your building? Use{' '}
            <Link className="font-semibold underline" href="/requests/new">
              Service Requests
            </Link>{' '}
            instead.
          </Banner>
        ) : null}
        <Card className="min-w-0" title="Support ticket details">
          <SupportContactForm
            action={createSupportTicketAction}
            appVersion={serverEnvironment.server.APP_VERSION}
            canRaiseFor={workspace.can_raise_for}
            initialReferenceId={referenceId}
            moduleName=""
            paused={workspace.tickets_paused}
            people={workspace.beneficiaries}
            screen={
              typeof query.screen === 'string'
                ? query.screen
                : 'Contact Support'
            }
            userEmail={workspace.email}
            visibilityLabel={visibilityLabel}
          />
        </Card>
      </main>
    </LanguageProvider>
  );
}
