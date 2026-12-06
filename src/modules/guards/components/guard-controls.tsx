// Accessible forms for gate settings and the guard roster.
'use client';

import { useState, useTransition } from 'react';
import type { FormEvent } from 'react';
import {
  addGuardAction,
  saveGateContactsAction,
  setGuardPinAction,
  updateGateSettingsAction,
  updateGuardAction,
} from '@/app/(admin)/admin/guards/actions';
import type { ServerActionResult } from '@/core/actions/server-action';
import type { GuardRosterItem } from '@/modules/guards/server/operation-context';
import type { GateContact } from '@/modules/guards/server/gate-contacts';
import { Banner } from '@/components/ui/feedback';
import { Button } from '@/components/ui/button';
import { TextInput } from '@/components/ui/text-input';
import { useUiTranslator } from '@/components/ui/language';

type Props = {
  canManage: boolean;
  gateContacts: readonly GateContact[];
  gateLoginMode: 'individual' | 'shared';
  guardIdentification: 'pick_name' | 'pin';
  guards: readonly GuardRosterItem[];
  memberships: readonly { id: string; label: string }[];
};

function ActionMessage({
  state,
}: {
  state: ServerActionResult<unknown> | null;
}) {
  const { translate: t, translateFeedback } = useUiTranslator();
  if (!state) return null;
  return (
    <Banner tone={state.ok ? 'success' : 'danger'}>
      <p>{state.message ? translateFeedback(state.message) : null}</p>
      {!state.ok && state.referenceId ? (
        <p className="mt-space-2 text-caption">
          {t('Reference ID')}: <code>{state.referenceId}</code>
        </p>
      ) : null}
      {!state.ok && state.fieldErrors ? (
        <ul className="mt-space-2 list-inside list-disc text-caption">
          {Object.entries(state.fieldErrors).map(([field, message]) => (
            <li key={field}>{translateFeedback(message)}</li>
          ))}
        </ul>
      ) : null}
    </Banner>
  );
}

function useAction<
  T extends (formData: FormData) => Promise<ServerActionResult<unknown>>,
>(action: T) {
  const [state, setState] = useState<ServerActionResult<unknown> | null>(null);
  const [pending, startTransition] = useTransition();
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    startTransition(async () => setState(await action(formData)));
  }
  return { pending, state, submit };
}

function GateSettings({
  mode,
  identification,
  canManage,
}: {
  mode: Props['gateLoginMode'];
  identification: Props['guardIdentification'];
  canManage: boolean;
}) {
  const { translate: t } = useUiTranslator();
  const { pending, state, submit } = useAction(updateGateSettingsAction);
  return (
    <section className="grid gap-space-3 rounded-lg border border-rule bg-surface p-space-4">
      <h2 className="text-title font-semibold">{t('Gate Sign-in')}</h2>
      <ActionMessage state={state} />
      <form className="grid gap-space-3" onSubmit={submit}>
        <label className="grid gap-space-1 text-body-strong">
          {t('Gate Account Mode')}
          <select
            className="min-h-12 rounded-md border border-rule-strong bg-surface px-space-3 text-body"
            defaultValue={mode}
            disabled={!canManage || mode === 'individual' || pending}
            name="gateLoginMode"
          >
            <option value="individual">{t('Each Guard Has an Account')}</option>
            <option value="shared">{t('Guards Share a Gate Account')}</option>
          </select>
        </label>
        <label className="grid gap-space-1 text-body-strong">
          {t('Identify the Guard By')}
          <select
            className="min-h-12 rounded-md border border-rule-strong bg-surface px-space-3 text-body"
            defaultValue={identification}
            disabled={!canManage || pending}
            name="guardIdentification"
          >
            <option value="pick_name">{t('Picking a Name')}</option>
            <option value="pin">{t('Personal PIN')}</option>
          </select>
        </label>
        {mode === 'individual' ? (
          <input
            name="guardIdentification"
            type="hidden"
            value={identification}
          />
        ) : null}
        {canManage ? (
          <Button disabled={pending} type="submit">
            {t('Save Gate Settings')}
          </Button>
        ) : null}
      </form>
    </section>
  );
}

