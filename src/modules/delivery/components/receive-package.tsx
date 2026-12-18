// Confirm physical parcel receipt or a reasoned courier refusal.
import {
  receiveDeliveryAction,
  refuseDeliveryAction,
} from '@/app/(guard)/guard/deliveries/actions';
import { Card } from '@/components/ui/record-display';
import { translateMessage } from '@/core/i18n/messages';
import type { DeliveryLocation } from '@/modules/delivery/schemas/custody';
import { DeliveryActionForm } from './action-form';
import { CustodyDamageUpload } from './custody-damage-upload';

type RequestedPackage = {
  id: string;
  unit: string;
  company: string;
  type: string;
  version: number;
};

export function ReceivePackage({
  packages,
  locations,
  locale,
}: {
  packages: readonly RequestedPackage[];
  locations: readonly DeliveryLocation[];
  locale: 'en' | 'hi';
}) {
  const t = (source: string) => translateMessage(locale, source);
  const defaultDesk = locations[0];
  return (
    <Card
      description={t(
        'A resident instruction is not proof of receipt. Check the physical parcel first.',
      )}
      title={t('Receive')}
    >
      {packages.length && defaultDesk ? (
        <ul className="grid gap-space-3">
          {packages.map((item) => (
            <li
              className="grid gap-space-3 rounded-md border border-rule p-space-4"
              key={item.id}
            >
              <div>
                <h2 className="text-body-strong">{item.company}</h2>
                <p className="text-caption text-ink-muted">
                  {item.unit} · {item.type}
                </p>
              </div>
              <DeliveryActionForm
                action={receiveDeliveryAction}
                className="grid gap-space-3 sm:grid-cols-2"
              >
                <input name="entryId" type="hidden" value={item.id} />
                <input
                  name="expectedVersion"
                  type="hidden"
                  value={item.version}
                />
                <input
                  name="clientRequestId"
                  type="hidden"
                  value={crypto.randomUUID()}
                />
                <label className="grid gap-space-1 text-body-strong">
                  {t('Physical Reference')}
                  <input
                    className="min-h-12 rounded-md border border-rule px-space-3"
                    maxLength={24}
                    minLength={3}
                    name="reference"
                    required
                  />
                </label>
                <label className="grid gap-space-1 text-body-strong">
                  {t('Condition')}
                  <input
                    className="min-h-12 rounded-md border border-rule px-space-3"
                    maxLength={120}
                    name="condition"
                    placeholder={t('For example, sealed')}
                    required
                  />
                </label>
                <label className="grid gap-space-1 text-body-strong">
                  {t('Desk')}
                  <select
                    className="min-h-12 rounded-md border border-rule bg-surface px-space-3"
                    defaultValue={defaultDesk.id}
                    name="deskId"
                    required
                  >
                    {locations.map((desk) => (
                      <option key={desk.id} value={desk.id}>
                        {desk.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="grid gap-space-1 text-body-strong">
                  {t('Shelf')}
                  <select
                    className="min-h-12 rounded-md border border-rule bg-surface px-space-3"
                    name="shelfId"
                    required
                  >
                    {locations.flatMap((desk) =>
                      desk.shelves.map((shelf) => (
                        <option key={shelf.id} value={shelf.id}>
                          {desk.name} · {shelf.name}
                        </option>
                      )),
                    )}
                  </select>
                </label>
                <button
                  className="min-h-14 rounded-md bg-brand px-space-4 font-semibold text-white sm:col-span-2 sm:w-fit"
                  type="submit"
                >
                  {t('Confirm Package at Desk')}
                </button>
              </DeliveryActionForm>
              <details>
                <summary className="min-h-12 cursor-pointer font-semibold">
                  {t('Courier left without giving the package')}
                </summary>
                <DeliveryActionForm
                  action={refuseDeliveryAction}
                  className="mt-space-3 grid gap-space-2"
                >
                  <input name="entryId" type="hidden" value={item.id} />
                  <input
                    name="expectedVersion"
                    type="hidden"
                    value={item.version}
                  />
                  <label className="grid gap-space-1 text-body-strong">
                    {t('Reason')}
                    <textarea
                      className="min-h-20 rounded-md border border-rule p-space-3"
                      maxLength={500}
                      name="reason"
                      required
                    />
                  </label>
                  <button
                    className="min-h-12 w-fit rounded-md border border-rule-strong px-space-4 font-semibold"
                    type="submit"
                  >
                    {t('Record Refusal')}
                  </button>
                </DeliveryActionForm>
              </details>
              <CustodyDamageUpload entryId={item.id} version={item.version} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-body text-ink-muted">
          {t('No packages are waiting to be received.')}
        </p>
      )}
    </Card>
  );
}
