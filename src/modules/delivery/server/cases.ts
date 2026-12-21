// Run household resolution and administrator investigation operations.
import 'server-only';
import { z } from 'zod';
import { packageReasonSchema } from '../schemas/custody';
import { uuid } from '../schemas/delivery';
import { getContext, parseInput, rpc } from './service-helpers';
import { runDeliveryCustodyPrivileged } from '../../../core/privileged';
import { requireCustodyGuard } from './custody-access';
import { privilegedRpc } from './service-helpers';

const caseVersionSchema = z
  .object({ caseId: uuid, expectedVersion: z.number().int().positive() })
  .strict();

const adminCasesSchema = z.array(
  z
    .object({
      id: uuid,
      entryId: uuid.nullable(),
      kind: z.string(),
      state: z.string(),
      summary: z.string().nullable(),
      findings: z.string().nullable(),
      assignedAdminId: uuid.nullable(),
      version: z.number().int().positive(),
      openedAt: z.string(),
    })
    .strict(),
);

export async function getDeliveryAdminCases() {
  const { context, societyId } = await getContext('delivery:cases');
  return adminCasesSchema.parse(
    await rpc(
      context,
      'delivery_admin_cases',
      { p_society_id: societyId },
      'Could not load delivery cases.',
    ),
  );
}

export async function requestDeliveryReturn(input: unknown, requestId: string) {
  const parsed = parseInput(packageReasonSchema, input);
  const { context } = await getContext('delivery:household', true);
  return rpc(
    context,
    'delivery_request_return',
    {
      p_entry_id: parsed.entryId,
      p_reason: parsed.reason,
      p_request_id: requestId,
    },
    'Could not request the parcel return.',
  );
}

export async function cancelDeliveryReturn(
  caseId: string,
  keepConfirmed: boolean,
  requestId: string,
) {
  const { context } = await getContext('delivery:household', true);
  return rpc(
    context,
    'delivery_cancel_return',
    {
      p_case_id: uuid.parse(caseId),
      p_keep_confirmed: z.boolean().parse(keepConfirmed),
      p_request_id: requestId,
    },
    'Could not cancel the parcel return.',
  );
}

export async function requestDeliveryDisposal(
  input: unknown,
  requestId: string,
) {
  const parsed = parseInput(packageReasonSchema, input);
  const { context } = await getContext('delivery:household', true);
  return rpc(
    context,
    'delivery_request_disposal',
    {
      p_entry_id: parsed.entryId,
      p_reason: parsed.reason,
      p_request_id: requestId,
    },
    'Could not request food or grocery disposal.',
  );
}

export async function cancelDeliveryDisposal(
  caseId: string,
  requestId: string,
) {
  const { context } = await getContext('delivery:household', true);
  return rpc(
    context,
    'delivery_cancel_disposal',
    { p_case_id: uuid.parse(caseId), p_request_id: requestId },
    'Could not cancel the disposal request.',
  );
}

export async function reportDeliveryIssue(
  entryId: string,
  kind: 'issue' | 'loss',
  reason: string,
  requestId: string,
) {
  const { context } = await getContext('delivery:household', true);
  return rpc(
    context,
    'delivery_report_issue',
    {
      p_entry_id: uuid.parse(entryId),
      p_kind: z.enum(['issue', 'loss']).parse(kind),
      p_reason: z.string().trim().min(1).max(500).parse(reason),
      p_request_id: requestId,
    },
    'Could not report the parcel issue.',
  );
}

export async function assignDeliveryCase(input: unknown, requestId: string) {
  const parsed = parseInput(caseVersionSchema.extend({ adminId: uuid }), input);
  const { context } = await getContext('delivery:cases', true);
  return rpc(
    context,
    'delivery_assign_case',
    {
      p_case_id: parsed.caseId,
      p_assigned_admin_id: parsed.adminId,
      p_expected_version: parsed.expectedVersion,
      p_request_id: requestId,
    },
    'Could not assign the delivery case.',
  );
}

export async function recordDeliveryFollowUp(
  input: unknown,
  requestId: string,
) {
  const parsed = parseInput(
    caseVersionSchema.extend({
      text: z.string().trim().min(1).max(500),
    }),
    input,
  );
  const { context } = await getContext('delivery:cases', true);
  return rpc(
    context,
    'delivery_record_follow_up',
    {
      p_case_id: parsed.caseId,
      p_text: parsed.text,
      p_expected_version: parsed.expectedVersion,
      p_request_id: requestId,
    },
    'Could not record the follow-up.',
  );
}

export async function resolveDeliveryCase(input: unknown, requestId: string) {
  const parsed = parseInput(
    caseVersionSchema.extend({
      findings: z.string().trim().min(1).max(500),
      outcome: z.enum(['closed', 'confirmed_loss', 'found', 'keep']),
    }),
    input,
  );
  const { context } = await getContext('delivery:cases', true);
  return rpc(
    context,
    'delivery_resolve_case',
    {
      p_case_id: parsed.caseId,
      p_findings: parsed.findings,
      p_outcome: parsed.outcome,
      p_expected_version: parsed.expectedVersion,
      p_request_id: requestId,
    },
    'Could not resolve the delivery case.',
  );
}

export async function handBackDelivery(input: unknown, requestId: string) {
  const parsed = parseInput(
    z
      .object({
        caseId: uuid,
        company: z.string().trim().min(1).max(60),
        courierReference: z.string().trim().max(120).nullable(),
        absenceReason: z.string().trim().max(500).nullable(),
        expectedVersion: z.number().int().nonnegative(),
      })
      .strict(),
    input,
  );
  const { context, guard } = await requireCustodyGuard();
  return privilegedRpc(
    runDeliveryCustodyPrivileged('delivery_hand_back', {
      p_actor_id: context.userId,
      p_guard_id: guard.id,
      p_case_id: parsed.caseId,
      p_company: parsed.company,
      p_courier_reference: parsed.courierReference,
      p_absence_reason: parsed.absenceReason,
      p_expected_version: parsed.expectedVersion,
      p_request_id: requestId,
    }),
    'Could not record the parcel handback.',
  );
}

export async function confirmDeliveryDisposal(
  caseId: string,
  expectedVersion: number,
  requestId: string,
) {
  const { context, guard } = await requireCustodyGuard();
  return privilegedRpc(
    runDeliveryCustodyPrivileged('delivery_confirm_disposal', {
      p_actor_id: context.userId,
      p_guard_id: guard.id,
      p_case_id: uuid.parse(caseId),
      p_expected_version: z.number().int().nonnegative().parse(expectedVersion),
      p_request_id: requestId,
    }),
    'Could not confirm the parcel disposal.',
  );
}
