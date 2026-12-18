// Show pending cheque evidence and the separate handover, deposit and bank steps.
'use client';

import {
  clearBillingChequeAction,
  depositBillingChequeAction,
  receiveBillingChequeAction,
  requestBillingChequeReplacementAction,
  reviewBillingChequeReturnAction,
  markBillingChequeNotReceivedAction,
  previewBillingChequeMissedChargesAction,
  confirmBillingChequeMissedChargeAction,
} from '@/app/(admin)/admin/billing/actions';
import {
  reportBillingChequeAction,
  withdrawBillingChequeAction,
} from '@/app/(resident)/bills/actions';
import { Button } from '@/components/ui/button';
import { DatePicker } from '@/components/ui/date-time-inputs';
import { Banner, EmptyState } from '@/components/ui/feedback';
import { useUiTranslator } from '@/components/ui/language';
import { Card } from '@/components/ui/record-display';
import { SelectInput } from '@/components/ui/select-input';
import { AmountInput, TextAreaInput } from '@/components/ui/specialized-inputs';
import { TextInput } from '@/components/ui/text-input';
import type { BillingCheque } from '@/modules/billing/schemas/payment-validation';
import { useState } from 'react';
import { ActionResult, useBillingAction } from './action-state';
import { billingMoney } from './presentation';

type Unit = { id: string; number: string };

export function ChequeReview({
  canManage,
  canReport = false,
  cheques,
  today,
  units,
}: {
  canManage: boolean;
  canReport?: boolean;
  cheques: readonly BillingCheque[];
  today: string;
  units: readonly Unit[];
}) {
  const { translate: t } = useUiTranslator();
  const report = useBillingAction(reportBillingChequeAction);
  const directReceive = useBillingAction(receiveBillingChequeAction);
  const [unitId, setUnitId] = useState(units[0]?.id ?? '');
  const [amount, setAmount] = useState('');
  const [number, setNumber] = useState('');
  const [chequeDate, setChequeDate] = useState(today);
  const [handoverOn, setHandoverOn] = useState(today);
  const [clientRequestId, setClientRequestId] = useState(() =>
    crypto.randomUUID(),
  );
  return (
    <div className="grid gap-space-5">
      {canReport ? (
        <Card
          description={t(
            'A report has no receipt, fee effect or balance effect. Withdraw it before the society office records receipt.',
          )}
          title={t('Report Cheque')}
        >
          <form
            className="grid gap-space-4"
            onSubmit={(event) => {
              event.preventDefault();
              report.run(
                {
                  input: JSON.stringify({
                    unitId,
                    amountRupees: amount,
                    chequeNumber: number,
                    chequeDate,
                    clientRequestId,
                  }),
                },
                () => {
                  setAmount('');
                  setNumber('');
                  setClientRequestId(crypto.randomUUID());
                },
              );
            }}
          >
            <SelectInput
              id="cheque-report-unit"
              label={t('Unit')}
              onChange={(event) => setUnitId(event.currentTarget.value)}
              options={units.map((unit) => ({
                label: unit.number,
                value: unit.id,
              }))}
              value={unitId}
            />
            <AmountInput
              id="cheque-report-amount"
              label={t('Cheque Amount')}
              onChange={(event) => setAmount(event.currentTarget.value)}
              required
              value={amount}
            />
            <TextInput
              id="cheque-report-number"
              label={t('Cheque Number')}
              maxLength={30}
              onChange={(event) =>
                setNumber(event.currentTarget.value.toUpperCase())
              }
              required
              value={number}
            />
            <DatePicker
              id="cheque-report-date"
              label={t('Cheque Date')}
              max={today}
              onChange={setChequeDate}
              required
              value={chequeDate}
            />
            <ActionResult result={report.result} />
            <Button loading={report.pending} type="submit">
              {t('Report Cheque')}
            </Button>
          </form>
        </Card>
      ) : null}
      {canManage ? (
        <Card
          description={t(
            'Record an office handover before any deposit. This does not create a payment or receipt.',
          )}
          title={t('Receive Cheque Directly')}
        >
          <div className="grid gap-space-3">
            <SelectInput
              id="cheque-direct-unit"
              label={t('Unit')}
              onChange={(event) => setUnitId(event.currentTarget.value)}
              options={units.map((unit) => ({
                label: unit.number,
                value: unit.id,
              }))}
              value={unitId}
            />
            <AmountInput
              id="cheque-direct-amount"
              label={t('Cheque Amount')}
              onChange={(event) => setAmount(event.currentTarget.value)}
              value={amount}
            />
            <TextInput
              id="cheque-direct-number"
              label={t('Cheque Number')}
              maxLength={30}
              onChange={(event) =>
                setNumber(event.currentTarget.value.toUpperCase())
              }
              value={number}
            />
            <DatePicker
              id="cheque-direct-date"
              label={t('Cheque Date')}
              max={today}
              onChange={setChequeDate}
              value={chequeDate}
            />
            <DatePicker
              id="cheque-direct-handover"
              label={t('Physical Handover Date')}
              max={today}
              onChange={setHandoverOn}
              value={handoverOn}
            />
            <ActionResult result={directReceive.result} />
            <Button
              loading={directReceive.pending}
              onClick={() =>
                directReceive.run(
                  {
                    input: JSON.stringify({
                      chequeId: null,
                      unitId,
                      amountRupees: amount,
                      chequeNumber: number,
                      chequeDate,
                      handoverOn,
                      expectedVersion: null,
                      clientRequestId,
                    }),
                  },
                  () => {
                    setAmount('');
                    setNumber('');
                    setClientRequestId(crypto.randomUUID());
                  },
                )
              }
            >
              {t('Record Physical Receipt')}
            </Button>
          </div>
        </Card>
      ) : null}
      {cheques.length === 0 ? (
        <EmptyState
          description={t(
            'Reported cheques appear here before physical receipt. A deposit or report alone does not issue a receipt.',
          )}
          title={t('No Cheques')}
        />
      ) : (
        cheques.map((cheque) => (
          <ChequeCard
            canManage={canManage}
            cheque={cheque}
            key={cheque.id}
            today={today}
            units={units}
          />
        ))
      )}
    </div>
  );
}

