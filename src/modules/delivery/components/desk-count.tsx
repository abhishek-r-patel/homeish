// Check and sign a live stock count without inventing stock for extras.
import {
  checkDeliveryCountLineAction,
  addDeliveryCountExtraAction,
  signDeliveryCountAction,
  startDeliveryCountAction,
} from '@/app/(guard)/guard/deliveries/actions';
import { Card } from '@/components/ui/record-display';
import { translateMessage } from '@/core/i18n/messages';
import type { DeliveryLocation } from '@/modules/delivery/schemas/custody';
import { DeliveryActionForm } from './action-form';

type Count = {
  id: string;
  deskId: string;
  version: number;
  expected: number;
  checked: number;
  lines: readonly {
    id: string;
    reference: string | null;
    result: 'unchecked' | 'found' | 'missing' | 'extra';
  }[];
};

export function DeskCount({
  counts,
  locations,
  locale,
}: {
  counts: readonly Count[];
  locations: readonly DeliveryLocation[];
  locale: 'en' | 'hi';
}) {
  const t = (source: string) => translateMessage(locale, source);
  return (
    <Card
      description={t(
        'Changed or moved packages must be checked again before the count is signed.',
      )}
      title={t('Count')}
    >
      {locations.map((desk) => {
        const count = counts.find((item) => item.deskId === desk.id);
        return (
          <div className="grid gap-space-3" key={desk.id}>
            <h2 className="text-body-strong">{desk.name}</h2>
            {!count ? (
              <DeliveryActionForm action={startDeliveryCountAction}>
                <input name="deskId" type="hidden" value={desk.id} />
                <button
                  className="min-h-12 rounded-md border border-rule-strong px-space-4 font-semibold"
                  type="submit"
                >
                  {t('Start Count')}
                </button>
              </DeliveryActionForm>
            ) : (
              <div className="grid gap-space-3">
                <p className="text-caption text-ink-muted">
                  {t('Expected')}: {count.expected}
                </p>
                {count.lines.map((line) => (
                  <DeliveryActionForm
                    action={checkDeliveryCountLineAction}
                    className="flex flex-wrap items-center gap-space-2 rounded-md border border-rule p-space-3"
                    key={line.id}
                  >
                    <span className="grow font-semibold">
                      {line.reference ?? t('No Reference Supplied')}
                    </span>
                    <input name="lineId" type="hidden" value={line.id} />
                    <label className="flex min-h-12 items-center gap-space-2">
                      <input
                        defaultChecked={line.result === 'found'}
                        name="result"
                        type="radio"
                        value="found"
                      />
                      {t('Found')}
                    </label>
                    <label className="flex min-h-12 items-center gap-space-2">
                      <input
                        defaultChecked={line.result === 'missing'}
                        name="result"
                        type="radio"
                        value="missing"
                      />
                      {t('Missing')}
                    </label>
                    <input
                      className="min-h-12 rounded-md border border-rule px-space-3"
                      maxLength={24}
                      name="actualReference"
                      placeholder={t('Actual reference if changed')}
                    />
                    <button
                      className="min-h-12 rounded-md border border-rule-strong px-space-3 font-semibold"
                      type="submit"
                    >
                      {t('Save Line')}
                    </button>
                  </DeliveryActionForm>
                ))}
                <DeliveryActionForm
                  action={addDeliveryCountExtraAction}
                  className="flex flex-wrap items-end gap-space-2"
                >
                  <input name="countId" type="hidden" value={count.id} />
                  <label className="grid gap-space-1">
                    {t('Unexpected Stock Reference')}
                    <input
                      className="min-h-12 rounded-md border border-rule px-space-3"
                      maxLength={24}
                      minLength={3}
                      name="reference"
                      required
                    />
                  </label>
                  <button
                    className="min-h-12 rounded-md border border-rule-strong px-space-4 font-semibold"
                    type="submit"
                  >
                    {t('Record Unexpected Stock')}
                  </button>
                </DeliveryActionForm>
                <DeliveryActionForm
                  action={signDeliveryCountAction}
                  className="w-fit"
                >
                  <input name="countId" type="hidden" value={count.id} />
                  <input
                    name="expectedVersion"
                    type="hidden"
                    value={count.version}
                  />
                  <button
                    className="min-h-14 rounded-md bg-brand px-space-4 font-semibold text-white"
                    type="submit"
                  >
                    {t('Sign Count')}
                  </button>
                </DeliveryActionForm>
              </div>
            )}
          </div>
        );
      })}
    </Card>
  );
}
