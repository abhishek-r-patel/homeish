// Read Visitor access, settings, entries and selectable units.
import 'server-only';
import { AppError } from '../../../core/errors';
import { canAdminEditAllModuleSettings } from '../../../core/modules/setting-access';
import type { VisitorEntry, VisitorUnitOption } from '../schemas/visitor';
import { getContext, readVisitorSettings, rpc } from './service-helpers';

export async function getVisitorSettings() {
  const { context, societyId } = await getContext('visitor:list');
  return readVisitorSettings(context, societyId);
}

export async function getVisitorRealtimeSocietyId() {
  const { societyId } = await getContext('visitor:list');
  return societyId;
}

export async function getVisitorAdminAccess() {
  const { context } = await getContext('visitor:list');
  if (!context.roles.some((role) => ['admin', 'committee'].includes(role))) {
    throw new AppError('FORBIDDEN');
  }
  return {
    canManage: await canAdminEditAllModuleSettings('visitor', context),
  };
}

export async function requireVisitorResident() {
  const { context } = await getContext('visitor:list');
  if (!context.roles.includes('resident')) throw new AppError('FORBIDDEN');
}

export async function getVisitorSocietyTimezone() {
  const details = await getVisitorSocietyDetails();
  return details.timezone;
}

export async function getVisitorSocietyDetails() {
  const { context, societyId } = await getContext('visitor:list');
  const { data, error } = await context.db
    .from('societies')
    .select('name,timezone')
    .eq('id', societyId)
    .single();
  if (error) {
    throw new Error('Could not load the society details.', { cause: error });
  }
  return { name: data.name, timezone: data.timezone };
}

export async function listVisitorEntries(
  scope: 'all' | 'waiting' | 'inside' | 'today',
): Promise<VisitorEntry[]> {
  const { context, societyId } = await getContext('visitor:list');
  let unitIds: (string | null)[] = [null];
  if (
    context.roles.includes('resident') &&
    !context.roles.some((role) =>
      ['admin', 'committee', 'guard'].includes(role),
    )
  ) {
    const { data, error } = await context.db
      .from('unit_occupants')
      .select('unit_id')
      .eq('society_id', societyId)
      .eq('status', 'active');
    if (error) {
      throw new Error('Could not load occupied units.', { cause: error });
    }
    unitIds = [...new Set(data.map(({ unit_id }) => unit_id))];
  }
  const result = await Promise.all(
    unitIds.map((unitId) =>
      rpc<VisitorEntry[]>(
        context,
        'visitor_list_entries',
        { p_society_id: societyId, p_unit_id: unitId, p_scope: scope },
        'Could not load visitor entries.',
      ),
    ),
  );
  return result
    .flat()
    .sort((left, right) => right.created_at.localeCompare(left.created_at));
}

export async function listVisitorUnits(
  scope: 'available' | 'own' = 'available',
): Promise<VisitorUnitOption[]> {
  const { context, societyId } = await getContext('visitor:list');
  let unitIds: string[] | null = null;
  if (scope === 'own' && !context.roles.includes('resident')) {
    throw new AppError('FORBIDDEN');
  }
  if (
    scope === 'own' ||
    (context.roles.includes('resident') &&
      !context.roles.some((role) =>
        ['admin', 'committee', 'guard'].includes(role),
      ))
  ) {
    const { data: occupants, error: occupantError } = await context.db
      .from('unit_occupants')
      .select('unit_id')
      .eq('society_id', societyId)
      .eq('status', 'active');
    if (occupantError) {
      throw new Error('Could not load occupied units.', {
        cause: occupantError,
      });
    }
    unitIds = [...new Set(occupants.map(({ unit_id }) => unit_id))];
    if (unitIds.length === 0) return [];
  }
  let unitsQuery = context.db
    .from('units')
    .select('id, number, block_id')
    .eq('society_id', societyId)
    .eq('active', true)
    .order('number');
  if (unitIds) unitsQuery = unitsQuery.in('id', unitIds);
  const { data: units, error: unitError } = await unitsQuery;
  if (unitError) {
    throw new Error('Could not load society units.', { cause: unitError });
  }
  const blockIds = [
    ...new Set(
      units
        .map(({ block_id }) => block_id)
        .filter((blockId): blockId is string => blockId !== null),
    ),
  ];
  if (blockIds.length === 0) {
    return units.map(({ id, number }) => ({ id, number, block: null }));
  }
  const { data: blocks, error: blockError } = await context.db
    .from('blocks')
    .select('id, name')
    .eq('society_id', societyId)
    .in('id', blockIds);
  if (blockError) {
    throw new Error('Could not load unit block names.', { cause: blockError });
  }
  const blockNames = new Map(blocks.map(({ id, name }) => [id, name]));
  return units.map(({ id, number, block_id }) => ({
    id,
    number,
    block: block_id ? (blockNames.get(block_id) ?? null) : null,
  }));
}
