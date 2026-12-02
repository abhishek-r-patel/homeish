// Show governance summaries and the reasoned archive or restore control.
'use client';
import { useId } from 'react';
import {
  ModuleActionForm,
  type ModuleFormAction,
} from '@/components/ui/module-action-form';
import { TextAreaInput } from '@/components/ui/specialized-inputs';
import {
  documentGovernanceArchiveInputSchema,
  type DocumentGovernanceRecord,
} from '@/modules/document/schemas/governance-validation';
import { useDocumentPresentation } from './presentation';
import {
  GOVERNANCE_LINK_CLASS as linkClass,
  governanceHref,
  KIND_LABELS,
} from './governance-presentation';
import type { GovernanceSelection } from './governance';

function text(form: FormData, name: string) {
  const value = form.get(name);
  return typeof value === 'string' ? value : '';
}
export function GovernanceArchiveForm({
  record,
  action,
}: {
  record: DocumentGovernanceRecord;
  action: ModuleFormAction;
}) {
  const { t } = useDocumentPresentation();
  const id = useId();
  const archived = record.archivedAt !== null;
  const nextArchived = !archived;
  return (
    <ModuleActionForm
      action={action}
      submitLabel={t(archived ? 'Restore record' : 'Archive record')}
      input={(form) =>
        documentGovernanceArchiveInputSchema.parse({
          recordId: record.id,
          archived: nextArchived,
          expectedVersion: record.version,
          reason: text(form, 'reason'),
        })
      }
    >
      <TextAreaInput
        id={`${id}-reason`}
        name="reason"
        label={t(archived ? 'Reason for restore' : 'Reason for archive')}
        required
        maxLength={500}
      />
    </ModuleActionForm>
  );
}

export function GovernanceRecordSummary({
  record,
  canManage,
  selection,
  baseHref,
}: {
  record: DocumentGovernanceRecord;
  canManage: boolean;
  selection: GovernanceSelection;
  baseHref: string;
}) {
  const { t, date } = useDocumentPresentation();
  const sourceState =
    record.source.state === 'needs_review'
      ? t('Needs review')
      : record.source.state === 'unlinked'
        ? t('No linked evidence')
        : t('Source available');
  const displayedState =
    record.source.state === 'needs_review' ||
    record.houseRule?.decisionState === 'needs_review'
      ? 'Needs review'
      : record.archivedAt
        ? 'Archived'
        : record.state === 'verified'
          ? 'Verified fact'
          : record.state === 'needs_review'
            ? 'Needs review'
            : 'Draft';
  return (
    <li className="grid min-w-0 gap-space-3 rounded-md border border-rule p-space-4">
      <div className="flex flex-wrap items-start justify-between gap-space-3">
        <div className="grid gap-space-1">
          <h3 className="text-body-strong break-words">{record.title}</h3>
          <p className="text-caption text-ink-muted">
            {t(KIND_LABELS[record.kind])} · {t(displayedState)}
          </p>
        </div>
        {canManage ? (
          <a
            className={linkClass}
            href={governanceHref(baseHref, selection, {
              kind: record.kind,
              recordId: record.id,
            })}
          >
            {t('Edit and history')}
          </a>
        ) : null}
      </div>
      <p className="text-body">
        {t('Evidence: {label} · {state}', {
          label: record.source.label,
          state: sourceState,
        })}
      </p>
      {record.validity ? (
        <p className="text-caption text-ink-muted">
          {t(
            record.validity.dateState === 'due_today'
              ? 'Due today — {date}'
              : record.validity.dateState === 'past_date'
                ? 'Past date — {date}'
                : record.validity.dateState === 'upcoming'
                  ? 'Upcoming — {date}'
                  : record.validity.expiryKind === 'perpetual'
                    ? 'Recorded as perpetual'
                    : 'Expiry unknown',
            {
              date:
                record.validity.expiryDate === null
                  ? ''
                  : date(`${record.validity.expiryDate}T00:00:00+05:30`),
            },
          )}
        </p>
      ) : null}
      {record.register ? (
        <div className="grid gap-space-1 text-caption text-ink-muted">
          {record.register.name ? <p>{record.register.name}</p> : null}
          {record.register.physicalLocation ? (
            <p>
              {t('Location: {value}', {
                value: record.register.physicalLocation,
              })}
            </p>
          ) : null}
          {record.register.custodian ? (
            <p>
              {t('Custodian: {value}', { value: record.register.custodian })}
            </p>
          ) : null}
        </div>
      ) : null}
      {record.amendment?.milestoneDate ? (
        <p className="text-caption text-ink-muted">
          {t('Recorded milestone {date}', {
            date: date(`${record.amendment.milestoneDate}T00:00:00+05:30`),
          })}
        </p>
      ) : null}
      {record.houseRule ? (
        <div className="grid gap-space-1 text-caption text-ink-muted">
          <p>{t('Publication locked')}</p>
          <p>
            {t(
              record.houseRule.decisionState === 'available'
                ? 'Approving decision available'
                : 'Approving decision needs review',
            )}
          </p>
        </div>
      ) : null}
    </li>
  );
}
