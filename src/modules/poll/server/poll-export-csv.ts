// Render completed poll snapshots as spreadsheet-safe CSV reports.
import { toCsv } from '../../../core/csv/serialize';
import type { PollExport } from '../schemas/validation';
import { projectPollResults } from './results';
import {
  pollExportFormatIst,
  pollExportPercentage,
  pollExportResultSnapshot,
} from './poll-export-common';

export function pollExportCsv(exportData: PollExport): string {
  const projection = projectPollResults(pollExportResultSnapshot(exportData));
  type CsvValue = string | number | null;
  const rows: CsvValue[][] = [];
  const addRow = (
    section: CsvValue,
    item: CsvValue = null,
    count: CsvValue = null,
    submittedShare: CsvValue = null,
    eligibleShare: CsvValue = null,
    unit: CsvValue = null,
    representative: CsvValue = null,
    choices: CsvValue = null,
  ) => {
    rows.push([
      section,
      item,
      count,
      submittedShare,
      eligibleShare,
      unit,
      representative,
      choices,
    ]);
  };
  addRow('Report', exportData.vote.title);
  addRow('Society', exportData.societyName);
  addRow('Voting type', exportData.vote.votingType);
  addRow(
    'Opening (Asia/Kolkata)',
    pollExportFormatIst(exportData.vote.opensAt),
  );
  addRow(
    'Closing (Asia/Kolkata)',
    pollExportFormatIst(exportData.vote.closesAt),
  );
  addRow(
    'Completed (Asia/Kolkata)',
    pollExportFormatIst(exportData.vote.completedAt),
  );
  addRow('Completion mode', exportData.vote.completionMode);
  addRow('Eligible units', exportData.eligible);
  addRow('Submitted units', exportData.submitted);
  addRow('Turnout', pollExportPercentage(projection.turnoutPercent));

  if (projection.votingType === 'public') {
    addRow('Section', 'Option totals');
    addRow(
      'Column',
      'Option',
      'Selections',
      'Submitted share',
      'Eligible share',
    );
    for (const option of projection.options) {
      addRow(
        'Option',
        option.label,
        option.count,
        pollExportPercentage(option.submittedPercent),
        pollExportPercentage(option.eligiblePercent),
      );
    }
    addRow('Outcome', projection.outcome.kind);
    if (projection.outcome.kind === 'winner')
      addRow('Winner', projection.outcome.label);
    if (projection.outcome.kind === 'tie')
      addRow('Tied leaders', projection.outcome.labels.join('; '));
    addRow('Section', 'Named responses');
    addRow(
      'Column',
      'Named response',
      null,
      null,
      null,
      'Unit',
      'Representative',
      'Selections',
    );
    const optionLabels = new Map(
      (exportData.options ?? []).map(({ id, label }) => [id, label]),
    );
    for (const response of exportData.responses ?? []) {
      addRow(
        'Response',
        null,
        null,
        null,
        null,
        response.unitLabel,
        response.representativeName,
        response.optionIds
          .map((optionId) => optionLabels.get(optionId))
          .filter((label): label is string => label !== undefined)
          .join('; '),
      );
    }
    if (exportData.responses === null)
      addRow('Named responses', 'No longer retained');
  } else {
    addRow('Section', 'Election results');
    addRow(
      'Column',
      'Office and candidate',
      'Selections',
      'Submitted share',
      'Eligible share',
    );
    for (const office of projection.offices) {
      for (const candidate of office.candidates) {
        addRow(
          'Candidate',
          `${office.name}: ${candidate.name}`,
          candidate.count,
          pollExportPercentage(candidate.submittedPercent),
          pollExportPercentage(candidate.eligiblePercent),
        );
      }
      addRow(
        'Candidate',
        `${office.name}: None of the above`,
        office.notaCount,
        pollExportPercentage(office.notaSubmittedPercent),
        pollExportPercentage(office.notaEligiblePercent),
      );
      addRow(`Outcome: ${office.name}`, office.outcome.kind);
      if (office.outcome.kind === 'winner')
        addRow(`Winner: ${office.name}`, office.outcome.name);
      if (office.outcome.kind === 'tie')
        addRow(`Tied leaders: ${office.name}`, office.outcome.names.join('; '));
    }
    addRow('Section', 'Separate submitted-voter roster');
    addRow(
      'Column',
      'Submitted voter',
      null,
      null,
      null,
      'Unit',
      'Representative',
    );
    for (const voter of exportData.roster ?? []) {
      addRow(
        'Voter',
        null,
        null,
        null,
        null,
        voter.unitLabel,
        voter.representativeName,
      );
    }
    if (exportData.roster === null)
      addRow('Voter roster', 'No longer retained');
  }
  return `\uFEFF${toCsv(
    [
      'Section',
      'Item',
      'Count',
      'Submitted share',
      'Eligible share',
      'Unit',
      'Representative',
      'Choices',
    ],
    rows,
  )}`;
}
