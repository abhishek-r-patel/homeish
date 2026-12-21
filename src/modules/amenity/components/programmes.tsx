// Manage venue programmes, resident seats, make-ups, private statements and organiser money.
'use client';
import { useId, useState } from 'react';
import { Banner } from '@/components/ui/feedback';
import { Card } from '@/components/ui/record-display';
import { ModuleActionForm } from '@/components/ui/module-action-form';
import { SelectInput } from '@/components/ui/select-input';
import { TextAreaInput } from '@/components/ui/specialized-inputs';
import { TextInput } from '@/components/ui/text-input';
import {
  attendanceInputSchema,
  hireAgreementInputSchema,
  organiserInputSchema,
  programmeGuestLimitInputSchema,
  programmeAlertInputSchema,
  programmeBatchInputSchema,
  programmeEnrolmentInputSchema,
  programmeSessionInputSchema,
  programmeSessionTransitionInputSchema,
  salesDeclarationInputSchema,
  hireDepositInputSchema,
  hireAgreementStateInputSchema,
  hireReceiptInputSchema,
  makeupGrantInputSchema,
  statementIssueInputSchema,
  statementDisputeInputSchema,
  statementDisputeResolveInputSchema,
  statementPreviewInputSchema,
  venueStatementPreviewSchema,
  type AmenityProgrammeWorkspace,
  type AmenityVenueStatementPreview,
} from '@/modules/amenity/schemas/programmes';
import type { ModuleFormAction } from '@/components/ui/module-action-form';
import {
  grantAmenityMakeupAction,
  issueAmenityVenueStatementAction,
  recordAmenityProgrammeAttendanceAction,
  recordAmenityHireDepositAction,
  redeemAmenityMakeupAction,
  saveAmenityHireAgreementAction,
  saveAmenityOrganiserAction,
  saveAmenityProgrammeBatchAction,
  saveAmenityProgrammeEnrolmentAction,
  saveAmenityProgrammeSessionAction,
  saveAmenitySalesDeclarationAction,
  setAmenityProgrammeGuestLimitAction,
  setAmenityProgrammeAlertAction,
  changeAmenityProgrammeSessionAction,
  setAmenityHireAgreementStateAction,
  previewAmenityVenueStatementAction,
  linkAmenityHireReceiptAction,
  openAmenityStatementDisputeAction,
  resolveAmenityStatementDisputeAction,
} from '@/app/(resident)/amenities/actions';
import { useUiTranslator } from '@/components/ui/language';

type AmenityOption = { id: string; name: string };
type UnitOption = { id: string; number: string };
export type ProgrammeActions = {
  saveOrganiser: ModuleFormAction;
  saveAgreement: ModuleFormAction;
  saveBatch: ModuleFormAction;
  saveSession: ModuleFormAction;
  enrol: ModuleFormAction;
  grantMakeup: ModuleFormAction;
  recordAttendance: ModuleFormAction;
  redeemMakeup: ModuleFormAction;
  alert: ModuleFormAction;
  saveSales: ModuleFormAction;
  issueStatement: ModuleFormAction;
  deposit: ModuleFormAction;
  guestLimit: ModuleFormAction;
  changeSession: ModuleFormAction;
  changeAgreement: ModuleFormAction;
  previewStatement: ModuleFormAction;
  linkReceipt: ModuleFormAction;
  openDispute: ModuleFormAction;
  resolveDispute: ModuleFormAction;
};

const ACTIONS: ProgrammeActions = {
  saveOrganiser: saveAmenityOrganiserAction,
  saveAgreement: saveAmenityHireAgreementAction,
  saveBatch: saveAmenityProgrammeBatchAction,
  saveSession: saveAmenityProgrammeSessionAction,
  enrol: saveAmenityProgrammeEnrolmentAction,
  grantMakeup: grantAmenityMakeupAction,
  recordAttendance: recordAmenityProgrammeAttendanceAction,
  redeemMakeup: redeemAmenityMakeupAction,
  alert: setAmenityProgrammeAlertAction,
  saveSales: saveAmenitySalesDeclarationAction,
  issueStatement: issueAmenityVenueStatementAction,
  deposit: recordAmenityHireDepositAction,
  guestLimit: setAmenityProgrammeGuestLimitAction,
  changeSession: changeAmenityProgrammeSessionAction,
  changeAgreement: setAmenityHireAgreementStateAction,
  previewStatement: previewAmenityVenueStatementAction,
  linkReceipt: linkAmenityHireReceiptAction,
  openDispute: openAmenityStatementDisputeAction,
  resolveDispute: resolveAmenityStatementDisputeAction,
};

