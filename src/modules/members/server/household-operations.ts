// Enforce tenant-scoped household occupancy and approver operations.
import 'server-only';
import { z } from 'zod';
import { AppError, ValidationError } from '../../../core/errors';
import { getResidentFlatOptions } from '../../../core/home/workspace-operations';
import { todayInIndia } from '../../../lib/india-time';
import {
  getHouseholdContext,
  getMembershipContext,
  parseMemberForm,
  raiseMemberRpcError,
} from './operation-context';

const formCheckboxSchema = z.preprocess((value) => value === 'on', z.boolean());
const occupancySchema = z
  .object({
    unitId: z.uuid(),
    membershipId: z.uuid(),
    relationship: z.enum(['owner', 'tenant', 'family']),
    isPrimary: formCheckboxSchema,
    isApprover: formCheckboxSchema,
    startedAt: z.preprocess(
      (value) => (value === '' || value === null ? undefined : value),
      z.iso.date().optional(),
    ),
  })
  .strict()
  .refine((value) => !value.isPrimary || value.relationship !== 'family', {
    message: 'A family occupant cannot be the primary resident.',
    path: ['isPrimary'],
  });
const moveOccupancySchema = z
  .object({ occupantId: z.uuid(), unitId: z.uuid() })
  .strict();
const endOccupancySchema = z
  .object({
    occupantId: z.uuid(),
    endedAt: z.preprocess(
      (value) => (value === '' || value === null ? undefined : value),
      z.iso.date().optional(),
    ),
  })
  .strict();
const approverSchema = z
  .object({ occupantId: z.uuid(), isApprover: z.boolean() })
  .strict();

export async function assignOccupant(formData: FormData, requestId: string) {
  const { context, societyId } = await getMembershipContext(
    'membership:manage',
    true,
  );
  const parsed = parseMemberForm(occupancySchema, formData);
  const { error } = await context.db.rpc('assign_unit_occupant', {
    p_society_id: societyId,
    p_unit_id: parsed.unitId,
    p_membership_id: parsed.membershipId,
    p_relationship: parsed.relationship,
    p_is_primary: parsed.isPrimary,
    p_is_approver: parsed.isApprover,
    p_started_at: parsed.startedAt ?? todayInIndia(),
    p_request_id: requestId,
  });
  raiseMemberRpcError('Could not assign this resident to the unit.', error);
}

export async function moveOccupant(formData: FormData, requestId: string) {
  const { context, societyId } = await getMembershipContext(
    'membership:manage',
    true,
  );
  const parsed = parseMemberForm(moveOccupancySchema, formData);
  const { error } = await context.db.rpc('move_unit_occupant', {
    p_society_id: societyId,
    p_occupant_id: parsed.occupantId,
    p_target_unit_id: parsed.unitId,
    p_request_id: requestId,
  });
  raiseMemberRpcError('Could not move this resident.', error);
}

export async function endOccupancy(formData: FormData, requestId: string) {
  const { context, societyId } = await getMembershipContext(
    'membership:manage',
    true,
  );
  const parsed = parseMemberForm(endOccupancySchema, formData);
  const { error } = await context.db.rpc('end_unit_occupancy', {
    p_society_id: societyId,
    p_occupant_id: parsed.occupantId,
    p_ended_at: parsed.endedAt ?? todayInIndia(),
    p_request_id: requestId,
  });
  raiseMemberRpcError('Could not end this occupancy.', error);
}

export async function getHouseholdMembers() {
  const context = await getHouseholdContext('household:read');
  if (!context.societyId) throw new AppError('FORBIDDEN');
  const { data: occupancy, error: occupancyError } = await context.db
    .from('unit_occupants')
    .select('unit_id')
    .eq('society_id', context.societyId)
    .eq('status', 'active');
  if (occupancyError) {
    throw new Error('Could not load the current household.', {
      cause: occupancyError,
    });
  }
  const flatOptions =
    context.roles.includes('resident') && context.societyId
      ? await getResidentFlatOptions(context, context.societyId)
      : [];
  const showAllFlats = flatOptions.some((option) => option.all_flats);
  const selectedUnitIds = new Set(
    flatOptions
      .filter((option) => showAllFlats || option.selected)
      .map((option) => option.unit_id)
      .filter((unitId): unitId is string => unitId !== null),
  );
  const unitIds = [
    ...new Set(
      occupancy
        .map(({ unit_id }) => unit_id)
        .filter(
          (unitId) => !selectedUnitIds.size || selectedUnitIds.has(unitId),
        ),
    ),
  ];
  if (!unitIds.length) return { households: [] };
  const { data: units, error: unitsError } = await context.db
    .from('units')
    .select('id, number, block_id')
    .in('id', unitIds);
  if (unitsError) {
    throw new Error('Could not load household unit details.', {
      cause: unitsError,
    });
  }
  const blockIds = [
    ...new Set(
      units
        .map(({ block_id }) => block_id)
        .filter((blockId): blockId is string => blockId !== null),
    ),
  ];
  const { data: blocks, error: blocksError } = blockIds.length
    ? await context.db.from('blocks').select('id, name').in('id', blockIds)
    : { data: [], error: null };
  if (blocksError) {
    throw new Error('Could not load household block details.', {
      cause: blocksError,
    });
  }
  const blockNames = new Map(blocks.map(({ id, name }) => [id, name]));
  const unitLabels = new Map(
    units.map((unit) => [
      unit.id,
      `${unit.block_id ? `${blockNames.get(unit.block_id)} · ` : ''}${unit.number}`,
    ]),
  );
  const households = await Promise.all(
    unitIds.map(async (unitId) => {
      const { data, error } = await context.db.rpc('list_household_members', {
        p_unit_id: unitId,
      });
      if (error)
        raiseMemberRpcError('Could not load household members.', error);
      if (!data) {
        throw new Error('Household member query returned no result.');
      }
      return {
        unitId,
        label: unitLabels.get(unitId) ?? 'Household',
        members: data,
      };
    }),
  );
  return { households };
}

export async function setHouseholdApprover(
  formData: FormData,
  requestId: string,
) {
  const context = await getHouseholdContext('household:manage', true);
  const parsed = approverSchema.safeParse({
    occupantId: formData.get('occupantId'),
    isApprover: formData.get('isApprover') === 'true',
  });
  if (!parsed.success) {
    throw new ValidationError({ form: 'Choose a valid household member.' });
  }
  const { error } = await context.db.rpc('set_household_approver', {
    p_occupant_id: parsed.data.occupantId,
    p_is_approver: parsed.data.isApprover,
    p_request_id: requestId,
  });
  raiseMemberRpcError('Could not update household approver access.', error);
}
