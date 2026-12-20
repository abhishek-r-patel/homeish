// Manage one P81 handover's inventory, replies, gaps and lifecycle.
'use client';
import Link from 'next/link';
import {
  ModuleActionForm,
  type ModuleFormAction,
} from '@/components/ui/module-action-form';
import { useUiTranslator } from '@/components/ui/language';
import { Card } from '@/components/ui/record-display';
import { SelectInput } from '@/components/ui/select-input';
import { TextInput } from '@/components/ui/text-input';
import type { ToolkitMemberOption } from '@/core/toolkit/action-plan-validation';
import type { CommitteeDocumentOption } from '@/core/toolkit/committee-inventory';
import {
  CommitteeInventoryEditor,
  CommitteeSectionEditor,
} from './committee-handover-forms';
import {
  committeeAccessConfirmInputSchema,
  committeeCirculateInputSchema,
  committeeCompleteInputSchema,
  committeeGapOpenInputSchema,
  committeeGapReassignInputSchema,
  committeeGapResolveInputSchema,
  committeePrepareInputSchema,
  committeeReceiptIssueInputSchema,
  committeeReplyInputSchema,
  type CommitteeTransferView,
} from '@/core/toolkit/committee-schemas';

export interface CommitteeHandoverActions {
  saveSection: ModuleFormAction;
  saveItem: ModuleFormAction;
  prepare: ModuleFormAction;
  circulate: ModuleFormAction;
  reply: ModuleFormAction;
  openGap: ModuleFormAction;
  reassignGap: ModuleFormAction;
  resolveGap: ModuleFormAction;
  confirmAccess: ModuleFormAction;
  complete: ModuleFormAction;
  issueReceipt: ModuleFormAction;
}

function uuid() {
  return crypto.randomUUID();
}

function SimpleAction({
  action,
  label,
  input,
}: {
  action: ModuleFormAction;
  label: string;
  input: (form: FormData) => unknown;
}) {
  return (
    <ModuleActionForm action={action} input={input} submitLabel={label}>
      <span className="sr-only">{label}</span>
    </ModuleActionForm>
  );
}

