// Show a deliberate no-permission state when a non-management role opens an admin route.
import Link from 'next/link';
import { ErrorPanel } from '@/components/ui/feedback';
import { translateMessage } from '@/core/i18n/messages';

export function AdminAccessDenied({
  locale,
  returnHref,
}: {
  locale: 'en' | 'hi';
  returnHref: string;
}) {
  return (
    <main className="mx-auto grid min-h-dvh max-w-content-default min-w-0 content-start gap-space-5 px-space-4 py-space-6">
      <Link className="text-brand underline" href={returnHref}>
        {translateMessage(locale, 'Back to Home')}
      </Link>
      <ErrorPanel
        message={translateMessage(
          locale,
          'You do not have access to this view. Return to your workspace or ask an administrator to review your access.',
        )}
        title={translateMessage(locale, 'You do not have access to this view')}
      />
    </main>
  );
}
