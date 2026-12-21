// Keep P81 section and inventory editing forms separate from the lifecycle screen.
'use client';
import {
  ModuleActionForm,
  type ModuleFormAction,
} from '@/components/ui/module-action-form';
import { useUiTranslator } from '@/components/ui/language';
import { SelectInput } from '@/components/ui/select-input';
import { TextInput } from '@/components/ui/text-input';
import type { ToolkitMemberOption } from '@/core/toolkit/action-plan-validation';
import type { CommitteeDocumentOption } from '@/core/toolkit/committee-inventory';
import {
  committeeItemSaveInputSchema,
  committeeSectionSaveInputSchema,
  type CommitteeTransferView,
} from '@/core/toolkit/committee-schemas';

function uuid() {
  return crypto.randomUUID();
}

function jsonObject(raw: FormDataEntryValue | null) {
  const text = String(raw ?? '{}').trim() || '{}';
  const value: unknown = JSON.parse(text);
  if (!value || Array.isArray(value) || typeof value !== 'object') {
    throw new Error(
      'Enter a JSON object such as {"period":"2026-04 to 2026-09"}.',
    );
  }
  return value as Record<string, unknown>;
}

export function CommitteeSectionEditor({
  section,
  members,
  action,
}: {
  section: CommitteeTransferView['sections'][number];
  members: ToolkitMemberOption[];
  action: ModuleFormAction;
}) {
  const { translate: t } = useUiTranslator();
  return (
    <details className="rounded-md border border-rule p-space-3">
      <summary className="cursor-pointer text-body-strong">
        {t('Edit section assignment')}
      </summary>
      <ModuleActionForm
        action={action}
        submitLabel={t('Save Section')}
        input={(form) =>
          committeeSectionSaveInputSchema.parse({
            sectionId: section.id,
            responsibleMembershipId: String(
              form.get('responsibleMembershipId') ?? '',
            ),
            safeSummary: jsonObject(form.get('safeSummary')),
            expectedVersion: section.version,
          })
        }
      >
        <SelectInput
          id={`${section.id}-responsible`}
          defaultValue={section.responsible_membership_id ?? undefined}
          label={t('Responsible handover party')}
          name="responsibleMembershipId"
          options={members.map((member) => ({
            value: member.membershipId,
            label: member.label,
          }))}
          required
        />
        <label className="grid gap-space-1">
          <span className="text-caption text-ink-muted">
            {t('Safe summary JSON')}
          </span>
          <textarea
            className="min-h-24 rounded-md border border-rule-strong bg-surface p-space-2"
            defaultValue={JSON.stringify(section.safe_summary, null, 2)}
            name="safeSummary"
          />
        </label>
      </ModuleActionForm>
    </details>
  );
}

export function CommitteeInventoryEditor({
  section,
  documents,
  meetingActions,
  action,
}: {
  section: CommitteeTransferView['sections'][number];
  documents: CommitteeDocumentOption[];
  meetingActions: { id: string; label: string }[];
  action: ModuleFormAction;
}) {
  const { translate: t } = useUiTranslator();
  return (
    <details className="rounded-md border border-rule p-space-3">
      <summary className="cursor-pointer text-body-strong">
        {t('Add inventory item')}
      </summary>
      <ModuleActionForm
        action={action}
        submitLabel={t('Save Item')}
        input={(form) => {
          const sourceKind = String(form.get('sourceKind') ?? '');
          const sourceId =
            sourceKind === 'document'
              ? String(form.get('documentVersionId') ?? '')
              : sourceKind === 'meeting_action'
                ? String(form.get('meetingActionId') ?? '')
                : sourceKind === 'manual'
                  ? null
                  : String(form.get('sourceReference') ?? '');
          return committeeItemSaveInputSchema.parse({
            itemId: null,
            sectionId: section.id,
            sourceKind,
            sourceId,
            safeTitle: String(form.get('safeTitle') ?? ''),
            safeSummary: jsonObject(form.get('safeSummary')),
            sourceVersion: String(form.get('sourceVersion') || '') || null,
            availability: String(form.get('availability') ?? ''),
            omissionReason:
              String(form.get('omissionReason') || '').trim() || null,
            expectedVersion: null,
            clientRequestId: uuid(),
          });
        }}
      >
        <SelectInput
          id={`${section.id}-source-kind`}
          label={t('Source kind')}
          name="sourceKind"
          options={[
            { value: 'manual', label: t('Manual custody item') },
            { value: 'document', label: t('Society Document') },
            { value: 'meeting_action', label: t('Meeting action') },
            { value: 'meeting', label: t('Meeting or minutes') },
            { value: 'billing', label: t('Billing summary') },
            { value: 'expense', label: t('Expense summary') },
            { value: 'service_request', label: t('Service request') },
            { value: 'major_work', label: t('Major work') },
            { value: 'asset', label: t('Asset') },
            { value: 'vendor_contract', label: t('Vendor contract') },
            { value: 'deposit', label: t('Deposit reference') },
            { value: 'claim', label: t('Claim') },
            { value: 'compliance', label: t('Compliance record') },
            { value: 'custody', label: t('Physical custody') },
          ]}
        />
        <TextInput
          id={`${section.id}-safe-title`}
          label={t('Safe title')}
          maxLength={120}
          name="safeTitle"
          required
        />
        <TextInput
          id={`${section.id}-source-reference`}
          helpText={t('Required except for a manual custody item.')}
          label={t('Source reference')}
          maxLength={100}
          name="sourceReference"
        />
        <SelectInput
          id={`${section.id}-document-version`}
          label={t('Accessible Document version')}
          name="documentVersionId"
          options={[
            { value: '', label: t('Not selecting a Document') },
            ...documents.map((document) => ({
              value: document.versionId,
              label: `${document.title} · v${document.versionNumber} · ${document.fileName}`,
            })),
          ]}
        />
        <SelectInput
          id={`${section.id}-meeting-action`}
          label={t('Meeting action')}
          name="meetingActionId"
          options={[
            { value: '', label: t('Not selecting a meeting action') },
            ...meetingActions.map((meetingAction) => ({
              value: meetingAction.id,
              label: meetingAction.label,
            })),
          ]}
        />
        <TextInput
          id={`${section.id}-source-version`}
          label={t('Source version')}
          maxLength={100}
          name="sourceVersion"
        />
        <label className="grid gap-space-1">
          <span className="text-caption text-ink-muted">
            {t('Safe summary JSON')}
          </span>
          <textarea
            className="min-h-24 rounded-md border border-rule-strong bg-surface p-space-2"
            defaultValue="{}"
            name="safeSummary"
          />
        </label>
        <SelectInput
          id={`${section.id}-availability`}
          label={t('Availability')}
          name="availability"
          options={[
            { value: 'available', label: t('Available') },
            { value: 'unavailable', label: t('Unavailable') },
            { value: 'restricted', label: t('Restricted') },
            { value: 'omitted', label: t('Intentionally omitted') },
          ]}
        />
        <TextInput
          id={`${section.id}-omission-reason`}
          label={t('Unavailable or exclusion reason')}
          maxLength={500}
          name="omissionReason"
        />
      </ModuleActionForm>
    </details>
  );
}
