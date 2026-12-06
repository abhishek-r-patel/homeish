// Render P40 fund transfers and manual corpus records.
import { Card } from '@/components/ui/record-display';
import { formatLocalizedCurrency } from '@/core/i18n/format';
import type { Locale } from '@/core/i18n/locale';
import { translateMessage } from '@/core/i18n/messages';
import {
  ExpenseFundCorpusForm,
  ExpenseFundReceiptLinkForm,
} from '@/modules/expense/components/fund-corpus-forms';
import { localizedFundDate } from '@/modules/expense/components/fund-display';
import type {
  ExpenseFundCorpus,
  ExpenseFundTransfers,
  ExpenseFunds,
} from '@/modules/expense/components/fund-section-types';
import {
  ExpenseFundTransferForm,
  ExpenseFundTransferReverseForm,
  ExpenseFundTransferRuleForm,
} from '@/modules/expense/components/fund-transfer-forms';

export function FundAllocationRecordsSection({
  corpus,
  fundTransfers,
  locale,
  workspace,
}: {
  corpus: ExpenseFundCorpus;
  fundTransfers: ExpenseFundTransfers;
  locale: Locale;
  workspace: ExpenseFunds;
}) {
  const t = (source: string, values?: Record<string, string | number>) =>
    translateMessage(locale, source, values);
  return (
    <>
      <Card
        title={t('Transfers Between Funds')}
        description={t(
          'These transfers move allocation only. They never move bank money, create a bill or establish authority.',
        )}
      >
        <div className="grid gap-space-3">
          {fundTransfers.rules.length ? (
            fundTransfers.rules.map((rule) => (
              <div
                key={rule.id}
                className="rounded-md border border-rule p-space-3"
              >
                <p>
                  {rule.from_fund_name} → {rule.to_fund_name}
                  {rule.active ? '' : ` ${t('(inactive)')}`}
                </p>
                {fundTransfers.can_manage ? (
                  <details className="mt-space-2">
                    <summary className="min-h-12 cursor-pointer content-center">
                      {t('Edit Transfer Pair')}
                    </summary>
                    <div className="mt-space-3">
                      <ExpenseFundTransferRuleForm
                        key={rule.updated_at}
                        funds={workspace.funds}
                        rule={rule}
                      />
                    </div>
                  </details>
                ) : null}
              </div>
            ))
          ) : (
            <p>{t('No fund transfer pairs configured yet.')}</p>
          )}
        </div>
        {fundTransfers.can_manage ? (
          <>
            <details className="mt-space-3 rounded-md border border-rule p-space-3">
              <summary className="min-h-12 cursor-pointer content-center">
                {t('Add Transfer Pair')}
              </summary>
              <div className="mt-space-3">
                <ExpenseFundTransferRuleForm funds={workspace.funds} />
              </div>
            </details>
            {fundTransfers.rules.some((rule) => rule.active) ? (
              <details className="mt-space-3 rounded-md border border-rule p-space-3">
                <summary className="min-h-12 cursor-pointer content-center">
                  {t('Record Fund Allocation Transfer')}
                </summary>
                <div className="mt-space-3">
                  <ExpenseFundTransferForm
                    rules={fundTransfers.rules}
                    today={workspace.today}
                  />
                </div>
              </details>
            ) : null}
          </>
        ) : null}
        <ul className="mt-space-4 grid gap-space-3">
          {fundTransfers.transfers.map((transfer) => (
            <li
              key={transfer.id}
              className="grid gap-space-2 rounded-md border border-rule p-space-3"
            >
              <p className="flex flex-wrap justify-between gap-space-2 text-body-strong">
                <span>
                  {transfer.from_fund_name} → {transfer.to_fund_name}
                </span>
                <span>
                  {formatLocalizedCurrency(transfer.amount_paise, locale)}
                </span>
              </p>
              <p>
                {localizedFundDate(transfer.transfer_on, locale)} ·{' '}
                {transfer.decision_reference}
              </p>
              <p className="text-caption text-ink-muted">{transfer.reason}</p>
              {transfer.reverses_transfer_id ? (
                <p className="text-caption text-ink-muted">
                  {t('Reasoned reversal of an earlier allocation transfer.')}
                </p>
              ) : fundTransfers.can_manage ? (
                <details>
                  <summary className="min-h-12 cursor-pointer content-center">
                    {t('Reverse Allocation Transfer')}
                  </summary>
                  <div className="mt-space-3">
                    <ExpenseFundTransferReverseForm
                      transfer={transfer}
                      today={workspace.today}
                    />
                  </div>
                </details>
              ) : null}
            </li>
          ))}
        </ul>
      </Card>
      <Card
        title={t('Corpus Tracker')}
        description={t(
          'A manual tracker only. It does not create a bill, establish legal debt, give unit credit or block an NOC.',
        )}
      >
        {corpus.records.length ? (
          <ul className="grid gap-space-3">
            {corpus.records.map((record) => (
              <li
                key={record.id}
                className="grid gap-space-2 rounded-md border border-rule p-space-3"
              >
                <p className="text-body-strong">
                  {record.unit_label_snapshot} · {record.event_description}
                </p>
                <p>
                  {record.fund_name} ·{' '}
                  {localizedFundDate(record.event_on, locale)} ·{' '}
                  {record.decision_reference}
                </p>
                <dl className="grid gap-space-2 medium:grid-cols-3">
                  <div>
                    <dt className="text-caption text-ink-muted">
                      {t('Reported')}
                    </dt>
                    <dd>
                      {formatLocalizedCurrency(
                        record.reported_amount_paise,
                        locale,
                      )}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-caption text-ink-muted">
                      {t('Linked Receipts')}
                    </dt>
                    <dd>
                      {formatLocalizedCurrency(
                        record.linked_receipts_paise,
                        locale,
                      )}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-caption text-ink-muted">
                      {t('Remaining Tracker')}
                    </dt>
                    <dd>
                      {formatLocalizedCurrency(record.remaining_paise, locale)}
                    </dd>
                  </div>
                </dl>
                {record.concession_paise > 0 ? (
                  <p className="text-caption text-ink-muted">
                    {t('Concession {amount}: {reason}', {
                      amount: formatLocalizedCurrency(
                        record.concession_paise,
                        locale,
                      ),
                      reason: record.concession_reason ?? '',
                    })}
                  </p>
                ) : null}
                {corpus.can_manage ? (
                  <>
                    <details>
                      <summary className="min-h-12 cursor-pointer content-center">
                        {t('Edit Corpus Record')}
                      </summary>
                      <div className="mt-space-3">
                        <ExpenseFundCorpusForm
                          key={record.updated_at}
                          funds={workspace.funds}
                          units={corpus.units}
                          today={workspace.today}
                          record={record}
                        />
                      </div>
                    </details>
                    <details>
                      <summary className="min-h-12 cursor-pointer content-center">
                        {t('Link Accounts Receipt')}
                      </summary>
                      <div className="mt-space-3">
                        <ExpenseFundReceiptLinkForm
                          record={record}
                          receipts={corpus.eligible_receipts}
                        />
                      </div>
                    </details>
                  </>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <p>{t('No corpus records yet.')}</p>
        )}
        {corpus.can_manage ? (
          <details className="mt-space-3 rounded-md border border-rule p-space-3">
            <summary className="min-h-12 cursor-pointer content-center">
              {t('Add Corpus Record')}
            </summary>
            <div className="mt-space-3">
              <ExpenseFundCorpusForm
                funds={workspace.funds}
                units={corpus.units}
                today={workspace.today}
              />
            </div>
          </details>
        ) : null}
      </Card>
    </>
  );
}
