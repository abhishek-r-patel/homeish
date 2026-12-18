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
  sosContactCheckInputSchema,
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
      title={t('Who Gets SOS Alerts')}
      description={t(
        'Recipients see a banner on every screen until they dismiss it. Alerts are in-app only; there are no SMS or calls.',
      )}
    >
      <ModuleActionForm
        action={action}
        submitLabel={t('Save Recipients')}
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
          label={t('All Guards')}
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
          label={t('Committee Members')}
          checked={committee}
          onChange={(event) => setCommittee(event.currentTarget.checked)}
        />
        <SelectInput
          id={`${id}-scope`}
          label={t('Also Alert Residents')}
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
      submitLabel={contact ? t('Save Contact') : t('Add Contact')}
      input={(form) =>
        sosContactInputSchema.parse({
          contactId: contact?.id ?? null,
          label: String(form.get('label') ?? ''),
          phone: String(form.get('phone') ?? ''),
          sortOrder: Number(form.get('sortOrder') ?? nextOrder),
          expectedRevision: contact?.revision ?? null,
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
        label={t('Phone Number')}
        type="tel"
        inputMode="tel"
        required
        maxLength={20}
        defaultValue={contact?.phone}
      />
      <TextInput
        id={`${id}-order`}
        name="sortOrder"
        label={t('Display Order')}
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
  fallback,
  history,
  actions,
}: {
  contacts: readonly SosContact[];
  fallback: SosWorkspace['fallback_readiness'];
  history: SosWorkspace['readiness_history'];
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
      title={t('Manage Emergency Contacts')}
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
              <p className="text-caption text-ink-muted">
                {t(
                  contact.readiness === 'never_checked'
                    ? 'Never checked'
                    : contact.readiness === 'stale'
                      ? 'Checked {date}, now stale'
                      : contact.readiness === 'passed'
                        ? 'Checked {date}, passed'
                        : 'Checked {date}, needs attention',
                  {
                    date: contact.checked_on ?? t('Not available'),
                  },
                )}
              </p>
              {editing === contact.id ? (
                <SosContactForm
                  contact={contact}
                  action={actions.saveContact}
                  nextOrder={nextOrder}
                />
              ) : null}
              {!contact.archived ? (
                <SosContactReadinessForm
                  action={actions.recordContactCheck}
                  contact={contact}
                />
              ) : null}
            </li>
          ))}
        </ul>
        <ActionMessage result={archive.result} />
        <section aria-label={t('Add a Contact')} className="grid gap-space-2">
          <h3 className="text-body-strong">{t('Add a Contact')}</h3>
          <SosContactForm action={actions.saveContact} nextOrder={nextOrder} />
        </section>
        <section className="grid gap-space-2 border-t border-rule pt-space-4">
          <h3 className="text-body-strong">
            {t('Society fallback procedure')}
          </h3>
          <p className="text-caption text-ink-muted">
            {fallback?.checked_on
              ? t('Last checked {date}: {result}', {
                  date: fallback.checked_on,
                  result: t(
                    fallback.readiness === 'passed'
                      ? 'Passed'
                      : fallback.readiness === 'needs_attention'
                        ? 'Needs attention'
                        : 'Stale',
                  ),
                })
              : t('Never checked')}
          </p>
          <SosContactReadinessForm action={actions.recordContactCheck} />
        </section>
        {history.length > 0 ? (
          <section className="grid gap-space-2 border-t border-rule pt-space-4">
            <h3 className="text-body-strong">{t('Readiness check history')}</h3>
            <ul className="grid gap-space-2">
              {history.map((check) => (
                <li className="text-body" key={check.id}>
                  {check.contact_label} · {check.checked_on} ·{' '}
                  {t(check.result === 'passed' ? 'Passed' : 'Needs attention')}
                  {check.checked_by_name ? ` · ${check.checked_by_name}` : null}
                  {check.private_note ? (
                    <p className="text-caption text-ink-muted">
                      {check.private_note}
                    </p>
                  ) : null}
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>
    </Card>
  );
}

function SosContactReadinessForm({
  action,
  contact,
}: {
  action: ModuleFormAction;
  contact?: SosContact;
}) {
  const { translate: t } = useUiTranslator();
  const id = useId();
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
  return (
    <ModuleActionForm
      action={action}
      input={(form) =>
        sosContactCheckInputSchema.parse({
          contactId: contact?.id ?? null,
          expectedRevision: contact?.revision ?? null,
          checkedOn: String(form.get('checkedOn') ?? today),
          result: String(form.get('result') ?? ''),
          privateNote: String(form.get('privateNote') ?? '').trim() || null,
        })
      }
      submitLabel={t(
        contact ? 'Record contact check' : 'Record fallback check',
      )}
    >
      <div className="grid gap-space-3 medium:grid-cols-2">
        <label className="grid gap-space-1" htmlFor={`${id}-date`}>
          <span className="text-body-strong">{t('Checked on')}</span>
          <input
            className="min-h-12 rounded-md border border-rule-strong bg-surface px-space-3"
            defaultValue={today}
            id={`${id}-date`}
            max={today}
            name="checkedOn"
            required
            type="date"
          />
        </label>
        <label className="grid gap-space-1" htmlFor={`${id}-result`}>
          <span className="text-body-strong">{t('Check result')}</span>
          <select
            className="min-h-12 rounded-md border border-rule-strong bg-surface px-space-3"
            id={`${id}-result`}
            name="result"
            required
          >
            <option value="passed">{t('Passed')}</option>
            <option value="needs_attention">{t('Needs attention')}</option>
          </select>
        </label>
      </div>
      <label className="grid gap-space-1" htmlFor={`${id}-note`}>
        <span className="text-body-strong">
          {t('Internal note (Optional)')}
        </span>
        <textarea
          className="min-h-24 rounded-md border border-rule-strong bg-surface p-space-3"
          id={`${id}-note`}
          maxLength={500}
          name="privateNote"
        />
      </label>
    </ModuleActionForm>
  );
}
