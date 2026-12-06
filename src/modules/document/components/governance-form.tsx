// Edit a single document-governance record with its evidence and private correction reason.
'use client';
import { useId, useState } from 'react';
import { CheckboxInput } from '@/components/ui/choice-controls';
import { Banner } from '@/components/ui/feedback';
import {
  ModuleActionForm,
  type ModuleFormAction,
} from '@/components/ui/module-action-form';
import { SelectInput } from '@/components/ui/select-input';
import { TextAreaInput } from '@/components/ui/specialized-inputs';
import { TextInput } from '@/components/ui/text-input';
import {
  DOCUMENT_GOVERNANCE_MAINTENANCE_STATES,
  DOCUMENT_GOVERNANCE_MILESTONE_KINDS,
  DOCUMENT_GOVERNANCE_SOURCE_KINDS,
  documentGovernanceSaveInputSchema,
  type DocumentGovernanceKind,
  type DocumentGovernanceRecord,
  type DocumentGovernanceSource,
} from '@/modules/document/schemas/governance-validation';
import { useDocumentPresentation } from './presentation';
import {
  MAINTENANCE_LABELS,
  MILESTONE_LABELS,
  SOURCE_LABELS,
} from './governance-presentation';
import type { GovernanceSelection } from './governance';
function text(form: FormData, name: string) {
  const value = form.get(name);
  return typeof value === 'string' ? value : '';
}

function nullableText(form: FormData, name: string) {
  return text(form, name) || null;
}

function sourceOptions(
  sources: readonly DocumentGovernanceSource[],
  t: ReturnType<typeof useDocumentPresentation>['t'],
  existing?: {
    id?: string | null;
    kind?: (typeof DOCUMENT_GOVERNANCE_SOURCE_KINDS)[number];
    label: string;
  },
) {
  const options = sources.map((source) => ({
    value: source.id,
    label: `${source.title}${source.fileName ? ` · ${source.fileName}` : ''}${
      source.versionNumber
        ? ` · ${t('Version {number}', { number: source.versionNumber })}`
        : ''
    }${source.historical ? ` · ${t('Historical')}` : ''}`,
  }));
  if (existing?.id && !options.some((option) => option.value === existing.id)) {
    options.unshift({
      value: existing.id,
      label: `${existing.label} ${t('(Currently Linked)')}`,
    });
  }
  return options;
}

function governanceDetails(kind: DocumentGovernanceKind, form: FormData) {
  if (kind === 'validity') {
    return {
      issuingAuthority: nullableText(form, 'issuingAuthority'),
      reference: nullableText(form, 'reference'),
      issueDate: nullableText(form, 'issueDate'),
      expiryKind: text(form, 'expiryKind') as 'unknown' | 'dated' | 'perpetual',
      expiryDate: nullableText(form, 'expiryDate'),
    };
  }
  if (kind === 'register') {
    return {
      name: nullableText(form, 'registerName'),
      type: nullableText(form, 'registerType'),
      basis: nullableText(form, 'basis'),
      maintenanceState: nullableText(form, 'maintenanceState') as
        (typeof DOCUMENT_GOVERNANCE_MAINTENANCE_STATES)[number] | null,
      clauseOrPage: nullableText(form, 'clauseOrPage'),
      format: nullableText(form, 'format'),
      physicalLocation: nullableText(form, 'physicalLocation'),
      custodian: nullableText(form, 'custodian'),
      reviewDate: nullableText(form, 'reviewDate'),
    };
  }
  if (kind === 'amendment') {
    return {
      milestoneType: text(form, 'milestoneType') as
        'meeting' | 'filing' | 'registrar_approval',
      milestoneDate: nullableText(form, 'milestoneDate'),
      note: nullableText(form, 'note'),
      historicalEvidence: form.get('historicalEvidence') === 'on',
    };
  }
  return {
    text: nullableText(form, 'ruleText'),
    approvalDate: nullableText(form, 'approvalDate'),
    effectiveDate: nullableText(form, 'effectiveDate'),
  };
}

