// Manage factual document-governance records inside the existing Documents workspace.
'use client';
import {
  saveGovernanceRecordAction,
  setGovernanceRecordArchivedAction,
  updateDocumentReminderSettingsAction,
} from '@/app/(admin)/admin/documents/actions';
import { Button } from '@/components/ui/button';
import { CheckboxInput } from '@/components/ui/choice-controls';
import { Banner, EmptyState } from '@/components/ui/feedback';
import type { ModuleFormAction } from '@/components/ui/module-action-form';
import { ModuleActionForm } from '@/components/ui/module-action-form';
import { Card } from '@/components/ui/record-display';
import { SelectInput } from '@/components/ui/select-input';
import { documentSettingsInputSchema } from '@/modules/document/schemas/document-validation';
import {
  DOCUMENT_GOVERNANCE_KINDS,
  DOCUMENT_GOVERNANCE_SOURCE_KINDS,
  type DocumentGovernanceKind,
  type DocumentGovernanceRecord,
  type DocumentGovernanceSource,
} from '@/modules/document/schemas/governance-validation';
import { useId } from 'react';
import { GovernanceRecordForm } from './governance-form';
import {
  GOVERNANCE_PAGE_SIZE,
  KIND_LABELS,
  SOURCE_LABELS,
  governanceHref,
  GOVERNANCE_LINK_CLASS as linkClass,
} from './governance-presentation';
import {
  GovernanceArchiveForm,
  GovernanceRecordSummary,
} from './governance-records';
import { useDocumentPresentation } from './presentation';

export type GovernanceSelection = {
  kind: DocumentGovernanceKind;
  sourceKind: (typeof DOCUMENT_GOVERNANCE_SOURCE_KINDS)[number];
  sourceOffset: number;
  recordId?: string;
  archived: boolean;
  offset: number;
};

export type GovernanceHistory = {
  total: number;
  items: {
    id: string;
    action: 'create' | 'update' | 'verify' | 'archive' | 'restore';
    changedFields: string[];
    reason: string | null;
    createdAt: string;
    actorName: string | null;
    previousValues: Record<string, unknown>;
  }[];
};

export type GovernanceActions = {
  save: ModuleFormAction;
  archive: ModuleFormAction;
  settings: ModuleFormAction;
};

export const DEFAULT_GOVERNANCE_ACTIONS: GovernanceActions = {
  save: saveGovernanceRecordAction,
  archive: setGovernanceRecordArchivedAction,
  settings: updateDocumentReminderSettingsAction,
};

