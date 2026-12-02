// Edit transfer case decisions, handovers, parties and certificate requests.
'use client';

import {
  advanceTransferCaseAction,
  draftClearanceHandoverAction,
  issueTenancyCertificateAction,
  recordTransferDecisionAction,
  saveTransferCaseAction,
  supersedeTenancyCertificateAction,
} from '@/app/(resident)/tenancy/actions';
import { DatePicker } from '@/components/ui/date-time-inputs';
import { Banner } from '@/components/ui/feedback';
import {
  ModuleActionForm,
  type ModuleFormAction,
} from '@/components/ui/module-action-form';
import { Card } from '@/components/ui/record-display';
import { SelectInput } from '@/components/ui/select-input';
import { TextInput } from '@/components/ui/text-input';
import type { TenancyWorkspace } from '@/modules/tenancy/schemas/moves/validation';
import {
  advanceTransferCaseInputSchema,
  certificatePrepareInputSchema,
  certificateSupersedeInputSchema,
  clearanceHandoverDraftInputSchema,
  transferCaseInputSchema,
  transferDecisionInputSchema,
  transferDecisionSchema,
  type TransferCaseDetail,
} from '@/modules/tenancy/schemas/transfers/validation';
import { TRANSFER_DECISION_LABELS } from '@/modules/tenancy/server/transfers/presentation';
import { useId, useState } from 'react';
import { z } from 'zod';
import { useTenancyPresentation } from './presentation';

export function DecisionForm({
  detail,
  action = recordTransferDecisionAction,
}: {
  detail: TransferCaseDetail;
  action?: ModuleFormAction;
}) {
  const { t } = useTenancyPresentation();
  const id = useId();
  const [decision, setDecision] = useState<
    z.infer<typeof transferDecisionSchema>
  >(detail.decision?.decision ?? 'approved');
  const [reference, setReference] = useState(
    detail.decision?.resolution_reference ?? '',
  );
  const [resolutionDate, setResolutionDate] = useState(
    detail.decision?.resolution_date ?? detail.case.received_on,
  );
  const [condition, setCondition] = useState('');
  const [responsible, setResponsible] = useState('');
  const [followUp, setFollowUp] = useState('');
  return (
    <ModuleActionForm
      action={action}
      confirmMessage={t(
        'Issue this numbered certificate after a fresh dues recheck and exact PDF verification?',
      )}
      idempotent
      submitDisabled={!reference || !resolutionDate}
      submitLabel={t(detail.decision ? 'Update Decision' : 'Record Decision')}
      input={(_, clientRequestId) =>
        transferDecisionInputSchema.parse({
          caseId: detail.case.id,
          decision,
          resolutionReference: reference,
          resolutionDate,
          meetingId: null,
          conditions:
            decision === 'approved_with_conditions'
              ? [
                  {
                    text: condition,
                    responsible,
                    follow_up_on: followUp || null,
                    done: false,
                  },
                ]
              : [],
          expectedVersion: detail.decision?.version ?? null,
          clientRequestId,
        })
      }
    >
      <SelectInput
        id={`${id}-decision`}
        label={t('Committee decision')}
        onChange={(event) =>
          setDecision(transferDecisionSchema.parse(event.currentTarget.value))
        }
        options={transferDecisionSchema.options.map((value) => ({
          value,
          label: t(TRANSFER_DECISION_LABELS[value]),
        }))}
        value={decision}
      />
      <TextInput
        id={`${id}-reference`}
        label={t('Resolution reference')}
        onChange={(event) => setReference(event.currentTarget.value)}
        required
        value={reference}
      />
      <DatePicker
        id={`${id}-date`}
        label={t('Resolution date')}
        onChange={setResolutionDate}
        value={resolutionDate}
      />
      {decision === 'approved_with_conditions' ? (
        <>
          <TextInput
            id={`${id}-condition`}
            label={t('Condition')}
            onChange={(event) => setCondition(event.currentTarget.value)}
            required
            value={condition}
          />
          <TextInput
            id={`${id}-responsible`}
            label={t('Responsible party')}
            onChange={(event) => setResponsible(event.currentTarget.value)}
            required
            value={responsible}
          />
          <DatePicker
            id={`${id}-follow`}
            label={t('Follow-up date (optional)')}
            onChange={setFollowUp}
            value={followUp}
          />
        </>
      ) : null}
    </ModuleActionForm>
  );
}

