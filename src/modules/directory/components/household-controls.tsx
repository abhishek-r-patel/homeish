// Let residents manage their own directory visibility, vehicles and contacts.
'use client';

import { useState, useTransition } from 'react';
import * as defaultActions from '../../../app/directory/actions';
import { Button } from '../../../components/ui/button';
import { EmptyState, ErrorPanel } from '../../../components/ui/feedback';
import { useUiTranslator } from '../../../components/ui/language';
import { Card } from '../../../components/ui/record-display';
import { SelectInput } from '../../../components/ui/select-input';
import {
  Pagination,
  type PageSize,
} from '../../../components/ui/table-controls';
import type {
  DirectoryEmergencyContact,
  DirectoryHousehold,
  DirectoryPage,
  DirectoryVehicle,
  DirectoryVisibility,
} from '../schemas/validation';
import { DIRECTORY_LABELS } from './labels';

import {
  ActionMessage,
  ContactForm,
  DeactivateContactForm,
  DeactivateVehicleForm,
  VehicleForm,
  useMutation,
} from './household-write-forms';
export type HouseholdDirectoryActions = Pick<
  typeof defaultActions,
  | 'deactivateDirectoryEmergencyContactAction'
  | 'deactivateDirectoryVehicleAction'
  | 'getDirectoryEmergencyContactsPageAction'
  | 'getDirectoryVehiclesPageAction'
  | 'saveDirectoryEmergencyContactAction'
  | 'saveDirectoryVehicleAction'
  | 'setDirectoryVisibilityAction'
>;