export function CommitteeHandover({
  transfer,
  members,
  documents,
  meetingActions,
  actions,
}: {
  transfer: CommitteeTransferView;
  members: ToolkitMemberOption[];
  documents: CommitteeDocumentOption[];
  meetingActions: { id: string; label: string }[];
  actions: CommitteeHandoverActions;
}) {
  const { translate: t } = useUiTranslator();
  const currentParty = transfer.parties.find((party) => party.is_current_user);
  const partyIds = new Set(
    transfer.parties.map((party) => party.membership_id),
  );
  const responsibleMembers = members.filter((member) =>
    partyIds.has(member.membershipId),
  );
  return (
    <section className="grid min-w-0 gap-space-5 [overflow-wrap:anywhere]">
      <header className="grid gap-space-2">
        <Link className="text-link underline" href="/admin/society-profile">
          {t('Back to committee continuity')}
        </Link>
        <h2 className="text-heading font-semibold">{transfer.title}</h2>
        <p className="text-caption text-ink-muted">
          {t('Last covered date')}: {transfer.cutoff_on}
        </p>
        <p className="text-caption font-semibold">{t(transfer.status)}</p>
      </header>

      <div className="grid gap-space-3">
        <h3 className="text-body-strong">{t('Named parties')}</h3>
        {transfer.parties.map((party) => (
          <Card
            key={party.id}
            title={`${party.post_name} · ${party.member_name}`}
          >
            <p className="text-caption text-ink-muted">
              {t(party.party_role)} · {t(party.management_role)}
            </p>
            {party.access_confirmed_at ? (
              <p className="text-caption text-success">
                {t('Admin access confirmed')}
              </p>
            ) : party.is_current_user && party.party_role !== 'outgoing' ? (
              <SimpleAction
                action={actions.confirmAccess}
                input={() =>
                  committeeAccessConfirmInputSchema.parse({
                    transferId: transfer.id,
                    partyId: party.id,
                  })
                }
                label={t('Confirm Working Admin Access')}
              />
            ) : null}
          </Card>
        ))}
      </div>

      <div className="grid gap-space-3">
        {transfer.sections.map((section) => {
          const sectionReplies = transfer.replies.filter(
            (reply) =>
              reply.section_id === section.id &&
              reply.section_version === section.version,
          );
          const currentReply = sectionReplies.find(
            (reply) => reply.party_id === currentParty?.id,
          );
          return (
            <Card
              description={`${section.items.length} indexed items`}
              key={section.id}
              title={section.title}
            >
              <div className="grid gap-space-3">
                <p className="text-caption font-semibold">{t(section.state)}</p>
                <p className="text-caption text-ink-muted">
                  {t('Responsible')}:{' '}
                  {section.responsible_name ?? t('Unassigned')}
                </p>
                <pre className="overflow-auto rounded-md bg-surface-muted p-space-2 text-caption">
                  {JSON.stringify(section.safe_summary, null, 2)}
                </pre>
                {section.items.map((item) => (
                  <div
                    className="grid gap-space-1 border-l-2 border-rule pl-space-3"
                    key={item.id}
                  >
                    <p className="text-body-strong">{item.safe_title}</p>
                    <p className="text-caption text-ink-muted">
                      {item.source_kind} · {item.availability}
                      {item.source_version ? ` · ${item.source_version}` : ''}
                    </p>
                    {item.omission_reason ? (
                      <p className="text-caption">{item.omission_reason}</p>
                    ) : null}
                  </div>
                ))}
                {transfer.can_manage && transfer.status === 'draft' ? (
                  <>
                    <CommitteeSectionEditor
                      action={actions.saveSection}
                      members={responsibleMembers}
                      section={section}
                    />
                    <CommitteeInventoryEditor
                      action={actions.saveItem}
                      documents={documents}
                      meetingActions={meetingActions}
                      section={section}
                    />
                  </>
                ) : null}
                {transfer.status === 'circulated' &&
                currentParty &&
                !currentReply ? (
                  <div className="grid gap-space-2 expanded:grid-cols-2">
                    <SimpleAction
                      action={actions.reply}
                      input={() =>
                        committeeReplyInputSchema.parse({
                          transferId: transfer.id,
                          sectionId: section.id,
                          partyId: currentParty.id,
                          decision: 'received',
                          note: null,
                          expectedSectionVersion: section.version,
                          clientRequestId: uuid(),
                        })
                      }
                      label={t('Received')}
                    />
                    <ModuleActionForm
                      action={actions.reply}
                      submitLabel={t('Dispute Section')}
                      input={(form) =>
                        committeeReplyInputSchema.parse({
                          transferId: transfer.id,
                          sectionId: section.id,
                          partyId: currentParty.id,
                          decision: 'disputed',
                          note: String(form.get('note') ?? ''),
                          expectedSectionVersion: section.version,
                          clientRequestId: uuid(),
                        })
                      }
                    >
                      <TextInput
                        id={`${section.id}-dispute-reason`}
                        label={t('Dispute reason')}
                        maxLength={1000}
                        name="note"
                        required
                      />
                    </ModuleActionForm>
                  </div>
                ) : currentReply ? (
                  <p className="text-caption text-success">
                    {t('Your reply')}: {currentReply.decision}
                  </p>
                ) : null}
                {transfer.can_manage && transfer.status === 'circulated' ? (
                  <details className="rounded-md border border-rule p-space-3">
                    <summary className="cursor-pointer text-body-strong">
                      {t('Open gap from this section')}
                    </summary>
                    <ModuleActionForm
                      action={actions.openGap}
                      submitLabel={t('Open Gap')}
                      input={(form) =>
                        committeeGapOpenInputSchema.parse({
                          transferId: transfer.id,
                          sectionId: section.id,
                          replyId:
                            String(form.get('replyId') || '').trim() || null,
                          ownerMembershipId: String(
                            form.get('ownerMembershipId') ?? '',
                          ),
                          reason: String(form.get('reason') ?? ''),
                          dueOn: String(form.get('dueOn') ?? ''),
                          clientRequestId: uuid(),
                        })
                      }
                    >
                      <SelectInput
                        id={`${section.id}-reply`}
                        label={t('Reply')}
                        name="replyId"
                        options={[
                          { value: '', label: t('No linked reply') },
                          ...sectionReplies.map((reply) => ({
                            value: reply.id,
                            label: `${reply.decision} · ${reply.replied_at}`,
                          })),
                        ]}
                      />
                      <SelectInput
                        id={`${section.id}-gap-owner`}
                        label={t('Gap owner')}
                        name="ownerMembershipId"
                        options={members
                          .filter((member) => member.manager)
                          .map((member) => ({
                            value: member.membershipId,
                            label: member.label,
                          }))}
                        required
                      />
                      <TextInput
                        id={`${section.id}-gap-reason`}
                        label={t('Reason')}
                        maxLength={500}
                        name="reason"
                        required
                      />
                      <TextInput
                        id={`${section.id}-gap-due`}
                        label={t('Due on')}
                        name="dueOn"
                        required
                        type="date"
                      />
                    </ModuleActionForm>
                  </details>
                ) : null}
              </div>
            </Card>
          );
        })}
      </div>

      <div className="grid gap-space-3">
        <h3 className="text-body-strong">{t('Open and resolved gaps')}</h3>
        {transfer.gaps.length ? (
          transfer.gaps.map((gap) => (
            <Card key={gap.id} title={gap.reason}>
              <p className="text-caption text-ink-muted">
                {gap.status} · {gap.due_on}
              </p>
              {gap.status === 'open' && transfer.can_manage ? (
                <div className="grid gap-space-3">
                  <details className="rounded-md border border-rule p-space-3">
                    <summary className="cursor-pointer text-body-strong">
                      {t('Reassign gap')}
                    </summary>
                    <ModuleActionForm
                      idempotent
                      action={actions.reassignGap}
                      submitLabel={t('Reassign Gap')}
                      input={(form, clientRequestId) =>
                        committeeGapReassignInputSchema.parse({
                          gapId: gap.id,
                          ownerMembershipId: String(
                            form.get('ownerMembershipId') ?? '',
                          ),
                          reason: String(form.get('reason') ?? ''),
                          expectedVersion: gap.version,
                          clientRequestId,
                        })
                      }
                    >
                      <SelectInput
                        id={`${gap.id}-reassign-owner`}
                        label={t('New gap owner')}
                        name="ownerMembershipId"
                        options={members
                          .filter(
                            (member) =>
                              member.manager &&
                              member.membershipId !== gap.owner_membership_id,
                          )
                          .map((member) => ({
                            value: member.membershipId,
                            label: member.label,
                          }))}
                        required
                      />
                      <TextInput
                        id={`${gap.id}-reassign-reason`}
                        label={t('Reason and evidence reference')}
                        maxLength={500}
                        name="reason"
                        required
                      />
                    </ModuleActionForm>
                  </details>
                  <ModuleActionForm
                    action={actions.resolveGap}
                    submitLabel={t('Resolve Gap')}
                    input={(form) =>
                      committeeGapResolveInputSchema.parse({
                        gapId: gap.id,
                        resolutionKind: String(
                          form.get('resolutionKind') ?? '',
                        ),
                        resolutionNote: String(
                          form.get('resolutionNote') ?? '',
                        ),
                        expectedVersion: gap.version,
                        clientRequestId: uuid(),
                      })
                    }
                  >
                    <SelectInput
                      id={`${gap.id}-resolution`}
                      label={t('Resolution')}
                      name="resolutionKind"
                      options={[
                        { value: 'recovered', label: t('Recovered') },
                        { value: 'replaced', label: t('Replaced') },
                        { value: 'lost', label: t('Lost') },
                      ]}
                    />
                    <TextInput
                      id={`${gap.id}-resolution-note`}
                      label={t('Dated resolution note')}
                      maxLength={1000}
                      name="resolutionNote"
                      required
                    />
                  </ModuleActionForm>
                </div>
              ) : null}
            </Card>
          ))
        ) : (
          <p className="text-caption text-ink-muted">{t('No gaps.')}</p>
        )}
      </div>

      {transfer.can_manage ? (
        <div className="flex flex-wrap gap-space-2">
          {transfer.status === 'draft' ? (
            <>
              <SimpleAction
                action={actions.prepare}
                input={() =>
                  committeePrepareInputSchema.parse({
                    transferId: transfer.id,
                    expectedVersion: transfer.version,
                  })
                }
                label={t('Prepare Inventory')}
              />
              <SimpleAction
                action={actions.circulate}
                input={() =>
                  committeeCirculateInputSchema.parse({
                    transferId: transfer.id,
                    expectedVersion: transfer.version,
                  })
                }
                label={t('Circulate Handover')}
              />
            </>
          ) : transfer.status === 'circulated' ? (
            <SimpleAction
              action={actions.complete}
              input={() =>
                committeeCompleteInputSchema.parse({
                  transferId: transfer.id,
                  expectedVersion: transfer.version,
                })
              }
              label={t('Complete Handover')}
            />
          ) : (
            <SimpleAction
              action={actions.issueReceipt}
              input={() =>
                committeeReceiptIssueInputSchema.parse({
                  transferId: transfer.id,
                  expectedVersion: transfer.version,
                  clientRequestId: uuid(),
                })
              }
              label={t('Issue Dated Receipt')}
            />
          )}
        </div>
      ) : null}
    </section>
  );
}
