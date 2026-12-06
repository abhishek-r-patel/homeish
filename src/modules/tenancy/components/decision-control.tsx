// Present explicit move consent, decision, completion and NOC controls.
'use client';

import {
  tenancyCompleteInputSchema,
  tenancyDecisionInputSchema,
  tenancyVersionInputSchema,
  type TenancyMoveDetail,
} from '@/modules/tenancy/schemas/moves/validation';
import type { ModuleFormAction } from '@/components/ui/module-action-form';
import { useTenancyPresentation } from './presentation';
import { TenancyConfirmation } from './confirmation-control';

export function TenancyDecisionControl({
  detail,
  decision,
  action,
}: {
  detail: TenancyMoveDetail;
  decision:
    'consent' | 'approved' | 'rejected' | 'cancelled' | 'complete' | 'issue';
  action: ModuleFormAction;
}) {
  const { t } = useTenancyPresentation();
  const copy = {
    consent: {
      label: 'Give Owner Consent',
      description:
        'Confirm that you are an active owner of this household and consent to this tenant moving in. This does not activate tenant access.',
    },
    approved: {
      label: 'Approve Schedule',
      description:
        'Approve this moving schedule? Household access will not change until an administrator confirms actual completion.',
    },
    rejected: {
      label: 'Reject Request',
      description:
        'Reject this request with a reason? The history is kept; any private proofs are retained for 30 days.',
    },
    cancelled: {
      label: 'Cancel Request',
      description:
        'Cancel this request with a reason? Household access will not change. The history is kept; any private proofs are retained for 30 days.',
    },
    complete: {
      label:
        detail.move.kind === 'move_in'
          ? 'Confirm Actual Move-in'
          : 'Confirm Actual Move-out',
      description:
        detail.move.kind === 'move_in'
          ? 'Confirm the tenant has actually moved in during the approved window. This activates the Core tenant occupancy and household access.'
          : 'Confirm the tenant has actually moved out during the approved window. This ends the Core tenant occupancy and household access. Positive dues block completion when Billing is enabled. If a linked unit handover is still open, confirming here records Complete anyway in the audit log.',
    },
    issue: {
      label: 'Issue Move-out NOC',
      description:
        'Issue the approved society move-out NOC? Current dues are checked again. If Billing is disabled, the document explicitly records that dues were not checked.',
    },
  }[decision];
  return (
    <TenancyConfirmation
      label={t(copy.label)}
      description={t(copy.description)}
      action={action}
      requiresReason={decision === 'rejected' || decision === 'cancelled'}
      destructive={decision === 'rejected' || decision === 'cancelled'}
      input={(reason) => {
        const version = {
          moveId: detail.move.id,
          expectedVersion: detail.move.version,
        };
        return ['approved', 'rejected', 'cancelled'].includes(decision)
          ? tenancyDecisionInputSchema.parse({ ...version, decision, reason })
          : decision === 'complete'
            ? tenancyCompleteInputSchema.parse({
                ...version,
                overrideOpenHandover: detail.move.kind === 'move_out',
              })
            : tenancyVersionInputSchema.parse(version);
      }}
    />
  );
}