export function HouseholdDirectoryControls({
  actions = defaultActions,
  contacts,
  households,
  preferences,
  vehicles,
}: {
  actions?: HouseholdDirectoryActions;
  contacts: readonly {
    unitId: string;
    page: DirectoryPage<DirectoryEmergencyContact>;
  }[];
  households: readonly DirectoryHousehold[];
  preferences: DirectoryVisibility;
  vehicles: DirectoryPage<DirectoryVehicle>;
}) {
  const { locale, translate: t, translateFeedback } = useUiTranslator();
  const visibility = useMutation(actions.setDirectoryVisibilityAction);
  const [vehiclePage, setVehiclePage] = useState(vehicles);
  const [vehiclePageSize, setVehiclePageSize] = useState<PageSize>(10);
  const [vehicleFailure, setVehicleFailure] = useState<string | null>(null);
  const [contactUnitId, setContactUnitId] = useState(
    households[0]?.unit_id ?? '',
  );
  const [contactPage, setContactPage] = useState(
    contacts.find(({ unitId }) => unitId === (households[0]?.unit_id ?? ''))
      ?.page ?? { items: [], total: 0, limit: 10, offset: 0 },
  );
  const [contactPageSize, setContactPageSize] = useState<PageSize>(10);
  const [contactFailure, setContactFailure] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function loadVehicles(page: number, pageSize = vehiclePageSize) {
    startTransition(async () => {
      const result = await actions.getDirectoryVehiclesPageAction({
        limit: pageSize,
        offset: (page - 1) * pageSize,
      });
      if (!result.ok || !result.data) {
        setVehiclePage({ items: [], total: 0, limit: pageSize, offset: 0 });
        setVehicleFailure(
          result.ok
            ? 'The vehicle list returned an invalid response.'
            : result.message,
        );
        return;
      }
      setVehicleFailure(null);
      setVehiclePage(result.data);
    });
  }

  function loadContacts(unitId: string, page: number, pageSize: PageSize = 10) {
    startTransition(async () => {
      const result = await actions.getDirectoryEmergencyContactsPageAction({
        unitId,
        page: { limit: pageSize, offset: (page - 1) * pageSize },
      });
      if (!result.ok || !result.data) {
        setContactPage({ items: [], total: 0, limit: pageSize, offset: 0 });
        setContactFailure(
          result.ok
            ? 'The contact list returned an invalid response.'
            : result.message,
        );
        return;
      }
      setContactFailure(null);
      setContactPage(result.data);
      setContactPageSize(pageSize);
    });
  }

  const contactHousehold = households.find(
    ({ unit_id }) => unit_id === contactUnitId,
  );
  const vehicleCurrentPage =
    Math.floor(vehiclePage.offset / vehiclePageSize) + 1;
  const contactCurrentPage =
    Math.floor(contactPage.offset / contactPageSize) + 1;

  return (
    <section className="grid gap-space-5">
      <header className="grid gap-space-2">
        <h2 className="text-title font-semibold">
          {t('Your Directory Details')}
        </h2>
        <p className="text-body text-ink-muted">
          {t(
            'Control what neighbours can see and maintain the vehicles and emergency contacts for your active household units.',
          )}
        </p>
      </header>
      <fieldset
        aria-label={t('Household directory controls')}
        className="grid min-w-0 gap-space-5"
        disabled={isPending}
      >
        <Card title={t('Visibility Preferences')}>
          <form
            className="grid gap-space-3"
            onSubmit={(event) => visibility.submit(event)}
          >
            <label className="inline-flex min-h-12 items-center gap-space-2">
              <input
                defaultChecked={preferences.name_visible}
                name="nameVisible"
                type="checkbox"
              />
              {t('Show My Name to Residents')}
            </label>
            <label className="inline-flex min-h-12 items-center gap-space-2">
              <input
                defaultChecked={preferences.unit_visible}
                name="unitVisible"
                type="checkbox"
              />
              {t('Show My Unit to Residents')}
            </label>
            <label className="inline-flex min-h-12 items-center gap-space-2">
              <input
                defaultChecked={preferences.phone_visible}
                name="phoneVisible"
                type="checkbox"
              />
              {t('Share My Phone Number with Residents')}
            </label>
            <p className="text-caption text-ink-muted">
              {t(
                'Society administrators and committee members can view verified profile phone numbers regardless of this preference.',
              )}
            </p>
            <Button
              disabled={visibility.pending}
              loading={visibility.pending}
              type="submit"
            >
              {t('Save Visibility')}
            </Button>
            <ActionMessage result={visibility.result} />
          </form>
        </Card>

        <Card title={t('Vehicles')}>
          {vehicleFailure ? (
            <>
              <ErrorPanel
                message={translateFeedback(vehicleFailure)}
                title={t('Could Not Load Vehicles')}
              />
              <Button onClick={() => loadVehicles(1)} variant="secondary">
                {t('Retry Loading Vehicles')}
              </Button>
            </>
          ) : null}
          {vehiclePage.items.length ? (
            <ul className="grid gap-space-3">
              {vehiclePage.items.map((vehicle) => (
                <li
                  className="grid gap-space-3 rounded-md border border-rule p-space-4"
                  key={vehicle.id}
                >
                  <p className="text-body-strong">
                    {vehicle.registration_number} ·{' '}
                    {locale === 'hi'
                      ? t(
                          DIRECTORY_LABELS[vehicle.vehicle_type] ??
                            vehicle.vehicle_type,
                        )
                      : vehicle.vehicle_type}
                  </p>
                  <p className="text-caption text-ink-muted">
                    {households.find(
                      ({ unit_id }) => unit_id === vehicle.unit_id,
                    )?.unit_number ?? t('Unit')}{' '}
                    ·{' '}
                    {locale === 'hi'
                      ? t(DIRECTORY_LABELS[vehicle.status] ?? vehicle.status)
                      : vehicle.status}
                    {vehicle.status === 'active'
                      ? vehicle.is_verified
                        ? t(' · verified')
                        : t(' · awaiting verification')
                      : ''}
                  </p>
                  {vehicle.status === 'active' &&
                  households.some(
                    ({ membership_id, unit_id }) =>
                      membership_id === vehicle.membership_id &&
                      unit_id === vehicle.unit_id,
                  ) ? (
                    <div className="grid gap-space-3">
                      <details>
                        <summary className="min-h-12 cursor-pointer content-center text-brand underline underline-offset-4">
                          {t('Edit Vehicle')}
                        </summary>
                        <div className="mt-space-3">
                          <VehicleForm
                            action={actions.saveDirectoryVehicleAction}
                            households={households}
                            vehicle={vehicle}
                          />
                        </div>
                      </details>
                      <DeactivateVehicleForm
                        action={actions.deactivateDirectoryVehicleAction}
                        vehicleId={vehicle.id}
                      />
                    </div>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : vehicleFailure ? null : (
            <EmptyState
              description={t(
                'Add a vehicle so your household records stay current.',
              )}
              title={t('No Vehicles Registered')}
            />
          )}
          {vehiclePage.total > 10 ? (
            <Pagination
              onPageChange={(page) => loadVehicles(page)}
              onPageSizeChange={(size) => {
                setVehiclePageSize(size);
                loadVehicles(1, size);
              }}
              page={vehicleCurrentPage}
              pageSize={vehiclePageSize}
              total={vehiclePage.total}
            />
          ) : null}
          {households.length ? (
            <VehicleForm
              action={actions.saveDirectoryVehicleAction}
              households={households}
            />
          ) : null}
        </Card>

        <Card title={t('Emergency Contacts')}>
          {households.length ? (
            <SelectInput
              id="contact-unit"
              label={t('Household Unit')}
              onChange={(event) => {
                const nextUnitId = event.currentTarget.value;
                setContactUnitId(nextUnitId);
                loadContacts(nextUnitId, 1, contactPageSize);
              }}
              options={households.map(({ unit_id, unit_number }) => ({
                label: unit_number,
                value: unit_id,
              }))}
              value={contactUnitId}
            />
          ) : null}
          {contactFailure ? (
            <>
              <ErrorPanel
                message={translateFeedback(contactFailure)}
                title={t('Could Not Load Emergency Contacts')}
              />
              <Button
                onClick={() => loadContacts(contactUnitId, 1, contactPageSize)}
                variant="secondary"
              >
                {t('Retry Loading Contacts')}
              </Button>
            </>
          ) : contactPage.items.length ? (
            <ul className="grid gap-space-3">
              {contactPage.items.map((contact) => (
                <li
                  className="grid gap-space-3 rounded-md border border-rule p-space-4"
                  key={contact.id}
                >
                  <p className="text-body-strong">{contact.full_name}</p>
                  <p className="text-caption text-ink-muted">
                    {contact.relationship} · {contact.phone}
                  </p>
                  {contactHousehold?.membership_id === contact.membership_id ? (
                    <details>
                      <summary className="min-h-12 cursor-pointer content-center text-brand underline underline-offset-4">
                        {t('Edit Contact')}
                      </summary>
                      <div className="mt-space-3">
                        <ContactForm
                          action={actions.saveDirectoryEmergencyContactAction}
                          contact={contact}
                          household={contactHousehold}
                        />
                      </div>
                    </details>
                  ) : null}
                  {contactHousehold?.membership_id === contact.membership_id ? (
                    <DeactivateContactForm
                      action={actions.deactivateDirectoryEmergencyContactAction}
                      contactId={contact.id}
                    />
                  ) : null}
                </li>
              ))}
            </ul>
          ) : contactFailure ? null : (
            <EmptyState
              description={t(
                'Emergency contacts are available only to members of your active household, administrators and committee.',
              )}
              title={t('No Emergency Contacts')}
            />
          )}
          {contactPage.total > 10 ? (
            <Pagination
              onPageChange={(page) =>
                loadContacts(contactUnitId, page, contactPageSize)
              }
              onPageSizeChange={(size) => {
                setContactPageSize(size);
                loadContacts(contactUnitId, 1, size);
              }}
              page={contactCurrentPage}
              pageSize={contactPageSize}
              total={contactPage.total}
            />
          ) : null}
          {contactHousehold ? (
            <ContactForm
              action={actions.saveDirectoryEmergencyContactAction}
              household={contactHousehold}
            />
          ) : null}
          {isPending ? (
            <p aria-live="polite" className="text-caption text-ink-muted">
              {t('Loading directory records…')}
            </p>
          ) : null}
        </Card>
      </fieldset>
    </section>
  );
}
