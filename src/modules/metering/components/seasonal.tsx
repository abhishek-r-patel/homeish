// Assign editable seasonal checks, submit evidence and review findings.
'use client';
import { useId } from 'react';
import { Banner } from '@/components/ui/feedback';
import { Card } from '@/components/ui/record-display';
import { ModuleActionForm } from '@/components/ui/module-action-form';
import { SelectInput } from '@/components/ui/select-input';
import { TextAreaInput } from '@/components/ui/specialized-inputs';
import { TextInput } from '@/components/ui/text-input';
import {
  METERING_SEASONAL_KINDS,
  meteringFindingReviewInputSchema,
  meteringFindingSubmitInputSchema,
  meteringSeasonalCheckInputSchema,
  meteringSeasonalTemplateInputSchema,
  type MeteringResourceWorkspace,
} from '@/modules/metering/schemas/resources';
import type { MeteringActions } from './shared';
import { METERING_ACTIONS, useMeteringCopy } from './shared';

function TemplateForm({ actions }: { actions: MeteringActions }) {
  const { t } = useMeteringCopy();
  const id = useId();
  return (
    <ModuleActionForm
      action={actions.saveSeasonalTemplate}
      idempotent
      submitLabel={t('Add Seasonal Template')}
      input={(form, clientRequestId) =>
        meteringSeasonalTemplateInputSchema.parse({
          templateId: null,
          templateKind: form.get('templateKind'),
          title: String(form.get('title') ?? ''),
          instructions: String(form.get('instructions') ?? ''),
          active: true,
          expectedVersion: null,
          clientRequestId,
        })
      }
    >
      <div className="grid gap-space-3 medium:grid-cols-2">
        <SelectInput
          id={`${id}-kind`}
          name="templateKind"
          label={t('Season')}
          options={METERING_SEASONAL_KINDS.map((value) => ({
            value,
            label: value,
          }))}
          required
        />
        <TextInput
          id={`${id}-title`}
          name="title"
          label={t('Template title')}
          required
        />
      </div>
      <TextAreaInput
        id={`${id}-instructions`}
        name="instructions"
        label={t('Instructions')}
        required
      />
    </ModuleActionForm>
  );
}

function CheckForm({
  workspace,
  actions,
}: {
  workspace: MeteringResourceWorkspace;
  actions: MeteringActions;
}) {
  const { t } = useMeteringCopy();
  const id = useId();
  if (!workspace.templates.length) return null;
  return (
    <ModuleActionForm
      action={actions.saveSeasonalCheck}
      idempotent
      submitLabel={t('Assign Seasonal Check')}
      input={(form, clientRequestId) =>
        meteringSeasonalCheckInputSchema.parse({
          templateId: String(form.get('templateId') ?? ''),
          resourceId: String(form.get('resourceId') ?? '') || null,
          assigneeId: String(form.get('assigneeId') ?? ''),
          dueDate: String(form.get('dueDate') ?? ''),
          linkedDutyOccurrenceId:
            String(form.get('linkedDutyOccurrenceId') ?? '') || null,
          linkedRepairId: String(form.get('linkedRepairId') ?? '') || null,
          clientRequestId,
        })
      }
    >
      <div className="grid gap-space-3 medium:grid-cols-2">
        <SelectInput
          id={`${id}-template`}
          name="templateId"
          label={t('Template')}
          options={workspace.templates
            .filter(({ active }) => active)
            .map((template) => ({
              value: template.id,
              label: template.title,
            }))}
          required
        />
        <SelectInput
          id={`${id}-resource`}
          name="resourceId"
          label={t('Resource (optional)')}
          options={[
            { value: '', label: t('General check') },
            ...workspace.resources
              .filter(({ active }) => active)
              .map((resource) => ({
                value: resource.id,
                label: `${resource.site} · ${resource.label}`,
              })),
          ]}
        />
        <SelectInput
          id={`${id}-assignee`}
          name="assigneeId"
          label={t('Owner')}
          options={workspace.workers.map((worker) => ({
            value: worker.id,
            label: `${worker.name} · ${worker.role}`,
          }))}
          required
        />
        <TextInput
          id={`${id}-due`}
          name="dueDate"
          type="date"
          label={t('Due date')}
          required
        />
        <TextInput
          id={`${id}-duty`}
          name="linkedDutyOccurrenceId"
          label={t('Duty occurrence ID (optional)')}
        />
        <TextInput
          id={`${id}-repair`}
          name="linkedRepairId"
          label={t('Repair ID (optional)')}
        />
      </div>
    </ModuleActionForm>
  );
}

