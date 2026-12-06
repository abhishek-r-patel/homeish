// Resident form for submitting a service request with optional photos.
import { Banner } from '@/components/ui/feedback';
import { Card } from '@/components/ui/record-display';
import { translateMessage } from '@/core/i18n/messages';
import { getRequestLocale } from '@/core/i18n/request-locale';
import { ServiceRequestCreateForm } from '@/modules/service-requests/components/create-form';
import { getServiceRequestCreateOptions } from '@/modules/service-requests/server/operations';
import Link from 'next/link';

export const metadata = {
  title: 'New Request | Homeish',
  robots: { index: false, follow: false },
};

export default async function NewServiceRequestPage() {
  const locale = await getRequestLocale();
  const t = (source: string) => translateMessage(locale, source);
  const { categories, units } = await getServiceRequestCreateOptions();
  return (
    <section className="grid min-w-0 gap-space-5">
      <header className="grid gap-space-2">
        <Link className="text-body text-brand underline" href="/requests">
          {t('Back to Requests')}
        </Link>
        <h1 className="text-title font-semibold">{t('New Service Request')}</h1>
        <p className="text-body text-ink-muted">
          {t('Share enough detail to help the society resolve the issue.')}
        </p>
      </header>
      {categories.length === 0 ? (
        <Banner tone="info">
          {t(
            'The society has no active request categories. Contact the society office.',
          )}
        </Banner>
      ) : (
        <Card className="min-w-0" title={t('Request Details')}>
          <ServiceRequestCreateForm categories={categories} units={units} />
        </Card>
      )}
    </section>
  );
}
