// Show society directory records to administrators and read-only committee members.
'use client';

import { useRouter } from 'next/navigation';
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
  DirectoryPage,
  DirectoryResident,
  DirectoryVehicle,
} from '../schemas/validation';
import { DIRECTORY_LABELS } from './labels';

import { ManagementResidentList } from './management-resident-list';
import {
  AdminContactForm,
  AdminVehicleForm,
  DeactivateContactForm,
  DeactivateVehicleForm,
} from './management-write-forms';
type SocietyUnit = { id: string; number: string };
type ReadRetry = { pageSize: PageSize } & (
  | {
      kind: 'residents';
      input: { search: string; limit: number; offset: number };
    }
  | { kind: 'vehicles'; input: { limit: number; offset: number } }
  | {
      kind: 'contacts';
      unitId: string;
      input: { limit: number; offset: number };
    }
);
export type DirectoryManagementActions = Pick<
  typeof defaultActions,
  | 'deactivateDirectoryEmergencyContactAction'
  | 'deactivateDirectoryVehicleAction'
  | 'getDirectoryEmergencyContactsPageAction'
  | 'getDirectoryResidentsPageAction'
  | 'getDirectoryVehiclesPageAction'
  | 'saveDirectoryEmergencyContactAction'
  | 'saveDirectoryVehicleAction'
  | 'verifyDirectoryVehicleAction'
>;

