// Load moving screens through authorised operations while preserving each role's privacy boundary.
import 'server-only';
import type { ComponentProps } from 'react';
import { z } from 'zod';
import { AppError } from '@/core/errors';
import {
  getTenancyMove,
  getTenancyMoveProgress,
  getTenancyWorkspace,
  listTenancyMoves,
} from '../server/moves/operations';
import { tenancyListSearchSchema } from '../schemas/moves/validation';
import {
  getClearanceHandover,
  listClearanceHandovers,
} from '../server/transfers/clearance-operations';
import { getUnitHandoverWorkspace } from '@/modules/structure/server/handover-operations';
import {
  getTransitionFollowups,
  getTransitionReview,
} from '@/modules/tenancy/server/moves/transition-operations';
import { getMoveTenancyRenewals } from '@/modules/tenancy/server/moves/renewal-operations';
import { getTenancyApplicationWorkspace } from '@/modules/tenancy/server/transfers/application-operations';
import { TenancyMoveView } from './workspace';
import { TenancyWorkspaceView } from './schedule';
import { TenancyRouteState, type TenancyAudience } from './route-state';
import { CertificateApplications } from './certificate-applications';
import { getTenancyPermitWorkspace } from '@/modules/tenancy/server/transfers/permit-operations';
import { PermitReview } from './permit-review';
import { getTenancyPermitOutcomes } from '@/modules/tenancy/server/transfers/permit-outcomes';
import { PermitOutcomes } from './permit-outcomes';

export type TenancyPageSearch = Record<string, string | string[] | undefined>;
export const TENANCY_PAGE_METADATA = {
  title: 'Move-in / Move-out | Homeish',
  robots: { index: false, follow: false },
};

function pageFailure(error: unknown, returnHref: string, retryHref: string) {
  if (!(error instanceof AppError) || error.code === 'INTERNAL_ERROR')
    throw error;
  const kind =
    error.code === 'MODULE_DISABLED'
      ? 'disabled'
      : error.code === 'FORBIDDEN' || error.code === 'UNAUTHENTICATED'
        ? 'denied'
        : error.code === 'NOT_FOUND'
          ? 'not_found'
          : 'error';
  return (
    <TenancyRouteState
      kind={kind}
      returnHref={returnHref}
      retryHref={kind === 'error' ? retryHref : undefined}
      message={kind === 'error' ? error.message : undefined}
      referenceId={error.referenceId}
    />
  );
}

export async function TenancyIndexPage({
  audience,
  baseHref,
  searchParams,
}: {
  audience: TenancyAudience;
  baseHref: string;
  searchParams: Promise<TenancyPageSearch>;
}) {
  let content:
    | { kind: 'invalid_filters' }
    | {
        kind: 'ready';
        props: ComponentProps<typeof TenancyWorkspaceView>;
        applications: Awaited<
          ReturnType<typeof getTenancyApplicationWorkspace>
        >;
        permits: Awaited<ReturnType<typeof getTenancyPermitWorkspace>> | null;
        outcomes: Awaited<ReturnType<typeof getTenancyPermitOutcomes>> | null;
      };
  try {
    const query = tenancyListSearchSchema.safeParse(await searchParams);
    if (!query.success) {
      await getTenancyWorkspace(false);
      content = { kind: 'invalid_filters' };
    } else {
      const [access, page] = await Promise.all([
        getTenancyWorkspace(false),
        listTenancyMoves(query.data),
      ]);
      const needsTargets =
        access.can_write &&
        (audience === 'management'
          ? access.can_manage
          : audience === 'resident' && access.can_create);
      const workspace = needsTargets ? await getTenancyWorkspace(true) : access;
      content = {
        kind: 'ready',
        props: {
          workspace,
          page,
          status: query.data.status,
          audience,
          baseHref,
        },
        applications: await getTenancyApplicationWorkspace(),
        permits:
          audience === 'resident' ||
          (audience === 'management' && access.can_manage)
            ? await getTenancyPermitWorkspace()
            : null,
        outcomes:
          audience === 'resident' ||
          (audience === 'management' && access.can_manage)
            ? await getTenancyPermitOutcomes()
            : null,
      };
    }
  } catch (error) {
    return pageFailure(error, audience === 'guard' ? '/guard' : '/', baseHref);
  }
  return content.kind === 'ready' ? (
    <>
      <TenancyWorkspaceView {...content.props} />
      {audience !== 'guard' ? (
        <CertificateApplications workspace={content.applications} />
      ) : null}
      {content.permits ? (
        <PermitReview
          applications={content.applications}
          workspace={content.permits}
        />
      ) : null}
      {content.outcomes ? (
        <PermitOutcomes workspace={content.outcomes} />
      ) : null}
    </>
  ) : (
    <TenancyRouteState kind={content.kind} returnHref={baseHref} />
  );
}

export async function TenancyDetailPage({
  audience,
  baseHref,
  params,
}: {
  audience: Exclude<TenancyAudience, 'guard'>;
  baseHref: string;
  params: Promise<{ id: string }>;
}) {
  let retryHref = baseHref;
  let content:
    | { kind: 'denied' | 'not_found' }
    | { kind: 'ready'; props: ComponentProps<typeof TenancyMoveView> };
  try {
    const workspace = await getTenancyWorkspace(false);
    if (audience === 'management' && !workspace.can_manage) {
      content = { kind: 'denied' };
    } else {
      const id = z.uuid().safeParse((await params).id);
      if (!id.success) {
        content = { kind: 'not_found' };
      } else {
        retryHref = `${baseHref}/${id.data}`;
        const [
          detail,
          progress,
          handovers,
          transitionReview,
          followups,
          renewalContext,
        ] = await Promise.all([
          getTenancyMove(id.data),
          getTenancyMoveProgress(id.data),
          listClearanceHandovers({
            moveId: id.data,
            caseId: null,
            limit: 25,
            offset: 0,
          }),
          getTransitionReview({ moveId: id.data, caseId: null }),
          getTransitionFollowups({ moveId: id.data, caseId: null }),
          getMoveTenancyRenewals(id.data),
        ]);
        const handoverDetails = await Promise.all(
          handovers.items.map((handover) => getClearanceHandover(handover.id)),
        );
        const unitHandovers = await getUnitHandoverWorkspace(
          detail.move.unit_id,
        );
        content = {
          kind: 'ready',
          props: {
            detail,
            progress,
            workspace,
            audience,
            baseHref,
            handovers: handovers.items,
            handoverDetails,
            unitHandovers,
            transitionReview,
            transitionFollowups: followups,
            renewalOccupancyId: renewalContext.occupancy_id,
            renewals: renewalContext.renewals,
          },
        };
      }
    }
  } catch (error) {
    return pageFailure(error, baseHref, retryHref);
  }
  return content.kind === 'ready' ? (
    <TenancyMoveView {...content.props} />
  ) : (
    <TenancyRouteState kind={content.kind} returnHref={baseHref} />
  );
}
