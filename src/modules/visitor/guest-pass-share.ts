// Build the localized text shown in a native share sheet or fallback link.
import { formatLocalizedDateTime } from '../../core/i18n/format';
import type { MessageValues } from '../../core/i18n/messages';

export type GuestPassShareDetails = {
  id: string;
  code: string;
  societyName: string;
  timezone: string;
  validFrom: string;
  validTo: string;
  visitorName: string;
};

type Translate = (source: string, values?: MessageValues) => string;

export function buildGuestPassShareText(
  details: GuestPassShareDetails,
  locale: 'en' | 'hi',
  translate: Translate,
) {
  const format = (value: string) =>
    formatLocalizedDateTime(new Date(value), locale, {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: details.timezone,
    });
  return [
    translate('Guest pass for {visitor} at {society}.', {
      society: details.societyName,
      visitor: details.visitorName,
    }),
    translate('Valid from: {date}', { date: format(details.validFrom) }),
    translate('Valid until: {date}', { date: format(details.validTo) }),
    translate('Single-use entry code: {code}', { code: details.code }),
  ].join('\n');
}
