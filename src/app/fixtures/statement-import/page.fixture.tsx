// Exercise P78 import, matching and close review states without financial writes.
'use client';

import type { ModuleFormAction } from '@/components/ui/module-action-form';
import { Card } from '@/components/ui/record-display';
import { CloseReview } from '@/modules/expense/components/close-review';
import { StatementImport } from '@/modules/expense/components/statement-import';
import { StatementMatching } from '@/modules/expense/components/statement-matching';

const success: ModuleFormAction = async () => ({
  ok: true,
  message: 'Synthetic P78 action saved.',
});
const accountId = '11111111-1111-4111-8111-111111111111';
const itemId = '22222222-2222-4222-8222-222222222222';
const entryId = '33333333-3333-4333-8333-333333333333';

export default function StatementImportFixturePage() {
  return (
    <main className="grid min-w-0 gap-space-5 p-space-4">
      <h1 className="text-title font-semibold">P78 Bank Review</h1>
      <Card title="P78 Statement Import">
        <StatementImport
          accountId={accountId}
          confirmAction={success}
          layouts={[]}
          saveAction={success}
        />
      </Card>
      <Card title="P78 Statement Matching">
        <StatementMatching
          accountId={accountId}
          allocateAction={success}
          canManage
          candidates={{
            items: [
              {
                id: itemId,
                statement_date: '2026-11-10',
                direction: 'in',
                amount_paise: 1000000,
                remaining_paise: 1000000,
                reference: 'UTR-SYNTH',
                party: 'Synthetic payer',
                is_old: false,
                state: 'unmatched',
              },
            ],
            entries: [
              {
                id: entryId,
                entry_date: '2026-11-10',
                direction: 'in',
                amount_paise: 1000000,
                remaining_paise: 1000000,
                reference: 'UTR-SYNTH',
                counterparty: 'Synthetic payer',
                voucher_no: 'RV/2026-27/1',
                needs_review: false,
              },
            ],
            allocations: [],
          }}
          undoAction={success}
        />
      </Card>
      <Card title="P78 Close Review">
        <CloseReview
          canManage
          checks={{
            month: '2026-11-01',
            month_end: '2026-11-30',
            month_closed: false,
            accounts: [
              {
                account_id: accountId,
                account: 'Synthetic Bank',
                account_type: 'bank',
                book_balance_paise: 12000000,
                bank_balance_paise: 11800000,
                difference_paise: 200000,
                availability: 'available',
              },
            ],
            opening_checks: [],
            cash: {
              availability: 'unavailable',
              latest_difference_paise: null,
            },
            advances: { availability: 'disabled', amount_paise: null },
            held_deposits: { availability: 'disabled', amount_paise: null },
            funds: { availability: 'disabled', exception_count: null },
            unpaid_suppliers: {
              availability: 'available',
              amount_paise: 500000,
            },
            exceptions: [
              {
                code: 'account_difference',
                label: 'Account difference: Synthetic Bank',
                account_id: accountId,
                amount_paise: 200000,
              },
            ],
          }}
          financialYearStart="2026-04-01"
          month="2026-11-01"
          publishAction={success}
          releases={[]}
          reviews={[]}
          withdrawAction={success}
          yearAction={success}
        />
      </Card>
    </main>
  );
}