export function DirectoryManagementWorkspace({
  actions = defaultActions,
  canManage,
  contacts,
  residents,
  units,
  vehicles,
}: {
  actions?: DirectoryManagementActions;
  canManage: boolean;
  contacts: DirectoryPage<DirectoryEmergencyContact>;
  residents: DirectoryPage<DirectoryResident>;
  units: readonly SocietyUnit[];
  vehicles: DirectoryPage<DirectoryVehicle>;
}) {
  const { locale, translate: t, translateFeedback } = useUiTranslator();
  const [residentPage, setResidentPage] = useState(residents);
  const [residentSearch, setResidentSearch] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [residentPageSize, setResidentPageSize] = useState<PageSize>(10);
  const [vehiclePage, setVehiclePage] = useState(vehicles);
  const [vehiclePageSize, setVehiclePageSize] = useState<PageSize>(10);
  const [contactPage, setContactPage] = useState(contacts);
  const [contactPageSize, setContactPageSize] = useState<PageSize>(10);
  const [contactUnitId, setContactUnitId] = useState(units[0]?.id ?? '');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const [retryRead, setRetryRead] = useState<ReadRetry | null>(null);
  const members = residentPage.items;
  const contactUnits = [
    ...new Map([
      ...units.map((unit) => [unit.id, unit] as const),
      ...members.flatMap((resident) =>
        resident.unit_id && resident.unit_number
          ? [
              [
                resident.unit_id,
                { id: resident.unit_id, number: resident.unit_number },
              ] as const,
            ]
          : [],
      ),
    ]).values(),
  ];

  function loadResidents(
    input: { search: string; limit: number; offset: number },
    pageSize: PageSize,
  ) {
    setRetryRead({ kind: 'residents', input, pageSize });
    startTransition(async () => {
      const result = await actions.getDirectoryResidentsPageAction(input);
      if (!result.ok || !result.data) {
        setLoadError(
          result.ok
            ? 'The directory returned an invalid response.'
            : result.message,
        );
        setResidentPage({ items: [], total: 0, limit: pageSize, offset: 0 });
        return;
      }
      setLoadError(null);
      setResidentPage(result.data);
    });
  }

  function loadVehicles(
    input: { limit: number; offset: number },
    pageSize: PageSize,
  ) {
    setRetryRead({ kind: 'vehicles', input, pageSize });
    startTransition(async () => {
      const result = await actions.getDirectoryVehiclesPageAction(input);
      if (!result.ok || !result.data) {
        setLoadError(
          result.ok
            ? 'The directory returned an invalid response.'
            : result.message,
        );
        setVehiclePage({ items: [], total: 0, limit: pageSize, offset: 0 });
        return;
      }
      setLoadError(null);
      setVehiclePage(result.data);
    });
  }

  function loadContacts(
    unitId: string,
    input: { limit: number; offset: number },
    pageSize: PageSize,
  ) {
    setRetryRead({ kind: 'contacts', unitId, input, pageSize });
    startTransition(async () => {
      const result = await actions.getDirectoryEmergencyContactsPageAction({
        unitId,
        page: input,
      });
      if (!result.ok || !result.data) {
        setLoadError(
          result.ok
            ? 'The directory returned an invalid response.'
            : result.message,
        );
        setContactPage({ items: [], total: 0, limit: pageSize, offset: 0 });
        return;
      }
      setLoadError(null);
      setContactPage(result.data);
      setContactPageSize(pageSize);
    });
  }

  const residentPageNumber =
    Math.floor(residentPage.offset / residentPageSize) + 1;
  const vehiclePageNumber =
    Math.floor(vehiclePage.offset / vehiclePageSize) + 1;
  const contactPageNumber =
    Math.floor(contactPage.offset / contactPageSize) + 1;

  return (
    <section className="grid gap-space-5">
      <header className="grid gap-space-2">
        <h1 className="text-title font-semibold">
          {t('Resident & vehicle directory')}
        </h1>
        <p className="text-body text-ink-muted">
          {t(
            'Review active residents, vehicle registrations and household emergency contacts. Committee members have read-only access.',
          )}
        </p>
      </header>
      <fieldset
        aria-label={t('Directory management controls')}
        className="grid min-w-0 gap-space-5"
        disabled={pending}
      >
        {loadError ? (
          <>
            <ErrorPanel
              message={translateFeedback(loadError)}
              title={t('Could not load directory data')}
            />
            {retryRead ? (
              <Button
                onClick={() => {
                  if (retryRead.kind === 'residents')
                    loadResidents(retryRead.input, retryRead.pageSize);
                  else if (retryRead.kind === 'vehicles')
                    loadVehicles(retryRead.input, retryRead.pageSize);
                  else
                    loadContacts(
                      retryRead.unitId,
                      retryRead.input,
                      retryRead.pageSize,
                    );
                }}
                variant="secondary"
              >
                {t('Retry directory read')}
              </Button>
            ) : null}
          </>
        ) : null}
        <ManagementResidentList
          hasLoadError={Boolean(loadError)}
          load={loadResidents}
          page={residentPage}
          pageNumber={residentPageNumber}
          pageSize={residentPageSize}
          pending={pending}
          search={residentSearch}
          searchInput={searchInput}
          setPageSize={setResidentPageSize}
          setSearch={setResidentSearch}
          setSearchInput={setSearchInput}
        />
        <Card title={t('Vehicles')}>
          {vehiclePage.items.length ? (
            <ul className="grid gap-space-3">
              {vehiclePage.items.map((vehicle) => {
                const occupant = members.find(
                  (member) =>
                    member.membership_id === vehicle.membership_id &&
                    member.unit_id === vehicle.unit_id,
                );
                return (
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
                      {occupant?.full_name ||
                        t('Resident outside current results')}{' '}
                      ·{' '}
                      {occupant?.unit_number ??
                        t('Unit outside current results')}{' '}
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
                    {canManage && vehicle.status === 'active' ? (
                      <div className="flex flex-wrap gap-space-3">
                        <details className="w-full">
                          <summary className="min-h-12 cursor-pointer content-center text-brand underline underline-offset-4">
                            {t('Edit vehicle')}
                          </summary>
                          <AdminVehicleForm
                            action={actions.saveDirectoryVehicleAction}
                            members={members}
                            vehicle={vehicle}
                          />
                        </details>
                        <form
                          onSubmit={(event) => {
                            const formData = new FormData(event.currentTarget);
                            event.preventDefault();
                            startTransition(async () => {
                              const result =
                                await actions.verifyDirectoryVehicleAction(
                                  formData,
                                );
                              if (!result.ok) {
                                setLoadError(result.message);
                              } else {
                                setLoadError(null);
                                router.refresh();
                              }
                            });
                          }}
                        >
                          <input
                            name="vehicleId"
                            type="hidden"
                            value={vehicle.id}
                          />
                          <input
                            name="isVerified"
                            type="hidden"
                            value={vehicle.is_verified ? '' : 'on'}
                          />
                          <Button
                            disabled={pending}
                            type="submit"
                            variant="secondary"
                          >
                            {t(
                              vehicle.is_verified
                                ? 'Revoke verification'
                                : 'Verify vehicle',
                            )}
                          </Button>
                        </form>
                        <DeactivateVehicleForm
                          action={actions.deactivateDirectoryVehicleAction}
                          vehicleId={vehicle.id}
                        />
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          ) : (
            <EmptyState
              description={t(
                'Vehicle records will appear here when residents register them.',
              )}
              title={t('No vehicles registered')}
            />
          )}
          {vehiclePage.total > 10 ? (
            <Pagination
              onPageChange={(page) =>
                loadVehicles(
                  {
                    limit: vehiclePageSize,
                    offset: (page - 1) * vehiclePageSize,
                  },
                  vehiclePageSize,
                )
              }
              onPageSizeChange={(size) => {
                setVehiclePageSize(size);
                loadVehicles({ limit: size, offset: 0 }, size);
              }}
              page={vehiclePageNumber}
              pageSize={vehiclePageSize}
              total={vehiclePage.total}
            />
          ) : null}
          {canManage ? (
            <details className="mt-space-4">
              <summary className="min-h-12 cursor-pointer content-center text-brand underline underline-offset-4">
                {t('Add a vehicle for an active resident')}
              </summary>
              <div className="mt-space-3">
                <AdminVehicleForm
                  action={actions.saveDirectoryVehicleAction}
                  members={members}
                />
              </div>
            </details>
          ) : null}
        </Card>

        <Card title={t('Emergency contacts')}>
          {contactUnits.length ? (
            <SelectInput
              id="admin-contact-unit"
              label={t('Unit')}
              onChange={(event) => {
                const unitId = event.currentTarget.value;
                setContactUnitId(unitId);
                loadContacts(
                  unitId,
                  { limit: contactPageSize, offset: 0 },
                  contactPageSize,
                );
              }}
              options={contactUnits.map(({ id, number }) => ({
                label: number,
                value: id,
              }))}
              value={contactUnitId}
            />
          ) : (
            <p className="text-body text-ink-muted">
              {t('Add an active unit before managing emergency contacts.')}
            </p>
          )}
          {contactPage.items.length ? (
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
                  {canManage ? (
                    <>
                      <details>
                        <summary className="min-h-12 cursor-pointer content-center text-brand underline underline-offset-4">
                          {t('Edit contact')}
                        </summary>
                        <div className="mt-space-3">
                          <AdminContactForm
                            action={actions.saveDirectoryEmergencyContactAction}
                            contact={contact}
                            members={members}
                          />
                        </div>
                      </details>
                      <DeactivateContactForm
                        action={
                          actions.deactivateDirectoryEmergencyContactAction
                        }
                        contactId={contact.id}
                      />
                    </>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState
              description={t(
                'Emergency contacts for the selected unit will appear here.',
              )}
              title={t('No emergency contacts')}
            />
          )}
          {contactPage.total > 10 ? (
            <Pagination
              onPageChange={(page) =>
                loadContacts(
                  contactUnitId,
                  {
                    limit: contactPageSize,
                    offset: (page - 1) * contactPageSize,
                  },
                  contactPageSize,
                )
              }
              onPageSizeChange={(size) => {
                setContactPageSize(size);
                loadContacts(contactUnitId, { limit: size, offset: 0 }, size);
              }}
              page={contactPageNumber}
              pageSize={contactPageSize}
              total={contactPage.total}
            />
          ) : null}
          {canManage && contactUnitId ? (
            <details className="mt-space-4">
              <summary className="min-h-12 cursor-pointer content-center text-brand underline underline-offset-4">
                {t('Add an emergency contact')}
              </summary>
              <div className="mt-space-3">
                <AdminContactForm
                  action={actions.saveDirectoryEmergencyContactAction}
                  members={members}
                />
              </div>
            </details>
          ) : null}
        </Card>
      </fieldset>
    </section>
  );
}
