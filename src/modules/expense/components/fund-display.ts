// Share fund-page date formatting and the GET-filter field style.
import { formatLocalizedDate } from '@/core/i18n/format';

export const fundFieldClass =
  'min-h-12 min-w-0 rounded-md border border-rule-strong bg-surface px-space-3';

export function localizedFundDate(value: string, locale: 'en' | 'hi') {
  return formatLocalizedDate(
    new Date(`${value.slice(0, 10)}T00:00:00.000Z`),
    locale,
    { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' },
  );
}
