// Render role-specific loading, disabled and denied moving states.
'use client';

import { ModuleDisabledPage } from '@/core/modules/module-disabled-page';
import { Button } from '@/components/ui/button';
import { ErrorPanel, Skeleton } from '@/components/ui/feedback';
import { useTenancyPresentation } from './presentation';

export type TenancyAudience = 'resident' | 'management' | 'guard';
export type TenancyRouteStateKind =
  'loading' | 'disabled' | 'denied' | 'not_found' | 'invalid_filters' | 'error';

export function TenancyRouteState({
  kind,
  returnHref = '/',
  retryHref,
  referenceId,
  message,
  onRetry,
}: {
  kind: TenancyRouteStateKind;
  returnHref?: string;
  retryHref?: string;
  referenceId?: string;
  message?: string;
  onRetry?: () => void;
}) {
  const { t, translateFeedback } = useTenancyPresentation();
  if (kind === 'disabled')
    return (
      <ModuleDisabledPage
        embedded
        moduleKey="tenancy"
        returnHref={returnHref}
      />
    );
  const copy = {
    loading: {
      title: 'Loading moving requests',
      message: 'Loading the current schedule.',
    },
    denied: {
      title: 'Moving access is restricted',
      message:
        'You do not have access to this view. Return to your workspace or ask an administrator to review your access.',
    },
    not_found: {
      title: 'Move request unavailable',
      message:
        'This request is unavailable or you no longer have permission to view it. Return to the moving schedule.',
    },
    invalid_filters: {
      title: 'Check the moving filters',
      message:
        'Choose a listed status, a valid page and 10, 25, 50 or 100 rows per page. Clear the filters to continue.',
    },
    error: {
      title: 'Could not load moving requests',
      message:
        'No move data or dues clearance is confirmed. Retry; do not assume the move was completed.',
    },
  }[kind];
  return (
    <section className="grid min-w-0 gap-space-4">
      <h1 className="text-title font-semibold">{t('Move-in / Move-out')}</h1>
      {kind === 'loading' ? (
        <Skeleton label={t(copy.title)} rows={5} />
      ) : (
        <ErrorPanel
          title={t(copy.title)}
          message={message ? translateFeedback(message) : t(copy.message)}
          referenceId={referenceId}
          action={
            <div className="flex flex-wrap gap-space-3">
              {onRetry ? (
                <Button onClick={onRetry}>{t('Retry')}</Button>
              ) : retryHref ? (
                <a
                  href={retryHref}
                  className="inline-flex min-h-12 items-center text-brand underline"
                >
                  {t('Retry')}
                </a>
              ) : null}
              <a
                href={returnHref}
                className="inline-flex min-h-12 items-center text-brand underline"
              >
                {t(
                  kind === 'invalid_filters'
                    ? 'Clear Filters'
                    : 'Back to Workspace',
                )}
              </a>
            </div>
          }
        />
      )}
    </section>
  );
}