export function HandoverDraftForm({
  detail,
  action = draftClearanceHandoverAction,
}: {
  detail: TransferCaseDetail;
  action?: ModuleFormAction;
}) {
  const { t } = useTenancyPresentation();
  const id = useId();
  const parties = detail.parties.filter((party) => party.active);
  const [partyId, setPartyId] = useState(parties[0]?.id ?? '');
  const [note, setNote] = useState('');
  const party = parties.find((item) => item.id === partyId);
  return (
    <ModuleActionForm
      action={action}
      idempotent
      submitDisabled={!party}
      submitLabel={t('Draft Conditional Handover')}
      input={(_, clientRequestId) =>
        clearanceHandoverDraftInputSchema.parse({
          moveId: null,
          caseId: detail.case.id,
          responsibleTransferPartyId: party?.id ?? null,
          responsibleMembershipId: null,
          responsibleRole: party?.role,
          adminNote: note || null,
          clientRequestId,
        })
      }
    >
      <SelectInput
        id={`${id}-party`}
        label={t('Party responsible for unpaid dues')}
        onChange={(event) => setPartyId(event.currentTarget.value)}
        options={parties.map((item) => ({
          value: item.id,
          label: `${item.name} (${item.role})`,
        }))}
        value={partyId}
      />
      <TextInput
        id={`${id}-note`}
        helpText={t(
          'Required only when the society uses administrator-note evidence.',
        )}
        label={t('Agreement evidence note')}
        onChange={(event) => setNote(event.currentTarget.value)}
        value={note}
      />
    </ModuleActionForm>
  );
}

export function CertificateForm({
  detail,
  action = issueTenancyCertificateAction,
}: {
  detail: TransferCaseDetail;
  action?: ModuleFormAction;
}) {
  const { t } = useTenancyPresentation();
  const id = useId();
  const [purpose, setPurpose] = useState(
    'Owner transfer clearance application',
  );
  const [designation, setDesignation] = useState('');
  return (
    <ModuleActionForm
      action={action}
      idempotent
      submitDisabled={!purpose || !designation}
      submitLabel={t('Issue Numbered Certificate')}
      input={(_, clientRequestId) =>
        certificatePrepareInputSchema.parse({
          moveId: null,
          caseId: detail.case.id,
          purpose,
          signatoryDesignation: designation,
          clientRequestId,
        })
      }
    >
      <TextInput
        id={`${id}-purpose`}
        label={t('Certificate purpose')}
        onChange={(event) => setPurpose(event.currentTarget.value)}
        required
        value={purpose}
      />
      <TextInput
        id={`${id}-designation`}
        label={t('Signatory designation')}
        onChange={(event) => setDesignation(event.currentTarget.value)}
        required
        value={designation}
      />
      <p className="text-caption text-ink-muted">
        {t(
          'The kind is derived from a new dues check. The next number is allocated only after the exact PDF is attested and issued.',
        )}
      </p>
      <Banner title={t('Certificate preview')} tone="neutral">
        <p>
          {t(
            'Number: NOC/{financial year}/next sequence (allocated only on final issue).',
          )}
        </p>
        <p>
          {t(
            'This certificate records the purpose, active case parties, unit and authoritative dues result as of issue. It is not legal advice or proof of transfer of legal title.',
          )}
        </p>
      </Banner>
    </ModuleActionForm>
  );
}

