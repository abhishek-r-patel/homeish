// Let a named administrator assign, follow up and resolve parcel cases.
import {
  confirmDeliveryDisposalAction,
  handBackDeliveryAction,
} from '@/app/(guard)/guard/deliveries/actions';
import {
  assignDeliveryCaseAction,
  recordDeliveryFollowUpAction,
  resolveDeliveryCaseAction,
} from '@/app/(admin)/admin/deliveries/actions';
import { Card } from '@/components/ui/record-display';
import { translateMessage } from '@/core/i18n/messages';
import { DeliveryActionForm } from './action-form';

type DeliveryCase = {
  id: string;
  entryId: string | null;
  kind: string;
  state: string;
  summary: string | null;
  findings: string | null;
  assignedAdminId: string | null;
  version: number;
  openedAt: string;
};

export function PackageCases({
  cases,
  locale,
  userId,
}: {
  cases: readonly DeliveryCase[];
  locale: 'en' | 'hi';
  userId: string;
}) {
  const t = (source: string) => translateMessage(locale, source);
  return (
    <Card
      description={t(
        'Investigation never gives an admin the household pickup choice.',
      )}
      title={t('Parcel Cases')}
    >
      {cases.length ? (
        <ul className="grid gap-space-3">
          {cases.map((item) => (
            <li
              className="grid gap-space-3 rounded-md border border-rule p-space-4"
              key={item.id}
            >
              <div>
                <h2 className="font-semibold">
                  {item.kind.replaceAll('_', ' ')}
                </h2>
                <p className="text-caption text-ink-muted">
                  {item.summary} ·{' '}
                  {new Date(item.openedAt).toLocaleString(locale)}
                </p>
              </div>
              {!item.assignedAdminId ? (
                <DeliveryActionForm
                  action={assignDeliveryCaseAction}
                  className="w-fit"
                >
                  <input name="caseId" type="hidden" value={item.id} />
                  <input name="adminId" type="hidden" value={userId} />
                  <input
                    name="expectedVersion"
                    type="hidden"
                    value={item.version}
                  />
                  <button
                    className="min-h-12 rounded-md border border-rule-strong px-space-4 font-semibold"
                    type="submit"
                  >
                    {t('Assign to Me')}
                  </button>
                </DeliveryActionForm>
              ) : (
                <div className="grid gap-space-3">
                  <DeliveryActionForm
                    action={recordDeliveryFollowUpAction}
                    className="grid gap-space-2"
                  >
                    <input name="caseId" type="hidden" value={item.id} />
                    <input
                      name="expectedVersion"
                      type="hidden"
                      value={item.version}
                    />
                    <label className="grid gap-space-1">
                      {t('Contact Attempt or Follow-up')}
                      <textarea
                        className="min-h-20 rounded-md border border-rule p-space-3"
                        maxLength={500}
                        name="text"
                        required
                      />
                    </label>
                    <button
                      className="min-h-12 w-fit rounded-md border border-rule-strong px-space-4"
                      type="submit"
                    >
                      {t('Record Follow-up')}
                    </button>
                  </DeliveryActionForm>
                  <DeliveryActionForm
                    action={resolveDeliveryCaseAction}
                    className="grid gap-space-2"
                  >
                    <input name="caseId" type="hidden" value={item.id} />
                    <input
                      name="expectedVersion"
                      type="hidden"
                      value={item.version}
                    />
                    <label className="grid gap-space-1">
                      {t('Outcome')}
                      <select
                        className="min-h-12 rounded-md border border-rule bg-surface px-space-3"
                        name="outcome"
                      >
                        <option value="closed">{t('Closed')}</option>
                        <option value="found">{t('Found')}</option>
                        <option value="confirmed_loss">
                          {t('Confirmed Loss')}
                        </option>
                        <option value="keep">{t('Keep') as string}</option>
                      </select>
                    </label>
                    <label className="grid gap-space-1">
                      {t('Findings')}
                      <textarea
                        className="min-h-20 rounded-md border border-rule p-space-3"
                        defaultValue={item.findings ?? ''}
                        maxLength={500}
                        name="findings"
                        required
                      />
                    </label>
                    <button
                      className="min-h-12 w-fit rounded-md bg-brand px-space-4 font-semibold text-white"
                      type="submit"
                    >
                      {t('Resolve Case')}
                    </button>
                  </DeliveryActionForm>
                </div>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-body text-ink-muted">
          {t('No parcel cases need investigation.')}
        </p>
      )}
    </Card>
  );
}

export function GuardPackageCases({
  cases,
  locale,
}: {
  cases: readonly {
    id: string;
    entryId: string;
    kind: 'return' | 'damage' | 'disposal';
    unit: string;
    reference: string | null;
    company: string;
    version: number;
  }[];
  locale: 'en' | 'hi';
}) {
  const t = (source: string) => translateMessage(locale, source);
  return (
    <Card
      description={t(
        'Resolve only the physical outcome. Do not choose for the household.',
      )}
      title={t('Return and Disposal Requests')}
    >
      {cases.length ? (
        <ul className="grid gap-space-3">
          {cases.map((item) => (
            <li
              className="grid gap-space-3 rounded-md border border-rule p-space-4"
              key={item.id}
            >
              <p className="font-semibold">
                {item.company} · {item.unit} ·{' '}
                {item.reference ?? t('No Reference Supplied')}
              </p>
              {item.kind === 'disposal' ? (
                <DeliveryActionForm
                  action={confirmDeliveryDisposalAction}
                  className="w-fit"
                >
                  <input name="caseId" type="hidden" value={item.id} />
                  <input
                    name="expectedVersion"
                    type="hidden"
                    value={item.version}
                  />
                  <button
                    className="min-h-12 rounded-md border border-danger px-space-4 font-semibold text-danger"
                    type="submit"
                  >
                    {t('Confirm Actual Disposal')}
                  </button>
                </DeliveryActionForm>
              ) : (
                <DeliveryActionForm
                  action={handBackDeliveryAction}
                  className="grid gap-space-2 sm:grid-cols-2"
                >
                  <input name="caseId" type="hidden" value={item.id} />
                  <input
                    name="expectedVersion"
                    type="hidden"
                    value={item.version}
                  />
                  <label className="grid gap-space-1">
                    {t('Courier Company')}
                    <input
                      className="min-h-12 rounded-md border border-rule px-space-3"
                      maxLength={60}
                      name="company"
                      required
                    />
                  </label>
                  <label className="grid gap-space-1">
                    {t('Courier Reference (Optional)')}
                    <input
                      className="min-h-12 rounded-md border border-rule px-space-3"
                      maxLength={120}
                      name="courierReference"
                    />
                  </label>
                  <label className="grid gap-space-1 sm:col-span-2">
                    {t('No Reference Supplied Reason')}
                    <textarea
                      className="min-h-20 rounded-md border border-rule p-space-3"
                      maxLength={500}
                      name="absenceReason"
                    />
                  </label>
                  <button
                    className="min-h-12 w-fit rounded-md bg-brand px-space-4 font-semibold text-white sm:col-span-2"
                    type="submit"
                  >
                    {t('Record Actual Handback')}
                  </button>
                </DeliveryActionForm>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-body text-ink-muted">
          {t('No return or disposal requests need physical action.')}
        </p>
      )}
    </Card>
  );
}
