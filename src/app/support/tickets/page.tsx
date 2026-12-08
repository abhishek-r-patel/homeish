// List a person's support tickets and the society projection the developer permits.
import Link from 'next/link';
import { SupportTicketList } from '@/components/support/ticket-list';
import { LanguageProvider } from '@/components/language-provider';
import { Card } from '@/components/ui/record-display';
import { ErrorPanel } from '@/components/ui/feedback';
import { AppError } from '@/core/errors';
import { getRequestLocale } from '@/core/i18n/request-locale';
import { getMySupportTickets } from '@/core/support/operations';

export const metadata = {
  title: 'My Support Tickets | Homeish',
  robots: { index: false, follow: false },
};

export default async function SupportTicketsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const locale = await getRequestLocale();
  const query = await searchParams;
  let workspace: Awaited<ReturnType<typeof getMySupportTickets>>;
  try {
    workspace = await getMySupportTickets();
  } catch (error) {
    if (
      error instanceof AppError &&
      ['UNAUTHENTICATED', 'SESSION_EXPIRED'].includes(error.code)
    ) {
      return (
        <main className="mx-auto max-w-content-narrow p-space-5">
          <ErrorPanel
            message="Sign in to view your support tickets."
            title="Support Tickets Unavailable"
          />
        </main>
      );
    }
    throw error;
  }
  const showSociety = query.view === 'society';
  const myTickets = workspace.mine.map((ticket) => ({
    id: ticket.id,
    zohoNumber: ticket.zoho_number,
    category: ticket.category,
    subject: ticket.subject,
    status: ticket.status,
    updatedAt: ticket.updated_at,
    raisedBy: ticket.for_user_id ? 'Society leadership' : null,
    raisedFor: ticket.for_user_id ? 'Another person' : null,
  }));
  const societyTickets = workspace.society.full.map((ticket) => ({
    id: ticket.id,
    zohoNumber: ticket.zoho_number,
    category: ticket.category,
    subject: ticket.subject,
    status: ticket.status,
    updatedAt: ticket.updated_at,
    raisedBy: null,
    raisedFor: null,
  }));
  const summaryTickets = workspace.society.summaries.map((ticket, index) => ({
    id: `${ticket.ticket_number ?? 'not-sent'}-${index}`,
    zohoNumber: ticket.ticket_number,
    category: ticket.category,
    subject: null,
    status: ticket.status,
    updatedAt: ticket.updated_at,
    raisedBy: null,
    raisedFor: null,
  }));

  return (
    <LanguageProvider
      hindiEnabled={false}
      initialLocale={locale}
      mode="account"
    >
      <main className="mx-auto grid min-h-dvh max-w-content-default min-w-0 content-start gap-space-5 px-space-4 py-space-6">
        <header className="flex flex-wrap items-end justify-between gap-space-3">
          <div className="grid gap-space-2">
            <Link className="text-body text-brand underline" href="/help">
              Back to Help
            </Link>
            <h1 className="text-title font-semibold">Support Tickets</h1>
            <p className="text-body text-ink-muted">
              Follow the saved status here. Replies arrive by Zoho email.
            </p>
          </div>
          <Link
            className="inline-flex min-h-12 items-center rounded-md bg-brand px-space-4 font-semibold text-on-brand"
            href="/support"
          >
            Contact support
          </Link>
        </header>
        {workspace.visibility !== 'private' ? (
          <nav aria-label="Support ticket scope" className="flex gap-space-2">
            <Link
              className={`inline-flex min-h-12 items-center rounded-md border px-space-4 ${showSociety ? 'border-rule-strong' : 'border-brand bg-brand-tint'}`}
              href="/support/tickets"
            >
              My tickets
            </Link>
            <Link
              className={`inline-flex min-h-12 items-center rounded-md border px-space-4 ${showSociety ? 'border-brand bg-brand-tint' : 'border-rule-strong'}`}
              href="/support/tickets?view=society"
            >
              Society tickets
            </Link>
          </nav>
        ) : null}
        <Card title={showSociety ? 'Society tickets' : 'My support tickets'}>
          <SupportTicketList
            canOpen={!showSociety || workspace.visibility === 'full'}
            locale={locale}
            tickets={
              showSociety ? [...societyTickets, ...summaryTickets] : myTickets
            }
          />
        </Card>
      </main>
    </LanguageProvider>
  );
}
