// Expose the same server-checked Staff operations to delegated supervisors.
'use server';

import {
  markStaffShiftActualAction,
  proposeStaffCoverAction,
  publishStaffRotaAction,
  raiseStaffDisputeAction,
  recordStaffReliefAction,
  recordStaffRestAction,
  saveStaffCoverageRuleAction,
  saveStaffPatternAction,
  saveStaffTimeOffAction,
} from '@/app/(admin)/admin/staff/actions';

export const delegatedSaveStaffPatternAction = saveStaffPatternAction;
export const delegatedPublishStaffRotaAction = publishStaffRotaAction;
export const delegatedSaveStaffTimeOffAction = saveStaffTimeOffAction;
export const delegatedRecordStaffRestAction = recordStaffRestAction;
export const delegatedProposeStaffCoverAction = proposeStaffCoverAction;
export const delegatedRecordStaffReliefAction = recordStaffReliefAction;
export const delegatedSaveStaffCoverageRuleAction = saveStaffCoverageRuleAction;
export const delegatedMarkStaffShiftActualAction = markStaffShiftActualAction;
export const delegatedRaiseStaffDisputeAction = raiseStaffDisputeAction;
