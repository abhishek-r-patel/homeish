// Compose the Home Services administration workspace and moderation panel.
'use client';

import { StatusChip } from '@/components/ui/data-display';
import { Banner, EmptyState } from '@/components/ui/feedback';
import { useUiTranslator } from '@/components/ui/language';
import { Card } from '@/components/ui/record-display';
import type { HomeServicesAdminWorkspace } from '@/modules/home-services/schemas/validation';
import {
  homeServicesManagedState,
  homeServicesStarLabel,
} from '@/modules/home-services/server/presentation';
import { ProviderForm, ProviderList, SuggestForm } from './admin-provider-list';
import {
  HOME_SERVICES_ACTIONS,
  HomeServicesCommentText,
  HomeServicesQuickAction,
  HomeServicesTruncatedNote,
  formatHomeServicesUiDate,
  type HomeServicesActions,
} from './shared';

const SUMMARY_CLASS =
  'min-h-12 cursor-pointer content-center text-brand underline focus-visible:outline-2 focus-visible:outline-focus';

export function HomeServicesAdminView({
  workspace,
  actions = HOME_SERVICES_ACTIONS,
}: {
  workspace: HomeServicesAdminWorkspace;
  actions?: HomeServicesActions;
}) {
  const { locale, translate: t } = useUiTranslator();
  const { can_manage: canManage, can_suggest: canSuggest } = workspace;
  const pending = workspace.providers.filter(
    (item) => homeServicesManagedState(item) === 'pending',
  );
  const listed = workspace.providers.filter(
    (item) => homeServicesManagedState(item) === 'listed',
  );
  const past = workspace.providers.filter((item) => {
    const state = homeServicesManagedState(item);
    return state === 'archived' || state === 'rejected';
  });
  return (
    <section className="grid min-w-0 gap-space-4">
      <div className="grid gap-space-1">
        <h1 className="text-title font-semibold">{t('Home Services')}</h1>
        <p className="text-body text-ink-muted">
          {t(
            'Curate the local providers residents can call. Residents rate them; there are no provider logins or bookings.',
          )}
        </p>
      </div>
      {!canManage ? (
        <Banner title={t('Committee View')}>
          {t(
            'You can see every provider and suggest new ones. An administrator approves suggestions before residents see them.',
          )}
        </Banner>
      ) : null}
      {canManage ? (
        <Card title={t('Add a Provider')}>
          <details>
            <summary className={SUMMARY_CLASS}>{t('Add a Provider')}</summary>
            <ProviderForm provider={null} actions={actions} />
          </details>
        </Card>
      ) : null}
      {canSuggest ? (
        <Card
          title={t('Suggest a Provider')}
          description={t(
            'An administrator reviews your suggestion before residents see it.',
          )}
        >
          <details>
            <summary className={SUMMARY_CLASS}>
              {t('Suggest a Provider')}
            </summary>
            <SuggestForm actions={actions} />
          </details>
        </Card>
      ) : null}
      <HomeServicesTruncatedNote truncated={workspace.truncated} />
      {workspace.providers.length === 0 ? (
        <EmptyState
          title={t('No Providers Yet')}
          description={t(
            canManage
              ? 'Add the first provider so residents can find trusted local help.'
              : 'No providers have been listed or suggested yet.',
          )}
        />
      ) : (
        <>
          <ProviderList
            title={t('Awaiting Approval')}
            description={t(
              'Committee suggestions are hidden from residents until approved.',
            )}
            providers={pending}
            empty={t('No suggestions are waiting.')}
            canManage={canManage}
            actions={actions}
          />
          <ProviderList
            title={t('Listed Providers')}
            providers={listed}
            empty={t('No providers are listed for residents.')}
            canManage={canManage}
            actions={actions}
          />
          {past.length > 0 ? (
            <ProviderList
              title={t('Archived and Not Approved')}
              providers={past}
              empty=""
              canManage={canManage}
              actions={actions}
            />
          ) : null}
        </>
      )}
      <Card
        title={t('Recent Comments')}
        description={t(
          "Hiding a comment removes it from residents' view. The stars still count in the average.",
        )}
      >
        {workspace.comments.length === 0 ? (
          <p className="text-body text-ink-muted">{t('No comments yet.')}</p>
        ) : (
          <ul className="grid gap-space-3">
            {workspace.comments.map((comment) => (
              <li
                key={comment.id}
                className="grid min-w-0 gap-space-1 border-b border-rule pb-space-3 last:border-b-0"
              >
                <div className="flex flex-wrap items-center gap-space-2">
                  <span className="text-body-strong break-words">
                    {comment.provider_name}
                  </span>
                  <span className="text-caption text-ink-muted">
                    {t(homeServicesStarLabel(comment.stars))}
                  </span>
                  {comment.comment_hidden ? (
                    <StatusChip status="home_services.comment_hidden" />
                  ) : null}
                </div>
                <HomeServicesCommentText comment={comment.comment} />
                <p className="text-caption text-ink-muted">
                  {comment.rater_name ? `${comment.rater_name} · ` : ''}
                  {formatHomeServicesUiDate(comment.updated_at, locale)}
                </p>
                {canManage ? (
                  <HomeServicesQuickAction
                    action={actions.setCommentVisibility}
                    input={{
                      ratingId: comment.id,
                      hidden: !comment.comment_hidden,
                    }}
                    label={t(
                      comment.comment_hidden ? 'Show Comment' : 'Hide Comment',
                    )}
                    confirmMessage={
                      comment.comment_hidden
                        ? undefined
                        : t(
                            'Hide this comment from residents? The stars still count.',
                          )
                    }
                  />
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </section>
  );
}
