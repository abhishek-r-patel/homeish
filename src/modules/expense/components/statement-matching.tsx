// Explain and confirm partial or grouped P78B statement allocations.
'use client';

import { useId, useState } from 'react';
import { Banner } from '@/components/ui/feedback';
import { Button } from '@/components/ui/button';
import {
  ModuleActionForm,
  type ModuleFormAction,
} from '@/components/ui/module-action-form';
import { SelectInput } from '@/components/ui/select-input';
import { AmountInput } from '@/components/ui/specialized-inputs';
import { useUiTranslator } from '@/components/ui/language';
import { formatLocalizedCurrency } from '@/core/i18n/format';
import { rupeesFromPaise } from '@/modules/billing/schemas/validation';
import {
  allocateStatementMatchesAction,
  undoStatementAllocationAction,
} from '@/modules/expense/actions/period-actions';

type MatchCandidate = {
  items: {
    id: string;
    statement_date: string;
    direction: 'in' | 'out';
    amount_paise: number;
    remaining_paise: number;
    reference: string | null;
    party: string | null;
    is_old: boolean;
    state: 'unmatched' | 'partial' | 'matched';
  }[];
  entries: {
    id: string;
    entry_date: string;
    direction: 'in' | 'out';
    amount_paise: number;
    remaining_paise: number;
    reference: string | null;
    counterparty: string;
    voucher_no: string;
    needs_review: boolean;
  }[];
  allocations: {
    id: string;
    statement_item_id: string;
    book_entry_id: string;
    amount_paise: number;
    created_at: string;
    evidence_kind: 'ordinary' | 'later_evidence';
    undone_at: string | null;
    undo_reason: string | null;
  }[];
};
type PendingAllocation = {
  key: string;
  statementItemId: string;
  bookEntryId: string;
  amountRupees: string;
};

