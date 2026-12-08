// Show one allowed support ticket and refresh its saved Zoho status when due.
import { SupportTicketDetail } from '@/components/support/ticket-detail';
import { LanguageProvider } from '@/components/language-provider';
import { ErrorPanel } from '@/components/ui/feedback';
import { getRequestLocale } from '@/core/i18n/request-locale';
import { getSupportTicket } from '@/core/support/operations';
import { AppError } from '@/core/errors';

export const metadata = {
  title: 'Support Ticket | Homeish',
  robots: { index: false, follow: false },
};

export default async function SupportTicketPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const [{ id }, locale] = await Promise.all([params, getRequestLocale()]);
  let result: Awaited<ReturnType<typeof getSupportTicket>>;
  try {
    result = await getSupportTicket(id);
  } catch (error) {
    if (
      error instanceof AppError &&
      ['UNAUTHENTICATED', 'SESSION_EXPIRED'].includes(error.code)
    ) {
      return (
        <main className="mx-auto max-w-content-narrow p-space-5">
          <ErrorPanel
            message="Sign in to view your support tickets."
            title="Support Ticket Unavailable"
          />
        </main>
      );
    }
    if (
      error instanceof AppError &&
      ['FORBIDDEN', 'NOT_FOUND'].includes(error.code)
    ) {
      return (
        <main className="mx-auto max-w-content-narrow p-space-5">
          <ErrorPanel
            message="This support ticket is not available in this account."
            title="Support Ticket Unavailable"
          />
        </main>
      );
    }
    throw error;
  }
  const ticket = result.ticket;
  return (
    <LanguageProvider
      hindiEnabled={false}
      initialLocale={locale}
      mode="account"
    >
      <main className="mx-auto min-h-dvh max-w-content-narrow px-space-4 py-space-6">
        <SupportTicketDetail
          locale={locale}
          ticket={{
            id: ticket.id,
            zohoNumber: ticket.zoho_number,
            category: ticket.category,
            subject: ticket.subject,
            description: ticket.description,
            status: ticket.status,
            createdAt: ticket.created_at,
            updatedAt: ticket.updated_at,
            lastSyncedAt: ticket.last_synced_at,
            raisedBy: ticket.for_user_id ? 'Society leadership' : null,
            raisedFor: ticket.raised_for_guard
              ? 'A guard'
              : ticket.for_user_id
                ? 'Another person'
                : null,
            context: {
              screen: ticket.context.screen,
              module: ticket.context.module,
              appVersion: ticket.context.app_version,
              browser: ticket.context.browser,
              referenceId: ticket.context.reference_id,
            },
            files: result.files,
          }}
        />
      </main>
    </LanguageProvider>
  );
}
