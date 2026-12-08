// Show My support tickets and allowed society summaries without calling Zoho in the browser.
import Link from 'next/link';
import { EmptyState } from '@/components/ui/feedback';
import { StatusChip } from '@/components/ui/data-display';
import { formatLocalizedDateTime } from '@/core/i18n/format';
import type { Locale } from '@/core/i18n/locale';

export type SupportTicketListItem = {
  id: string;
  zohoNumber: string | null;
  category: string;
  subject: string | null;
  status: 'sending' | 'not_sent' | 'failed' | 'open' | 'on_hold' | 'closed';
  updatedAt: string;
  raisedBy: string | null;
  raisedFor: string | null;
};

const CATEGORY_LABELS: Readonly<Record<string, string>> = {
  bug: 'Something is not working',
  how_to: 'How do I…?',
  access: 'Account or access',
  suggestion: 'Suggestion',
  other: 'Other',
};

export function SupportTicketList({
  canOpen = true,
  emptyActionHref = '/support',
  locale,
  tickets,
}: {
  canOpen?: boolean;
  emptyActionHref?: string;
  locale: Locale;
  tickets: readonly SupportTicketListItem[];
}) {
  if (tickets.length === 0) {
    return (
      <EmptyState
        action={
          <Link
            className="text-body-strong text-brand underline"
            href={emptyActionHref}
          >
            Contact support
          </Link>
        }
        description="Tickets you create or that are raised for you appear here."
        title="No support tickets yet"
      />
    );
  }
  return (
    <ul className="grid gap-space-3">
      {tickets.map((ticket) => (
        <li
          className="rounded-md border border-rule bg-surface p-space-4"
          key={ticket.id}
        >
          {canOpen ? (
            <Link
              className="grid gap-space-3 focus-visible:outline-2 focus-visible:outline-focus"
              href={`/support/${ticket.id}`}
            >
              <SupportTicketRow ticket={ticket} locale={locale} />
            </Link>
          ) : (
            <div className="grid gap-space-3">
              <SupportTicketRow ticket={ticket} locale={locale} />
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}

function SupportTicketRow({
  locale,
  ticket,
}: {
  locale: Locale;
  ticket: SupportTicketListItem;
}) {
  return (
    <>
      <span className="flex flex-wrap items-center justify-between gap-space-2">
        <span className="text-body-strong">
          {ticket.zohoNumber ?? ticket.id}
        </span>
        <StatusChip status={`support.${ticket.status}`} />
      </span>
      <span>
        <span className="block font-semibold">
          {ticket.subject ??
            CATEGORY_LABELS[ticket.category] ??
            'Support ticket'}
        </span>
        {ticket.raisedBy ? (
          <span className="text-caption text-ink-muted">
            Raised by {ticket.raisedBy}
          </span>
        ) : null}
        {ticket.raisedFor ? (
          <span className="text-caption text-ink-muted">
            For {ticket.raisedFor}
          </span>
        ) : null}
      </span>
      <span className="text-caption text-ink-muted">
        {CATEGORY_LABELS[ticket.category] ?? ticket.category} · Updated{' '}
        {formatLocalizedDateTime(new Date(ticket.updatedAt), locale)}
      </span>
    </>
  );
}
