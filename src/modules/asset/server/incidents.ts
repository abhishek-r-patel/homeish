// Record private asset interruptions, restoration and optional evidence references.
import 'server-only';
import {
  callModuleRpc,
  parseModuleInput,
} from '../../../core/db/validated-rpc';
import {
  assetIncidentInputSchema,
  assetIncidentRestoreInputSchema,
  assetIncidentSchema,
} from '../schemas/validation';
import { getAssetContext } from './operations';

export async function recordAssetIncident(input: unknown, requestId: string) {
  const values = parseModuleInput(assetIncidentInputSchema, input);
  const { context, societyId } = await getAssetContext(
    'asset:manage',
    true,
    requestId,
  );
  return callModuleRpc(
    context,
    'asset_incident_record',
    {
      p_society_id: societyId,
      p_asset_id: values.assetId,
      p_defect: values.defect,
      p_started_at: values.startedAt,
      p_revisit_of_id: values.revisitOfId,
      p_visit_kind: values.visitKind,
      p_maintenance_entry_id: values.maintenanceEntryId,
      p_replacement_estimate_paise: values.replacementEstimatePaise,
      p_replacement_estimate_on: values.replacementEstimateOn,
      p_client_request_id: values.clientRequestId,
      p_request_trace: context.requestId,
    },
    assetIncidentSchema,
    'The asset incident was not recorded. Check the earlier incident, dates and optional maintenance cost.',
  );
}

export async function restoreAssetIncident(input: unknown, requestId: string) {
  const values = parseModuleInput(assetIncidentRestoreInputSchema, input);
  const { context, societyId } = await getAssetContext(
    'asset:manage',
    true,
    requestId,
  );
  return callModuleRpc(
    context,
    'asset_incident_restore',
    {
      p_society_id: societyId,
      p_incident_id: values.incidentId,
      p_restored_at: values.restoredAt,
      p_request_trace: context.requestId,
    },
    assetIncidentSchema,
    'The restoration time was not saved. It must be on or after the interruption.',
  );
}
