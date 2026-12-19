// Enforce module permissions, validate inputs and re-check request attachments.
import 'server-only';

import { getRequestAmcLink } from '@/modules/amc/server/operations';
import { canRequesterChangeResolvedRequest } from '@/modules/service-requests/lifecycle';
import { getVendorWorkspace } from '../../vendor/server/operations';

import {
  readServiceRequest,
  readServiceRequestAssignees,
  readServiceRequestCategories,
  readServiceRequestDashboard,
  readServiceRequestEscalationSettings,
  readServiceRequestSettings,
  readServiceRequests,
  ServiceRequestListFilters,
} from './queries';

import { getContext } from './service-helpers';
import {
  getRepairSourceChoices,
  getServiceRequestRepair,
} from './repair-operations';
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
  const settings = await readServiceRequestSettings(context, societyId);
  const canRequesterChange = canRequesterChangeResolvedRequest({
    status: detail.request.status,
    resolvedAt: detail.request.resolved_at,
    closedAt: detail.request.closed_at,
    autoCloseDays: settings.auto_close_days ?? 3,
  });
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
  const repair = await getServiceRequestRepair(requestId);
  let canParticipateInRepair = false;
  let canInviteRepairParticipant = false;
  let canCreateRepairPass = false;
  const repairInviteOptions: Array<{
    occupancyId: string;
    relationship: string;
    name: string;
  }> = [];
  if (repair && context.roles.includes('resident')) {
    const { data: occupancy, error: occupancyError } = await context.db
      .from('unit_occupants')
      .select('relationship, membership_id, status, is_approver')
      .eq('society_id', societyId)
      .eq('status', 'active')
      .in(
        'membership_id',
        repair.participants.map(({ membership_id }) => membership_id),
      );
    if (occupancyError) {
      throw new Error('Repair participation access could not be checked.', {
        cause: occupancyError,
      });
    }
    const membershipIds =
      occupancy?.map(({ membership_id }) => membership_id) ?? [];
    if (membershipIds.length > 0) {
      const { data: memberships, error: membershipsError } = await context.db
        .from('memberships')
        .select('id')
        .eq('society_id', societyId)
        .eq('user_id', context.userId)
        .eq('status', 'active')
        .in('id', membershipIds);
      if (membershipsError) {
        throw new Error('Repair household access could not be checked.', {
          cause: membershipsError,
        });
      }
      const ownMembershipIds = new Set(memberships?.map(({ id }) => id));
      const ownOccupancies = occupancy?.filter(({ membership_id }) =>
        ownMembershipIds.has(membership_id),
      );
      canParticipateInRepair = Boolean(ownOccupancies?.length);
      canInviteRepairParticipant = Boolean(
        ownOccupancies?.some(({ relationship }) =>
          ['owner', 'tenant'].includes(relationship),
        ),
      );
      canCreateRepairPass = Boolean(
        ownOccupancies?.some(({ is_approver }) => is_approver),
      );
    }
    if (
      canInviteRepairParticipant &&
      detail.request.unit_id &&
      repair.responsibility === 'private'
    ) {
      const { data: candidates, error: candidatesError } = await context.db
        .from('unit_occupants')
        .select('id, relationship, membership_id')
        .eq('society_id', societyId)
        .eq('unit_id', detail.request.unit_id)
        .eq('status', 'active');
      if (candidatesError) {
        throw new Error('Repair invitation choices could not be loaded.', {
          cause: candidatesError,
        });
      }
      const already = new Set(
        repair.participants.map(({ occupancy_id }) => occupancy_id),
      );
      const candidateMembershipIds = (candidates ?? [])
        .map(({ membership_id }) => membership_id)
        .filter((value): value is string => value !== null);
      const { data: candidateMemberships, error: candidateMembershipError } =
        candidateMembershipIds.length
          ? await context.db
              .from('memberships')
              .select('id, user_id')
              .eq('society_id', societyId)
              .in('id', candidateMembershipIds)
          : { data: [], error: null };
      if (candidateMembershipError) {
        throw new Error('Repair invitation members could not be loaded.', {
          cause: candidateMembershipError,
        });
      }
      const candidateUserIds = (candidateMemberships ?? []).map(
        ({ user_id }) => user_id,
      );
      const profileUserIds = candidateUserIds.filter(
        (value): value is string => value !== null,
      );
      const { data: profiles, error: profilesError } = profileUserIds.length
        ? await context.db
            .from('profiles')
            .select('id, full_name')
            .in('id', profileUserIds)
        : { data: [], error: null };
      if (profilesError) {
        throw new Error('Repair invitation names could not be loaded.', {
          cause: profilesError,
        });
      }
      const usersByMembership = new Map(
        candidateMemberships?.map(({ id: membershipId, user_id }) => [
          membershipId,
          user_id,
        ]),
      );
      const namesByUser = new Map(
        profiles?.map(({ id: userId, full_name }) => [
          userId,
          full_name ?? 'Member',
        ]),
      );
      for (const candidate of candidates ?? []) {
        if (already.has(candidate.id)) continue;
        const userId = candidate.membership_id
          ? usersByMembership.get(candidate.membership_id)
          : undefined;
        repairInviteOptions.push({
          occupancyId: candidate.id,
          relationship: candidate.relationship,
          name: userId ? (namesByUser.get(userId) ?? 'Member') : 'Member',
        });
      }
    }
  }
  return {
    ...detail,
    attachments,
    vendors,
    amc: await getRequestAmcLink(context, societyId, requestId),
    repair,
    repairSources: isAdmin && repair ? await getRepairSourceChoices() : null,
    capabilities: {
      canManage: isAdmin,
      respondLevels: detail.escalations
        .map(({ level }) => level)
        .filter((level) => isAdmin || (isCommittee && level === 'committee')),
      canSeeAdminWorkspace: context.roles.some((role) =>
        ['admin', 'committee'].includes(role),
      ),
      canClose:
        isRequester &&
        detail.request.status === 'resolved' &&
        canRequesterChange,
      canReopen: isRequester && canRequesterChange,
      canUpdate,
      canUpvote:
        context.roles.includes('resident') &&
        detail.request.location_type === 'common_area' &&
        !['closed', 'rejected'].includes(detail.request.status),
      isRequester,
      canParticipateInRepair,
      canInviteRepairParticipant,
      canCreateRepairPass,
      repairInviteOptions,
    },
  };
}

export async function getServiceRequestAssignees() {
  const { context, societyId } = await getContext('request:assignees:list');
  return readServiceRequestAssignees(context, societyId);
}

export async function getServiceRequestEscalationSettings() {
  const { context, societyId } = await getContext('request:categories:manage');
  return readServiceRequestEscalationSettings(context, societyId);
}
