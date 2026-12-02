// Show the vendor directory, purchase requests and approval settings.
'use client';
import { Banner, EmptyState } from '@/components/ui/feedback';
import { Card } from '@/components/ui/record-display';
import type { VendorWorkspace } from '@/modules/vendor/schemas/vendor-read-models';
import { VENDOR_REQUEST_STATUS_LABELS } from '@/modules/vendor/server/presentation';
import { useRouter } from 'next/navigation';
import { useVendorPresentation } from './presentation';
import { VENDOR_REGISTER_ANCHORS, VendorSummaryStrip } from './register-shared';
import { VendorRegisters, type VendorRegisterLoads } from './registers';
import { VENDOR_ACTIONS, VENDOR_BASE_HREF, type VendorActions } from './shared';
import {
  PurchaseRequestForm,
  SettingsForm,
  VendorForm,
} from './workspace-forms';

function VendorList({ workspace }: { workspace: VendorWorkspace }) {
  const { t, rating } = useVendorPresentation();
  if (workspace.vendors.length === 0) {
    return (
      <EmptyState
        title={t('No vendors yet')}
        description={t(
          workspace.can_manage
            ? 'Add the first vendor below.'
            : 'An admin adds vendors to the directory.',
        )}
      />
    );
  }
  return (
    <ul className="grid gap-space-3">
      {workspace.vendors.map((vendor) => (
        <li
          key={vendor.id}
          className="grid gap-space-1 rounded-md border border-rule p-space-4"
        >
          <a
            href={`${VENDOR_BASE_HREF}/${vendor.id}`}
            className="inline-flex min-h-12 items-center text-body-strong text-brand underline"
          >
            {vendor.name}
          </a>
          <p className="text-caption text-ink-muted">
            {vendor.category}
            {vendor.active ? '' : t(' · Inactive')}
            {vendor.contact_person ? ` · ${vendor.contact_person}` : ''}
            {vendor.phone ? ` · ${vendor.phone}` : ''}
          </p>
          {vendor.blacklisted ? (
            <p className="text-caption font-semibold text-warning">
              {t('Blacklisted vendor')}
            </p>
          ) : null}
          <p className="text-caption">
            {rating(vendor.rating_average, vendor.rating_count)}
          </p>
        </li>
      ))}
    </ul>
  );
}

function RequestList({ workspace }: { workspace: VendorWorkspace }) {
  const { t, money, quoteRule, approvals } = useVendorPresentation();
  if (workspace.requests.length === 0) {
    return (
      <EmptyState
        title={t('No purchase requests yet')}
        description={t(
          'Create a draft request below, add quotes and submit it for approval.',
        )}
      />
    );
  }
  return (
    <ul className="grid gap-space-3">
      {workspace.requests.map((request) => (
        <li
          key={request.id}
          className="grid gap-space-1 rounded-md border border-rule p-space-4"
        >
          <a
            href={`${VENDOR_BASE_HREF}/requests/${request.id}`}
            className="inline-flex min-h-12 items-center text-body-strong text-brand underline"
          >
            {request.title}
          </a>
          <p className="text-caption text-ink-muted">
            {t(VENDOR_REQUEST_STATUS_LABELS[request.status])} ·{' '}
            {money(
              request.selected_amount_paise ?? request.estimated_amount_paise,
            )}
            {request.selected_vendor_name
              ? ` · ${request.selected_vendor_name}`
              : ''}
            {request.created_by_name
              ? t(' · Raised by {name}', {
                  name: request.mine ? t('you') : request.created_by_name,
                })
              : ''}
          </p>
          <p className="text-caption">
            {quoteRule(request.rule)}
            {request.status === 'submitted'
              ? ` · ${approvals(request.approvals, request.approvals_required)}`
              : ''}
          </p>
        </li>
      ))}
    </ul>
  );
}

export function VendorWorkspaceView({
  workspace,
  registers,
  actions = VENDOR_ACTIONS,
}: {
  workspace: VendorWorkspace & { can_edit_settings?: boolean };
  registers?: VendorRegisterLoads;
  actions?: VendorActions;
}) {
  const { t, money } = useVendorPresentation();
  const router = useRouter();
  const settings = workspace.settings;
  return (
    <section className="grid min-w-0 gap-space-5">
      <header className="grid gap-space-2">
        <h1 className="text-title font-semibold">{t('Vendors & Purchases')}</h1>
        <p className="text-body text-ink-muted">
          {t(
            'Below {threshold} one quote is enough; at or above it, {count} quotes are needed.',
            {
              threshold: money(settings.quote_threshold_paise),
              count: settings.quotes_above_threshold,
            },
          )}{' '}
          {settings.approvals_required === 0
            ? t('An admin approves requests alone.')
            : t(
                settings.approvals_required === 1
                  ? '{count} approval is needed.'
                  : '{count} approvals are needed.',
                { count: settings.approvals_required },
              )}{' '}
          {t(
            'Ratings and vendor documents are visible to the admin and committee only.',
          )}
        </p>
      </header>
      {workspace.expense_enabled ? null : (
        <Banner tone="info">
          {t(
            'Expenses is off, so approved requests do not create expense drafts.',
          )}
        </Banner>
      )}
      {registers ? <VendorSummaryStrip load={registers.summary} /> : null}
      <Card
        title={t('Purchase requests')}
        description={t('Draft, submitted and decided requests, newest first.')}
      >
        <RequestList workspace={workspace} />
      </Card>
      <Card title={t('New purchase request')}>
        <PurchaseRequestForm
          request={null}
          actions={actions}
          onSaved={(id) => router.push(`${VENDOR_BASE_HREF}/requests/${id}`)}
        />
      </Card>
      <div id={VENDOR_REGISTER_ANCHORS.vendors} className="min-w-0">
        <Card title={t('Vendors')}>
          <VendorList workspace={workspace} />
        </Card>
      </div>
      {workspace.can_manage ? (
        <>
          <Card title={t('Add a vendor')}>
            <VendorForm
              vendor={null}
              actions={actions}
              onSaved={(id) => router.push(`${VENDOR_BASE_HREF}/${id}`)}
            />
          </Card>
          {workspace.can_edit_settings !== false ? (
            <Card
              title={t('Approval settings')}
              description={t(
                'Changes apply to requests submitted from now on.',
              )}
            >
              <SettingsForm workspace={workspace} actions={actions} />
            </Card>
          ) : null}
        </>
      ) : null}
      {registers ? (
        <VendorRegisters
          registers={registers}
          vendors={workspace.vendors
            .filter((vendor) => vendor.active)
            .map(({ id, name }) => ({ id, name }))}
          actions={actions}
        />
      ) : null}
    </section>
  );
}
