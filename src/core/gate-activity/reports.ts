// Produce current comparisons and a purpose-bound admin event report.
import 'server-only';
import { z } from 'zod';
import { callModuleRpc, parseModuleInput } from '../db/validated-rpc';
import {
  gateReportInputSchema,
  gateReportSchema,
  gateSummarySchema,
  gateReportPreferenceInputSchema,
  gateReportPreferenceSchema,
} from './schemas';
import { gateContext } from './operations';

export async function getGateSummary(input: unknown) {
  const access = await gateContext('gate:read');
  const parsed = parseModuleInput(
    z
      .object({
        unitId: z.uuid().nullable(),
        days: z.union([z.literal(7), z.literal(30), z.literal(90)]),
        sourceKind: z
          .enum(['visitor', 'delivery', 'staff', 'helper'])
          .nullable(),
      })
      .strict(),
    input,
  );
  return callModuleRpc(
    access.context,
    'gate_activity_summary',
    {
      p_society_id: access.societyId,
      p_unit_id: parsed.unitId,
      p_days: parsed.days,
      p_source_kind: parsed.sourceKind,
    },
    gateSummarySchema,
    'Could not compare gate activity.',
  );
}

export async function getGateReport(input: unknown, requestId: string) {
  const access = await gateContext('gate:report', requestId, true);
  const report = parseModuleInput(gateReportInputSchema, input);
  return callModuleRpc(
    access.context,
    'gate_activity_report_rows',
    {
      p_society_id: access.societyId,
      p_purpose: report.purpose,
      p_from: report.from,
      p_to: report.to,
      p_source_kind: report.sourceKind,
      p_request_id: access.context.requestId,
    },
    gateReportSchema,
    'The gate report was not created.',
  );
}

export async function getGateReportPreference() {
  const access = await gateContext('gate:report');
  return callModuleRpc(
    access.context,
    'gate_report_preference_get',
    { p_society_id: access.societyId },
    gateReportPreferenceSchema,
    'Could not load the weekly gate summary preference.',
  );
}

export async function saveGateReportPreference(
  input: unknown,
  requestId: string,
) {
  const access = await gateContext('gate:report', requestId, true);
  const preference = parseModuleInput(gateReportPreferenceInputSchema, input);
  await callModuleRpc(
    access.context,
    'gate_report_preference_save',
    {
      p_society_id: access.societyId,
      p_enabled: preference.enabled,
      p_expected_version: preference.expectedVersion,
      p_request_id: access.context.requestId,
    },
    z.number().int().positive(),
    'The weekly summary preference changed.',
  );
}