export function MeteringSeasonal({
  workspace,
  actions = METERING_ACTIONS,
}: {
  workspace: MeteringResourceWorkspace;
  actions?: MeteringActions;
}) {
  const { t } = useMeteringCopy();
  const submitted = workspace.findings.filter(
    ({ status }) => status === 'submitted',
  );
  return (
    <section className="grid gap-space-5">
      {workspace.can_manage ? (
        <Card
          title={t('Seasonal Plan')}
          description={t(
            'Edit templates, assign dated evidence checks and connect existing Duty or Repair work explicitly.',
          )}
        >
          <details>
            <summary className="min-h-12 cursor-pointer content-center text-brand underline">
              {t('Add Seasonal Template')}
            </summary>
            <div className="pt-space-3">
              <TemplateForm actions={actions} />
            </div>
          </details>
          <div className="pt-space-4">
            <CheckForm workspace={workspace} actions={actions} />
          </div>
        </Card>
      ) : null}

      <Card title={t('Seasonal Checks')}>
        {workspace.checks.length === 0 ? (
          <Banner tone="neutral" title={t('No seasonal checks')}>
            {t(
              'An administrator can start a summer, monsoon, supplies, tank, pest or safety check.',
            )}
          </Banner>
        ) : (
          <ul className="grid gap-space-3">
            {workspace.checks.map((check) => (
              <li
                key={check.id}
                className="grid gap-space-2 rounded-md border border-rule p-space-4"
              >
                <div className="flex flex-wrap justify-between gap-space-2">
                  <p className="font-semibold">{check.title}</p>
                  <span className="text-caption">{check.status}</span>
                </div>
                <p className="text-body">{check.instructions}</p>
                <p className="text-caption text-ink-muted">
                  {t('Due')} {check.due_date}
                  {check.linked_duty_occurrence_id
                    ? ` · ${t('Duty linked')}`
                    : ''}
                  {check.linked_repair_id ? ` · ${t('Repair linked')}` : ''}
                </p>
                {check.status === 'assigned' || check.status === 'returned' ? (
                  <details>
                    <summary className="min-h-12 cursor-pointer content-center text-brand underline">
                      {t('Submit Finding')}
                    </summary>
                    <ModuleActionForm
                      action={actions.submitFinding}
                      idempotent
                      submitLabel={t('Send Finding for Review')}
                      input={(form, clientRequestId) =>
                        meteringFindingSubmitInputSchema.parse({
                          checkId: check.id,
                          result: form.get('result'),
                          note: String(form.get('note') ?? ''),
                          evidenceReference: String(
                            form.get('evidenceReference') ?? '',
                          ),
                          clientRequestId,
                        })
                      }
                    >
                      <SelectInput
                        id={`finding-result-${check.id}`}
                        name="result"
                        label={t('Finding')}
                        options={[
                          { value: 'clear', label: t('Clear') },
                          {
                            value: 'needs_followup',
                            label: t('Needs follow-up'),
                          },
                        ]}
                        required
                      />
                      <TextAreaInput
                        id={`finding-note-${check.id}`}
                        name="note"
                        label={t('Finding note')}
                        required
                      />
                      <TextInput
                        id={`finding-evidence-${check.id}`}
                        name="evidenceReference"
                        label={t('Evidence reference')}
                        required
                      />
                    </ModuleActionForm>
                  </details>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </Card>

      {workspace.can_manage ? (
        <Card title={t('Evidence to Review')}>
          {submitted.length === 0 ? (
            <p className="text-body text-ink-muted">
              {t('No findings are waiting for review.')}
            </p>
          ) : (
            <ul className="grid gap-space-3">
              {submitted.map((finding) => (
                <li
                  key={finding.id}
                  className="rounded-md border border-rule p-space-4"
                >
                  <p className="font-semibold">{finding.result}</p>
                  <p className="text-body">{finding.note}</p>
                  <ModuleActionForm
                    action={actions.reviewFinding}
                    submitLabel={t('Confirm Finding')}
                    input={() =>
                      meteringFindingReviewInputSchema.parse({
                        findingId: finding.id,
                        decision: 'confirm',
                        reason: null,
                      })
                    }
                  >
                    <p className="text-caption text-ink-muted">
                      {t('Confirm only after checking the submitted evidence.')}
                    </p>
                  </ModuleActionForm>
                  <details>
                    <summary className="min-h-12 cursor-pointer content-center text-brand underline">
                      {t('Return Finding')}
                    </summary>
                    <ModuleActionForm
                      action={actions.reviewFinding}
                      submitLabel={t('Return for correction')}
                      input={(form) =>
                        meteringFindingReviewInputSchema.parse({
                          findingId: finding.id,
                          decision: 'return',
                          reason: String(form.get('reason') ?? ''),
                        })
                      }
                    >
                      <TextAreaInput
                        id={`return-finding-${finding.id}`}
                        name="reason"
                        label={t('Reason for return')}
                        required
                      />
                    </ModuleActionForm>
                  </details>
                </li>
              ))}
            </ul>
          )}
        </Card>
      ) : null}
    </section>
  );
}