function AddGuard({
  mode,
  memberships,
  canManage,
}: {
  mode: Props['gateLoginMode'];
  memberships: Props['memberships'];
  canManage: boolean;
}) {
  const { translate: t } = useUiTranslator();
  const { pending, state, submit } = useAction(addGuardAction);
  if (!canManage) return null;
  return (
    <section className="grid gap-space-3 rounded-lg border border-rule bg-surface p-space-4">
      <h2 className="text-title font-semibold">{t('Add a Guard')}</h2>
      <ActionMessage state={state} />
      <form className="grid gap-space-3" onSubmit={submit}>
        <TextInput
          autoComplete="off"
          id="new-guard-name"
          label={t('Guard Name')}
          name="name"
          required
        />
        {mode === 'individual' ? (
          <label className="grid gap-space-1 text-body-strong">
            {t('Guard Account')}
            <select
              className="min-h-12 rounded-md border border-rule-strong bg-surface px-space-3 text-body"
              name="membershipId"
              required
            >
              <option value="">{t('Choose an Active Guard Account')}</option>
              {memberships.map((membership) => (
                <option key={membership.id} value={membership.id}>
                  {membership.label}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <Button disabled={pending} type="submit">
          {t('Add Guard')}
        </Button>
      </form>
    </section>
  );
}

export function GateContactsSettings({
  action = saveGateContactsAction,
  canManage,
  contacts,
}: {
  action?: (formData: FormData) => Promise<ServerActionResult<unknown>>;
  canManage: boolean;
  contacts: readonly GateContact[];
}) {
  const { translate: t } = useUiTranslator();
  const { pending, state, submit } = useAction(action);
  return (
    <section className="grid gap-space-3 rounded-lg border border-rule bg-surface p-space-4 shadow-card">
      <div className="grid gap-space-1">
        <h2 className="text-title font-semibold">{t('Gate Phone Numbers')}</h2>
        <p className="text-caption text-ink-muted">
          {t(
            'Up to three named numbers. Residents, committee members and housekeeping supervisors can use them to call the gate.',
          )}
        </p>
      </div>
      <ActionMessage state={state} />
      <form className="grid gap-space-3" onSubmit={submit}>
        {[0, 1, 2].map((index) => {
          const contact = contacts.find(
            (candidate) => candidate.sort_order === index,
          );
          return (
            <fieldset
              className="grid gap-space-3 rounded-md border border-rule p-space-3 medium:grid-cols-2"
              key={index}
            >
              <legend className="px-space-2 text-caption font-semibold text-ink-muted">
                {t('Gate {number}', { number: index + 1 })}
              </legend>
              <TextInput
                defaultValue={contact?.label ?? ''}
                id={`gate-label-${index}`}
                label={t('Name')}
                maxLength={40}
                name={`label-${index}`}
                readOnly={!canManage}
              />
              <TextInput
                autoComplete="tel"
                defaultValue={contact?.phone ?? ''}
                id={`gate-phone-${index}`}
                label={t('Phone Number')}
                maxLength={20}
                name={`phone-${index}`}
                readOnly={!canManage}
                type="tel"
              />
            </fieldset>
          );
        })}
        {canManage ? (
          <Button disabled={pending} loading={pending} type="submit">
            {t('Save Gate Numbers')}
          </Button>
        ) : null}
      </form>
    </section>
  );
}

function GuardRow({
  guard,
  canManage,
  mode,
  identification,
}: {
  guard: GuardRosterItem;
  canManage: boolean;
  mode: Props['gateLoginMode'];
  identification: Props['guardIdentification'];
}) {
  const { translate: t } = useUiTranslator();
  const [state, setState] = useState<ServerActionResult<unknown> | null>(null);
  const [pinState, setPinState] = useState<ServerActionResult<unknown> | null>(
    null,
  );
  const [pending, startTransition] = useTransition();
  const [pinPending, startPinTransition] = useTransition();

  function update(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    startTransition(async () => setState(await updateGuardAction(formData)));
  }

  function setPin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    startPinTransition(async () => {
      const result = await setGuardPinAction(formData);
      setPinState(result);
      if (result.ok) form.reset();
    });
  }

  return (
    <li className="grid gap-space-3 rounded-lg border border-rule bg-surface p-space-4">
      <ActionMessage state={state} />
      <form className="grid gap-space-3" onSubmit={update}>
        <input name="guardId" type="hidden" value={guard.id} />
        <TextInput
          defaultValue={guard.name}
          id={`guard-name-${guard.id}`}
          label={t('Guard Name')}
          name="name"
          readOnly={!canManage}
          required
        />
        <label className="flex min-h-12 items-center gap-space-2 text-body">
          <input
            defaultChecked={guard.active}
            disabled={!canManage || pending}
            name="active"
            type="checkbox"
          />
          {t('Active')}
        </label>
        {canManage ? (
          <Button disabled={pending} type="submit" variant="secondary">
            {t('Save Guard')}
          </Button>
        ) : null}
      </form>
      {canManage && mode === 'shared' && identification === 'pin' ? (
        <form
          className="grid gap-space-2 border-t border-rule pt-space-3"
          onSubmit={setPin}
        >
          <input name="guardId" type="hidden" value={guard.id} />
          <ActionMessage state={pinState} />
          <TextInput
            autoComplete="new-password"
            id={`guard-pin-${guard.id}`}
            inputMode="numeric"
            label={t('Set or Reset PIN (4–6 Digits)')}
            maxLength={6}
            name="pin"
            pattern="[0-9]{4,6}"
            required
            type="password"
          />
          <Button disabled={pinPending} type="submit" variant="secondary">
            {t('Save PIN')}
          </Button>
        </form>
      ) : null}
    </li>
  );
}

export function GuardSettingsControls(props: Props) {
  const { translate: t } = useUiTranslator();
  return (
    <div className="grid gap-space-5">
      <GateSettings
        canManage={props.canManage}
        identification={props.guardIdentification}
        mode={props.gateLoginMode}
      />
      <GateContactsSettings
        canManage={props.canManage}
        contacts={props.gateContacts}
      />
      <AddGuard
        canManage={props.canManage}
        memberships={props.memberships}
        mode={props.gateLoginMode}
      />
      <section className="grid gap-space-3" aria-labelledby="roster-heading">
        <h2 id="roster-heading" className="text-title font-semibold">
          {t('Guard Roster')}
        </h2>
        {props.guards.length > 0 ? (
          <ul className="grid gap-space-3">
            {props.guards.map((guard) => (
              <GuardRow
                canManage={props.canManage}
                guard={guard}
                identification={props.guardIdentification}
                key={guard.id}
                mode={props.gateLoginMode}
              />
            ))}
          </ul>
        ) : (
          <p className="text-body text-ink-muted">
            {t('No guards have been added to this society.')}
          </p>
        )}
      </section>
    </div>
  );
}