export function DocumentGovernanceWorkspace({
  records,
  total,
  detail,
  history,
  sources,
  decisionSources,
  selection,
  baseHref,
  canManage,
  writable,
  settings,
  canEditSettings = true,
  tenancyEnabled,
  meetingEnabled,
  actions = DEFAULT_GOVERNANCE_ACTIONS,
}: {
  records: readonly DocumentGovernanceRecord[];
  total: number;
  detail: DocumentGovernanceRecord | null;
  history: GovernanceHistory | null;
  sources: { total: number; items: readonly DocumentGovernanceSource[] };
  decisionSources: readonly DocumentGovernanceSource[];
  selection: GovernanceSelection;
  baseHref: string;
  canManage: boolean;
  writable: boolean;
  settings: { expiryRemindersEnabled: boolean };
  canEditSettings?: boolean;
  tenancyEnabled: boolean;
  meetingEnabled: boolean;
  actions?: GovernanceActions;
}) {
  const { t, date } = useDocumentPresentation();
  const id = useId();
  const sourceKindOptions = DOCUMENT_GOVERNANCE_SOURCE_KINDS.filter(
    (value) =>
      value !== 'meeting_resolution' ||
      selection.kind === 'amendment' ||
      selection.kind === 'house_rule',
  ).filter((value) => value !== 'tenancy_noc' || tenancyEnabled);
  const previousOffset = Math.max(0, selection.offset - GOVERNANCE_PAGE_SIZE);
  const nextOffset = selection.offset + GOVERNANCE_PAGE_SIZE;
  const previousSourceOffset = Math.max(
    0,
    selection.sourceOffset - GOVERNANCE_PAGE_SIZE,
  );
  const nextSourceOffset = selection.sourceOffset + GOVERNANCE_PAGE_SIZE;
  return (
    <section className="grid gap-space-5" aria-labelledby="governance-title">
      <header className="grid gap-space-2">
        <h2 id="governance-title" className="text-heading">
          {t('Document governance records')}
        </h2>
        <p className="text-body text-ink-muted">
          {t(
            'Factual certificate, register, amendment and house-rule records linked to existing evidence.',
          )}
        </p>
      </header>
      <Banner title={t('No legal-compliance claim')} tone="warning">
        {t(
          'A recorded date, source, vote, filing or approval is not a determination of legal effect, completeness or compliance.',
        )}
      </Banner>
      {canManage && !writable ? (
        <Banner title={t('Changes are paused')} tone="warning">
          {t('Records remain available, but this society is read-only.')}
        </Banner>
      ) : null}
      <Card
        title={t('Records')}
        description={t(
          'Committee members see ordinary details only when every linked source is available to them.',
        )}
      >
        <div className="grid gap-space-4">
          <div className="flex flex-wrap gap-space-4">
            <a
              className={linkClass}
              href={governanceHref(baseHref, selection, {
                archived: !selection.archived,
                offset: 0,
                recordId: undefined,
              })}
            >
              {t(
                selection.archived
                  ? 'Hide archived records'
                  : 'Show archived records',
              )}
            </a>
          </div>
          {records.length === 0 ? (
            <EmptyState
              title={t('No governance records yet')}
              description={t(
                canManage
                  ? 'Choose a record kind and source below to create the first factual record.'
                  : 'Authorized records will appear here.',
              )}
            />
          ) : (
            <ul className="grid gap-space-3">
              {records.map((record) => (
                <GovernanceRecordSummary
                  key={record.id}
                  record={record}
                  canManage={canManage}
                  selection={selection}
                  baseHref={baseHref}
                />
              ))}
            </ul>
          )}
          {total > GOVERNANCE_PAGE_SIZE ? (
            <nav
              aria-label={t('Governance record pages')}
              className="flex flex-wrap gap-space-4"
            >
              {selection.offset > 0 ? (
                <a
                  className={linkClass}
                  href={governanceHref(baseHref, selection, {
                    offset: previousOffset,
                    recordId: undefined,
                  })}
                >
                  {t('Previous records')}
                </a>
              ) : null}
              {nextOffset < total ? (
                <a
                  className={linkClass}
                  href={governanceHref(baseHref, selection, {
                    offset: nextOffset,
                    recordId: undefined,
                  })}
                >
                  {t('Next records')}
                </a>
              ) : null}
            </nav>
          ) : null}
        </div>
      </Card>
      {canManage ? (
        <>
          <Card title={t('Choose evidence')}>
            <div className="grid gap-space-4">
              <form method="get" action={baseHref} className="grid gap-space-3">
                <SelectInput
                  id={`${id}-kind-filter`}
                  name="governanceKind"
                  label={t('Record kind')}
                  defaultValue={selection.kind}
                  options={DOCUMENT_GOVERNANCE_KINDS.map((value) => ({
                    value,
                    label: t(KIND_LABELS[value]),
                  }))}
                />
                <SelectInput
                  id={`${id}-source-filter`}
                  name="governanceSourceKind"
                  label={t('Evidence type')}
                  defaultValue={
                    selection.kind === 'house_rule'
                      ? 'document_version'
                      : selection.sourceKind
                  }
                  disabled={selection.kind === 'house_rule'}
                  options={sourceKindOptions.map((value) => ({
                    value,
                    label: t(SOURCE_LABELS[value]),
                  }))}
                />
                <Button type="submit" variant="secondary">
                  {t('Load source choices')}
                </Button>
              </form>
              {!meetingEnabled &&
              (selection.sourceKind === 'meeting_resolution' ||
                selection.kind === 'house_rule') ? (
                <Banner title={t('Meetings is off')} tone="warning">
                  {t(
                    'Turn on Meetings before choosing a decision source. Existing related records and history are hidden while it is off.',
                  )}
                </Banner>
              ) : sources.total === 0 ? (
                <EmptyState
                  title={t('No authorized evidence in this page')}
                  description={t(
                    selection.kind === 'amendment'
                      ? 'Add or link an authorized document, NOC or meeting decision, or change the source type.'
                      : 'Choose another source type or publish an eligible source in Documents first.',
                  )}
                />
              ) : (
                <p className="text-caption text-ink-muted">
                  {t(
                    '{total} authorized {kind} sources found. Showing this 25-source page.',
                    {
                      total: sources.total,
                      kind: t(SOURCE_LABELS[selection.sourceKind]),
                    },
                  )}
                </p>
              )}
              {sources.total > GOVERNANCE_PAGE_SIZE ? (
                <nav
                  aria-label={t('Evidence pages')}
                  className="flex flex-wrap gap-space-4"
                >
                  {selection.sourceOffset > 0 ? (
                    <a
                      className={linkClass}
                      href={governanceHref(baseHref, selection, {
                        sourceOffset: previousSourceOffset,
                      })}
                    >
                      {t('Previous evidence')}
                    </a>
                  ) : null}
                  {nextSourceOffset < sources.total ? (
                    <a
                      className={linkClass}
                      href={governanceHref(baseHref, selection, {
                        sourceOffset: nextSourceOffset,
                      })}
                    >
                      {t('Next evidence')}
                    </a>
                  ) : null}
                </nav>
              ) : null}
            </div>
          </Card>
          {writable ? (
            <Card
              title={t(
                detail ? 'Edit governance record' : 'Add governance record',
              )}
              description={t(KIND_LABELS[selection.kind])}
            >
              <GovernanceRecordForm
                key={`${selection.kind}-${selection.sourceKind}-${detail?.version ?? 'new'}`}
                kind={selection.kind}
                sourceKind={selection.sourceKind}
                sources={sources.items}
                decisionSources={decisionSources}
                record={detail ?? undefined}
                action={actions.save}
              />
            </Card>
          ) : null}
          {detail ? (
            <Card title={t('Private history')}>
              <div className="grid gap-space-4">
                {history?.items.length ? (
                  <ol className="grid gap-space-3">
                    {history.items.map((revision) => (
                      <li
                        key={revision.id}
                        className="grid gap-space-1 rounded-md border border-rule p-space-3"
                      >
                        <p className="text-body-strong">
                          {revision.actorName ?? t('Administrator')} ·{' '}
                          {t(revision.action)}
                        </p>
                        <p className="text-caption text-ink-muted">
                          {date(revision.createdAt)}
                        </p>
                        {revision.reason ? (
                          <p className="text-body break-words">
                            {revision.reason}
                          </p>
                        ) : null}
                      </li>
                    ))}
                  </ol>
                ) : (
                  <EmptyState
                    title={t('No history yet')}
                    description={t(
                      'Corrections and archive changes will appear here.',
                    )}
                  />
                )}
                {writable ? (
                  <GovernanceArchiveForm
                    record={detail}
                    action={actions.archive}
                  />
                ) : null}
              </div>
            </Card>
          ) : null}
          {canEditSettings ? (
            <Card
              title={t('Expiry reminders')}
              description={t(
                'Off by default. In-app notifications go only to active administrators at 30, 7 and 0 days. No email, SMS or push.',
              )}
            >
              <ModuleActionForm
                action={actions.settings}
                submitLabel={t('Save reminder setting')}
                successFeedback="toast"
                input={(form) =>
                  documentSettingsInputSchema.parse({
                    expiryRemindersEnabled:
                      form.get('expiryRemindersEnabled') === 'on',
                  })
                }
              >
                <CheckboxInput
                  id={`${id}-reminders`}
                  name="expiryRemindersEnabled"
                  label={t('Enable document-expiry in-app reminders')}
                  defaultChecked={settings.expiryRemindersEnabled}
                  description={t(
                    'A missed schedule sends one catch-up for the latest crossed milestone. If no active administrator can receive it, it stays pending.',
                  )}
                />
              </ModuleActionForm>
            </Card>
          ) : null}
        </>
      ) : null}
    </section>
  );
}
