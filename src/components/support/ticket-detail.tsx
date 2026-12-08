// Show the locally stored support ticket and technical details without an in-app reply box.
import Link from 'next/link';
import { Banner } from '@/components/ui/feedback';
import { StatusChip } from '@/components/ui/data-display';
import { Card } from '@/components/ui/record-display';
import { formatLocalizedDateTime } from '@/core/i18n/format';
import type { Locale } from '@/core/i18n/locale';

export type SupportTicketDetailData = {
  id: string;
  zohoNumber: string | null;
  category: string;
  subject: string;
  description: string;
  status: 'sending' | 'not_sent' | 'failed' | 'open' | 'on_hold' | 'closed';
  createdAt: string;
  updatedAt: string;
  lastSyncedAt: string | null;
  raisedBy: string | null;
  raisedFor: string | null;
  context: {
    screen: string;
    module: string | null;
    appVersion: string;
    browser: string;
    referenceId: string | null;
  };
  files: readonly { id: string; signedUrl: string | null }[];
};

const CATEGORY_LABELS: Readonly<Record<string, string>> = {
  bug: 'Something is not working',
  how_to: 'How do I…?',
  access: 'Account or access',
  suggestion: 'Suggestion',
  other: 'Other',
};

export function SupportTicketDetail({
  locale,
  ticket,
}: {
  locale: Locale;
  ticket: SupportTicketDetailData;
}) {
  const number = ticket.zohoNumber ?? ticket.id;
  return (
    <section className="grid min-w-0 gap-space-5">
      <header className="grid gap-space-2">
        <Link
          className="text-body text-brand underline"
          href="/support/tickets"
        >
          Back to support tickets
        </Link>
        <div className="flex flex-wrap items-center justify-between gap-space-3">
          <div className="grid gap-space-1">
            <h1 className="text-title font-semibold">
              Support ticket {number}
            </h1>
            <p className="text-body text-ink-muted">
              {CATEGORY_LABELS[ticket.category] ?? ticket.category}
            </p>
          </div>
          <StatusChip status={`support.${ticket.status}`} />
        </div>
      </header>
      {ticket.status === 'not_sent' ? (
        <Banner tone="warning" title="Not sent yet">
          The ticket is saved. Homeish will retry automatically; opening this
          page may retry it now.
        </Banner>
      ) : null}
      {ticket.status === 'failed' ? (
        <Banner tone="danger" title="Couldn't send">
          The ticket is saved, but Homeish could not send it. Contact your
          society office or Homeish support through another agreed channel.
        </Banner>
      ) : null}
      <Card title="What was sent">
        <div className="grid gap-space-4">
          <div>
            <h2 className="text-subheading font-semibold">{ticket.subject}</h2>
            <p className="mt-space-2 whitespace-pre-wrap">
              {ticket.description}
            </p>
          </div>
          <dl className="grid gap-space-3 text-caption medium:grid-cols-2">
            <div>
              <dt className="font-semibold text-ink-muted">Created</dt>
              <dd>
                {formatLocalizedDateTime(new Date(ticket.createdAt), locale)}
              </dd>
            </div>
            <div>
              <dt className="font-semibold text-ink-muted">Updated</dt>
              <dd>
                {formatLocalizedDateTime(new Date(ticket.updatedAt), locale)}
              </dd>
            </div>
            {ticket.raisedBy ? (
              <div>
                <dt className="font-semibold text-ink-muted">Raised by</dt>
                <dd>{ticket.raisedBy}</dd>
              </div>
            ) : null}
            {ticket.raisedFor ? (
              <div>
                <dt className="font-semibold text-ink-muted">For</dt>
                <dd>{ticket.raisedFor}</dd>
              </div>
            ) : null}
          </dl>
          <p className="text-caption text-ink-muted">
            Replies come by email. There is no reply box in Homeish.
          </p>
        </div>
      </Card>
      <Card title="Technical details">
        <dl className="grid gap-space-3 text-caption medium:grid-cols-2">
          <div>
            <dt className="font-semibold text-ink-muted">Screen</dt>
            <dd>{ticket.context.screen}</dd>
          </div>
          <div>
            <dt className="font-semibold text-ink-muted">Module</dt>
            <dd>{ticket.context.module ?? 'Core'}</dd>
          </div>
          <div>
            <dt className="font-semibold text-ink-muted">App version</dt>
            <dd>{ticket.context.appVersion}</dd>
          </div>
          <div>
            <dt className="font-semibold text-ink-muted">Browser</dt>
            <dd className="break-all">{ticket.context.browser}</dd>
          </div>
          {ticket.context.referenceId ? (
            <div>
              <dt className="font-semibold text-ink-muted">Reference ID</dt>
              <dd>
                <code>{ticket.context.referenceId}</code>
              </dd>
            </div>
          ) : null}
        </dl>
      </Card>
      {ticket.files.length ? (
        <Card title="Screenshots">
          <ul className="grid gap-space-2">
            {ticket.files.map((file, index) =>
              file.signedUrl ? (
                <li key={file.id}>
                  <a
                    className="inline-flex min-h-12 items-center text-brand underline"
                    href={file.signedUrl}
                    rel="noreferrer"
                    target="_blank"
                  >
                    Open screenshot {index + 1}
                  </a>
                </li>
              ) : (
                <li className="text-caption text-ink-muted" key={file.id}>
                  Screenshot {index + 1} is unavailable.
                </li>
              ),
            )}
          </ul>
        </Card>
      ) : null}
      <p className="text-caption text-ink-muted">
        Last checked with support:{' '}
        {ticket.lastSyncedAt
          ? formatLocalizedDateTime(new Date(ticket.lastSyncedAt), locale)
          : 'Not checked yet'}
      </p>
    </section>
  );
}