function ChequeCard({
  canManage,
  cheque,
  today,
}: {
  canManage: boolean;
  cheque: BillingCheque;
  today: string;
  units: readonly Unit[];
}) {
  const { locale, translate: t } = useUiTranslator();
  const receive = useBillingAction(receiveBillingChequeAction);
  const deposit = useBillingAction(depositBillingChequeAction);
  const clear = useBillingAction(clearBillingChequeAction);
  const withdraw = useBillingAction(withdrawBillingChequeAction);
  const returnReview = useBillingAction(reviewBillingChequeReturnAction);
  const replacement = useBillingAction(requestBillingChequeReplacementAction);
  const notReceived = useBillingAction(markBillingChequeNotReceivedAction);
  const missed = useBillingAction<{
    charges: Array<{
      bill_id: string;
      protected_paise: number;
      grace_days: number;
      prior_amount_paise: number;
      missed_amount_paise: number;
      source_period: string;
      uncertain: boolean;
    }>;
  }>(previewBillingChequeMissedChargesAction);
  const confirmMissed = useBillingAction(
    confirmBillingChequeMissedChargeAction,
  );
  const [handoverOn, setHandoverOn] = useState(
    cheque.handover_on ?? cheque.cheque_date,
  );
  const [bankDate, setBankDate] = useState(today);
  const [evidence, setEvidence] = useState('');
  const [bankReason, setBankReason] = useState('');
  const [reason, setReason] = useState('');
  const [responsibility, setResponsibility] = useState('unclear');
  const [deadline, setDeadline] = useState('');
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const protectedPaise = cheque.coverage.reduce(
    (total, item) => total + item.protected_paise,
    0,
  );
  return (
    <Card
      description={`${cheque.unit_number} · ${cheque.cheque_number}`}
      title={`${t('Cheque')} · ${billingMoney(cheque.amount_paise, locale)}`}
    >
      <div className="grid gap-space-3">
        <Banner tone="info">
          <strong>{t(cheque.state)}</strong>
          {protectedPaise > 0
            ? ` · ${t('Protected but unpaid: {amount}', {
                amount: billingMoney(protectedPaise, locale),
              })}`
            : ''}
        </Banner>
        {cheque.replacement_deadline ? (
          <p className="text-caption text-ink-muted">
            {t('Replacement deadline: {date}', {
              date: cheque.replacement_deadline,
            })}
          </p>
        ) : null}
        <ActionResult
          result={
            receive.result ??
            deposit.result ??
            clear.result ??
            withdraw.result ??
            returnReview.result ??
            replacement.result ??
            notReceived.result
          }
        />
        {canManage && cheque.state === 'reported' ? (
          <div className="grid gap-space-3 sm:grid-cols-[1fr_auto]">
            <DatePicker
              id={`cheque-handover-${cheque.id}`}
              label={t('Physical Handover Date')}
              max={today}
              onChange={setHandoverOn}
              value={handoverOn}
            />
            <Button
              loading={receive.pending}
              onClick={() =>
                receive.run(
                  {
                    input: JSON.stringify({
                      chequeId: cheque.id,
                      unitId: cheque.unit_id,
                      amountRupees: (cheque.amount_paise / 100).toFixed(2),
                      chequeNumber: cheque.cheque_number,
                      chequeDate: cheque.cheque_date,
                      handoverOn,
                      expectedVersion: cheque.version,
                      clientRequestId: requestId,
                    }),
                  },
                  () => setRequestId(crypto.randomUUID()),
                )
              }
            >
              {t('Record Physical Receipt')}
            </Button>
          </div>
        ) : null}
        {canManage && cheque.state === 'reported' ? (
          <details>
            <summary>{t('Mark Not Received')}</summary>
            <div className="mt-space-3 grid gap-space-3">
              <TextAreaInput
                id={`cheque-not-received-${cheque.id}`}
                label={t('Reason')}
                onChange={(event) => setReason(event.currentTarget.value)}
                value={reason}
              />
              <Button
                loading={notReceived.pending}
                onClick={() =>
                  notReceived.run({
                    input: JSON.stringify({
                      chequeId: cheque.id,
                      expectedVersion: cheque.version,
                      clientRequestId: requestId,
                      reason,
                    }),
                  })
                }
                variant="secondary"
              >
                {t('Record Not Received')}
              </Button>
            </div>
          </details>
        ) : null}
        {!canManage && cheque.state === 'reported' ? (
          <Button
            loading={withdraw.pending}
            onClick={() =>
              withdraw.run({
                input: JSON.stringify({
                  chequeId: cheque.id,
                  expectedVersion: cheque.version,
                }),
              })
            }
            variant="secondary"
          >
            {t('Withdraw Report')}
          </Button>
        ) : null}
        {canManage &&
        ['received', 'deposited', 'awaiting_bank_check'].includes(
          cheque.state,
        ) ? (
          <div className="grid gap-space-3">
            <div className="grid gap-space-3 sm:grid-cols-[1fr_auto]">
              <DatePicker
                id={`cheque-deposit-${cheque.id}`}
                label={t('Deposit Date')}
                max={today}
                onChange={setBankDate}
                value={bankDate}
              />
              <Button
                loading={deposit.pending}
                onClick={() =>
                  deposit.run({
                    input: JSON.stringify({
                      chequeId: cheque.id,
                      expectedVersion: cheque.version,
                      clientRequestId: requestId,
                      depositOn: bankDate,
                      previousAttemptId: null,
                    }),
                  })
                }
                variant="secondary"
              >
                {t('Record Deposit Attempt')}
              </Button>
            </div>
            <div className="grid gap-space-3 sm:grid-cols-2">
              <TextInput
                id={`cheque-clear-evidence-${cheque.id}`}
                label={t('Bank Evidence Reference')}
                onChange={(event) => setEvidence(event.currentTarget.value)}
                required
                value={evidence}
              />
              <Button
                loading={clear.pending}
                onClick={() =>
                  clear.run({
                    input: JSON.stringify({
                      chequeId: cheque.id,
                      expectedVersion: cheque.version,
                      clientRequestId: requestId,
                      bankCreditOn: bankDate,
                      evidenceReference: evidence,
                    }),
                  })
                }
              >
                {t('Confirm Actual Bank Credit')}
              </Button>
            </div>
            <details>
              <summary>{t('Record a Bank Return')}</summary>
              <div className="mt-space-3 grid gap-space-3">
                <TextInput
                  id={`cheque-return-reason-${cheque.id}`}
                  label={t('Bank Reason')}
                  onChange={(event) => setBankReason(event.currentTarget.value)}
                  value={bankReason}
                />
                <SelectInput
                  id={`cheque-responsibility-${cheque.id}`}
                  label={t('Responsibility Decision')}
                  onChange={(event) =>
                    setResponsibility(event.currentTarget.value)
                  }
                  options={[
                    { label: t('Unclear'), value: 'unclear' },
                    { label: t('Payer'), value: 'payer' },
                    { label: t('Bank / Technical'), value: 'technical' },
                    { label: t('Society Delay'), value: 'society_delay' },
                  ]}
                  value={responsibility}
                />
                <TextAreaInput
                  id={`cheque-return-assessment-${cheque.id}`}
                  label={t('Admin Assessment')}
                  onChange={(event) => setReason(event.currentTarget.value)}
                  value={reason}
                />
                <DatePicker
                  id={`cheque-replacement-deadline-${cheque.id}`}
                  label={t('Replacement Deadline (Society Delay Only)')}
                  min={today}
                  onChange={setDeadline}
                  value={deadline}
                />
                <Button
                  loading={returnReview.pending || replacement.pending}
                  onClick={() => {
                    returnReview.run(
                      {
                        input: JSON.stringify({
                          chequeId: cheque.id,
                          expectedVersion: cheque.version,
                          clientRequestId: requestId,
                          bankReturnOn: bankDate,
                          bankReason,
                          bankReasonCode: '',
                          bankReference: '',
                          responsibility,
                          reason,
                          evidenceReference: evidence,
                        }),
                      },
                      () => {
                        if (responsibility === 'society_delay' && deadline)
                          void replacement.run({
                            input: JSON.stringify({
                              chequeId: cheque.id,
                              expectedVersion: cheque.version + 1,
                              clientRequestId: crypto.randomUUID(),
                              reason,
                              evidenceReference: evidence,
                              deadline,
                            }),
                          });
                      },
                    );
                  }}
                  variant="secondary"
                >
                  {t('Save Return Review')}
                </Button>
              </div>
            </details>
          </div>
        ) : null}
        {canManage && cheque.state === 'ended' ? (
          <div className="grid gap-space-3">
            <TextInput
              id={`cheque-charge-evidence-${cheque.id}`}
              label={t('Charge Review Evidence')}
              onChange={(event) => setEvidence(event.currentTarget.value)}
              required
              value={evidence}
            />
            <Button
              loading={missed.pending}
              onClick={() => missed.run({ chequeId: cheque.id })}
              variant="secondary"
            >
              {t('Preview Missed Charges')}
            </Button>
            {missed.result?.ok && missed.result.data ? (
              missed.result.data.charges.length ? (
                <ul className="grid gap-space-2">
                  {missed.result.data.charges.map((charge) => (
                    <li className="text-caption" key={charge.bill_id}>
                      {billingMoney(charge.protected_paise, locale)} ·{' '}
                      {charge.grace_days} {t('grace days')} ·{' '}
                      {billingMoney(charge.prior_amount_paise, locale)}{' '}
                      {t('already charged')}
                      {' · '}
                      {billingMoney(charge.missed_amount_paise, locale)}{' '}
                      {t('missed')}
                      {charge.uncertain ? ` · ${t('Charges need review')}` : ''}
                      {!charge.uncertain && charge.missed_amount_paise > 0 ? (
                        <Button
                          loading={confirmMissed.pending}
                          onClick={() =>
                            confirmMissed.run({
                              input: JSON.stringify({
                                chequeId: cheque.id,
                                billId: charge.bill_id,
                                amountPaise: charge.missed_amount_paise,
                                period: charge.source_period,
                                evidenceReference: evidence,
                                clientRequestId: requestId,
                              }),
                            })
                          }
                          variant="secondary"
                        >
                          {t('Confirm Missed Charge')}
                        </Button>
                      ) : null}
                    </li>
                  ))}
                </ul>
              ) : (
                <p>{t('No missed charge review is needed.')}</p>
              )
            ) : (
              <ActionResult result={missed.result} />
            )}
            <ActionResult result={confirmMissed.result} />
          </div>
        ) : null}
        {cheque.events.length ? (
          <details>
            <summary>{t('Deposit and Outcome History')}</summary>
            <ul className="mt-space-2 grid gap-space-1 text-caption">
              {cheque.events.map((event) => (
                <li key={event.id}>
                  {event.event_on ?? t('Date not recorded')} ·{' '}
                  {t(event.event_type)}
                  {event.bank_reason ? ` · ${event.bank_reason}` : ''}
                  {event.responsibility ? ` · ${t(event.responsibility)}` : ''}
                </li>
              ))}
            </ul>
          </details>
        ) : null}
      </div>
    </Card>
  );
}