export function StatementMatching({
  accountId,
  candidates,
  canManage,
  allocateAction = allocateStatementMatchesAction,
  undoAction = undoStatementAllocationAction,
}: {
  accountId: string;
  candidates: MatchCandidate;
  canManage: boolean;
  allocateAction?: ModuleFormAction;
  undoAction?: ModuleFormAction;
}) {
  const { locale, translate: t } = useUiTranslator();
  const id = useId();
  const [pending, setPending] = useState<PendingAllocation[]>([]);
  const money = (value: number) =>
    formatLocalizedCurrency(value, locale ?? 'en');
  const itemName = (itemId: string) => {
    const item = candidates.items.find((candidate) => candidate.id === itemId);
    return item
      ? `${item.statement_date} · ${item.reference ?? item.party ?? t('Statement')} · ${money(item.remaining_paise)} ${t('remaining')}`
      : t('Choose statement item');
  };
  const entryName = (entryId: string) => {
    const entry = candidates.entries.find(
      (candidate) => candidate.id === entryId,
    );
    return entry
      ? `${entry.voucher_no} · ${entry.counterparty} · ${money(entry.remaining_paise)} ${t('remaining')}`
      : t('Choose book entry');
  };

  function addRow() {
    setPending((current) => [
      ...current,
      {
        key: crypto.randomUUID(),
        statementItemId: '',
        bookEntryId: '',
        amountRupees: '',
      },
    ]);
  }

  return (
    <div className="grid min-w-0 gap-space-5">
      <Banner tone="info" title={t('Evidence Only')}>
        {t(
          'Matching explains money already on the statement and in the books. It never assigns a household, posts a payment or moves money.',
        )}
      </Banner>
      {candidates.items.length === 0 ? (
        <p>{t('Every statement item is matched or cancelled.')}</p>
      ) : (
        <ul className="grid min-w-0 gap-space-3">
          {candidates.items.map((item) => {
            const exact = candidates.entries.filter(
              (entry) =>
                entry.direction === item.direction &&
                entry.remaining_paise === item.remaining_paise,
            );
            return (
              <li
                className="grid min-w-0 gap-space-2 rounded-md border border-rule p-space-3"
                key={item.id}
              >
                <p className="font-semibold">
                  {item.statement_date}
                  {item.reference ? ` · ${item.reference}` : ''}
                  {item.party ? ` · ${item.party}` : ''}
                </p>
                <p>
                  {t('Original')} {money(item.amount_paise)} · {t('Remaining')}{' '}
                  {money(item.remaining_paise)} · {t(item.state)}
                  {item.is_old ? ` · ${t('Older than 30 days')}` : ''}
                </p>
                {exact.length ? (
                  <p className="text-caption text-ink-muted">
                    {exact.length === 1
                      ? t('Suggested exact candidate: {voucher}', {
                          voucher: exact[0]!.voucher_no,
                        })
                      : t(
                          '{count} competing exact candidates. Choose explicitly.',
                          { count: exact.length },
                        )}
                  </p>
                ) : (
                  <p className="text-caption text-ink-muted">
                    {t(
                      'No exact amount suggestion. A deliberate partial or grouped match may explain the difference.',
                    )}
                  </p>
                )}
                <a
                  className="text-brand underline"
                  href={`/admin/expenses?${new URLSearchParams({
                    account: accountId,
                    entryKind: item.direction === 'in' ? 'income' : 'expense',
                    entryDate: item.statement_date,
                    entryParty: item.party ?? '',
                    entryAmount: rupeesFromPaise(item.remaining_paise),
                    entryReference: item.reference ?? '',
                  })}`}
                >
                  {t(
                    item.direction === 'in'
                      ? 'Open Income Form with These Details'
                      : 'Open Expense Form with These Details',
                  )}
                </a>
              </li>
            );
          })}
        </ul>
      )}
      {canManage ? (
        <ModuleActionForm
          action={allocateAction}
          idempotent
          submitLabel={t('Confirm Selected Evidence Links')}
          confirmMessage={t(
            'Confirm these allocations? Recheck the remainders because another administrator may have matched them.',
          )}
          confirmVariant="primary"
          submitDisabled={
            pending.length === 0 ||
            pending.some(
              (row) =>
                !row.statementItemId || !row.bookEntryId || !row.amountRupees,
            )
          }
          input={() => ({
            accountId,
            allocations: pending.map((row) => ({
              statementItemId: row.statementItemId,
              bookEntryId: row.bookEntryId,
              amountRupees: row.amountRupees,
            })),
          })}
          onSaved={() => setPending([])}
        >
          <div className="grid gap-space-3">
            <p className="text-caption text-ink-muted">
              {t(
                'A single confirmation may include partial, grouped or many-to-many links. Amounts cannot exceed either live remainder.',
              )}
            </p>
            {pending.map((row, index) => (
              <div
                className="grid min-w-0 gap-space-3 rounded-md border border-rule p-space-3 wide:grid-cols-[1fr_1fr_12rem_auto]"
                key={row.key}
              >
                <SelectInput
                  id={`${id}-item-${row.key}`}
                  label={t('Statement Item')}
                  value={row.statementItemId}
                  onChange={(event) =>
                    setPending((current) =>
                      current.map((item) =>
                        item.key === row.key
                          ? { ...item, statementItemId: event.target.value }
                          : item,
                      ),
                    )
                  }
                  options={[
                    { value: '', label: t('Choose statement item') },
                    ...candidates.items.map((item) => ({
                      value: item.id,
                      label: itemName(item.id),
                    })),
                  ]}
                />
                <SelectInput
                  id={`${id}-entry-${row.key}`}
                  label={t('Book Entry')}
                  value={row.bookEntryId}
                  onChange={(event) =>
                    setPending((current) =>
                      current.map((item) =>
                        item.key === row.key
                          ? { ...item, bookEntryId: event.target.value }
                          : item,
                      ),
                    )
                  }
                  options={[
                    { value: '', label: t('Choose book entry') },
                    ...candidates.entries
                      .filter((entry) => {
                        const statement = candidates.items.find(
                          (item) => item.id === row.statementItemId,
                        );
                        return (
                          !statement || statement.direction === entry.direction
                        );
                      })
                      .map((entry) => ({
                        value: entry.id,
                        label: `${entryName(entry.id)}${entry.needs_review ? ` · ${t('Reversal needs review')}` : ''}`,
                      })),
                  ]}
                />
                <AmountInput
                  id={`${id}-amount-${row.key}`}
                  label={t('Allocated Amount')}
                  value={row.amountRupees}
                  onChange={(event) =>
                    setPending((current) =>
                      current.map((item) =>
                        item.key === row.key
                          ? { ...item, amountRupees: event.target.value }
                          : item,
                      ),
                    )
                  }
                />
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() =>
                    setPending((current) =>
                      current.filter((_, rowIndex) => rowIndex !== index),
                    )
                  }
                >
                  {t('Remove')}
                </Button>
              </div>
            ))}
            <Button type="button" variant="secondary" onClick={addRow}>
              {t('Add Allocation')}
            </Button>
          </div>
        </ModuleActionForm>
      ) : null}

      <div className="flex flex-wrap gap-space-3">
        <a
          className="min-h-12 content-center rounded-md border border-rule px-space-4"
          href="/admin/expenses"
        >
          {t('Record Missing Expense or Income')}
        </a>
        <p className="content-center text-caption text-ink-muted">
          {t(
            'Post it through the normal review first, then return here to match the posted entry.',
          )}
        </p>
      </div>

      <div className="grid gap-space-3">
        <h3 className="font-semibold">{t('Match History')}</h3>
        {candidates.allocations.length === 0 ? (
          <p>{t('No evidence links yet.')}</p>
        ) : (
          candidates.allocations.map((allocation) => (
            <details
              className="rounded-md border border-rule p-space-3"
              key={allocation.id}
            >
              <summary className="min-h-12 cursor-pointer content-center">
                {money(allocation.amount_paise)}
                {allocation.evidence_kind === 'later_evidence'
                  ? ` · ${t('Later evidence')}`
                  : ''}
                {allocation.undone_at
                  ? ` · ${t('Undone')}`
                  : ` · ${t('Active')}`}
              </summary>
              {allocation.undo_reason ? (
                <p>
                  {t('Undo reason: {reason}', {
                    reason: allocation.undo_reason,
                  })}
                </p>
              ) : canManage ? (
                <ModuleActionForm
                  action={undoAction}
                  submitLabel={t('Undo Match')}
                  confirmMessage={t(
                    'Undo this evidence link? The financial records and statement item remain unchanged.',
                  )}
                  confirmReason={{
                    field: 'reason',
                    label: t('Reason for Undoing'),
                    maxLength: 500,
                  }}
                  input={(data) => ({
                    allocationId: allocation.id,
                    reason: data.get('reason'),
                  })}
                >
                  {null}
                </ModuleActionForm>
              ) : null}
            </details>
          ))
        )}
      </div>
    </div>
  );
}
