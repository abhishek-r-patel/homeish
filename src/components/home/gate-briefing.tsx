// Show count-first gate arrivals without leaking names on name-only gates.
import Link from 'next/link';
import { Card } from '@/components/ui/record-display';
import { translateMessage } from '@/core/i18n/messages';
import type { gateBriefingSchema } from '@/modules/delivery/schemas/custody';
import type { z } from 'zod';

type GateBriefing = z.infer<typeof gateBriefingSchema>;

export function GateBriefing({
  briefing,
  locale,
}: {
  briefing: GateBriefing;
  locale: 'en' | 'hi';
}) {
  const t = (source: string) => translateMessage(locale, source);
  return (
    <Card
      description={t(
        briefing.named
          ? "Today's permitted arrivals are shown below."
          : 'This gate identity can see counts only. Sign in with a personal PIN for names.',
      )}
      title={t('Shift Briefing')}
    >
      <dl className="grid grid-cols-2 gap-space-3 sm:grid-cols-4">
        {[
          ['Expected Now', briefing.counts.expectedNow],
          ['Later Today', briefing.counts.laterToday],
          ['Parcels Waiting', briefing.counts.parcelsWaiting],
          ['Overdue', briefing.counts.overdue],
        ].map(([label, value]) => (
          <div className="rounded-md border border-rule p-space-3" key={label}>
            <dt className="text-caption text-ink-muted">{t(String(label))}</dt>
            <dd className="text-heading font-semibold">{String(value)}</dd>
          </div>
        ))}
      </dl>
      {briefing.named ? (
        briefing.arrivals.length ? (
          <ul className="mt-space-4 grid gap-space-2">
            {briefing.arrivals.map((arrival, index) => (
              <li
                className="rounded-md border border-rule p-space-3"
                key={`${arrival.kind}-${arrival.name}-${index}`}
              >
                <p className="text-body-strong">
                  {arrival.name} · {arrival.unit}
                </p>
                <p className="text-caption text-ink-muted">
                  {new Date(arrival.startsAt).toLocaleString(locale)} —{' '}
                  {new Date(arrival.endsAt).toLocaleString(locale)}
                </p>
                <p className="text-caption text-ink-muted">
                  {t('Check pass before entry')}
                </p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-space-4 text-body text-ink-muted">
            {t('No named arrivals today.')}
          </p>
        )
      ) : null}
      <nav className="mt-space-4 flex flex-wrap gap-space-2">
        <Link
          className="min-h-12 rounded-md border border-rule-strong px-space-4 py-space-3 font-semibold"
          href="/guard/visitors"
        >
          {t('Verify Visitor')}
        </Link>
        <Link
          className="min-h-12 rounded-md border border-rule-strong px-space-4 py-space-3 font-semibold"
          href="/guard/deliveries"
        >
          {t('Handle Parcels')}
        </Link>
      </nav>
    </Card>
  );
}
