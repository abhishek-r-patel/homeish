// Render meeting action assignments, status updates and owner search.
'use client';
import { DatePicker } from '@/components/ui/date-time-inputs';
import { useUiTranslator } from '@/components/ui/language';
import {
  ModuleActionForm,
  type ModuleFormAction,
} from '@/components/ui/module-action-form';
import { Card } from '@/components/ui/record-display';
import { SelectInput } from '@/components/ui/select-input';
import { TextInput } from '@/components/ui/text-input';
import { formatLocalizedNumber } from '@/core/i18n/format';
import {
  meetingActionSaveInputSchema,
  meetingActionStatusInputSchema,
  meetingOwnerSearchInputSchema,
} from '@/modules/meeting/schemas/input-validation';
import {
  MEETING_ACTION_TITLE_MAX,
  meetingOwnerOptionsSchema,
  type MeetingActionItem,
  type MeetingOwnerOption,
} from '@/modules/meeting/schemas/validation';
import { useId, useState } from 'react';
import type { MeetingAdminActions, MeetingAdminDetailModel } from './admin';
import { MeetingActionChip, formatMeetingDate } from './shared';

function formText(form: FormData, key: string) {
  return String(form.get(key) ?? '');
}
function OwnerPicker({
  id,
  searchAction,
  owners,
  onOwners,
  defaultOwnerId,
}: {
  id: string;
  searchAction: ModuleFormAction;
  owners: MeetingOwnerOption[];
  onOwners: (owners: MeetingOwnerOption[]) => void;
  defaultOwnerId: string | null;
}) {
  const { translate: t } = useUiTranslator();
  return (
    <ModuleActionForm
      action={searchAction}
      submitLabel={t('Find People')}
      refresh={false}
      input={(form) =>
        meetingOwnerSearchInputSchema.parse({
          search: formText(form, 'search'),
        })
      }
      onSaved={(data) => {
        const parsed = meetingOwnerOptionsSchema.shape.items.safeParse(data);
        if (!parsed.success) return;
        const kept = owners.filter(
          (owner) => owner.membershipId === defaultOwnerId,
        );
        onOwners([
          ...kept,
          ...parsed.data.filter(
            (owner) => owner.membershipId !== defaultOwnerId,
          ),
        ]);
      }}
    >
      <TextInput
        id={`${id}-search`}
        name="search"
        label={t('Search for an Owner by Name')}
        type="search"
      />
    </ModuleActionForm>
  );
}

function ActionItemForm({
  detail,
  item,
  actions,
}: {
  detail: MeetingAdminDetailModel;
  item: MeetingActionItem | null;
  actions: MeetingAdminActions;
}) {
  const { translate: t } = useUiTranslator();
  const id = useId();
  const [owners, setOwners] = useState<MeetingOwnerOption[]>(
    item
      ? [
          {
            membershipId: item.ownerMembershipId,
            name: item.ownerName,
            roleLabel: '',
          },
        ]
      : [],
  );
  const [dueOn, setDueOn] = useState(item?.dueOn ?? '');
  return (
    <div className="grid min-w-0 gap-space-3">
      <OwnerPicker
        id={id}
        searchAction={actions.searchOwners}
        owners={owners}
        onOwners={setOwners}
        defaultOwnerId={item?.ownerMembershipId ?? null}
      />
      <ModuleActionForm
        action={actions.saveAction}
        submitLabel={t(item ? 'Save Action Item' : 'Add Action Item')}
        input={(form) =>
          meetingActionSaveInputSchema.parse({
            meetingId: detail.meeting.id,
            actionId: item?.id ?? null,
            expectedVersion: item?.version ?? null,
            action: {
              title: formText(form, 'title'),
              ownerMembershipId: formText(form, 'owner'),
              dueOn,
              resolutionId: formText(form, 'resolutionId') || null,
            },
          })
        }
      >
        <TextInput
          id={`${id}-title`}
          name="title"
          label={t('Action Item')}
          maxLength={MEETING_ACTION_TITLE_MAX}
          defaultValue={item?.title ?? ''}
          required
        />
        <SelectInput
          id={`${id}-owner`}
          name="owner"
          label={t('Owner')}
          defaultValue={item?.ownerMembershipId ?? ''}
          placeholder={t(
            owners.length ? 'Choose an owner' : 'Search for an owner first',
          )}
          helpText={t('Owners are notified when assigned.')}
          options={owners.map((owner) => ({
            value: owner.membershipId,
            label: owner.roleLabel
              ? `${owner.name} (${t(owner.roleLabel)})`
              : owner.name,
          }))}
          required
        />
        <DatePicker
          id={`${id}-due`}
          label={t('Due Date')}
          value={dueOn}
          onChange={setDueOn}
          required
        />
        {detail.resolutions.length ? (
          <SelectInput
            id={`${id}-resolution`}
            name="resolutionId"
            label={t('Related Resolution (Optional)')}
            defaultValue={item?.resolutionId ?? ''}
            options={[
              { value: '', label: t('Not Linked to a Resolution') },
              ...detail.resolutions.map((resolution, index) => ({
                value: resolution.id,
                label: `${index + 1}. ${resolution.title}`,
              })),
            ]}
          />
        ) : null}
      </ModuleActionForm>
    </div>
  );
}