export function AmenityProgrammes({
  workspace,
  amenities,
  units,
  actions = ACTIONS,
}: {
  workspace: AmenityProgrammeWorkspace;
  amenities: readonly AmenityOption[];
  units: readonly UnitOption[];
  actions?: ProgrammeActions;
}) {
  const { translate: t } = useUiTranslator();
  const id = useId();
  const [statementPreview, setStatementPreview] =
    useState<AmenityVenueStatementPreview | null>(null);
  return (
    <section className="grid gap-space-5">
      <Card
        title={t('Classes and Venue Hire')}
        description={t(
          'Resident seats and organiser guests share live capacity. Private organiser sales and deposit movements never create flat charges.',
        )}
      >
        {workspace.batches.length === 0 ? (
          <Banner tone="neutral" title={t('No programme batches yet')}>
            {t(
              'An administrator can start a class, free group or external hire.',
            )}
          </Banner>
        ) : (
          <ul className="grid gap-space-3">
            {workspace.batches.map((batch) => {
              const sessions = workspace.sessions.filter(
                ({ batch_id }) => batch_id === batch.id,
              );
              return (
                <li
                  key={batch.id}
                  className="grid gap-space-3 rounded-md border border-rule p-space-4"
                >
                  <div className="flex flex-wrap justify-between gap-space-2">
                    <p className="font-semibold">{batch.title}</p>
                    <span className="text-caption">{batch.status}</span>
                  </div>
                  <p className="text-caption text-ink-muted">
                    {batch.booking_mode} · {batch.seat_capacity} seats
                    {batch.trial_enabled ? ` · ${t('Trial available')}` : ''}
                  </p>
                  {sessions.length ? (
                    <ul className="grid gap-space-2">
                      {sessions.map((session) => (
                        <li
                          key={session.id}
                          className="rounded-md bg-surface-sunken p-space-3"
                        >
                          <p className="text-body-strong">
                            {session.starts_at} → {session.ends_at}
                          </p>
                          <p className="text-caption text-ink-muted">
                            {session.remaining_seats} / {session.seat_capacity}{' '}
                            {t('seats remaining')}
                          </p>
                          {workspace.can_manage &&
                          session.status === 'scheduled' ? (
                            <details className="pt-space-3">
                              <summary className="min-h-12 cursor-pointer content-center text-brand underline">
                                {t('Change session')}
                              </summary>
                              <ModuleActionForm
                                action={actions.changeSession}
                                submitLabel={t('Save Session Change')}
                                input={(form) =>
                                  programmeSessionTransitionInputSchema.parse({
                                    sessionId: session.id,
                                    action: form.get('action'),
                                    newStartsAt: form.get('newStartsAt')
                                      ? new Date(
                                          `${String(form.get('newStartsAt'))}:00+05:30`,
                                        ).toISOString()
                                      : null,
                                    newEndsAt: form.get('newEndsAt')
                                      ? new Date(
                                          `${String(form.get('newEndsAt'))}:00+05:30`,
                                        ).toISOString()
                                      : null,
                                    deliveredMinutes:
                                      form.get('action') === 'delivered'
                                        ? Number(
                                            form.get('deliveredMinutes') ?? 0,
                                          )
                                        : null,
                                    cancelledFeePaise: Number(
                                      form.get('cancelledFeePaise') ?? 0,
                                    ),
                                    expectedVersion: session.version,
                                  })
                                }
                              >
                                <SelectInput
                                  id={`${id}-session-change-${session.id}`}
                                  name="action"
                                  label={t('Change')}
                                  options={[
                                    {
                                      value: 'delivered',
                                      label: t('Mark delivered'),
                                    },
                                    {
                                      value: 'move',
                                      label: t('Move session'),
                                    },
                                    {
                                      value: 'cancel',
                                      label: t('Cancel session'),
                                    },
                                  ]}
                                  required
                                />
                                <div className="grid gap-space-3 medium:grid-cols-2">
                                  <TextInput
                                    id={`${id}-session-moved-start-${session.id}`}
                                    name="newStartsAt"
                                    type="datetime-local"
                                    label={t('New start (IST, for move)')}
                                  />
                                  <TextInput
                                    id={`${id}-session-moved-end-${session.id}`}
                                    name="newEndsAt"
                                    type="datetime-local"
                                    label={t('New end (IST, for move)')}
                                  />
                                  <TextInput
                                    id={`${id}-session-minutes-${session.id}`}
                                    name="deliveredMinutes"
                                    type="number"
                                    min={1}
                                    label={t(
                                      'Delivered minutes (for delivered)',
                                    )}
                                  />
                                  <TextInput
                                    id={`${id}-session-cancel-fee-${session.id}`}
                                    name="cancelledFeePaise"
                                    type="number"
                                    min={0}
                                    label={t('Cancellation fee in paise')}
                                    defaultValue="0"
                                  />
                                </div>
                              </ModuleActionForm>
                            </details>
                          ) : null}
                          {!workspace.can_manage &&
                          session.status === 'scheduled' ? (
                            <div className="grid gap-space-3 pt-space-3">
                              <ModuleActionForm
                                action={actions.enrol}
                                idempotent
                                submitLabel={t('Enrol Seats')}
                                input={(form, clientRequestId) =>
                                  programmeEnrolmentInputSchema.parse({
                                    batchId: batch.id,
                                    sessionId:
                                      batch.booking_mode === 'drop_in'
                                        ? session.id
                                        : null,
                                    unitId: String(form.get('unitId') ?? ''),
                                    residentSeats: Number(
                                      form.get('residentSeats') ?? 0,
                                    ),
                                    dependentSeats: Number(
                                      form.get('dependentSeats') ?? 0,
                                    ),
                                    organiserGuestSeats: 0,
                                    guardianConfirmed:
                                      form.get('guardianConfirmed') === 'on',
                                    trial: form.get('trial') === 'on',
                                    clientRequestId,
                                  })
                                }
                              >
                                <div className="grid gap-space-3 medium:grid-cols-2">
                                  <SelectInput
                                    id={`${id}-unit-${session.id}`}
                                    name="unitId"
                                    label={t('Your home')}
                                    options={units.map((unit) => ({
                                      value: unit.id,
                                      label: unit.number,
                                    }))}
                                    required
                                  />
                                  <TextInput
                                    id={`${id}-resident-${session.id}`}
                                    name="residentSeats"
                                    type="number"
                                    min={0}
                                    max={100}
                                    label={t('Resident seats')}
                                    defaultValue="1"
                                  />
                                  <TextInput
                                    id={`${id}-dependent-${session.id}`}
                                    name="dependentSeats"
                                    type="number"
                                    min={0}
                                    max={100}
                                    label={t(
                                      'Guardian-confirmed dependant seats',
                                    )}
                                    defaultValue="0"
                                  />
                                </div>
                                <label className="flex min-h-12 items-center gap-space-2 text-body">
                                  <input
                                    type="checkbox"
                                    name="guardianConfirmed"
                                  />
                                  {t(
                                    'I confirm guardianship for each dependant seat',
                                  )}
                                </label>
                                {batch.trial_enabled ? (
                                  <label className="flex min-h-12 items-center gap-space-2 text-body">
                                    <input type="checkbox" name="trial" />
                                    {t('Use the household trial')}
                                  </label>
                                ) : null}
                              </ModuleActionForm>
                              <ModuleActionForm
                                action={actions.alert}
                                submitLabel={t('Notify When Seats Open')}
                                input={(form, clientRequestId) =>
                                  programmeAlertInputSchema.parse({
                                    sessionId: session.id,
                                    requestedSeats: Number(
                                      form.get('requestedSeats') ?? 1,
                                    ),
                                    stop: false,
                                    clientRequestId,
                                  })
                                }
                              >
                                <TextInput
                                  id={`${id}-alert-${session.id}`}
                                  name="requestedSeats"
                                  type="number"
                                  min={1}
                                  max={100}
                                  label={t('Seats needed')}
                                  defaultValue="1"
                                  helpText={t(
                                    'One usable alert, no priority, hold or automatic enrolment.',
                                  )}
                                />
                              </ModuleActionForm>
                            </div>
                          ) : null}
                          {workspace.can_manage
                            ? workspace.enrolments
                                .filter(
                                  (enrolment) =>
                                    enrolment.batch_id === batch.id &&
                                    enrolment.status === 'active',
                                )
                                .map((enrolment) => (
                                  <div
                                    key={`${session.id}-${enrolment.id}`}
                                    className="grid gap-space-3 border-t border-rule pt-space-3"
                                  >
                                    <ModuleActionForm
                                      action={actions.recordAttendance}
                                      submitLabel={t('Record Attendance')}
                                      input={(form, clientRequestId) =>
                                        attendanceInputSchema.parse({
                                          sessionId: session.id,
                                          enrolmentId: enrolment.id,
                                          attendanceKind:
                                            form.get('attendanceKind'),
                                          attendedSeats: Number(
                                            form.get('attendedSeats') ?? 0,
                                          ),
                                          note:
                                            String(form.get('note') ?? '') ||
                                            null,
                                          clientRequestId,
                                        })
                                      }
                                    >
                                      <SelectInput
                                        id={`attendance-${session.id}-${enrolment.id}`}
                                        name="attendanceKind"
                                        label={t('Attendance')}
                                        options={[
                                          {
                                            value: 'attended',
                                            label: t('Attended'),
                                          },
                                          {
                                            value: 'no_show',
                                            label: t('No-show'),
                                          },
                                          {
                                            value: 'cancelled',
                                            label: t('Cancelled'),
                                          },
                                        ]}
                                        required
                                      />
                                      <TextInput
                                        id={`attendance-seats-${session.id}-${enrolment.id}`}
                                        name="attendedSeats"
                                        type="number"
                                        min={0}
                                        max={enrolment.seat_count}
                                        label={t('Seats attended')}
                                        defaultValue="0"
                                        required
                                      />
                                      <TextInput
                                        id={`attendance-note-${session.id}-${enrolment.id}`}
                                        name="note"
                                        label={t('Attendance note (optional)')}
                                      />
                                    </ModuleActionForm>
                                    <ModuleActionForm
                                      action={actions.grantMakeup}
                                      submitLabel={t('Grant Make-up Credit')}
                                      input={(form, clientRequestId) =>
                                        makeupGrantInputSchema.parse({
                                          enrolmentId: enrolment.id,
                                          originalSessionId: session.id,
                                          seatCount: Number(
                                            form.get('seatCount') ?? 0,
                                          ),
                                          reason: String(
                                            form.get('reason') ?? '',
                                          ),
                                          expiresOn: String(
                                            form.get('expiresOn') ?? '',
                                          ),
                                          clientRequestId,
                                        })
                                      }
                                    >
                                      <TextInput
                                        id={`makeup-seats-${session.id}-${enrolment.id}`}
                                        name="seatCount"
                                        type="number"
                                        min={1}
                                        max={enrolment.seat_count}
                                        label={t('Make-up seats')}
                                        defaultValue={enrolment.seat_count}
                                        required
                                      />
                                      <TextInput
                                        id={`makeup-expiry-${session.id}-${enrolment.id}`}
                                        name="expiresOn"
                                        type="date"
                                        label={t('Make-up expiry')}
                                        required
                                      />
                                      <TextAreaInput
                                        id={`makeup-reason-${session.id}-${enrolment.id}`}
                                        name="reason"
                                        label={t('Reason')}
                                        required
                                      />
                                    </ModuleActionForm>
                                  </div>
                                ))
                            : null}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-body text-ink-muted">
                      {t('No sessions scheduled yet.')}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      {!workspace.can_manage ? (
        <Card title={t('My Programme Seats')}>
          {workspace.enrolments.length === 0 ? (
            <p className="text-body text-ink-muted">
              {t('No programme seats yet.')}
            </p>
          ) : (
            <ul className="grid gap-space-2">
              {workspace.enrolments.map((enrolment) => (
                <li key={enrolment.id} className="text-body">
                  {enrolment.enrolment_mode} · {enrolment.seat_count} seats ·{' '}
                  {enrolment.status}
                </li>
              ))}
            </ul>
          )}
          {workspace.makeups.map((makeup) => (
            <ModuleActionForm
              key={makeup.id}
              action={actions.redeemMakeup}
              submitLabel={t('Use Make-up Credit')}
              input={(form) => ({
                makeupId: makeup.id,
                sessionId: String(form.get('sessionId') ?? ''),
                expectedVersion: makeup.version,
              })}
            >
              <SelectInput
                id={`makeup-${makeup.id}`}
                name="sessionId"
                label={t('Replacement session')}
                options={workspace.sessions
                  .filter(({ remaining_seats }) => remaining_seats > 0)
                  .map((session) => ({
                    value: session.id,
                    label: session.starts_at,
                  }))}
                required
              />
              <p className="text-caption text-ink-muted">
                {t('Expires {date}; the credit can be used once.', {
                  date: makeup.expires_on,
                })}
              </p>
            </ModuleActionForm>
          ))}
        </Card>
      ) : null}

      {workspace.can_manage ? (
        <>
          <Card title={t('Venue Agreements')}>
            {workspace.amenities.map((amenity) => (
              <ModuleActionForm
                key={amenity.id}
                action={actions.guestLimit}
                submitLabel={t('Save Guest Cap for {name}', {
                  name: amenity.name,
                })}
                input={(form) =>
                  programmeGuestLimitInputSchema.parse({
                    amenityId: amenity.id,
                    limit: Number(form.get('limit') ?? 0),
                    expectedUpdatedAt: amenity.updated_at,
                  })
                }
              >
                <TextInput
                  id={`${id}-guest-limit-${amenity.id}`}
                  name="limit"
                  type="number"
                  min={0}
                  label={t('Outside guest cap for {name}', {
                    name: amenity.name,
                  })}
                  helpText={t('Zero means no outside guests.')}
                  defaultValue={amenity.programme_guest_limit}
                />
              </ModuleActionForm>
            ))}
            {workspace.agreements.map((agreement) => (
              <details
                key={agreement.id}
                className="rounded-md border border-rule p-space-3"
              >
                <summary className="min-h-12 cursor-pointer content-center">
                  <span className="font-semibold">{agreement.title}</span>
                  <span className="ml-space-2 text-caption text-ink-muted">
                    {agreement.status}
                  </span>
                </summary>
                <ModuleActionForm
                  action={actions.changeAgreement}
                  submitLabel={t('Save Agreement State')}
                  input={(form) =>
                    hireAgreementStateInputSchema.parse({
                      agreementId: agreement.id,
                      state: form.get('state'),
                      expectedVersion: agreement.version,
                      reason: String(form.get('reason') ?? ''),
                    })
                  }
                >
                  <SelectInput
                    id={`${id}-agreement-state-${agreement.id}`}
                    name="state"
                    label={t('Agreement state')}
                    defaultValue={agreement.status}
                    options={[
                      { value: 'active', label: t('Active') },
                      { value: 'suspended', label: t('Suspended') },
                      { value: 'closed', label: t('Closed') },
                    ]}
                    required
                  />
                  <TextAreaInput
                    id={`${id}-agreement-state-reason-${agreement.id}`}
                    name="reason"
                    label={t('Reason')}
                    required
                  />
                </ModuleActionForm>
              </details>
            ))}
            <details>
              <summary className="min-h-12 cursor-pointer content-center text-brand underline">
                {t('Add Organiser')}
              </summary>
              <ModuleActionForm
                action={actions.saveOrganiser}
                idempotent
                submitLabel={t('Save Organiser')}
                input={(form, clientRequestId) =>
                  organiserInputSchema.parse({
                    organiserId: null,
                    name: String(form.get('name') ?? ''),
                    organiserKind: form.get('organiserKind'),
                    contactReference:
                      String(form.get('contactReference') ?? '') || null,
                    active: true,
                    expectedVersion: null,
                    clientRequestId,
                  })
                }
              >
                <div className="grid gap-space-3 medium:grid-cols-2">
                  <TextInput
                    id={`${id}-organiser-name`}
                    name="name"
                    label={t('Organiser name')}
                    required
                  />
                  <SelectInput
                    id={`${id}-organiser-kind`}
                    name="organiserKind"
                    label={t('Organiser type')}
                    options={['resident', 'society', 'external'].map(
                      (value) => ({
                        value,
                        label: value,
                      }),
                    )}
                    required
                  />
                </div>
                <TextInput
                  id={`${id}-organiser-contact`}
                  name="contactReference"
                  label={t('Private contact reference (optional)')}
                />
              </ModuleActionForm>
            </details>
            <details>
              <summary className="min-h-12 cursor-pointer content-center text-brand underline">
                {t('Add Hire Agreement')}
              </summary>
              <ModuleActionForm
                action={actions.saveAgreement}
                idempotent
                submitLabel={t('Save Hire Agreement')}
                input={(form, clientRequestId) =>
                  hireAgreementInputSchema.parse({
                    agreementId: null,
                    organiserId: String(form.get('organiserId') ?? ''),
                    title: String(form.get('title') ?? ''),
                    programmeKind: form.get('programmeKind'),
                    startsOn: String(form.get('startsOn') ?? ''),
                    endsOn: String(form.get('endsOn') ?? ''),
                    rateBasis: form.get('rateBasis'),
                    ratePaise: Number(form.get('ratePaise') ?? 0),
                    salesRateBps:
                      String(form.get('salesRateBps') ?? '') === ''
                        ? null
                        : Number(form.get('salesRateBps')),
                    cancellationFeePaise: Number(
                      form.get('cancellationFeePaise') ?? 0,
                    ),
                    monthlyMode: form.get('monthlyMode'),
                    dueDays: Number(form.get('dueDays') ?? 15),
                    depositPaise: Number(form.get('depositPaise') ?? 0),
                    terms: String(form.get('terms') ?? ''),
                    activate: form.get('activate') === 'on',
                    expectedVersion: null,
                    clientRequestId,
                  })
                }
              >
                <div className="grid gap-space-3 medium:grid-cols-2">
                  <SelectInput
                    id={`${id}-agreement-organiser`}
                    name="organiserId"
                    label={t('Organiser')}
                    options={workspace.organisers.map((organiser) => ({
                      value: organiser.id,
                      label: organiser.name,
                    }))}
                    required
                  />
                  <TextInput
                    id={`${id}-agreement-title`}
                    name="title"
                    label={t('Agreement title')}
                    required
                  />
                  <SelectInput
                    id={`${id}-programme-kind`}
                    name="programmeKind"
                    label={t('Programme kind')}
                    options={[
                      { value: 'class', label: t('Class') },
                      { value: 'free_group', label: t('Free group') },
                      { value: 'one_off_hire', label: t('One-off hire') },
                      { value: 'recurring_hire', label: t('Recurring hire') },
                    ]}
                    required
                  />
                  <SelectInput
                    id={`${id}-rate-basis`}
                    name="rateBasis"
                    label={t('Rate basis')}
                    defaultValue="session"
                    options={[
                      { value: 'free', label: t('Free') },
                      { value: 'session', label: t('Per session') },
                      { value: 'hourly', label: t('Hourly') },
                      { value: 'monthly', label: t('Monthly') },
                      {
                        value: 'sales_percentage',
                        label: t('Percentage of verified sales'),
                      },
                    ]}
                    required
                  />
                  <TextInput
                    id={`${id}-starts`}
                    name="startsOn"
                    type="date"
                    label={t('Starts on')}
                    required
                  />
                  <TextInput
                    id={`${id}-ends`}
                    name="endsOn"
                    type="date"
                    label={t('Ends on')}
                    required
                  />
                  <TextInput
                    id={`${id}-rate`}
                    name="ratePaise"
                    type="number"
                    min={0}
                    label={t('Rate in paise')}
                    defaultValue="0"
                    required
                  />
                  <TextInput
                    id={`${id}-sales-bps`}
                    name="salesRateBps"
                    type="number"
                    min={1}
                    max={10000}
                    label={t('Sales basis points (optional)')}
                  />
                  <TextInput
                    id={`${id}-cancel-fee`}
                    name="cancellationFeePaise"
                    type="number"
                    min={0}
                    label={t('Cancellation fee in paise')}
                    defaultValue="0"
                  />
                  <SelectInput
                    id={`${id}-monthly-mode`}
                    name="monthlyMode"
                    label={t('Monthly proration')}
                    defaultValue="active_days"
                    options={[
                      { value: 'active_days', label: t('Active days') },
                      { value: 'full_month', label: t('Full month') },
                    ]}
                    required
                  />
                  <TextInput
                    id={`${id}-due`}
                    name="dueDays"
                    type="number"
                    min={1}
                    max={90}
                    label={t('Due days')}
                    defaultValue="15"
                    required
                  />
                  <TextInput
                    id={`${id}-deposit`}
                    name="depositPaise"
                    type="number"
                    min={0}
                    label={t('External deposit in paise')}
                    defaultValue="0"
                    required
                  />
                </div>
                <TextAreaInput
                  id={`${id}-agreement-terms`}
                  name="terms"
                  label={t('Agreement terms')}
                  required
                />
                <label className="flex min-h-12 items-center gap-space-2 text-body">
                  <input type="checkbox" name="activate" />
                  {t('Activate agreement now')}
                </label>
              </ModuleActionForm>
            </details>
          </Card>

          <Card title={t('Programme Scheduling')}>
            <details>
              <summary className="min-h-12 cursor-pointer content-center text-brand underline">
                {t('Add Batch and Session')}
              </summary>
              <ModuleActionForm
                action={actions.saveBatch}
                idempotent
                submitLabel={t('Save Programme Batch')}
                input={(form, clientRequestId) =>
                  programmeBatchInputSchema.parse({
                    batchId: null,
                    agreementId: String(form.get('agreementId') ?? ''),
                    title: String(form.get('title') ?? ''),
                    bookingMode: form.get('bookingMode'),
                    seatCapacity: Number(form.get('seatCapacity') ?? 0),
                    trialEnabled: form.get('trialEnabled') === 'on',
                    open: form.get('open') === 'on',
                    expectedVersion: null,
                    clientRequestId,
                  })
                }
              >
                <SelectInput
                  id={`${id}-batch-agreement`}
                  name="agreementId"
                  label={t('Agreement')}
                  options={workspace.agreements.map((agreement) => ({
                    value: agreement.id,
                    label: agreement.title,
                  }))}
                  required
                />
                <TextInput
                  id={`${id}-batch-title`}
                  name="title"
                  label={t('Batch title')}
                  required
                />
                <SelectInput
                  id={`${id}-batch-mode`}
                  name="bookingMode"
                  label={t('Enrolment mode')}
                  options={[
                    { value: 'whole_batch', label: t('Whole batch') },
                    { value: 'drop_in', label: t('Drop-in') },
                  ]}
                  required
                />
                <TextInput
                  id={`${id}-batch-seats`}
                  name="seatCapacity"
                  type="number"
                  min={1}
                  label={t('Seat capacity')}
                  required
                />
                <label className="flex min-h-12 items-center gap-space-2 text-body">
                  <input type="checkbox" name="trialEnabled" />
                  {t('Offer one trial per household')}
                </label>
                <label className="flex min-h-12 items-center gap-space-2 text-body">
                  <input type="checkbox" name="open" />
                  {t('Open enrolment now')}
                </label>
              </ModuleActionForm>
              <ModuleActionForm
                action={actions.saveSession}
                idempotent
                submitLabel={t('Reserve Programme Session')}
                input={(form, clientRequestId) =>
                  programmeSessionInputSchema.parse({
                    batchId: String(form.get('batchId') ?? ''),
                    amenityIds: form.getAll('amenityIds').map(String),
                    startsAt: new Date(
                      `${String(form.get('startsAt') ?? '')}:00+05:30`,
                    ).toISOString(),
                    endsAt: new Date(
                      `${String(form.get('endsAt') ?? '')}:00+05:30`,
                    ).toISOString(),
                    seatCapacity: Number(form.get('seatCapacity') ?? 0),
                    organiserGuestCount: Number(
                      form.get('organiserGuestCount') ?? 0,
                    ),
                    equipment: [],
                    clientRequestId,
                  })
                }
              >
                <SelectInput
                  id={`${id}-session-batch`}
                  name="batchId"
                  label={t('Batch')}
                  options={workspace.batches.map((batch) => ({
                    value: batch.id,
                    label: batch.title,
                  }))}
                  required
                />
                <fieldset className="grid gap-space-2">
                  <legend className="text-body-strong">{t('Rooms')}</legend>
                  {amenities.map((amenity) => (
                    <label
                      key={amenity.id}
                      className="flex min-h-12 items-center gap-space-2 text-body"
                    >
                      <input
                        type="checkbox"
                        name="amenityIds"
                        value={amenity.id}
                      />
                      {amenity.name}
                    </label>
                  ))}
                </fieldset>
                <div className="grid gap-space-3 medium:grid-cols-2">
                  <TextInput
                    id={`${id}-session-start`}
                    name="startsAt"
                    type="datetime-local"
                    label={t('Starts (IST)')}
                    required
                  />
                  <TextInput
                    id={`${id}-session-end`}
                    name="endsAt"
                    type="datetime-local"
                    label={t('Ends (IST)')}
                    required
                  />
                  <TextInput
                    id={`${id}-session-seats`}
                    name="seatCapacity"
                    type="number"
                    min={1}
                    label={t('Session seats')}
                    required
                  />
                  <TextInput
                    id={`${id}-session-guests`}
                    name="organiserGuestCount"
                    type="number"
                    min={0}
                    label={t('Organiser guests')}
                    defaultValue="0"
                    required
                  />
                </div>
              </ModuleActionForm>
            </details>
          </Card>

          <Card title={t('Venue Statements and Money')}>
            <ModuleActionForm
              action={actions.saveSales}
              idempotent
              submitLabel={t('Save Private Sales Declaration')}
              input={(form, clientRequestId) =>
                salesDeclarationInputSchema.parse({
                  agreementId: String(form.get('agreementId') ?? ''),
                  periodMonth: String(form.get('periodMonth') ?? ''),
                  collectedSalesPaise: Number(
                    form.get('collectedSalesPaise') ?? 0,
                  ),
                  eligibleRefundsPaise: Number(
                    form.get('eligibleRefundsPaise') ?? 0,
                  ),
                  reference: String(form.get('reference') ?? ''),
                  confirm: form.get('confirm') === 'on',
                  expectedVersion: null,
                  clientRequestId,
                })
              }
            >
              <div className="grid gap-space-3 medium:grid-cols-2">
                <SelectInput
                  id={`${id}-sales-agreement`}
                  name="agreementId"
                  label={t('Agreement')}
                  options={workspace.agreements
                    .filter(
                      ({ rate_basis }) => rate_basis === 'sales_percentage',
                    )
                    .map((agreement) => ({
                      value: agreement.id,
                      label: agreement.title,
                    }))}
                  required
                />
                <TextInput
                  id={`${id}-sales-period`}
                  name="periodMonth"
                  type="date"
                  label={t('Month starting')}
                  required
                />
                <TextInput
                  id={`${id}-sales-total`}
                  name="collectedSalesPaise"
                  type="number"
                  min={0}
                  label={t('Collected sales in paise')}
                  required
                />
                <TextInput
                  id={`${id}-sales-refunds`}
                  name="eligibleRefundsPaise"
                  type="number"
                  min={0}
                  label={t('Eligible sales refunds in paise')}
                  defaultValue="0"
                  required
                />
                <TextInput
                  id={`${id}-sales-reference`}
                  name="reference"
                  label={t('Declaration reference')}
                  required
                />
              </div>
              <label className="flex min-h-12 items-center gap-space-2 text-body">
                <input type="checkbox" name="confirm" />
                {t('Confirm private aggregate sales declaration')}
              </label>
            </ModuleActionForm>
            <ModuleActionForm
              action={actions.previewStatement}
              refresh={false}
              submitLabel={t('Preview Venue Statement')}
              onSaved={(data) => {
                setStatementPreview(venueStatementPreviewSchema.parse(data));
              }}
              input={(form) =>
                statementPreviewInputSchema.parse({
                  agreementId: String(form.get('agreementId') ?? ''),
                  periodMonth: String(form.get('periodMonth') ?? ''),
                })
              }
            >
              <div className="grid gap-space-3 medium:grid-cols-2">
                <SelectInput
                  id={`${id}-preview-agreement`}
                  name="agreementId"
                  label={t('Agreement')}
                  options={workspace.agreements.map((agreement) => ({
                    value: agreement.id,
                    label: agreement.title,
                  }))}
                  required
                />
                <TextInput
                  id={`${id}-preview-period`}
                  name="periodMonth"
                  type="date"
                  label={t('Month starting')}
                  required
                />
              </div>
            </ModuleActionForm>
            {statementPreview ? (
              <div className="grid gap-space-2 rounded-md bg-surface-sunken p-space-3">
                <p className="text-body-strong">
                  {t('Amount due: {amount} paise', {
                    amount: statementPreview.amount_due_paise,
                  })}
                </p>
                <p className="text-caption text-ink-muted">
                  {t(
                    'Subtotal {subtotal}; equipment {equipment}; credits {credit}.',
                    {
                      subtotal: statementPreview.subtotal_paise,
                      equipment: statementPreview.equipment_paise,
                      credit: statementPreview.credit_paise,
                    },
                  )}
                </p>
                <ul className="list-disc pl-space-5 text-caption">
                  {statementPreview.lines.map((line, index) => (
                    <li key={`${line.line_kind}-${line.description}-${index}`}>
                      {line.description} · {line.amount_paise}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            <ModuleActionForm
              action={actions.issueStatement}
              submitLabel={t('Issue Venue Statement')}
              input={(form) =>
                statementIssueInputSchema.parse({
                  agreementId: String(form.get('agreementId') ?? ''),
                  periodMonth: String(form.get('periodMonth') ?? ''),
                  pdfPath: null,
                })
              }
            >
              <SelectInput
                id={`${id}-statement-agreement`}
                name="agreementId"
                label={t('Agreement')}
                options={workspace.agreements.map((agreement) => ({
                  value: agreement.id,
                  label: agreement.title,
                }))}
                required
              />
              <TextInput
                id={`${id}-statement-period`}
                name="periodMonth"
                type="date"
                label={t('Month starting')}
                required
              />
              <p className="text-caption text-ink-muted">
                {t(
                  'Preview rules require a complete declaration and preserve earlier versions.',
                )}
              </p>
            </ModuleActionForm>
            {workspace.statements.length ? (
              <details>
                <summary className="min-h-12 cursor-pointer content-center text-brand underline">
                  {t('Venue statement PDFs')}
                </summary>
                <ul className="grid gap-space-2 pt-space-3">
                  {workspace.statements.map((statement) => (
                    <li
                      key={statement.id}
                      className="grid gap-space-2 rounded-md bg-surface-sunken p-space-3 text-body"
                    >
                      <a
                        className="text-brand underline"
                        href={`/api/amenity/venue-statement/${statement.id}`}
                      >
                        {statement.period_month} · v{statement.version} ·{' '}
                        {statement.status}
                      </a>
                      <p className="text-caption text-ink-muted">
                        {t(
                          'Due {due}: {outstanding} paise outstanding; disputed {disputed}.',
                          {
                            due: statement.due_date,
                            outstanding: String(
                              BigInt(statement.amount_due_paise) -
                                BigInt(statement.paid_paise),
                            ),
                            disputed: statement.dispute_paise,
                          },
                        )}
                      </p>
                    </li>
                  ))}
                </ul>
              </details>
            ) : null}
            {workspace.statements.length ? (
              <details>
                <summary className="min-h-12 cursor-pointer content-center text-brand underline">
                  {t('Link a payment receipt')}
                </summary>
                <ModuleActionForm
                  action={actions.linkReceipt}
                  idempotent
                  submitLabel={t('Link Payment Receipt')}
                  input={(form, clientRequestId) =>
                    hireReceiptInputSchema.parse({
                      statementId: String(form.get('statementId') ?? ''),
                      expenseEntryId: String(form.get('expenseEntryId') ?? ''),
                      amountPaise: Number(form.get('amountPaise') ?? 0),
                      clientRequestId,
                    })
                  }
                >
                  <SelectInput
                    id={`${id}-receipt-statement`}
                    name="statementId"
                    label={t('Statement')}
                    options={workspace.statements
                      .filter(({ status }) => status !== 'superseded')
                      .map((statement) => ({
                        value: statement.id,
                        label: `${statement.period_month} · v${statement.version}`,
                      }))}
                    required
                  />
                  <div className="grid gap-space-3 medium:grid-cols-2">
                    <TextInput
                      id={`${id}-receipt-expense-entry`}
                      name="expenseEntryId"
                      label={t('Expense entry ID')}
                      required
                    />
                    <TextInput
                      id={`${id}-receipt-amount`}
                      name="amountPaise"
                      type="number"
                      min={1}
                      label={t('Receipt amount in paise')}
                      required
                    />
                  </div>
                </ModuleActionForm>
              </details>
            ) : null}
            {workspace.statements.length ? (
              <details>
                <summary className="min-h-12 cursor-pointer content-center text-brand underline">
                  {t('Statement disputes')}
                </summary>
                <div className="grid gap-space-4 pt-space-3">
                  <ModuleActionForm
                    action={actions.openDispute}
                    idempotent
                    submitLabel={t('Open Statement Dispute')}
                    input={(form, clientRequestId) =>
                      statementDisputeInputSchema.parse({
                        statementId: String(form.get('statementId') ?? ''),
                        lineId: null,
                        amountPaise: Number(form.get('amountPaise') ?? 0),
                        reason: String(form.get('reason') ?? ''),
                        clientRequestId,
                      })
                    }
                  >
                    <SelectInput
                      id={`${id}-dispute-statement`}
                      name="statementId"
                      label={t('Statement')}
                      options={workspace.statements
                        .filter(({ status }) => status !== 'superseded')
                        .map((statement) => ({
                          value: statement.id,
                          label: `${statement.period_month} · v${statement.version}`,
                        }))}
                      required
                    />
                    <TextInput
                      id={`${id}-dispute-amount`}
                      name="amountPaise"
                      type="number"
                      min={1}
                      label={t('Disputed amount in paise')}
                      required
                    />
                    <TextAreaInput
                      id={`${id}-dispute-reason`}
                      name="reason"
                      label={t('Reason')}
                      required
                    />
                  </ModuleActionForm>
                  {workspace.disputes
                    .filter(({ status }) => status === 'open')
                    .map((dispute) => (
                      <ModuleActionForm
                        key={dispute.id}
                        action={actions.resolveDispute}
                        submitLabel={t('Resolve This Dispute')}
                        input={(form) =>
                          statementDisputeResolveInputSchema.parse({
                            disputeId: dispute.id,
                            decision: form.get('decision'),
                            resolution: String(form.get('resolution') ?? ''),
                          })
                        }
                      >
                        <p className="text-caption text-ink-muted">
                          {dispute.reason} · {dispute.amount_paise} {t('paise')}
                        </p>
                        <SelectInput
                          id={`${id}-dispute-decision-${dispute.id}`}
                          name="decision"
                          label={t('Decision')}
                          options={[
                            { value: 'resolved', label: t('Resolved') },
                            { value: 'rejected', label: t('Rejected') },
                          ]}
                          required
                        />
                        <TextAreaInput
                          id={`${id}-dispute-resolution-${dispute.id}`}
                          name="resolution"
                          label={t('Resolution')}
                          required
                        />
                      </ModuleActionForm>
                    ))}
                </div>
              </details>
            ) : null}
            <ModuleActionForm
              action={actions.deposit}
              idempotent
              submitLabel={t('Record Organiser Deposit')}
              input={(form, clientRequestId) =>
                hireDepositInputSchema.parse({
                  agreementId: String(form.get('agreementId') ?? ''),
                  eventKind: form.get('eventKind'),
                  amountPaise: Number(form.get('amountPaise') ?? 0),
                  externalReference: String(
                    form.get('externalReference') ?? '',
                  ),
                  evidenceReference: String(
                    form.get('evidenceReference') ?? '',
                  ),
                  occurredOn: String(form.get('occurredOn') ?? ''),
                  reason: String(form.get('reason') ?? ''),
                  clientRequestId,
                })
              }
            >
              <div className="grid gap-space-3 medium:grid-cols-2">
                <SelectInput
                  id={`${id}-deposit-agreement`}
                  name="agreementId"
                  label={t('Agreement')}
                  options={workspace.agreements.map((agreement) => ({
                    value: agreement.id,
                    label: agreement.title,
                  }))}
                  required
                />
                <SelectInput
                  id={`${id}-deposit-kind`}
                  name="eventKind"
                  label={t('Deposit event')}
                  options={[
                    { value: 'receipt', label: t('External receipt') },
                    { value: 'refund', label: t('External refund') },
                    {
                      value: 'retained',
                      label: t('Retained after resolution'),
                    },
                  ]}
                  required
                />
                <TextInput
                  id={`${id}-deposit-amount`}
                  name="amountPaise"
                  type="number"
                  min={1}
                  label={t('Deposit amount in paise')}
                  required
                />
                <TextInput
                  id={`${id}-deposit-reference`}
                  name="externalReference"
                  label={t('External reference')}
                  required
                />
                <TextInput
                  id={`${id}-deposit-proof`}
                  name="evidenceReference"
                  label={t('Proof reference')}
                  required
                />
                <TextInput
                  id={`${id}-deposit-date`}
                  name="occurredOn"
                  type="date"
                  label={t('Occurred on')}
                  required
                />
              </div>
              <TextAreaInput
                id={`${id}-deposit-reason`}
                name="reason"
                label={t('Reason')}
                required
              />
            </ModuleActionForm>
          </Card>
        </>
      ) : null}
    </section>
  );
}
