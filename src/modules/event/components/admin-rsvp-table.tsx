// Render an event's per-flat RSVP table and contribution totals.
'use client';
import { useUiTranslator } from '@/components/ui/language';
import { formatLocalizedNumber } from '@/core/i18n/format';
import { Card } from '@/components/ui/data-display';
import { DataTable } from '@/components/ui/table-controls';
import type { EventAdminDetail } from '@/modules/event/schemas/validation';
import { EventRsvpChip, formatEventDateTime, formatEventMoney } from './shared';

type RsvpRow = EventAdminDetail['rsvps'][number];

export function AdminRsvpTable({ detail }: { detail: EventAdminDetail }) {
  const { locale, translate: t } = useUiTranslator();
  if (detail.rsvps.length === 0) {
    return (
      <Card title={t('RSVPs')}>
        <p className="text-body text-ink-muted">{t('No RSVPs yet.')}</p>
      </Card>
    );
  }
  const showCharges = detail.event.contributionType !== 'none';
  return (
    <Card title={t('RSVPs')} description={t('One response per flat.')}>
      <DataTable<RsvpRow>
        caption={t('RSVPs by flat')}
        rows={detail.rsvps}
        getRowId={(row) => row.rsvpId}
        getRowLabel={(row) => row.unitLabel}
        mobilePrimary={(row) => t('Flat {label}', { label: row.unitLabel })}
        mobileSecondary={(row) =>
          [
            row.status === 'going'
              ? t('{count} going', {
                  count: formatLocalizedNumber(row.headcount, locale ?? 'en'),
                })
              : null,
            showCharges ? formatEventMoney(row.netChargePaise, locale) : null,
            `${row.respondedByName ?? t('A resident')} · ${formatEventDateTime(row.respondedAt, locale)} IST`,
          ]
            .filter(Boolean)
            .join(' · ')
        }
        mobileStatus={(row) => `event_rsvp.${row.status}`}
        columns={[
          {
            id: 'unit',
            header: t('Flat'),
            render: (row) => row.unitLabel,
          },
          {
            id: 'status',
            header: t('Response'),
            render: (row) => <EventRsvpChip status={row.status} />,
          },
          {
            id: 'headcount',
            header: t('People'),
            align: 'right',
            render: (row) =>
              formatLocalizedNumber(row.headcount, locale ?? 'en'),
          },
          ...(showCharges
            ? [
                {
                  id: 'charge',
                  header: t('Charged'),
                  align: 'right' as const,
                  render: (row: RsvpRow) =>
                    formatEventMoney(row.netChargePaise, locale),
                },
              ]
            : []),
          {
            id: 'responded',
            header: t('Answered by'),
            render: (row) =>
              `${row.respondedByName ?? t('A resident')} · ${formatEventDateTime(row.respondedAt, locale)} IST`,
          },
        ]}
      />
    </Card>
  );
}
