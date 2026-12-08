// Review all Homeish support tickets and their audited platform controls.
import Link from 'next/link';
import { DeveloperSupportControls } from '@/components/developer/support-controls';
import { StatusChip } from '@/components/ui/data-display';
import { EmptyState } from '@/components/ui/feedback';
import { Card } from '@/components/ui/record-display';
import {
  getDeveloperSupportSettings,
  listDeveloperSupportTickets,
} from '@/core/developer/support-operations';
import { getDeveloperSocieties } from '@/core/developer/workspace-operations';

export const metadata = {
  title: 'Support Tickets | Developer Console | Homeish',
  robots: { index: false, follow: false },
};

export default async function DeveloperSupportPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = await searchParams;
  const societyId =
    typeof query.societyId === 'string' ? query.societyId : undefined;
  const status = typeof query.status === 'string' ? query.status : undefined;
  const [tickets, settings, societies] = await Promise.all([
    listDeveloperSupportTickets({ societyId, status }),
    getDeveloperSupportSettings(societyId),
    getDeveloperSocieties(1, 100),
  ]);
  return (
    <section className="grid gap-space-5">
      <header className="grid gap-space-2">
        <h1 className="text-title font-semibold">Support Tickets</h1>
        <p className="text-body text-ink-muted">
          Review delivery failures, retry saved tickets and manage society
          visibility. Ticket conversations stay in Zoho Desk.
        </p>
      </header>
      <DeveloperSupportControls
        paused={settings.tickets_paused}
        selectedSocietyId={societyId ?? ''}
        selectedVisibility={settings.visibility}
        societies={societies.societies}
      />
      <Card title="Tickets">
        <form
          action="/developer/support"
          className="grid gap-space-3 medium:grid-cols-3"
          method="get"
        >
          <label
            className="grid gap-space-1 text-body-strong"
            htmlFor="support-society-filter"
          >
            Society
            <select
              className="min-h-12 rounded-md border border-rule-strong bg-surface px-space-3"
              defaultValue={societyId ?? ''}
              id="support-society-filter"
              name="societyId"
            >
              <option value="">All societies</option>
              {societies.societies.map((society) => (
                <option key={society.id} value={society.id}>
                  {society.name}
                </option>
              ))}
            </select>
          </label>
          <label
            className="grid gap-space-1 text-body-strong"
            htmlFor="support-status-filter"
          >
            Status
            <select
              className="min-h-12 rounded-md border border-rule-strong bg-surface px-space-3"
              defaultValue={status ?? ''}
              id="support-status-filter"
              name="status"
            >
              <option value="">All statuses</option>
              <option value="sending">Sending</option>
              <option value="not_sent">Not sent yet</option>
              <option value="failed">Couldn&apos;t send</option>
              <option value="open">Open</option>
              <option value="on_hold">On hold</option>
              <option value="closed">Closed</option>
            </select>
          </label>
          <button
            className="min-h-12 self-end rounded-md border border-brand bg-brand px-space-4 text-on-brand"
            type="submit"
          >
            Filter
          </button>
        </form>
        {tickets.length === 0 ? (
          <EmptyState
            description="No support tickets match these filters."
            title="No support tickets"
          />
        ) : (
          <ul className="mt-space-5 grid gap-space-3">
            {tickets.map((ticket) => (
              <li
                className="grid gap-space-3 rounded-md border border-rule bg-surface p-space-4"
                key={ticket.id}
              >
                <div className="flex flex-wrap items-center justify-between gap-space-3">
                  <strong>{ticket.zoho_number ?? ticket.id}</strong>
                  <StatusChip status={`support.${ticket.status}`} />
                </div>
                <div>
                  <p className="font-semibold">{ticket.subject}</p>
                  <p className="text-caption text-ink-muted">
                    {ticket.category} · {ticket.send_attempts} send attempts
                    {ticket.last_error ? ` · ${ticket.last_error}` : ''}
                  </p>
                </div>
                <div className="flex flex-wrap gap-space-3">
                  {ticket.zoho_ticket_id ? (
                    <Link
                      className="inline-flex min-h-12 items-center text-dev-label underline"
                      href={`https://desk.zoho.in/support/HomePage.do#Cases/dv/${ticket.zoho_ticket_id}`}
                      rel="noreferrer"
                      target="_blank"
                    >
                      Open in Zoho
                    </Link>
                  ) : null}
                  <DeveloperSupportControls
                    ticketId={ticket.id}
                    retryable={['sending', 'not_sent', 'failed'].includes(
                      ticket.status,
                    )}
                  />
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </section>
  );
}
