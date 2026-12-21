// Share completed poll projection and report metadata across export formats.
import type { PollExport, PollResults } from '../schemas/validation';

export function pollExportFileName(
  voteId: string,
  format: 'csv' | 'pdf',
): string {
  return `homeish-poll-${voteId}.${format}`;
}

export function pollExportPercentage(value: number | null) {
  return value === null ? 'Not available' : `${value.toFixed(1)}%`;
}

export function pollExportFormatIst(value: string | null) {
  if (!value) return null;
  return new Intl.DateTimeFormat('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Kolkata',
  }).format(new Date(value));
}

export function pollExportResultSnapshot(exportData: PollExport): PollResults {
  return {
    voteId: exportData.vote.id,
    votingType: exportData.vote.votingType,
    status: 'completed',
    selectionMode: exportData.vote.selectionMode,
    eligible: exportData.eligible,
    submitted: exportData.submitted,
    options: exportData.options,
    offices: exportData.offices,
    responses: exportData.responses,
    advisoryResponse: null,
  };
}
