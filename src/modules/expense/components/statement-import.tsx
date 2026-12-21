// Review local CSV or selectable-text PDF statement rows before atomic confirmation.
'use client';

import { useEffect, useId, useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { useUiTranslator } from '@/components/ui/language';
import {
  ModuleActionForm,
  type ModuleFormAction,
} from '@/components/ui/module-action-form';
import { SelectInput } from '@/components/ui/select-input';
import { AmountInput } from '@/components/ui/specialized-inputs';
import { TextInput } from '@/components/ui/text-input';
import { formatLocalizedCurrency } from '@/core/i18n/format';
import {
  confirmStatementRowsAction,
  saveStatementLayoutAction,
} from '@/modules/expense/actions/period-actions';
import { parseStatementAmount } from '@/modules/expense/schemas/statement-import';
import {
  fingerprintStatementRows,
  MAX_STATEMENT_BYTES,
  previewCsvStatement,
  sha256Fingerprint,
  statementConfirmInputSchema,
  type StatementMapping,
  type StatementPreviewRow,
  type StatementReviewedRow,
} from '@/modules/expense/schemas/statement-import';
import { extractStatementPdf, StatementPdfError } from './statement-pdf';

type SavedLayout = {
  id: string;
  name: string;
  format: 'csv' | 'pdf';
  version: number;
  mapping: StatementMapping;
};

const DEFAULT_MAPPING: StatementMapping = {
  dateColumn: 'Date',
  dateFormat: 'dmy',
  amountMode: 'debit_credit',
  debitColumn: 'Debit',
  creditColumn: 'Credit',
  referenceColumn: 'Reference',
  partyColumn: 'Narration',
  balanceColumn: 'Balance',
  hasHeader: true,
};
const fieldClass =
  'min-h-12 min-w-0 rounded-md border border-rule-strong bg-surface px-space-3';

export function StatementImport({
  accountId,
  layouts,
  saveAction = saveStatementLayoutAction,
  confirmAction = confirmStatementRowsAction,
}: {
  accountId: string;
  layouts: readonly SavedLayout[];
  saveAction?: ModuleFormAction;
  confirmAction?: ModuleFormAction;
}) {
  const { locale, translate: t } = useUiTranslator();
  const id = useId();
  const [mapping, setMapping] = useState<StatementMapping>(
    layouts[0]?.mapping ?? DEFAULT_MAPPING,
  );
  const [format, setFormat] = useState<'csv' | 'pdf'>(
    layouts[0]?.format ?? 'csv',
  );
  const [layoutId, setLayoutId] = useState<string | null>(
    layouts[0]?.id ?? null,
  );
  const [layoutName, setLayoutName] = useState('');
  const [rows, setRows] = useState<StatementPreviewRow[]>([]);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [duplicateReasons, setDuplicateReasons] = useState<
    Record<number, string>
  >({});
  const [fileFingerprint, setFileFingerprint] = useState<string | null>(null);
  const [pageCount, setPageCount] = useState(0);
  const [password, setPassword] = useState('');
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<string | null>(null);
  const [pdfControls, setPdfControls] = useState({
    opening: '',
    credits: '',
    debits: '',
    closing: '',
  });

  useEffect(
    () => () => {
      setRows([]);
      setPassword('');
      setPendingFile(null);
    },
    [],
  );

  const validRows = rows.filter(
    (row) =>
      row.statementDate &&
      row.direction &&
      row.amountPaise !== null &&
      row.amountPaise > 0 &&
      row.rowFingerprint,
  );
  const selectedRows = rows.filter((row) => selected.has(row.sourceRow));
  const selectedIn = selectedRows
    .filter((row) => row.direction === 'in')
    .reduce((total, row) => total + (row.amountPaise ?? 0), 0);
  const selectedOut = selectedRows
    .filter((row) => row.direction === 'out')
    .reduce((total, row) => total + (row.amountPaise ?? 0), 0);
  const excludedRows = rows.length - selectedRows.length;
  const excludedIn = rows
    .filter((row) => !selected.has(row.sourceRow) && row.direction === 'in')
    .reduce((total, row) => total + (row.amountPaise ?? 0), 0);
  const excludedOut = rows
    .filter((row) => !selected.has(row.sourceRow) && row.direction === 'out')
    .reduce((total, row) => total + (row.amountPaise ?? 0), 0);
  const mappingId = useMemo(
    () => layouts.find((layout) => layout.id === layoutId)?.id ?? '',
    [layoutId, layouts],
  );

  function chooseLayout(value: string) {
    const layout = layouts.find((item) => item.id === value);
    setLayoutId(layout?.id ?? null);
    if (layout) {
      setMapping(layout.mapping);
      setFormat(layout.format);
    }
    clearPreview();
  }

  function updateMapping<K extends keyof StatementMapping>(
    key: K,
    value: StatementMapping[K],
  ) {
    setMapping((current) => ({ ...current, [key]: value }));
    clearPreview();
  }

  function clearPreview() {
    setRows([]);
    setSelected(new Set());
    setFileFingerprint(null);
    setPageCount(0);
    setError(null);
    setPassword('');
    setPendingFile(null);
  }

  async function readFile(file: File, suppliedPassword = '') {
    clearPreview();
    setConfirmation(null);
    if (file.size > MAX_STATEMENT_BYTES) {
      setError(t('Choose a file that is 10 MiB or smaller.'));
      return;
    }
    setBusy(true);
    setPendingFile(file);
    try {
      const fingerprint = await sha256Fingerprint(await file.arrayBuffer());
      let preview: StatementPreviewRow[];
      if (format === 'csv') {
        preview = previewCsvStatement(await file.text(), mapping).rows;
        setPageCount(0);
      } else {
        const extracted = await extractStatementPdf(
          file,
          mapping,
          suppliedPassword,
        );
        preview = extracted.rows;
        setPageCount(extracted.pageCount);
      }
      preview = await fingerprintStatementRows(preview);
      setRows(preview);
      setSelected(
        new Set(
          preview
            .filter(
              (row) =>
                row.statementDate &&
                row.direction &&
                row.amountPaise !== null &&
                row.amountPaise > 0 &&
                row.rowFingerprint,
            )
            .map((row) => row.sourceRow),
        ),
      );
      setFileFingerprint(fingerprint);
      setPassword('');
      setPendingFile(null);
    } catch (caught) {
      if (caught instanceof StatementPdfError) setError(caught.message);
      else
        setError(
          caught instanceof Error
            ? caught.message
            : t('The statement could not be read.'),
        );
    } finally {
      setBusy(false);
    }
  }

  function reviewedRows(): StatementReviewedRow[] {
    return selectedRows.map((row) => ({
      statementDate: row.statementDate ?? '',
      reference: row.reference,
      party: row.party,
      direction: row.direction ?? 'out',
      amountPaise: row.amountPaise ?? 0,
      sourcePage: row.sourcePage,
      sourceRow: row.sourceRow,
      runningBalancePaise: row.runningBalancePaise,
      rowFingerprint: row.rowFingerprint ?? '',
      verifiedTransactionId: row.verifiedTransactionId,
      duplicateReason: duplicateReasons[row.sourceRow]?.trim() || null,
    }));
  }

  function controls() {
    return {
      pageCount,
      sourceRowCount: rows.length,
      openingBalancePaise:
        format === 'pdf' ? parseStatementAmount(pdfControls.opening) : null,
      creditControlPaise:
        format === 'pdf'
          ? Math.abs(parseStatementAmount(pdfControls.credits) ?? 0)
          : null,
      debitControlPaise:
        format === 'pdf'
          ? Math.abs(parseStatementAmount(pdfControls.debits) ?? 0)
          : null,
      closingBalancePaise:
        format === 'pdf' ? parseStatementAmount(pdfControls.closing) : null,
    };
  }

  const saveDisabled = layoutName.trim().length < 2;
  const canConfirm =
    Boolean(fileFingerprint) &&
    validRows.length > 0 &&
    !busy &&
    selectedRows.length > 0 &&
    selectedRows.every(
      (row) =>
        row.statementDate &&
        row.direction &&
        row.amountPaise !== null &&
        row.amountPaise > 0 &&
        row.rowFingerprint,
    );

  return (
    <div className="grid min-w-0 gap-space-5">
      <p className="text-caption text-ink-muted">
        {t(
          'Read this file only in this browser. Homeish never uploads the statement or stores its password, file name or full narration.',
        )}
      </p>
      <ModuleActionForm
        action={saveAction}
        idempotent
        submitLabel={t('Save Mapping for This Account')}
        submitDisabled={saveDisabled}
        refresh={false}
        input={(_, clientRequestId) => ({
          accountId,
          name: layoutName,
          format,
          mapping,
          clientRequestId,
        })}
      >
        <div className="grid min-w-0 gap-space-3 medium:grid-cols-2">
          <label className="grid min-w-0 gap-space-1">
            {t('Saved Mapping')}
            <select
              className={fieldClass}
              onChange={(event) => chooseLayout(event.target.value)}
              value={mappingId}
            >
              <option value="">{t('New mapping')}</option>
              {layouts.map((layout) => (
                <option key={layout.id} value={layout.id}>
                  {layout.name} · {t(layout.format === 'csv' ? 'CSV' : 'PDF')} ·{' '}
                  {t('Version {version}', { version: layout.version })}
                </option>
              ))}
            </select>
          </label>
          <TextInput
            id={`${id}-layout-name`}
            label={t('Mapping Name')}
            maxLength={120}
            onChange={(event) => setLayoutName(event.target.value)}
            value={layoutName}
          />
          <SelectInput
            id={`${id}-format`}
            label={t('File Format')}
            value={format}
            onChange={(event) => {
              setFormat(event.target.value as 'csv' | 'pdf');
              clearPreview();
            }}
            options={[
              { value: 'csv', label: t('CSV') },
              { value: 'pdf', label: t('Selectable-text PDF') },
            ]}
          />
          <SelectInput
            id={`${id}-date-format`}
            label={t('Date Format')}
            value={mapping.dateFormat}
            onChange={(event) =>
              updateMapping(
                'dateFormat',
                event.target.value as StatementMapping['dateFormat'],
              )
            }
            options={[
              { value: 'dmy', label: t('Day / Month / Year') },
              { value: 'ymd', label: t('Year / Month / Day') },
              { value: 'mdy', label: t('Month / Day / Year') },
            ]}
          />
          <TextInput
            id={`${id}-date-column`}
            label={t('Date Column')}
            value={mapping.dateColumn}
            onChange={(event) =>
              updateMapping('dateColumn', event.target.value)
            }
            required
          />
          <SelectInput
            id={`${id}-amount-mode`}
            label={t('Amount Columns')}
            value={mapping.amountMode}
            onChange={(event) =>
              updateMapping(
                'amountMode',
                event.target.value as StatementMapping['amountMode'],
              )
            }
            options={[
              { value: 'debit_credit', label: t('Debit and Credit') },
              { value: 'signed', label: t('One Signed Amount') },
            ]}
          />
          {mapping.amountMode === 'signed' ? (
            <TextInput
              id={`${id}-amount-column`}
              label={t('Signed Amount Column')}
              value={mapping.amountColumn ?? ''}
              onChange={(event) =>
                updateMapping('amountColumn', event.target.value)
              }
            />
          ) : (
            <>
              <TextInput
                id={`${id}-debit-column`}
                label={t('Debit Column')}
                value={mapping.debitColumn ?? ''}
                onChange={(event) =>
                  updateMapping('debitColumn', event.target.value)
                }
              />
              <TextInput
                id={`${id}-credit-column`}
                label={t('Credit Column')}
                value={mapping.creditColumn ?? ''}
                onChange={(event) =>
                  updateMapping('creditColumn', event.target.value)
                }
              />
            </>
          )}
          <TextInput
            id={`${id}-reference-column`}
            label={t('Reference Column')}
            value={mapping.referenceColumn ?? ''}
            onChange={(event) =>
              updateMapping('referenceColumn', event.target.value)
            }
          />
          <TextInput
            id={`${id}-party-column`}
            label={t('Party or Narration Column')}
            value={mapping.partyColumn ?? ''}
            onChange={(event) =>
              updateMapping('partyColumn', event.target.value)
            }
          />
          <TextInput
            id={`${id}-balance-column`}
            label={t('Running Balance Column')}
            value={mapping.balanceColumn ?? ''}
            onChange={(event) =>
              updateMapping('balanceColumn', event.target.value)
            }
          />
          <label className="flex min-h-12 items-center gap-space-2">
            <input
              checked={mapping.hasHeader}
              onChange={(event) =>
                updateMapping('hasHeader', event.target.checked)
              }
              type="checkbox"
            />
            {t('The first row contains column names')}
          </label>
        </div>
      </ModuleActionForm>

      <div className="grid min-w-0 gap-space-3 rounded-md border border-rule p-space-3">
        {confirmation ? <p role="status">{t(confirmation)}</p> : null}
        <label className="grid gap-space-1">
          {t('Statement File')}
          <input
            accept={format === 'csv' ? '.csv,text/csv' : '.pdf,application/pdf'}
            className={fieldClass}
            disabled={busy}
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void readFile(file);
            }}
            type="file"
          />
        </label>
        <p className="text-caption text-ink-muted">
          {t(
            'Maximum 10 MiB, 2,000 transaction rows and, for PDFs, 100 pages. Files are not uploaded or stored.',
          )}
        </p>
        {pendingFile ? (
          <div className="grid gap-space-2 medium:grid-cols-[1fr_auto] medium:items-end">
            <TextInput
              id={`${id}-password`}
              label={t('PDF Password (Local Only)')}
              name="statementPassword"
              onChange={(event) => setPassword(event.target.value)}
              type="password"
              value={password}
              autoComplete="off"
            />
            <Button
              type="button"
              onClick={() => void readFile(pendingFile, password)}
              disabled={busy}
            >
              {t('Try Password')}
            </Button>
          </div>
        ) : null}
        {busy ? (
          <p role="status">{t('Reading selectable text locally…')}</p>
        ) : null}
        {error ? (
          <div role="alert" className="grid gap-space-2 text-danger">
            <p>{t(error)}</p>
            <Button type="button" variant="secondary" onClick={clearPreview}>
              {t('Cancel and Clear File')}
            </Button>
          </div>
        ) : null}
      </div>

      {rows.length ? (
        <ModuleActionForm
          action={confirmAction}
          idempotent
          submitLabel={t('Add Selected Rows to Statement')}
          confirmMessage={t(
            'Add exactly these reviewed rows? This does not post money, pay anyone or call the bank.',
          )}
          confirmVariant="primary"
          refresh={false}
          submitDisabled={!canConfirm}
          onSaved={(_, message) => {
            setConfirmation(message ?? 'Added to statement.');
            clearPreview();
          }}
          input={(_, clientRequestId) =>
            statementConfirmInputSchema.parse({
              accountId,
              layoutId,
              fileFingerprint,
              format,
              controls: controls(),
              rows: reviewedRows(),
              excludedRowCount: excludedRows,
              excludedInPaise: excludedIn,
              excludedOutPaise: excludedOut,
              clientRequestId,
            })
          }
        >
          <div className="grid gap-space-3">
            {format === 'pdf' ? (
              <>
                <p className="font-semibold">
                  {t('PDF controls · {pages} pages', { pages: pageCount })}
                </p>
                <div className="grid min-w-0 gap-space-3 medium:grid-cols-2 wide:grid-cols-4">
                  <AmountInput
                    id={`${id}-opening`}
                    label={t('Printed Opening Balance')}
                    value={pdfControls.opening}
                    onChange={(event) =>
                      setPdfControls((current) => ({
                        ...current,
                        opening: event.target.value,
                      }))
                    }
                    required
                  />
                  <AmountInput
                    id={`${id}-credits`}
                    label={t('Printed Credits')}
                    value={pdfControls.credits}
                    onChange={(event) =>
                      setPdfControls((current) => ({
                        ...current,
                        credits: event.target.value,
                      }))
                    }
                    required
                  />
                  <AmountInput
                    id={`${id}-debits`}
                    label={t('Printed Debits')}
                    value={pdfControls.debits}
                    onChange={(event) =>
                      setPdfControls((current) => ({
                        ...current,
                        debits: event.target.value,
                      }))
                    }
                    required
                  />
                  <AmountInput
                    id={`${id}-closing`}
                    label={t('Printed Closing Balance')}
                    value={pdfControls.closing}
                    onChange={(event) =>
                      setPdfControls((current) => ({
                        ...current,
                        closing: event.target.value,
                      }))
                    }
                    required
                  />
                </div>
                <p className="text-caption text-ink-muted">
                  {t(
                    'Confirmation is blocked unless opening + credits − debits equals closing.',
                  )}
                </p>
              </>
            ) : null}
            <p>
              {t(
                '{selected} selected in, {excluded} excluded. Selected money: {incoming} in and {outgoing} out.',
                {
                  selected: selectedRows.length,
                  excluded: excludedRows,
                  incoming: formatLocalizedCurrency(selectedIn, locale ?? 'en'),
                  outgoing: formatLocalizedCurrency(
                    selectedOut,
                    locale ?? 'en',
                  ),
                },
              )}
            </p>
            <div className="max-h-[32rem] overflow-auto rounded-md border border-rule">
              <table className="w-full min-w-max border-collapse text-caption">
                <thead>
                  <tr className="bg-surface">
                    <th className="sticky top-0 border-b border-rule p-space-2">
                      {t('Include')}
                    </th>
                    <th className="sticky top-0 border-b border-rule p-space-2 text-left">
                      {t('Source Line')}
                    </th>
                    <th className="sticky top-0 border-b border-rule p-space-2 text-left">
                      {t('Proposed Values')}
                    </th>
                    <th className="sticky top-0 border-b border-rule p-space-2 text-left">
                      {t('Why kept twice, if needed')}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr
                      className="border-b border-rule"
                      key={`${row.sourcePage}-${row.sourceRow}`}
                    >
                      <td className="p-space-2 text-center">
                        <input
                          aria-label={t('Include source row {row}', {
                            row: row.sourceRow,
                          })}
                          checked={selected.has(row.sourceRow)}
                          disabled={!row.statementDate || !row.direction}
                          onChange={(event) =>
                            setSelected((current) => {
                              const next = new Set(current);
                              if (event.target.checked) next.add(row.sourceRow);
                              else next.delete(row.sourceRow);
                              return next;
                            })
                          }
                          type="checkbox"
                        />
                      </td>
                      <td className="max-w-[28rem] p-space-2 align-top">
                        <span>
                          {t('Page {page}, line {row}', {
                            page: row.sourcePage,
                            row: row.sourceRow,
                          })}
                        </span>
                        <pre className="mt-space-1 whitespace-pre-wrap">
                          {row.sourceLine}
                        </pre>
                      </td>
                      <td className="p-space-2 align-top">
                        <p>
                          {row.statementDate ?? t('Invalid date')} ·{' '}
                          {row.direction === 'in'
                            ? t('Money in')
                            : row.direction === 'out'
                              ? t('Money out')
                              : t('Invalid amount')}{' '}
                          {row.amountPaise === null
                            ? ''
                            : formatLocalizedCurrency(
                                row.amountPaise,
                                locale ?? 'en',
                              )}
                        </p>
                        {row.runningBalancePaise === null ? null : (
                          <p>
                            {t('Balance')}{' '}
                            {formatLocalizedCurrency(
                              row.runningBalancePaise,
                              locale ?? 'en',
                            )}
                          </p>
                        )}
                        {row.warnings.length ? (
                          <ul className="text-danger">
                            {row.warnings.map((warning) => (
                              <li key={warning}>{t(warning)}</li>
                            ))}
                          </ul>
                        ) : null}
                      </td>
                      <td className="p-space-2 align-top">
                        <input
                          aria-label={t(
                            'Reason to keep source row {row} if similar',
                            { row: row.sourceRow },
                          )}
                          className={fieldClass}
                          maxLength={500}
                          onChange={(event) =>
                            setDuplicateReasons((current) => ({
                              ...current,
                              [row.sourceRow]: event.target.value,
                            }))
                          }
                          value={duplicateReasons[row.sourceRow] ?? ''}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </ModuleActionForm>
      ) : null}
    </div>
  );
}
