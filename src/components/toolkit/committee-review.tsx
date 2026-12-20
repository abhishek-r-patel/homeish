// Show P81 independent-review controls, pending decisions and custody findings.
'use client';
import { useState } from 'react';
import { Card } from '@/components/ui/record-display';
import {
  ModuleActionForm,
  type ModuleFormAction,
} from '@/components/ui/module-action-form';
import { useUiTranslator } from '@/components/ui/language';
import { SelectInput } from '@/components/ui/select-input';
import { TextInput } from '@/components/ui/text-input';
import {
  committeeCustodyRecordInputSchema,
  committeeReviewDecisionInputSchema,
  committeeSettingPreviewInputSchema,
  committeeSettingSaveInputSchema,
  type CommitteeCustodyChecks,
  type CommitteeSettingsView,
} from '@/core/toolkit/committee-schemas';

export interface CommitteeReviewActions {
  previewSetting: ModuleFormAction;
  saveSetting: ModuleFormAction;
  decide: ModuleFormAction;
  recordCustody: ModuleFormAction;
}

function uuid() {
  return crypto.randomUUID();
}

type SettingPreview = {
  current_value: boolean;
  requested_value: boolean;
  requires_confirmation: boolean;
  affected_transfers: unknown[];
  affected_count: number;
  version: number;
};

export function CommitteeReview({
  settings,
  custody,
  actions,
}: {
  settings: CommitteeSettingsView;
  custody: CommitteeCustodyChecks;
  actions: CommitteeReviewActions;
}) {
  const { translate: t } = useUiTranslator();
  const [preview, setPreview] = useState<SettingPreview | null>(null);
  return (
    <section className="grid gap-space-5">
      <Card
        title={t('Independent Handover Review')}
        description={
          settings.require_independent_review
            ? t(
                'Required for releases, custody, exception closure and re-election witness.',
              )
            : t('One administrator may complete checks with a reason.')
        }
      >
        {settings.can_manage ? (
          <div className="grid gap-space-4">
            <ModuleActionForm
              action={actions.previewSetting}
              onSaved={(data) => setPreview(data as SettingPreview)}
              submitLabel={t('Preview Change')}
              input={(form) =>
                committeeSettingPreviewInputSchema.parse({
                  requestedValue:
                    String(form.get('requestedValue') ?? '') === 'true',
                })
              }
            >
              <SelectInput
                id="committee-review-requested"
                label={t('Require independent review')}
                name="requestedValue"
                options={[
                  {
                    value: String(!settings.require_independent_review),
                    label: settings.require_independent_review
                      ? t('Turn off')
                      : t('Turn on'),
                  },
                  {
                    value: String(settings.require_independent_review),
                    label: settings.require_independent_review
                      ? t('Keep on')
                      : t('Keep off'),
                  },
                ]}
              />
            </ModuleActionForm>
            {preview ? (
              <div className="grid gap-space-2 rounded-md border border-rule p-space-3">
                <p className="text-body-strong">
                  {preview.affected_count > 0
                    ? t('{count} open handovers will be affected', {
                        count: preview.affected_count,
                      })
                    : t('No pending handover will be affected')}
                </p>
                <ModuleActionForm
                  action={actions.saveSetting}
                  submitLabel={t('Apply Setting Change')}
                  input={(form) =>
                    committeeSettingSaveInputSchema.parse({
                      requestedValue: preview.requested_value,
                      reason: String(form.get('reason') ?? ''),
                      expectedVersion: preview.version,
                      confirmedImpact: preview.affected_transfers,
                      clientRequestId: uuid(),
                    })
                  }
                >
                  <TextInput
                    id="committee-review-change-reason"
                    label={t('Reason for the change')}
                    maxLength={500}
                    minLength={5}
                    name="reason"
                    required
                  />
                </ModuleActionForm>
              </div>
            ) : null}
          </div>
        ) : null}
      </Card>

      <div className="grid gap-space-3">
        <h3 className="text-body-strong">{t('Pending independent reviews')}</h3>
        {settings.pending_reviews.length ? (
          settings.pending_reviews.map((review) => (
            <Card key={review.id} title={t(review.kind.replaceAll('_', ' '))}>
              <p>{review.reason}</p>
              <p className="text-caption text-ink-muted">{review.created_at}</p>
              {settings.can_manage ? (
                <div className="grid gap-space-2 medium:grid-cols-2">
                  <ModuleActionForm
                    action={actions.decide}
                    submitLabel={t('Approve independently')}
                    input={(form) =>
                      committeeReviewDecisionInputSchema.parse({
                        reviewId: review.id,
                        approve: true,
                        note:
                          String(form.get(`note-${review.id}`) ?? '') || null,
                      })
                    }
                  >
                    <TextInput
                      id={`committee-review-approve-${review.id}`}
                      label={t('Approval note')}
                      maxLength={500}
                      name={`note-${review.id}`}
                    />
                  </ModuleActionForm>
                  <ModuleActionForm
                    action={actions.decide}
                    submitLabel={t('Reject independently')}
                    input={(form) =>
                      committeeReviewDecisionInputSchema.parse({
                        reviewId: review.id,
                        approve: false,
                        note: String(form.get(`reject-${review.id}`) ?? ''),
                      })
                    }
                  >
                    <TextInput
                      id={`committee-review-reject-${review.id}`}
                      label={t('Reason for rejection')}
                      maxLength={500}
                      name={`reject-${review.id}`}
                    />
                  </ModuleActionForm>
                </div>
              ) : null}
            </Card>
          ))
        ) : (
          <p className="text-caption text-ink-muted">
            {t('No pending reviews.')}
          </p>
        )}
      </div>

      <div className="grid gap-space-3">
        <h3 className="text-body-strong">{t('Custody checks')}</h3>
        {custody.length ? (
          custody.map((check) => (
            <Card
              description={`${check.period_key} · Due ${check.due_on}`}
              key={check.id}
              title={`${check.post_name} · ${check.holder_name ?? t('Member')}`}
            >
              <p>{check.finding ?? t('No finding recorded.')}</p>
              {settings.can_manage && check.status === 'pending' ? (
                <ModuleActionForm
                  action={actions.recordCustody}
                  submitLabel={t('Submit Finding')}
                  input={(form) =>
                    committeeCustodyRecordInputSchema.parse({
                      checkId: check.id,
                      result: String(form.get('result') ?? ''),
                      finding: String(form.get('finding') ?? ''),
                      expectedVersion: check.version,
                      clientRequestId: uuid(),
                    })
                  }
                >
                  <SelectInput
                    id={`committee-custody-result-${check.id}`}
                    label={t('Result')}
                    name="result"
                    options={[
                      { value: 'checked', label: t('Checked') },
                      { value: 'missing', label: t('Missing') },
                    ]}
                  />
                  <TextInput
                    id={`committee-custody-finding-${check.id}`}
                    label={t('Finding')}
                    maxLength={1000}
                    minLength={5}
                    name="finding"
                    required
                  />
                </ModuleActionForm>
              ) : null}
            </Card>
          ))
        ) : (
          <p className="text-caption text-ink-muted">
            {t('Quarterly custody checks appear here when due.')}
          </p>
        )}
      </div>
    </section>
  );
}
