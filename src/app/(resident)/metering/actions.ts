// Run Utility Metering mutations through current-role operations and the shared action envelope.
'use server';
import {
  readModuleActionInput,
  runServerAction,
} from '@/core/actions/server-action';
import {
  recordMeteringReading,
  reviewMeteringReading,
  runMeteringBilling,
  saveMeteringMeter,
  setMeteringRate,
  submitMeteringReading,
} from '@/modules/metering/server/operations';
import type { MeteringBillingResult } from '@/modules/metering/schemas/validation';
import { formatMeteringPaise } from '@/modules/metering/server/presentation';
import {
  confirmMeteringResourceImport,
  previewMeteringResourceImport,
  reviewMeteringFinding,
  reviewMeteringResourceLog,
  saveMeteringResource,
  saveMeteringResourceAssignment,
  saveMeteringResourceLog,
  saveMeteringSeasonalCheck,
  saveMeteringSeasonalTemplate,
  submitMeteringFinding,
} from '@/modules/metering/server/resources';

export async function saveMeteringMeterAction(form: FormData) {
  return runServerAction<string>('/admin/metering', async (requestId) => ({
    data: await saveMeteringMeter(readModuleActionInput(form), requestId),
    message: 'Meter saved.',
  }));
}

export async function setMeteringRateAction(form: FormData) {
  return runServerAction('/admin/metering', async (requestId) => {
    await setMeteringRate(readModuleActionInput(form), requestId);
    return 'Rate saved. It applies to readings not yet billed.';
  });
}

export async function reviewMeteringReadingAction(form: FormData) {
  return runServerAction('/admin/metering', async (requestId) => {
    const input = readModuleActionInput(form);
    await reviewMeteringReading(input, requestId);
    return typeof input === 'object' &&
      input !== null &&
      'decision' in input &&
      input.decision === 'reject'
      ? 'Reading rejected. The resident has been told why.'
      : 'Reading approved.';
  });
}

export async function runMeteringBillingAction(form: FormData) {
  return runServerAction<MeteringBillingResult>(
    '/admin/metering',
    async (requestId) => {
      const result = await runMeteringBilling(
        readModuleActionInput(form),
        requestId,
      );
      const parts = [
        `${result.charges_billed} charge${result.charges_billed === 1 ? '' : 's'} added to ${result.bills_created} bill${result.bills_created === 1 ? '' : 's'} (${formatMeteringPaise(result.billed_paise)}).`,
      ];
      if (result.charges_without_rate > 0)
        parts.push(`${result.charges_without_rate} waiting for a rate.`);
      if (result.has_more) parts.push('Run again to bill the rest.');
      return { data: result, message: parts.join(' ') };
    },
  );
}

export async function recordMeteringReadingAction(form: FormData) {
  return runServerAction<string>('/guard/metering', async (requestId) => ({
    data: await recordMeteringReading(readModuleActionInput(form), requestId),
    message: 'Reading saved.',
  }));
}

export async function submitMeteringReadingAction(form: FormData) {
  return runServerAction<string>('/metering', async (requestId) => ({
    data: await submitMeteringReading(readModuleActionInput(form), requestId),
    message: 'Reading sent. An administrator will check it against the photo.',
  }));
}

export async function saveMeteringResourceAction(form: FormData) {
  return runServerAction<string>('/admin/metering', async (requestId) => ({
    data: await saveMeteringResource(readModuleActionInput(form), requestId),
    message: 'Resource saved. Operational totals remain separate from bills.',
  }));
}

export async function saveMeteringResourceAssignmentAction(form: FormData) {
  return runServerAction<string>('/admin/metering', async (requestId) => ({
    data: await saveMeteringResourceAssignment(
      readModuleActionInput(form),
      requestId,
    ),
    message: 'Field assignment saved.',
  }));
}

export async function saveMeteringResourceLogAction(form: FormData) {
  return runServerAction<string>('/admin/metering', async (requestId) => ({
    data: await saveMeteringResourceLog(readModuleActionInput(form), requestId),
    message: 'Resource record saved.',
  }));
}

export async function reviewMeteringResourceLogAction(form: FormData) {
  return runServerAction('/admin/metering', async (requestId) => {
    await reviewMeteringResourceLog(readModuleActionInput(form), requestId);
    return 'Resource review saved.';
  });
}

export async function previewMeteringResourceImportAction(input: unknown) {
  return runServerAction('/admin/metering', async () => ({
    data: await previewMeteringResourceImport(input),
  }));
}

export async function confirmMeteringResourceImportAction(form: FormData) {
  return runServerAction('/admin/metering', async (requestId) => {
    const result = await confirmMeteringResourceImport(
      readModuleActionInput(form),
      requestId,
    );
    return `${result.committed_count} resource rows saved. No financial records changed.`;
  });
}

export async function saveMeteringSeasonalTemplateAction(form: FormData) {
  return runServerAction<string>('/admin/metering', async (requestId) => ({
    data: await saveMeteringSeasonalTemplate(
      readModuleActionInput(form),
      requestId,
    ),
    message: 'Seasonal template saved.',
  }));
}

export async function saveMeteringSeasonalCheckAction(form: FormData) {
  return runServerAction<string>('/admin/metering', async (requestId) => ({
    data: await saveMeteringSeasonalCheck(
      readModuleActionInput(form),
      requestId,
    ),
    message: 'Seasonal check assigned.',
  }));
}

export async function submitMeteringFindingAction(form: FormData) {
  return runServerAction<string>('/admin/metering', async (requestId) => ({
    data: await submitMeteringFinding(readModuleActionInput(form), requestId),
    message: 'Finding sent for administrator review.',
  }));
}

export async function reviewMeteringFindingAction(form: FormData) {
  return runServerAction('/admin/metering', async (requestId) => {
    await reviewMeteringFinding(readModuleActionInput(form), requestId);
    return 'Finding review saved.';
  });
}
