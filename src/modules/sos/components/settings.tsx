// Manage SOS recipients and society emergency contacts.
'use client';
import { Button } from '@/components/ui/button';
import { SwitchInput } from '@/components/ui/choice-controls';
import { useUiTranslator } from '@/components/ui/language';
import {
  ModuleActionForm,
  type ModuleFormAction,
} from '@/components/ui/module-action-form';
import { Card } from '@/components/ui/record-display';
import { SelectInput } from '@/components/ui/select-input';
import { TextInput } from '@/components/ui/text-input';
import {
  SOS_RESIDENT_SCOPES,
  sosContactInputSchema,
  sosSettingsInputSchema,
  type SosContact,
  type SosResidentScope,
  type SosWorkspace,
} from '@/modules/sos/schemas/validation';
import { SOS_SCOPE_LABELS } from '@/modules/sos/server/presentation';
import { useId, useState } from 'react';
import { z } from 'zod';
import { ActionMessage, useSosAction } from './action-state';
import type { SosActions } from './workspace';
export function SosSettingsForm({
  workspace,
  action,
}: {
  workspace: SosWorkspace;
  action: ModuleFormAction;
}) {
  const { translate: t } = useUiTranslator();
  const id = useId();
  const [guards, setGuards] = useState(workspace.settings.notify_guards);
  const [admins, setAdmins] = useState(workspace.settings.notify_admins);
  const [committee, setCommittee] = useState(
    workspace.settings.notify_committee,
  );
  const [scope, setScope] = useState<SosResidentScope>(
    workspace.settings.resident_scope,
  );
  return (
    <Card
      title={t('Who gets SOS alerts')}
      description={t(
        'Recipients see a banner on every screen until they dismiss it. Alerts are in-app only; there are no SMS or calls.',
      )}
    >
      <ModuleActionForm
        action={action}
        submitLabel={t('Save recipients')}
        submitDisabled={!guards && !admins && !committee}
        input={() =>
          sosSettingsInputSchema.parse({
            notifyGuards: guards,
            notifyAdmins: admins,
            notifyCommittee: committee,
            residentScope: scope,
          })
        }
      >
        <SwitchInput
          id={`${id}-guards`}
          label={t('All guards')}
          checked={guards}
          onChange={(event) => setGuards(event.currentTarget.checked)}
        />
        <SwitchInput
          id={`${id}-admins`}
          label={t('Administrators')}
          checked={admins}
          onChange={(event) => setAdmins(event.currentTarget.checked)}
        />
        <SwitchInput
          id={`${id}-committee`}
          label={t('Committee members')}
          checked={committee}
          onChange={(event) => setCommittee(event.currentTarget.checked)}
        />
        <SelectInput
          id={`${id}-scope`}
          label={t('Also alert residents')}
          helpText={t('Floor matching skips units without a floor number.')}
          value={scope}
          onChange={(event) =>
            setScope(
              z.enum(SOS_RESIDENT_SCOPES).parse(event.currentTarget.value),
            )
          }
          options={SOS_RESIDENT_SCOPES.map((value) => ({
            value,
            label: t(SOS_SCOPE_LABELS[value]),
          }))}
        />
        {!guards && !admins && !committee ? (
          <p role="alert" className="text-caption text-danger">
            {t('Keep at least one responder group notified.')}
          </p>
        ) : null}
      </ModuleActionForm>
    </Card>
  );
}

function SosContactForm({
  contact,
  action,
  nextOrder,
}: {
  contact?: SosContact;
  action: ModuleFormAction;
  nextOrder: number;
}) {
  const { translate: t } = useUiTranslator();
  const id = useId();
  return (
    <ModuleActionForm
      action={action}
      submitLabel={contact ? t('Save contact') : t('Add contact')}
      input={(form) =>
        sosContactInputSchema.parse({
          contactId: contact?.id ?? null,
          label: String(form.get('label') ?? ''),
          phone: String(form.get('phone') ?? ''),
          sortOrder: Number(form.get('sortOrder') ?? nextOrder),
        })
      }
    >
      <TextInput
        id={`${id}-label`}
        name="label"
        label={t('Name')}
        required
        maxLength={60}
        defaultValue={contact?.label}
      />
      <TextInput
        id={`${id}-phone`}
        name="phone"
        label={t('Phone number')}
        type="tel"
        inputMode="tel"
        required
        maxLength={20}
        defaultValue={contact?.phone}
      />
      <TextInput
        id={`${id}-order`}
        name="sortOrder"
        label={t('Display order')}
        type="number"
        min={0}
        max={999}
        required
        defaultValue={contact?.sort_order ?? nextOrder}
      />
    </ModuleActionForm>
  );
}

export function SosContactManager({
  contacts,
  actions,
}: {
  contacts: readonly SosContact[];
  actions: SosActions;
}) {
  const { translate: t } = useUiTranslator();
  const archive = useSosAction(actions.archiveContact);
  const [editing, setEditing] = useState<string | null>(null);
  const nextOrder = Math.min(
    999,
    contacts.reduce((max, contact) => Math.max(max, contact.sort_order), 0) +
      10,
  );
  return (
    <Card
      title={t('Manage emergency contacts')}
      description={t(
        'Shown to everyone on the SOS screens. Archived contacts are hidden but kept.',
      )}
    >
      <div className="grid gap-space-4">
        <ul className="grid gap-space-3">
          {contacts.map((contact) => (
            <li
              key={contact.id}
              className="grid gap-space-2 rounded-md border border-rule p-space-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-space-2">
                <p className="text-body-strong">
                  {contact.label} · {contact.phone}
                  {contact.archived ? (
                    <span className="font-normal text-ink-muted">
                      {' '}
                      {t('(archived)')}
                    </span>
                  ) : null}
                </p>
                <div className="flex flex-wrap gap-space-2">
                  <Button
                    variant="tertiary"
                    aria-label={t(
                      editing === contact.id
                        ? 'Stop editing {name}'
                        : 'Edit {name}',
                      { name: contact.label },
                    )}
                    onClick={() =>
                      setEditing(editing === contact.id ? null : contact.id)
                    }
                  >
                    {editing === contact.id ? t('Close') : t('Edit')}
                  </Button>
                  <Button
                    variant="secondary"
                    aria-label={t(
                      contact.archived ? 'Restore {name}' : 'Archive {name}',
                      { name: contact.label },
                    )}
                    loading={archive.pending}
                    onClick={() =>
                      archive.run({
                        contactId: contact.id,
                        archived: !contact.archived,
                      })
                    }
                  >
                    {contact.archived ? t('Restore') : t('Archive')}
                  </Button>
                </div>
              </div>
              {editing === contact.id ? (
                <SosContactForm
                  contact={contact}
                  action={actions.saveContact}
                  nextOrder={nextOrder}
                />
              ) : null}
            </li>
          ))}
        </ul>
        <ActionMessage result={archive.result} />
        <section aria-label={t('Add a contact')} className="grid gap-space-2">
          <h3 className="text-body-strong">{t('Add a contact')}</h3>
          <SosContactForm action={actions.saveContact} nextOrder={nextOrder} />
        </section>
      </div>
    </Card>
  );
}
