// Authorize P77 comparison reads and append-only scenario saves.
import 'server-only';
import { z } from 'zod';
import { callModuleRpc, parseModuleInput } from '@/core/db/validated-rpc';
import { AppError, createRequestId } from '@/core/errors';
import { authorizeRequest } from '@/core/permissions/authorize';
import { buildRequestContext } from '@/core/tenancy/request-context';
import {
  maintenanceScenarioApprovalInputSchema,
  maintenanceScenarioCompareSchema,
  maintenanceScenarioInputSchema,
} from '@/modules/expense/schemas/scenario-validation';
import { expenseBudgetFinancialYearSchema } from '@/modules/expense/schemas/budget-common-validation';

async function scenarioContext(manage: boolean, requestId = createRequestId()) {
  const context = await buildRequestContext(requestId);
  authorizeRequest(context, {
    moduleKey: 'expense',
    permission: manage ? 'expense:manage' : 'expense:list',
    write: manage,
  });
  if (!context.societyId) throw new AppError('FORBIDDEN');
  return { context, societyId: context.societyId };
}

export async function recordMaintenanceScenarioApproval(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await scenarioContext(true, requestId);
  authorizeRequest(context, {
    moduleKey: 'billing',
    permission: 'billing:charges:read',
    write: false,
  });
  const parsed = parseModuleInput(
    maintenanceScenarioApprovalInputSchema,
    input,
  );
  const comparison = await callModuleRpc(
    context,
    'expense_record_maintenance_approval',
    {
      p_society_id: societyId,
      p_version_id: parsed.versionId,
      p_decision_on: parsed.approvedOn,
      p_reference: parsed.reference,
      p_client_request_id: parsed.clientRequestId,
      p_request_id: requestId,
    },
    z.uuid(),
    'Record the actual outside approval for the current comparison.',
  );
  return comparison;
}

export async function getMaintenanceScenarios(
  financialYear: unknown,
  versionIds: unknown = null,
) {
  const { context, societyId } = await scenarioContext(false);
  if (!context.enabledModules.has('billing')) return null;
  authorizeRequest(context, {
    moduleKey: 'billing',
    permission: 'billing:charges:read',
    write: false,
  });
  const parsedYear = parseModuleInput(
    expenseBudgetFinancialYearSchema,
    financialYear,
  );
  const parsedIds = parseModuleInput(
    z.array(z.uuid()).max(3).nullable(),
    versionIds,
  );
  const comparison = await callModuleRpc(
    context,
    'maintenance_scenarios_get',
    {
      p_society_id: societyId,
      p_financial_year: parsedYear,
      p_version_ids: parsedIds,
    },
    maintenanceScenarioCompareSchema,
    'Could not load the maintenance comparisons.',
  );
  const approvals = await callModuleRpc(
    context,
    'expense_maintenance_approval_status',
    {
      p_society_id: societyId,
      p_version_ids: comparison.scenarios.map(
        (scenario) => scenario.version_id,
      ),
    },
    z.array(
      z.object({
        version_id: z.uuid(),
        approved_on: z.iso.date(),
        reference: z.string(),
      }),
    ),
    'Could not load the maintenance approval state.',
  );
  const approvalByVersion = new Map(
    approvals.map((approval) => [approval.version_id, approval]),
  );
  return {
    ...comparison,
    scenarios: comparison.scenarios.map((scenario) => ({
      ...scenario,
      approved_on:
        approvalByVersion.get(scenario.version_id)?.approved_on ?? null,
      approval_reference:
        approvalByVersion.get(scenario.version_id)?.reference ?? null,
    })),
  };
}

export async function saveMaintenanceScenario(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await scenarioContext(true, requestId);
  authorizeRequest(context, {
    moduleKey: 'billing',
    permission: 'billing:charges:read',
    write: false,
  });
  const parsed = parseModuleInput(maintenanceScenarioInputSchema, input);
  const canonical = {
    scenario_id: parsed.scenarioId,
    name: parsed.name,
    budget_id: parsed.budgetId,
    expected_budget_version: parsed.expectedBudgetVersion,
    months: parsed.months,
    heads: parsed.heads.map((head) => ({
      category_id: head.categoryId,
      income_type: head.incomeType,
      recovery: head.recovery,
      recoverable_paise: head.recoverablePaise,
    })),
    reserve: {
      amount_paise: parsed.reserve.amountPaise,
      reference: parsed.reserve.reference,
    },
    offsets: parsed.offsets.map((offset) => ({
      amount_paise: offset.amountPaise,
      reference: offset.reference,
    })),
    prior_surplus: {
      amount_paise: parsed.priorSurplus.amountPaise,
      reference: parsed.priorSurplus.reference,
    },
    already_provided_paise: parsed.alreadyProvidedPaise.toString(),
    already_provided_reference: parsed.alreadyProvidedReference,
    charges: parsed.charges.map((charge) => {
      if (charge === null) throw new AppError('VALIDATION_FAILED');
      return {
        charge_type_id: charge.chargeTypeId,
        target_paise: charge.targetPaise,
        method: charge.method,
        fixed_paise: charge.fixedPaise,
        area_rate_paise: charge.areaRatePaise,
        base_charge_type_id: charge.baseChargeTypeId,
        percent_basis_points: charge.percentBasisPoints,
        custom_amounts: charge.customAmounts.map((amount) => ({
          unit_id: amount.unitId,
          amount_paise: amount.amountRupees,
        })),
        exempt_unit_ids: charge.exemptUnitIds,
        gap_funding: {
          amount_paise: charge.gapFunding.amountPaise,
          reference: charge.gapFunding.reference,
        },
      };
    }),
  };
  return callModuleRpc(
    context,
    'maintenance_scenario_save',
    {
      p_society_id: societyId,
      p_financial_year: parsed.financialYear,
      p_input: canonical,
      p_expected_revision: parsed.expectedRevision,
      p_client_request_id: parsed.clientRequestId,
      p_request_id: requestId,
    },
    z.uuid(),
    'Check the budget version, funding, units and exact charge totals.',
  );
}
