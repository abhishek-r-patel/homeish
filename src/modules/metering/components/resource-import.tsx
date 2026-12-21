// Preview, edit and atomically confirm up to 500 operational resource rows.
'use client';
import { useState, useTransition } from 'react';
import { Banner } from '@/components/ui/feedback';
import { Card } from '@/components/ui/record-display';
import { ModuleActionForm } from '@/components/ui/module-action-form';
import { TextAreaInput } from '@/components/ui/specialized-inputs';
import type { MeteringResourceImportPreview } from '@/modules/metering/server/resource-imports';
import type { MeteringActions } from './shared';
import { useMeteringCopy } from './shared';

const TEMPLATE =
  'source,local_date_time,kind,quantity,unit,reference\nMain tank,2026-12-19 09:00,level,600,litre,shift-check';

export function MeteringResourceImport({
  actions,
}: {
  actions: MeteringActions;
}) {
  const { t, translateFeedback } = useMeteringCopy();
  const [csv, setCsv] = useState('');
  const [preview, setPreview] = useState<
    (MeteringResourceImportPreview & { previewedAt: string }) | null
  >(null);
  const [error, setError] = useState('');
  const [pending, startTransition] = useTransition();

  function previewCsv() {
    setError('');
    startTransition(async () => {
      const result = await actions.previewResourceImport({ csv });
      if (!result.ok) {
        setError(translateFeedback(result.message));
        setPreview(null);
        return;
      }
      setPreview(result.data ?? null);
    });
  }

  return (
    <Card
      title={t('Resource CSV Import')}
      description={t(
        'Preview every row. Correct the CSV, recheck and save all rows together without retaining the original file.',
      )}
    >
      <TextAreaInput
        id="metering-resource-csv"
        label={t('Resource CSV')}
        rows={7}
        value={csv}
        onChange={(event) => {
          setCsv(event.currentTarget.value);
          setPreview(null);
          setError('');
        }}
        maxLength={512 * 1024}
        placeholder={TEMPLATE}
      />
      <div className="flex flex-wrap gap-space-3">
        <button
          type="button"
          className="inline-flex min-h-12 items-center justify-center rounded-md bg-surface-strong px-space-4 text-body font-semibold text-ink"
          disabled={pending || csv.trim().length === 0}
          onClick={previewCsv}
        >
          {pending ? t('Checking…') : t('Preview and recheck')}
        </button>
        <button
          type="button"
          className="inline-flex min-h-12 items-center text-brand underline"
          onClick={() => {
            setCsv(TEMPLATE);
            setPreview(null);
          }}
        >
          {t('Use example')}
        </button>
      </div>
      {error ? (
        <Banner tone="danger" title={t('Could not preview CSV')}>
          {error}
        </Banner>
      ) : null}
      {preview ? (
        <>
          <Banner
            tone={preview.issues.length ? 'warning' : 'success'}
            title={t('{ready} ready · {errors} errors · 0 saved', {
              ready: preview.rows.length,
              errors: preview.issues.length,
            })}
          >
            {preview.issues.length
              ? t(
                  'Correct every listed row and preview again. Nothing was saved.',
                )
              : t(
                  'Every current row is ready. Confirmation will save all or none.',
                )}
          </Banner>
          {preview.issues.length ? (
            <ul
              className="grid gap-space-2 rounded-md border border-warning bg-surface p-space-4 text-body"
              aria-label={t('CSV errors')}
            >
              {preview.issues.map((issue, index) => (
                <li key={`${issue.rowNumber}-${issue.field}-${index}`}>
                  {t('Row {row}, {field}: {message}', {
                    row: issue.rowNumber,
                    field: issue.field,
                    message: issue.message,
                  })}
                </li>
              ))}
            </ul>
          ) : (
            <ModuleActionForm
              action={actions.confirmResourceImport}
              idempotent
              submitLabel={t('Confirm {count} Rows', {
                count: preview.rows.length,
              })}
              input={(_, clientRequestId) => ({
                csv,
                previewedAt: preview.previewedAt,
                clientRequestId,
              })}
            >
              <p className="text-caption text-ink-muted">
                {t(
                  'Confirmation checks live history again and does not create bills, charges or payments.',
                )}
              </p>
            </ModuleActionForm>
          )}
        </>
      ) : null}
    </Card>
  );
}