export function GovernanceRecordForm({
  kind,
  sourceKind,
  sources,
  decisionSources,
  record,
  action,
}: {
  kind: DocumentGovernanceKind;
  sourceKind: GovernanceSelection['sourceKind'];
  sources: readonly DocumentGovernanceSource[];
  decisionSources: readonly DocumentGovernanceSource[];
  record?: DocumentGovernanceRecord;
  action: ModuleFormAction;
}) {
  const { t } = useDocumentPresentation();
  const id = useId();
  const [state, setState] = useState<'draft' | 'verified'>(
    record?.state === 'verified' ? 'verified' : 'draft',
  );
  const [expiryKind, setExpiryKind] = useState<
    'unknown' | 'dated' | 'perpetual'
  >(record?.validity?.expiryKind ?? 'unknown');
  return (
    <ModuleActionForm
      action={action}
      idempotent={!record}
      submitLabel={t(record ? 'Save Record' : 'Add Record')}
      input={(form, clientRequestId) =>
        documentGovernanceSaveInputSchema.parse({
          recordId: record?.id ?? null,
          kind,
          title: text(form, 'title'),
          state,
          source: nullableText(form, 'sourceId')
            ? { kind: sourceKind, id: text(form, 'sourceId') }
            : null,
          approvingResolutionId:
            kind === 'house_rule'
              ? nullableText(form, 'approvingResolutionId')
              : null,
          details: governanceDetails(kind, form),
          expectedVersion: record?.version ?? null,
          reason: record ? nullableText(form, 'reason') : null,
          clientRequestId: clientRequestId ?? record?.id ?? crypto.randomUUID(),
        })
      }
    >
      <TextInput
        id={`${id}-title`}
        name="title"
        label={t('Record Title')}
        required
        maxLength={160}
        defaultValue={record?.title ?? ''}
      />
      <SelectInput
        id={`${id}-state`}
        name="state"
        label={t('Record State')}
        value={state}
        onChange={(event) =>
          setState(event.target.value === 'verified' ? 'verified' : 'draft')
        }
        options={[
          { value: 'draft', label: t('Draft') },
          { value: 'verified', label: t('Verified Fact') },
        ]}
        helpText={t(
          'Verified means the entered fact is backed by the linked evidence. It does not make a legal-compliance finding.',
        )}
      />
      <Banner title={t('Who Can See This Draft')}>
        {t(
          state === 'verified'
            ? 'Access follows every linked source. Removing or replacing evidence cannot recall information already viewed.'
            : 'A draft with no linked evidence is visible to administrators and committee members. Do not enter private information until you choose the right source.',
        )}
      </Banner>
      <SelectInput
        id={`${id}-source`}
        name="sourceId"
        label={t(`${SOURCE_LABELS[sourceKind]} evidence (optional for drafts)`)}
        defaultValue={record?.source.id ?? ''}
        placeholder={t('No linked evidence')}
        options={sourceOptions(sources, t, record?.source)}
      />
      {kind === 'house_rule' ? (
        <SelectInput
          id={`${id}-decision`}
          name="approvingResolutionId"
          label={t('Approving Meeting Decision')}
          defaultValue={record?.houseRule?.approvingResolutionId ?? ''}
          placeholder={t('Choose a decision')}
          options={sourceOptions(decisionSources, t, {
            id: record?.houseRule?.approvingResolutionId,
            label:
              record?.houseRule?.approvingResolutionLabel ??
              'Current Meeting Decision',
          })}
          helpText={t(
            'A passed decision is required only when this rule is published after the legal-review gate is separately opened.',
          )}
        />
      ) : null}
      {kind === 'validity' ? (
        <>
          <TextInput
            id={`${id}-authority`}
            name="issuingAuthority"
            label={t('Issuing Authority (Optional)')}
            maxLength={200}
            defaultValue={record?.validity?.issuingAuthority ?? ''}
          />
          <TextInput
            id={`${id}-reference`}
            name="reference"
            label={t('Reference (Optional)')}
            maxLength={200}
            defaultValue={record?.validity?.reference ?? ''}
          />
          <TextInput
            id={`${id}-issue-date`}
            name="issueDate"
            type="date"
            label={t('Issue Date (Optional)')}
            defaultValue={record?.validity?.issueDate ?? ''}
          />
          <SelectInput
            id={`${id}-expiry-kind`}
            name="expiryKind"
            label={t('Expiry')}
            value={expiryKind}
            onChange={(event) =>
              setExpiryKind(
                event.target.value as 'unknown' | 'dated' | 'perpetual',
              )
            }
            options={[
              { value: 'unknown', label: t('Unknown') },
              { value: 'dated', label: t('Dated Expiry') },
              { value: 'perpetual', label: t('Perpetual') },
            ]}
          />
          {expiryKind === 'dated' ? (
            <TextInput
              id={`${id}-expiry-date`}
              name="expiryDate"
              type="date"
              label={t('Expiry Date')}
              required={state === 'verified'}
              defaultValue={record?.validity?.expiryDate ?? ''}
            />
          ) : (
            <input type="hidden" name="expiryDate" value="" />
          )}
        </>
      ) : null}
      {kind === 'register' ? (
        <>
          <TextInput
            id={`${id}-register-name`}
            name="registerName"
            label={t('Register Name')}
            required={state === 'verified'}
            maxLength={160}
            defaultValue={record?.register?.name ?? ''}
          />
          <TextInput
            id={`${id}-register-type`}
            name="registerType"
            label={t('Society-entered Register Type')}
            required={state === 'verified'}
            maxLength={120}
            defaultValue={record?.register?.type ?? ''}
          />
          <TextAreaInput
            id={`${id}-basis`}
            name="basis"
            label={t('Source or Applicability Basis')}
            required={state === 'verified'}
            maxLength={500}
            defaultValue={record?.register?.basis ?? ''}
          />
          <SelectInput
            id={`${id}-maintenance`}
            name="maintenanceState"
            label={t('Recorded Maintenance State (Optional)')}
            defaultValue={record?.register?.maintenanceState ?? ''}
            placeholder={t('Not recorded')}
            options={DOCUMENT_GOVERNANCE_MAINTENANCE_STATES.map((value) => ({
              value,
              label: t(MAINTENANCE_LABELS[value]),
            }))}
          />
          <TextInput
            id={`${id}-clause`}
            name="clauseOrPage"
            label={t('Clause or Page (Optional)')}
            maxLength={200}
            defaultValue={record?.register?.clauseOrPage ?? ''}
          />
          <TextInput
            id={`${id}-format`}
            name="format"
            label={t('Format (Optional)')}
            maxLength={200}
            defaultValue={record?.register?.format ?? ''}
          />
          <TextInput
            id={`${id}-location`}
            name="physicalLocation"
            label={t('Physical Location — Admin Only (Optional)')}
            maxLength={200}
            defaultValue={record?.register?.physicalLocation ?? ''}
          />
          <TextInput
            id={`${id}-custodian`}
            name="custodian"
            label={t('Custodian — Admin Only (Optional)')}
            maxLength={200}
            defaultValue={record?.register?.custodian ?? ''}
          />
          <TextInput
            id={`${id}-review-date`}
            name="reviewDate"
            type="date"
            label={t('Review Date (Optional)')}
            defaultValue={record?.register?.reviewDate ?? ''}
          />
        </>
      ) : null}
      {kind === 'amendment' ? (
        <>
          <SelectInput
            id={`${id}-milestone`}
            name="milestoneType"
            label={t('Milestone')}
            defaultValue={record?.amendment?.milestoneType ?? 'meeting'}
            options={DOCUMENT_GOVERNANCE_MILESTONE_KINDS.map((value) => ({
              value,
              label: t(MILESTONE_LABELS[value]),
            }))}
          />
          <TextInput
            id={`${id}-milestone-date`}
            name="milestoneDate"
            type="date"
            label={t('Recorded Date')}
            required={state === 'verified'}
            defaultValue={record?.amendment?.milestoneDate ?? ''}
          />
          <TextAreaInput
            id={`${id}-note`}
            name="note"
            label={t('Factual Note (Optional)')}
            maxLength={500}
            defaultValue={record?.amendment?.note ?? ''}
          />
          <CheckboxInput
            id={`${id}-historical`}
            name="historicalEvidence"
            label={t('This Is Retained Historical Evidence')}
            defaultChecked={record?.amendment?.historicalEvidence ?? false}
            description={t(
              'Use only for deliberately historical amendment evidence. It is not a current-document claim.',
            )}
          />
        </>
      ) : null}
      {kind === 'house_rule' ? (
        <>
          <TextAreaInput
            id={`${id}-rule-text`}
            name="ruleText"
            label={t('House-rule Text')}
            required={state === 'verified'}
            maxLength={5000}
            defaultValue={record?.houseRule?.text ?? ''}
          />
          <TextInput
            id={`${id}-approval-date`}
            name="approvalDate"
            type="date"
            label={t('Recorded Approval Date (Optional)')}
            defaultValue={record?.houseRule?.approvalDate ?? ''}
          />
          <TextInput
            id={`${id}-effective-date`}
            name="effectiveDate"
            type="date"
            label={t('Recorded Effective Date (Optional)')}
            defaultValue={record?.houseRule?.effectiveDate ?? ''}
          />
          <Banner title={t('Publishing Is Locked')} tone="warning">
            {t(
              'Draft and factual verification controls are available, but no society can publish. Qualified legal review and a separately approved unlock are required.',
            )}
          </Banner>
        </>
      ) : null}
      {record ? (
        <TextAreaInput
          id={`${id}-reason`}
          name="reason"
          label={t('Reason for Correction')}
          required
          maxLength={500}
        />
      ) : null}
    </ModuleActionForm>
  );
}
