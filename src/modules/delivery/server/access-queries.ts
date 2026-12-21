// Read Delivery settings, access, units and entries.
import 'server-only';
import { AppError } from '../../../core/errors';
import { deliverySettingsSchema } from '../../../core/modules/registry-shared';
import { canAdminEditAllModuleSettings } from '../../../core/modules/setting-access';
import type {
  DeliveryEntry,
  DeliverySettings,
  DeliveryUnitOption,
} from '../schemas/delivery';
import { getContext, parseInput, rpc } from './service-helpers';

export async function getDeliverySettings(): Promise<DeliverySettings> {
  const { context, societyId } = await getContext('delivery:list');
  const settings = await rpc<unknown>(
    context,
    'delivery_settings_get',
    { p_society_id: societyId },
    'Could not load delivery settings.',
  );
  return {
    response_timeout_minutes: 3,
    uncollected_days: 3,
    leave_at_gate_enabled: true,
    multiple_desks_enabled: false,
    later_damage_photo_enabled: false,
    ...deliverySettingsSchema.parse(settings),
  };
}

export async function updateDeliverySettings(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await getContext(
    'delivery:settings:manage',
    true,
  );
  const settings = parseInput(deliverySettingsSchema, input);
  return rpc<DeliverySettings>(
    context,
    'delivery_settings_update',
    { p_society_id: societyId, p_settings: settings, p_request_id: requestId },
    'Could not update delivery settings.',
  );
}

export async function getDeliveryRealtimeSocietyId() {
  return (await getContext('delivery:list')).societyId;
}

export async function getDeliveryAdminAccess() {
  const { context } = await getContext('delivery:list');
  if (!context.roles.some((role) => ['admin', 'committee'].includes(role))) {
    throw new AppError('FORBIDDEN');
  }
  return {
    canManage: await canAdminEditAllModuleSettings('delivery', context),
    userId: context.userId,
  };
}

export async function requireDeliveryResident() {
  const { context } = await getContext('delivery:list');
  if (!context.roles.includes('resident')) throw new AppError('FORBIDDEN');
}

export async function getDeliverySocietyTimezone() {
  const { context, societyId } = await getContext('delivery:list');
  const { data, error } = await context.db
    .from('societies')
    .select('timezone')
    .eq('id', societyId)
    .single();
  if (error) {
    throw new Error('Could not load the society time zone.', { cause: error });
  }
  return data.timezone;
}

export async function listDeliveryUnits(
  scope: 'available' | 'own' = 'available',
): Promise<DeliveryUnitOption[]> {
  const { context, societyId } = await getContext('delivery:list');
  if (scope === 'own' && !context.roles.includes('resident')) {
    throw new AppError('FORBIDDEN');
  }
  let unitIds: string[] | null = null;
  if (
    scope === 'own' ||
    (context.roles.includes('resident') &&
      !context.roles.some((role) =>
        ['admin', 'committee', 'guard'].includes(role),
      ))
  ) {
    const { data: occupants, error: occupantError } = await context.db
      .from('unit_occupants')
      .select('unit_id, is_approver')
      .eq('society_id', societyId)
      .eq('status', 'active');
    if (occupantError) {
      throw new Error('Could not load occupied units.', {
        cause: occupantError,
      });
    }
    unitIds = [...new Set(occupants.map(({ unit_id }) => unit_id))];
    if (unitIds.length === 0) return [];
    const approverUnitIds = new Set(
      occupants
        .filter(({ is_approver }) => is_approver)
        .map(({ unit_id }) => unit_id),
    );
    const units = await loadDeliveryUnits(context, societyId, unitIds);
    return units.map((unit) => ({
      ...unit,
      canManagePreference: approverUnitIds.has(unit.id),
    }));
  }
  return loadDeliveryUnits(context, societyId, unitIds);
}

async function loadDeliveryUnits(
  context: Awaited<ReturnType<typeof getContext>>['context'],
  societyId: string,
  unitIds: string[] | null,
): Promise<DeliveryUnitOption[]> {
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

export async function listDeliveryEntries(
  scope: 'all' | 'waiting' | 'uncollected' | 'today',
): Promise<DeliveryEntry[]> {
  const { context, societyId } = await getContext('delivery:list');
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
      rpc<DeliveryEntry[]>(
        context,
        'delivery_list_entries',
        { p_society_id: societyId, p_unit_id: unitId, p_scope: scope },
        'Could not load delivery entries.',
      ),
    ),
  );
  const entries = result
    .flat()
    .sort((left, right) => right.created_at.localeCompare(left.created_at));
  if (
    !context.roles.some((role) =>
      ['admin', 'committee', 'guard'].includes(role),
    )
  ) {
    return entries;
  }
  return Promise.all(
    entries.map(async (entry) => {
      if (!entry.photo_path) return entry;
      const { data, error } = await context.db.storage
        .from('delivery-photos')
        .createSignedUrl(entry.photo_path, 300);
      if (error || !data) {
        throw new Error('Could not issue a delivery photo view URL.', {
          cause: error,
        });
      }
      return { ...entry, photo_url: data.signedUrl };
    }),
  );
}
