// Render resident pre-approval cards and visitor history.
'use client';

import {
  cancelVisitorPreApprovalAction,
  recordVisitorPreApprovalShareAction,
} from '@/app/(resident)/visitors/actions';
import { useUiTranslator } from '@/components/ui/language';
import { Card } from '@/components/ui/record-display';
import type { VisitorEntry, VisitorPreApproval } from '../schemas/visitor';
import { VisitorActionForm } from './action-form';
import { GuestPassShare } from './guest-pass-share';

export function ResidentVisitorHistory({
  entries,
  approvalCards,
  society,
}: {
  entries: VisitorEntry[];
  approvalCards: { approval: VisitorPreApproval; qrCode: string | null }[];
  society: { name: string; timezone: string };
}) {
  const { translate: t } = useUiTranslator();
  return (
    <>
      <Card title={t('Pre-approvals')}>
        {approvalCards.length ? (
          <ul className="grid gap-space-3">
            {approvalCards.map(({ approval, qrCode }) => (
              <li
                className="grid gap-space-2 rounded-md border border-rule p-space-4"
                key={approval.id}
              >
                <h2 className="text-body-strong">{approval.visitor_name}</h2>
                {qrCode &&
                approval.status === 'active' &&
                !approval.is_expired ? (
                  <GuestPassShare
                    action={recordVisitorPreApprovalShareAction}
                    details={{
                      id: approval.id,
                      code: approval.code,
                      societyName: society.name,
                      timezone: society.timezone,
                      validFrom: approval.valid_from,
                      validTo: approval.valid_to,
                      visitorName: approval.visitor_name,
                    }}
                    qrCode={qrCode}
                  />
                ) : (
                  <p className="font-mono text-title font-semibold tracking-widest">
                    {approval.code}
                  </p>
                )}
                <p className="text-caption text-ink-muted">
                  {approval.is_expired
                    ? t('Expired')
                    : approval.status === 'active'
                      ? t('Active')
                      : approval.status === 'used'
                        ? t('Used')
                        : t('Cancelled')}
                </p>
                {approval.status === 'active' ? (
                  <VisitorActionForm action={cancelVisitorPreApprovalAction}>
                    <input
                      name="approvalId"
                      type="hidden"
                      value={approval.id}
                    />
                    <button
                      className="min-h-11 rounded-md border border-rule-strong px-space-3 font-semibold"
                      type="submit"
                    >
                      {t('Cancel')}
                    </button>
                  </VisitorActionForm>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-body text-ink-muted">
            {t('You have no visitor pre-approvals.')}
          </p>
        )}
      </Card>

      <Card title={t('Visitor history')}>
        {entries.length ? (
          <ol className="grid gap-space-3">
            {entries.map((entry) => (
              <li
                className="rounded-md border border-rule p-space-3"
                key={entry.id}
              >
                <p className="text-body-strong">{entry.visitor_name}</p>
                <p className="text-caption text-ink-muted">
                  {entry.purpose} · {entry.status}
                </p>
              </li>
            ))}
          </ol>
        ) : (
          <p className="text-body text-ink-muted">
            {t('No visitor history yet.')}
          </p>
        )}
      </Card>
    </>
  );
}
