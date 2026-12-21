// Show the P81 term register and open a dated committee handover without changing roles.
'use client';
import Link from 'next/link';
import { useId, useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { SelectInput } from '@/components/ui/select-input';
import { TextInput } from '@/components/ui/text-input';
import { Card } from '@/components/ui/record-display';
import {
  ModuleActionForm,
  type ModuleFormAction,
} from '@/components/ui/module-action-form';
import { useUiTranslator } from '@/components/ui/language';
import type { ToolkitMemberOption } from '@/core/toolkit/action-plan-validation';
import {
  committeeAppointmentSaveInputSchema,
  committeeTermSaveInputSchema,
  committeeTransferOpenInputSchema,
  type CommitteeAppointment,
  type CommitteeRegisterView,
  type CommitteeTerm,
  type CommitteeTransferList,
} from '@/core/toolkit/committee-schemas';

export interface CommitteeRegisterActions {
  saveTerm: ModuleFormAction;
  saveAppointment: ModuleFormAction;
  openTransfer: ModuleFormAction;
}

function uuid() {
  return crypto.randomUUID();
}

function TermForm({
  action,
  term,
}: {
  action: ModuleFormAction;
  term?: CommitteeTerm;
}) {
  const { translate: t } = useUiTranslator();
  const id = useId();
  return (
    <Card
      title={t(term ? 'Edit Committee Term' : 'Add Committee Term')}
      description={t(
        'A dated record or meeting reference. This does not make anyone an officer.',
      )}
    >
      <ModuleActionForm
        action={action}
        submitLabel={t('Save Term')}
        input={(form) =>
          committeeTermSaveInputSchema.parse({
            termId: term?.id ?? null,
            title: String(form.get('title') ?? ''),
            startsOn: String(form.get('startsOn') ?? ''),
            endsOn: form.get('endsOn') || null,
            status: String(form.get('status') ?? ''),
            authorityKind: String(form.get('authorityKind') ?? ''),
            authorityReference: String(form.get('authorityReference') ?? ''),
            note: form.get('note') || null,
            expectedVersion: term?.version ?? null,
            clientRequestId: uuid(),
          })
        }
      >
        <TextInput
          id={`${id}-title`}
          label={t('Term name')}
          name="title"
          defaultValue={term?.title}
          required
        />
        <div className="grid gap-space-3 medium:grid-cols-2">
          <TextInput
            id={`${id}-starts-on`}
            label={t('Starts on')}
            name="startsOn"
            defaultValue={term?.starts_on}
            required
            type="date"
          />
          <TextInput
            id={`${id}-ends-on`}
            label={t('Ends on')}
            name="endsOn"
            defaultValue={term?.ends_on ?? undefined}
            type="date"
          />
        </div>
        <SelectInput
          id={`${id}-status`}
          label={t('Term status')}
          name="status"
          defaultValue={term?.status}
          options={[
            { value: 'active', label: t('Active') },
            { value: 'planned', label: t('Planned') },
            { value: 'closed', label: t('Closed') },
          ]}
        />
        <SelectInput
          id={`${id}-authority`}
          label={t('Authority evidence')}
          name="authorityKind"
          defaultValue={term?.authority_kind}
          options={[
            { value: 'declared_election', label: t('Declared election') },
            { value: 'published_decision', label: t('Published decision') },
            { value: 'dated_record', label: t('Dated paper record') },
            { value: 'society_named', label: t('Society-named post') },
          ]}
        />
        <TextInput
          id={`${id}-reference`}
          label={t('Authority reference')}
          maxLength={500}
          name="authorityReference"
          defaultValue={term?.authority_reference}
          required
        />
        <TextInput
          id={`${id}-note`}
          label={t('Private note')}
          maxLength={1000}
          name="note"
          defaultValue={term?.note ?? undefined}
        />
      </ModuleActionForm>
    </Card>
  );
}

function AppointmentForm({
  view,
  members,
  action,
  term,
  appointment,
}: {
  view: CommitteeRegisterView;
  members: ToolkitMemberOption[];
  action: ModuleFormAction;
  term?: CommitteeTerm;
  appointment?: CommitteeAppointment;
}) {
  const { translate: t } = useUiTranslator();
  const id = useId();
  const [state, setState] = useState(
    appointment?.state ?? ('active' as CommitteeAppointment['state']),
  );
  const vacant = state === 'vacant';
  return (
    <Card
      title={t(appointment ? 'Edit Post Holder' : 'Add Post Holder')}
      description={t(
        'Grant the same post role manually in Members before opening a handover.',
      )}
    >
      <ModuleActionForm
        action={action}
        submitLabel={t('Save Post')}
        input={(form) =>
          committeeAppointmentSaveInputSchema.parse({
            appointmentId: appointment?.id ?? null,
            termId: String(form.get('termId') ?? term?.id ?? ''),
            postName: String(form.get('postName') ?? ''),
            holderMembershipId: vacant
              ? null
              : String(form.get('holderMembershipId') ?? ''),
            managementRole: String(form.get('managementRole') ?? ''),
            state,
            authorityKind: String(form.get('authorityKind') ?? ''),
            authorityReference: String(form.get('authorityReference') ?? ''),
            startsOn: String(form.get('startsOn') ?? ''),
            endsOn: form.get('endsOn') || null,
            overlapReviewOn: form.get('overlapReviewOn') || null,
            note: form.get('note') || null,
            expectedVersion: appointment?.version ?? null,
            clientRequestId: uuid(),
          })
        }
      >
        <SelectInput
          id={`${id}-term`}
          label={t('Term')}
          name="termId"
          options={view.terms.map((term) => ({
            value: term.id,
            label: term.title,
          }))}
          defaultValue={term?.id ?? appointment?.term_id}
          required
        />
        <div className="grid gap-space-3 medium:grid-cols-2">
          <TextInput
            id={`${id}-post`}
            label={t('Post')}
            name="postName"
            defaultValue={appointment?.post_name}
            required
          />
          <SelectInput
            id={`${id}-role`}
            label={t('Management role')}
            name="managementRole"
            defaultValue={appointment?.management_role}
            options={[
              { value: 'admin', label: t('Administrator') },
              { value: 'committee', label: t('Committee') },
            ]}
          />
        </div>
        <SelectInput
          id={`${id}-holder`}
          label={t('Holder')}
          name="holderMembershipId"
          options={members.map((member) => ({
            value: member.membershipId,
            label: member.label,
          }))}
          defaultValue={appointment?.holder_membership_id ?? undefined}
          disabled={vacant}
          required={!vacant}
        />
        <SelectInput
          id={`${id}-state`}
          label={t('State')}
          name="state"
          value={state}
          onChange={(event) =>
            setState(event.currentTarget.value as CommitteeAppointment['state'])
          }
          options={[
            { value: 'active', label: t('Active') },
            { value: 'planned', label: t('Incoming') },
            { value: 'acting', label: t('Acting') },
            { value: 'continuing', label: t('Continuing') },
            { value: 'outgoing', label: t('Outgoing') },
            { value: 'vacant', label: t('Vacant') },
            { value: 'ended', label: t('Ended') },
          ]}
        />
        <SelectInput
          id={`${id}-authority`}
          label={t('Appointment authority')}
          name="authorityKind"
          defaultValue={appointment?.authority_kind}
          options={[
            { value: 'term', label: t('Term decision') },
            { value: 'election', label: t('Election') },
            { value: 're_elected', label: t('Re-elected') },
            { value: 'mid_term', label: t('Mid-term change') },
            { value: 'acting', label: t('Acting appointment') },
            { value: 'replacement', label: t('Replacement') },
            { value: 'swap', label: t('Post swap') },
            { value: 'vacancy', label: t('Vacancy') },
          ]}
        />
        <TextInput
          id={`${id}-reference`}
          label={t('Authority reference')}
          maxLength={500}
          name="authorityReference"
          defaultValue={appointment?.authority_reference}
          required
        />
        <div className="grid gap-space-3 medium:grid-cols-3">
          <TextInput
            id={`${id}-starts-on`}
            label={t('Starts on')}
            name="startsOn"
            defaultValue={appointment?.starts_on}
            required
            type="date"
          />
          <TextInput
            id={`${id}-ends-on`}
            label={t('Ends on')}
            name="endsOn"
            defaultValue={appointment?.ends_on ?? undefined}
            type="date"
          />
          <TextInput
            id={`${id}-review-on`}
            label={t('Outgoing access review')}
            name="overlapReviewOn"
            defaultValue={appointment?.overlap_review_on ?? undefined}
            type="date"
          />
        </div>
        <TextInput
          id={`${id}-note`}
          label={t('Private note')}
          maxLength={1000}
          name="note"
          defaultValue={appointment?.note ?? undefined}
        />
      </ModuleActionForm>
    </Card>
  );
}

function OpenTransferForm({
  view,
  action,
}: {
  view: CommitteeRegisterView;
  action: ModuleFormAction;
}) {
  const { translate: t } = useUiTranslator();
  const [activeTerm] = view.terms;
  const appointmentOptions = useMemo(
    () =>
      view.terms.flatMap((term) =>
        term.appointments
          .filter(
            (appointment) =>
              appointment.holder_membership_id &&
              !['ended', 'vacant'].includes(appointment.state),
          )
          .flatMap((appointment) => [
            {
              termId: term.id,
              id: appointment.id,
              membershipId: appointment.holder_membership_id!,
              label: `${appointment.post_name} · ${appointment.holder_name ?? 'Member'} · ${appointment.state}`,
            },
          ]),
      ),
    [view.terms],
  );
  return (
    <Card
      title={t('Open Committee Handover')}
      description={t(
        'Choose the dated outgoing and incoming or continuing parties. A post label never grants access.',
      )}
    >
      <ModuleActionForm
        action={action}
        submitLabel={t('Open Handover')}
        input={(form) => {
          const parties: {
            appointmentId: string;
            membershipId: string;
            partyRole: 'outgoing' | 'incoming';
          }[] = form.getAll('outgoing').map((value) => {
            const [appointmentId, membershipId] = String(value).split('|');
            return {
              appointmentId,
              membershipId,
              partyRole: 'outgoing' as const,
            };
          });
          parties.push(
            ...form.getAll('incoming').map((value) => {
              const [appointmentId, membershipId] = String(value).split('|');
              return {
                appointmentId,
                membershipId,
                partyRole: 'incoming' as const,
              };
            }),
          );
          return committeeTransferOpenInputSchema.parse({
            termId: String(form.get('termId') ?? ''),
            title: String(form.get('title') ?? ''),
            cutoffOn: String(form.get('cutoffOn') ?? ''),
            parties,
            clientRequestId: uuid(),
          });
        }}
      >
        <SelectInput
          id="committee-transfer-term"
          label={t('Term')}
          name="termId"
          options={view.terms.map((term) => ({
            value: term.id,
            label: term.title,
          }))}
          defaultValue={activeTerm?.id}
          required
        />
        <TextInput
          id="committee-transfer-title"
          label={t('Handover name')}
          name="title"
          required
        />
        <TextInput
          id="committee-transfer-cutoff"
          label={t('Last covered date')}
          name="cutoffOn"
          required
          type="date"
        />
        <fieldset className="grid gap-space-2">
          <legend className="text-body-strong">{t('Outgoing parties')}</legend>
          {appointmentOptions.map((appointment) => (
            <label
              className="inline-flex min-h-11 items-center gap-space-2"
              key={`out-${appointment.termId}-${appointment.id}`}
            >
              <input
                name="outgoing"
                type="checkbox"
                value={`${appointment.id}|${appointment.membershipId}`}
              />
              <span>{appointment.label}</span>
            </label>
          ))}
        </fieldset>
        <fieldset className="grid gap-space-2">
          <legend className="text-body-strong">
            {t('Incoming or continuing parties')}
          </legend>
          {appointmentOptions.map((appointment) => (
            <label
              className="inline-flex min-h-11 items-center gap-space-2"
              key={`in-${appointment.termId}-${appointment.id}`}
            >
              <input
                name="incoming"
                type="checkbox"
                value={`${appointment.id}|${appointment.membershipId}`}
              />
              <span>{appointment.label}</span>
            </label>
          ))}
        </fieldset>
      </ModuleActionForm>
    </Card>
  );
}

export function CommitteeRegister({
  register,
  transfers,
  members,
  actions,
}: {
  register: CommitteeRegisterView;
  transfers: CommitteeTransferList;
  members: ToolkitMemberOption[];
  actions: CommitteeRegisterActions;
}) {
  const { translate: t } = useUiTranslator();
  return (
    <section className="grid min-w-0 gap-space-5 [overflow-wrap:anywhere]">
      <header className="grid gap-space-2">
        <h2 className="text-heading font-semibold">
          {t('Committee Continuity')}
        </h2>
        <p className="text-ink-muted">
          {t(
            'Permanent dated post records, manual role checks and private committee handover.',
          )}
        </p>
      </header>
      <div className="grid gap-space-4 expanded:grid-cols-2">
        {register.can_manage ? <TermForm action={actions.saveTerm} /> : null}
        {register.can_manage ? (
          <AppointmentForm
            action={actions.saveAppointment}
            members={members}
            view={register}
          />
        ) : null}
      </div>
      <div className="grid gap-space-3">
        {register.terms.map((term) => (
          <Card
            description={`${term.starts_on} to ${term.ends_on ?? 'open'}`}
            key={term.id}
            title={term.title}
          >
            <div className="grid gap-space-2">
              {register.can_manage ? (
                <details className="rounded-md border border-rule p-space-3">
                  <summary className="cursor-pointer text-body-strong">
                    {t('Edit term')}
                  </summary>
                  <TermForm action={actions.saveTerm} term={term} />
                </details>
              ) : null}
              <p className="text-caption font-semibold">{t(term.status)}</p>
              <p className="text-caption text-ink-muted">
                {term.authority_kind}: {term.authority_reference}
              </p>
              {term.appointments.length ? (
                term.appointments.map((appointment) => (
                  <div
                    className="grid gap-space-1 border-t border-rule pt-space-2"
                    key={appointment.id}
                  >
                    <p className="text-body-strong">
                      {appointment.post_name} ·{' '}
                      {appointment.holder_name ?? t('Vacant')}
                    </p>
                    <p className="text-caption text-ink-muted">
                      {t(appointment.state)} · {t(appointment.management_role)}{' '}
                      · {appointment.starts_on}
                      {appointment.ends_on ? ` to ${appointment.ends_on}` : ''}
                    </p>
                    {register.can_manage ? (
                      <details className="rounded-md border border-rule p-space-3">
                        <summary className="cursor-pointer text-body-strong">
                          {t('Edit {post}', { post: appointment.post_name })}
                        </summary>
                        <AppointmentForm
                          action={actions.saveAppointment}
                          appointment={appointment}
                          members={members}
                          term={term}
                          view={register}
                        />
                      </details>
                    ) : null}
                  </div>
                ))
              ) : (
                <p className="text-caption text-ink-muted">
                  {t('No post records yet.')}
                </p>
              )}
            </div>
          </Card>
        ))}
      </div>
      <div className="grid gap-space-3">
        <h3 className="text-body-strong">{t('Committee handovers')}</h3>
        {transfers.items.length ? (
          transfers.items.map((transfer) => (
            <Card
              description={`${transfer.cutoff_on} · ${transfer.open_gaps} open gaps`}
              key={transfer.id}
              title={transfer.title}
            >
              <Link href={`?handover=${transfer.id}`}>
                <Button variant="secondary">{t('Open handover')}</Button>
              </Link>
            </Card>
          ))
        ) : (
          <p className="text-caption text-ink-muted">
            {t('No handover records yet.')}
          </p>
        )}
      </div>
      {register.can_manage && register.terms.length ? (
        <OpenTransferForm action={actions.openTransfer} view={register} />
      ) : null}
    </section>
  );
}
