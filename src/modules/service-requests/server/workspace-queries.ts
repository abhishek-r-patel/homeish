// Enforce module permissions, validate inputs and re-check request attachments.
import 'server-only';

import { getRequestAmcLink } from '@/modules/amc/server/operations';
import { getVendorWorkspace } from '../../../core/vendor/operations';

import {
  readServiceRequest,
  readServiceRequestAssignees,
  readServiceRequestCategories,
  readServiceRequestDashboard,
  readServiceRequestEscalationSettings,
  readServiceRequests,
  readServiceRequestSettings,
  ServiceRequestListFilters,
} from './queries';

import { getContext } from './service-helpers';
export async function getServiceRequestWorkspace(
  filters: ServiceRequestListFilters = {},
) {
  const { context, societyId } = await getContext('request:list');
  const categories = await readServiceRequestCategories(
    context,
    societyId,
    context.roles.includes('admin'),
  );
  const [requests, dashboard] = await Promise.all([
    readServiceRequests(context, societyId, filters),
    context.roles.some((role) => role === 'admin' || role === 'committee')
      ? readServiceRequestDashboard(context, societyId)
      : Promise.resolve(null),
  ]);
  return {
    categories,
    requests,
    dashboard,
    canManage: context.roles.includes('admin'),
    canUpvote: context.roles.includes('resident'),
    canReport: context.roles.some(
      (role) => role === 'admin' || role === 'committee',
    ),
  };
}

export async function getServiceRequestCreateOptions() {
  const { context, societyId } = await getContext('request:create');
  const [categoriesResult, occupantsResult] = await Promise.all([
    readServiceRequestCategories(context, societyId),
    context.db
      .from('unit_occupants')
      .select('unit_id')
      .eq('society_id', societyId)
      .eq('status', 'active'),
  ]);
  if (occupantsResult.error) {
    throw new Error('Could not load the units available for requests.', {
      cause: occupantsResult.error,
    });
  }
  const unitIds = [
    ...new Set(occupantsResult.data.map(({ unit_id }) => unit_id)),
  ];
  if (unitIds.length === 0) {
    return { categories: categoriesResult, units: [] };
  }
  const { data: units, error: unitsError } = await context.db
    .from('units')
    .select('id, number, block_id')
    .eq('society_id', societyId)
    .eq('active', true)
    .in('id', unitIds)
    .order('number');
  if (unitsError) {
    throw new Error('Could not load the units available for requests.', {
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
  const blocksResult =
    blockIds.length > 0
      ? await context.db
          .from('blocks')
          .select('id, name')
          .eq('society_id', societyId)
          .in('id', blockIds)
      : { data: [], error: null };
  if (blocksResult.error) {
    throw new Error('Could not load unit block names.', {
      cause: blocksResult.error,
    });
  }
  const blockNames = new Map(
    (blocksResult.data ?? []).map(({ id, name }) => [id, name]),
  );
  return {
    categories: categoriesResult,
    units: units.map(({ id, number, block_id }) => ({
      id,
      number,
      block: block_id ? (blockNames.get(block_id) ?? null) : null,
    })),
  };
}

export async function getServiceRequestDetail(requestId: string) {
  const { context, societyId } = await getContext('request:list');
  const detail = await readServiceRequest(context, societyId, requestId);
  const attachments = await Promise.all(
    detail.attachments.map(async (attachment) => {
      const { data, error } = await context.db.storage
        .from('request-files')
        .createSignedUrl(attachment.storage_path, 300);
      if (error || !data) {
        throw new Error('A request attachment could not be loaded.', {
          cause: error,
        });
      }
      return { ...attachment, signed_url: data.signedUrl };
    }),
  );
  const isRequester = detail.request.created_by === context.userId;
  const isAdmin = context.roles.includes('admin');
  let canUpdate = isAdmin;
  if (!canUpdate && detail.request.assigned_membership_id) {
    const { data: assignment, error: assignmentError } = await context.db
      .from('memberships')
      .select('id')
      .eq('id', detail.request.assigned_membership_id)
      .eq('user_id', context.userId)
      .eq('status', 'active')
      .maybeSingle();
    if (assignmentError) {
      throw new Error('Request assignment access could not be checked.', {
        cause: assignmentError,
      });
    }
    canUpdate = assignment !== null;
  }
  const isCommittee = context.roles.includes('committee');
  const vendors =
    isAdmin && context.enabledModules.has('vendor')
      ? (await getVendorWorkspace()).vendors
          .filter((vendor) => vendor.active && vendor.phone)
          .map(({ id, name, phone, blacklisted, blacklist_reason }) => ({
            id,
            name,
            phone,
            blacklisted,
            blacklist_reason,
          }))
      : null;
  return {
    ...detail,
    attachments,
    vendors,
    amc: await getRequestAmcLink(context, societyId, requestId),
    capabilities: {
      canManage: isAdmin,
      respondLevels: detail.escalations
        .map(({ level }) => level)
        .filter((level) => isAdmin || (isCommittee && level === 'committee')),
      canSeeAdminWorkspace: context.roles.some((role) =>
        ['admin', 'committee'].includes(role),
      ),
      canUpdate,
      canUpvote:
        context.roles.includes('resident') &&
        detail.request.location_type === 'common_area' &&
        !['closed', 'rejected'].includes(detail.request.status),
      isRequester,
    },
  };
}

export async function getServiceRequestCategories(includeInactive = false) {
  const { context, societyId } = await getContext('request:list');
  return readServiceRequestCategories(
    context,
    societyId,
    includeInactive && context.roles.includes('admin'),
  );
}

export async function getServiceRequestAssignees() {
  const { context, societyId } = await getContext('request:assignees:list');
  return readServiceRequestAssignees(context, societyId);
}

export async function getServiceRequestDashboard() {
  const { context, societyId } = await getContext('request:report');
  return readServiceRequestDashboard(context, societyId);
}

export async function getServiceRequestSettings() {
  const { context, societyId } = await getContext('request:list');
  return readServiceRequestSettings(context, societyId);
}

export async function getServiceRequestEscalationSettings() {
  const { context, societyId } = await getContext('request:categories:manage');
  return readServiceRequestEscalationSettings(context, societyId);
}
