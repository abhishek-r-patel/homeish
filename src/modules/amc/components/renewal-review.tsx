// Summarise fixed-plan fulfilment and notice deadlines before the existing renewal action.
'use client';

import { Card } from '@/components/ui/record-display';
import { useUiTranslator } from '@/components/ui/language';
import type { AmcContract } from '../schemas/validation';

export function AmcRenewalReview({ contract }: { contract: AmcContract }) {
  const { translate: t } = useUiTranslator();
  const fixed = contract.schedule_mode === 'fixed';
  return (
    <Card title={t('Renewal review')} className="border-rule-strong">
      <dl className="grid gap-space-2 text-body">
        <div>
          <dt className="text-body-strong">{t('Schedule basis')}</dt>
          <dd>{fixed ? t('Fixed plan') : t('Estimated from visits')}</dd>
        </div>
        <div>
          <dt className="text-body-strong">{t('Contract expiry')}</dt>
          <dd>{contract.end_date}</dd>
        </div>
        <div>
          <dt className="text-body-strong">{t('Notice deadline')}</dt>
          <dd>{contract.notice_deadline ?? t('No fixed-plan deadline')}</dd>
        </div>
        <div>
          <dt className="text-body-strong">
            {t('Earliest outstanding service')}
          </dt>
          <dd>{contract.next_service_date ?? t('None')}</dd>
        </div>
        {fixed ? (
          <>
            <div>
              <dt className="text-body-strong">
                {t('Accepted before renewal')}
              </dt>
              <dd>
                {contract.fulfilment_percent === null
                  ? t('Not due')
                  : `${contract.accepted_rounds} / ${contract.due_rounds} (${contract.fulfilment_percent}%)`}
              </dd>
            </div>
            <div>
              <dt className="text-body-strong">{t('Open work')}</dt>
              <dd>
                {t('{missed} missed · {unresolved} unresolved', {
                  missed: contract.missed_rounds,
                  unresolved: contract.unresolved_rounds,
                })}
              </dd>
            </div>
          </>
        ) : null}
        <div>
          <dt className="text-body-strong">{t('Successor')}</dt>
          <dd>
            {contract.successor_id
              ? t('A linked successor already exists.')
              : t('No successor yet.')}
          </dd>
        </div>
      </dl>
    </Card>
  );
}