export function ActionItems({
  detail,
  actions,
}: {
  detail: MeetingAdminDetailModel;
  actions: MeetingAdminActions;
}) {
  const { locale, translate: t } = useUiTranslator();
  const id = useId();
  const { meeting } = detail;
  const canEdit = detail.canManage && meeting.status !== 'cancelled';
  if (meeting.status === 'cancelled' && detail.actions.length === 0)
    return null;
  return (
    <Card title={t('Action Items')}>
      <div className="grid min-w-0 gap-space-4">
        {detail.actions.length === 0 ? (
          <p className="text-body text-ink-muted">
            {t('No action items yet.')}
          </p>
        ) : (
          <ul className="grid gap-space-3">
            {detail.actions.map((item, index) => (
              <li
                key={item.id}
                className="grid min-w-0 gap-space-2 rounded-md border border-rule p-space-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-space-2">
                  <h3 className="text-body-strong break-words">{item.title}</h3>
                  <MeetingActionChip
                    status={item.status}
                    overdue={item.overdue}
                  />
                </div>
                <p className="text-caption text-ink-muted break-words">
                  {t('{name} · Due {date}', {
                    name: item.ownerName,
                    date: formatMeetingDate(item.dueOn, locale),
                  })}
                  {item.note
                    ? ` · ${t('Note: {note}', { note: item.note })}`
                    : ''}
                </p>
                {canEdit ? (
                  <>
                    <ModuleActionForm
                      action={actions.setActionStatus}
                      submitLabel={t(
                        item.status === 'done'
                          ? 'Reopen Action {number}'
                          : 'Mark Action {number} Done',
                        {
                          number: formatLocalizedNumber(
                            index + 1,
                            locale ?? 'en',
                          ),
                        },
                      )}
                      input={(form) =>
                        meetingActionStatusInputSchema.parse({
                          actionId: item.id,
                          expectedVersion: item.version,
                          status: item.status === 'done' ? 'open' : 'done',
                          note: formText(form, 'note') || null,
                        })
                      }
                    >
                      <TextInput
                        id={`${id}-${item.id}-note`}
                        name="note"
                        label={t('Note for Action {number} (Optional)', {
                          number: formatLocalizedNumber(
                            index + 1,
                            locale ?? 'en',
                          ),
                        })}
                        maxLength={500}
                      />
                    </ModuleActionForm>
                    <details className="grid gap-space-3">
                      <summary className="min-h-12 cursor-pointer py-space-2 text-body-strong text-brand">
                        {t('Edit Action {number}', {
                          number: formatLocalizedNumber(
                            index + 1,
                            locale ?? 'en',
                          ),
                        })}
                      </summary>
                      <ActionItemForm
                        detail={detail}
                        item={item}
                        actions={actions}
                      />
                    </details>
                  </>
                ) : null}
              </li>
            ))}
          </ul>
        )}
        {canEdit ? (
          <section
            aria-label={t('Add an Action Item')}
            className="grid gap-space-3"
          >
            <h3 className="text-body-strong">{t('Add an Action Item')}</h3>
            <ActionItemForm detail={detail} item={null} actions={actions} />
          </section>
        ) : null}
      </div>
    </Card>
  );
}
