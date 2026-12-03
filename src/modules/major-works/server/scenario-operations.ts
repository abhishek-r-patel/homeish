// Read and save P50 what-if project scenarios.
import 'server-only';
import { z } from 'zod';
import {
  callModuleRpc,
  parseModuleInput,
} from '../../../core/db/validated-rpc';
import { contextFor } from './operation-context';
import {
  majorWorksScenarioInputSchema,
  majorWorksScenariosSchema,
} from '@/modules/major-works/schemas/scoring-validation';

export async function listMajorWorksScenarios(projectId: string) {
  const { context, societyId } = await contextFor('admin_read');
  return callModuleRpc(
    context,
    'major_works_scenarios_list',
    {
      p_society_id: societyId,
      p_project_id: z.uuid().parse(projectId),
    },
    majorWorksScenariosSchema,
    'Could not load funding scenarios.',
  );
}

export async function saveMajorWorksScenario(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await contextFor('manage', requestId);
  const value = parseModuleInput(majorWorksScenarioInputSchema, input);
  return callModuleRpc(
    context,
    'major_works_scenario_save',
    {
      p_society_id: societyId,
      p_scenario_id: value.scenarioId,
      p_project_id: value.projectId,
      p_name: value.name,
      p_amount_basis: value.amountBasis,
      p_typed_amount_paise: value.typedAmountPaise,
      p_deduction_type: value.deductionType,
      p_deduction_paise: value.deductionPaise,
      p_fund_id: value.fundId,
      p_split: value.split,
      p_expected_updated_at: value.expectedUpdatedAt,
      p_client_request_id: value.clientRequestId,
      p_request_trace: requestId,
    },
    z.uuid(),
    'Check the what-if amount, deduction source and unit split.',
  );
}
