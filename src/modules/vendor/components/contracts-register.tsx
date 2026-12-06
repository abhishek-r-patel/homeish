// Show vendor contracts and their renewal and termination controls.
'use client';
import { StatusChip } from '@/components/ui/data-display';
import { EmptyState } from '@/components/ui/feedback';
import { Card } from '@/components/ui/record-display';
import type {
  VendorContract,
  VendorContracts,
} from '@/modules/vendor/schemas/register-read-models';
import { ContractForm, TerminateForm, contractChip } from './contract-forms';
import { VendorFileLink } from './file-controls';
import { useVendorPresentation } from './presentation';
import {
  FREQUENCY_LABELS,
  MoreForm,
  RegisterError,
  Row,
  Section,
  VENDOR_REGISTER_ANCHORS,
  type RegisterLoad,
  type VendorOption,
} from './register-shared';
import { VENDOR_BASE_HREF, type VendorActions } from './shared';

function ContractItem({
  contract,
  today,
  scoped,
  canManage,
  actions,
}: {
  contract: VendorContract;
  today: string;
  scoped: boolean;
  canManage: boolean;
  actions: VendorActions;
}) {
  const { t, money, date } = useVendorPresentation();
  const open =
    contract.status !== 'terminated' && contract.status !== 'expired';
  return (
    <Row>
      <div className="flex flex-wrap items-center gap-space-2">
        <p className="text-body-strong">{contract.scope}</p>
        <StatusChip status={contractChip(contract.status)} />
      </div>
      <p className="text-caption text-ink-muted">
        {scoped ? null : (
          <>
            <a
              href={`${VENDOR_BASE_HREF}/${contract.vendor_id}`}
              className="text-brand underline"
            >
              {contract.vendor_name}
            </a>
            {' · '}
          </>
        )}
        {t('{start} to {end}', {
          start: date(contract.start_date),
          end: date(contract.end_date),
        })}
      </p>
      <p className="text-body">
        {t('{amount} a year, paid {frequency}', {
          amount: money(contract.annual_value_paise),
          frequency: t(FREQUENCY_LABELS[contract.payment_frequency]),
        })}
        {' · '}
        {t(contract.auto_renew ? 'Auto-renews' : 'Does not auto-renew')}
      </p>
      {contract.notice_days !== null && contract.status !== 'terminated' ? (
        <p className="text-caption">
          {t('Give notice by {date} ({count} days before the end).', {
            date: date(contract.notice_deadline),
            count: contract.notice_days,
          })}
        </p>
      ) : null}
      {contract.default_sanctioned_days !== null ||
      contract.deduction_per_day_paise !== null ? (
        <p className="text-caption text-ink-muted">
          {contract.default_sanctioned_days !== null
            ? t('{count} sanctioned days a month', {
                count: contract.default_sanctioned_days,
              })
            : null}
          {contract.default_sanctioned_days !== null &&
          contract.deduction_per_day_paise !== null
            ? ' · '
            : null}
          {contract.deduction_per_day_paise !== null
            ? t('{amount} deducted per missing day', {
                amount: money(contract.deduction_per_day_paise),
              })
            : null}
        </p>
      ) : null}
      {contract.terminated_on ? (
        <p className="text-caption text-warning">
          {t('Ended early on {date}: {reason}', {
            date: date(contract.terminated_on),
            reason: contract.termination_reason ?? '',
          })}
        </p>
      ) : null}
      {contract.successor_id ? (
        <p className="text-caption text-ink-muted">
          {t('Renewed; the renewal is listed separately.')}
        </p>
      ) : null}
      {contract.document_path ? (
        <VendorFileLink
          path={contract.document_path}
          label={t('Contract Document')}
          fileLink={actions.fileLink}
        />
      ) : null}
      {canManage && contract.status !== 'terminated' ? (
        <div className="grid gap-space-2">
          <MoreForm label={t('Edit Contract')}>
            <ContractForm
              mode="edit"
              contract={contract}
              today={today}
              actions={actions}
            />
          </MoreForm>
          {contract.successor_id ? null : (
            <MoreForm label={t('Renew Contract')}>
              <ContractForm
                mode="renew"
                contract={contract}
                today={today}
                actions={actions}
              />
            </MoreForm>
          )}
          {open ? (
            <MoreForm label={t('End Early')}>
              <TerminateForm
                contract={contract}
                today={today}
                actions={actions}
              />
            </MoreForm>
          ) : null}
        </div>
      ) : null}
    </Row>
  );
}

export function ContractsView({
  load,
  vendors,
  vendorId,
  actions,
}: {
  load: RegisterLoad<VendorContracts>;
  vendors?: VendorOption[];
  vendorId?: string;
  actions: VendorActions;
}) {
  const { t, date } = useVendorPresentation();
  const title = t('Contracts');
  return (
    <Section id={VENDOR_REGISTER_ANCHORS.contracts}>
      {!load.ok ? (
        <RegisterError title={title} load={load} />
      ) : (
        <Card
          title={title}
          description={t(
            'Renewal alerts use {soon} days for Due Soon and {urgent} days for Urgent.',
            {
              soon: load.data.settings.due_soon_days,
              urgent: load.data.settings.urgent_days,
            },
          )}
        >
          <div className="grid gap-space-4">
            {load.data.contracts.length === 0 ? (
              <EmptyState
                title={t('No Contracts Yet')}
                description={t(
                  load.data.can_manage
                    ? 'Add a contract below to track its renewal.'
                    : 'An admin adds vendor contracts.',
                )}
              />
            ) : (
              <ul className="grid gap-space-3">
                {load.data.contracts.map((contract) => (
                  <ContractItem
                    key={contract.id}
                    contract={contract}
                    today={load.data.today}
                    scoped={Boolean(vendorId)}
                    canManage={load.data.can_manage}
                    actions={actions}
                  />
                ))}
              </ul>
            )}
            {load.data.amc_contracts.length > 0 ? (
              <div className="grid gap-space-2">
                <h3 className="text-body-strong">{t('AMC Contracts')}</h3>
                <ul className="grid gap-space-2">
                  {load.data.amc_contracts.map((amc) => (
                    <li
                      key={amc.id}
                      className="flex flex-wrap items-center gap-space-2 text-body"
                    >
                      <span>
                        {amc.asset_label} · {amc.vendor_name} ·{' '}
                        {t('{start} to {end}', {
                          start: date(amc.start_date),
                          end: date(amc.end_date),
                        })}
                      </span>
                      <StatusChip status={contractChip(amc.status)} />
                    </li>
                  ))}
                </ul>
                <a
                  href="/admin/amc"
                  className="inline-flex min-h-12 w-fit items-center text-brand underline"
                >
                  {t('Manage AMC Contracts')}
                </a>
              </div>
            ) : null}
            {load.data.can_manage ? (
              <MoreForm label={t('Add a Contract')}>
                <ContractForm
                  mode="new"
                  vendors={vendors}
                  vendorId={vendorId}
                  today={load.data.today}
                  actions={actions}
                />
              </MoreForm>
            ) : null}
          </div>
        </Card>
      )}
    </Section>
  );
}
