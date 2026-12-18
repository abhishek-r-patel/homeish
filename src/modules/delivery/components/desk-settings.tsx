// Configure optional desks and the P70 cutover with blocking-count warnings.
import {
  activateDeliveryCustodyAction,
  archiveDeliveryLocationAction,
  saveDeliveryLocationAction,
} from '@/app/(admin)/admin/deliveries/actions';
import { Card } from '@/components/ui/record-display';
import { translateMessage } from '@/core/i18n/messages';
import type { DeliveryLocation } from '@/modules/delivery/schemas/custody';
import { DeliveryActionForm } from './action-form';

export function DeskSettings({
  active,
  locations,
  locale,
  multipleDesks,
}: {
  active: boolean;
  locations: readonly DeliveryLocation[];
  locale: 'en' | 'hi';
  multipleDesks: boolean;
}) {
  const t = (source: string) => translateMessage(locale, source);
  return (
    <Card
      description={t(
        active
          ? 'Archive only empty locations. A stock count or return case can block changes.'
          : 'Legacy parcel stock must be zero before custody can start.',
      )}
      title={t('Parcel Custody Locations')}
    >
      {!active ? (
        <DeliveryActionForm action={activateDeliveryCustodyAction}>
          <button
            className="min-h-12 rounded-md bg-brand px-space-4 font-semibold text-white"
            type="submit"
          >
            {t('Activate Verified Parcel Custody')}
          </button>
        </DeliveryActionForm>
      ) : (
        <div className="grid gap-space-4">
          <ul className="grid gap-space-3">
            {locations.map((desk) => (
              <li
                className="rounded-md border border-rule p-space-3"
                key={desk.id}
              >
                <div className="flex flex-wrap items-center justify-between gap-space-2">
                  <h2 className="font-semibold">{desk.name}</h2>
                  {desk.name !== 'Main Gate' ? (
                    <DeliveryActionForm action={archiveDeliveryLocationAction}>
                      <input name="deskId" type="hidden" value={desk.id} />
                      <button
                        className="min-h-12 rounded-md border border-rule-strong px-space-3"
                        type="submit"
                      >
                        {t('Archive Desk')}
                      </button>
                    </DeliveryActionForm>
                  ) : null}
                </div>
                <ul className="mt-space-2 grid gap-space-2">
                  {desk.shelves.map((shelf) => (
                    <li
                      className="flex flex-wrap items-center justify-between gap-space-2"
                      key={shelf.id}
                    >
                      <span>{shelf.name}</span>
                      <DeliveryActionForm
                        action={archiveDeliveryLocationAction}
                      >
                        <input name="deskId" type="hidden" value={desk.id} />
                        <input name="shelfId" type="hidden" value={shelf.id} />
                        <button
                          className="min-h-12 rounded-md border border-rule-strong px-space-3"
                          type="submit"
                        >
                          {t('Archive Shelf')}
                        </button>
                      </DeliveryActionForm>
                    </li>
                  ))}
                </ul>
                <DeliveryActionForm
                  action={saveDeliveryLocationAction}
                  className="mt-space-3 flex flex-wrap gap-space-2"
                >
                  <input name="deskId" type="hidden" value={desk.id} />
                  <input name="shelfId" type="hidden" value="" />
                  <input name="expectedVersion" type="hidden" value="" />
                  <label className="grid gap-space-1">
                    {t('New Shelf Name')}
                    <input
                      className="min-h-12 rounded-md border border-rule px-space-3"
                      maxLength={60}
                      name="name"
                      required
                    />
                  </label>
                  <button
                    className="min-h-12 self-end rounded-md border border-rule-strong px-space-4 font-semibold"
                    type="submit"
                  >
                    {t('Add Shelf')}
                  </button>
                </DeliveryActionForm>
              </li>
            ))}
          </ul>
          {multipleDesks ? (
            <DeliveryActionForm
              action={saveDeliveryLocationAction}
              className="grid gap-space-2 sm:max-w-md"
            >
              <input name="deskId" type="hidden" value="" />
              <input name="shelfId" type="hidden" value="" />
              <input name="expectedVersion" type="hidden" value="" />
              <label className="grid gap-space-1 font-semibold">
                {t('New Desk Name')}
                <input
                  className="min-h-12 rounded-md border border-rule px-space-3"
                  maxLength={60}
                  name="name"
                  required
                />
              </label>
              <button
                className="min-h-12 w-fit rounded-md bg-brand px-space-4 font-semibold text-white"
                type="submit"
              >
                {t('Add Desk')}
              </button>
            </DeliveryActionForm>
          ) : (
            <p className="text-body text-ink-muted">
              {t('Enable Multiple Desks to add another gate location.')}
            </p>
          )}
        </div>
      )}
    </Card>
  );
}