export function CaseEditForm({
  detail,
  workspace,
}: {
  detail: TransferCaseDetail;
  workspace: TenancyWorkspace;
}) {
  const { t } = useTenancyPresentation();
  const id = useId();
  const active = detail.parties.filter((party) => party.active);
  const buyer = active.find((party) => party.role === 'buyer');
  const availableOwners = workspace.occupancies.filter(
    (occupancy) =>
      occupancy.unit_id === detail.case.unit_id &&
      !occupancy.is_tenant &&
      occupancy.status === 'active',
  );
  const [sellers, setSellers] = useState(
    active
      .filter((party) => party.role === 'seller' && party.membership_id)
      .map((party) => party.membership_id!),
  );
  const [buyerName, setBuyerName] = useState(buyer?.name ?? '');
  const [phone, setPhone] = useState(buyer?.phone ?? '');
  const [email, setEmail] = useState(buyer?.email ?? '');
  const [receivedOn, setReceivedOn] = useState(detail.case.received_on);
  return (
    <Card title={t('Edit transfer case')}>
      <ModuleActionForm
        action={saveTransferCaseAction}
        idempotent
        submitDisabled={!buyerName.trim() || sellers.length === 0}
        submitLabel={t('Save Case Changes')}
        input={(_, clientRequestId) =>
          transferCaseInputSchema.parse({
            caseId: detail.case.id,
            unitId: detail.case.unit_id,
            receivedOn,
            sellers: sellers.map((membershipId) => ({ membershipId })),
            buyer: {
              name: buyerName,
              membershipId: buyer?.membership_id ?? null,
              phone: phone || null,
              email: email || null,
            },
            expectedVersion: detail.case.version,
            clientRequestId,
          })
        }
      >
        <DatePicker
          id={`${id}-received`}
          label={t('Received date')}
          max={workspace.today}
          onChange={setReceivedOn}
          value={receivedOn}
        />
        <p className="text-body-strong">
          {t('Current active owners (sellers)')}
        </p>
        {availableOwners.map((owner) => (
          <label
            className="flex min-h-12 items-center gap-space-2"
            key={owner.membership_id}
          >
            <input
              checked={sellers.includes(owner.membership_id)}
              onChange={(event) =>
                setSellers((current) =>
                  event.currentTarget.checked
                    ? [...current, owner.membership_id]
                    : current.filter((id) => id !== owner.membership_id),
                )
              }
              type="checkbox"
            />
            {workspace.tenants.find(
              (tenant) => tenant.id === owner.membership_id,
            )?.name ?? owner.membership_id}
          </label>
        ))}
        <TextInput
          id={`${id}-buyer`}
          label={t('Buyer name')}
          onChange={(event) => setBuyerName(event.currentTarget.value)}
          required
          value={buyerName}
        />
        <TextInput
          id={`${id}-phone`}
          label={t('Buyer phone (optional)')}
          onChange={(event) => setPhone(event.currentTarget.value)}
          type="tel"
          value={phone}
        />
        <TextInput
          id={`${id}-email`}
          label={t('Buyer email (optional)')}
          onChange={(event) => setEmail(event.currentTarget.value)}
          type="email"
          value={email}
        />
      </ModuleActionForm>
    </Card>
  );
}

export function SupersedeForm({ detail }: { detail: TransferCaseDetail }) {
  const { t } = useTenancyPresentation();
  const id = useId();
  const [reason, setReason] = useState('');
  const current = detail.certificates.at(-1);
  const previous = detail.certificates.at(-2);
  if (!current || !previous) return null;
  return (
    <ModuleActionForm
      action={supersedeTenancyCertificateAction}
      confirmMessage={t(
        'Mark this earlier certificate superseded? The original PDF will remain unchanged.',
      )}
      submitDisabled={!reason.trim()}
      submitLabel={t('Mark Earlier Certificate Superseded')}
      input={() =>
        certificateSupersedeInputSchema.parse({
          certificateId: previous.id,
          replacementCertificateId: current.id,
          reason,
        })
      }
    >
      <TextInput
        id={`${id}-reason`}
        label={t('Correction reason')}
        onChange={(event) => setReason(event.currentTarget.value)}
        required
        value={reason}
      />
    </ModuleActionForm>
  );
}

export function CloseCaseForm({ detail }: { detail: TransferCaseDetail }) {
  const { t } = useTenancyPresentation();
  const id = useId();
  const [stage, setStage] = useState<'rejected' | 'withdrawn'>('withdrawn');
  const [reason, setReason] = useState('');
  return (
    <ModuleActionForm
      action={advanceTransferCaseAction}
      confirmMessage={t(
        'Close this transfer case with the entered status and reason? History will be preserved.',
      )}
      submitDisabled={!reason.trim()}
      submitLabel={t(stage === 'withdrawn' ? 'Withdraw Case' : 'Reject Case')}
      input={() =>
        advanceTransferCaseInputSchema.parse({
          caseId: detail.case.id,
          expectedVersion: detail.case.version,
          nextStage: stage,
          reason,
          overrideOpenHandover: false,
        })
      }
    >
      <SelectInput
        id={`${id}-close`}
        label={t('Close case as')}
        onChange={(event) =>
          setStage(
            z.enum(['rejected', 'withdrawn']).parse(event.currentTarget.value),
          )
        }
        options={[
          { value: 'withdrawn', label: t('Withdrawn') },
          { value: 'rejected', label: t('Rejected') },
        ]}
        value={stage}
      />
      <TextInput
        id={`${id}-reason`}
        label={t('Closing reason')}
        onChange={(event) => setReason(event.currentTarget.value)}
        required
        value={reason}
      />
    </ModuleActionForm>
  );
}
