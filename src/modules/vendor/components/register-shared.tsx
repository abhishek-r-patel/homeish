// Share vendor register layout, errors, helpers and summary values.
'use client';
import { ErrorPanel } from '@/components/ui/feedback';
import { StatTile } from '@/components/ui/record-display';
import { ValidationError } from '@/core/errors';
import { formatLocalizedDate } from '@/core/i18n/format';
import { VENDOR_PAYMENT_FREQUENCIES } from '@/modules/vendor/schemas/register-common';
import type { VendorSummary } from '@/modules/vendor/schemas/register-read-models';
import { rupeesToPaise } from '@/modules/vendor/server/presentation';
import type { ReactNode } from 'react';
import { useVendorPresentation } from './presentation';
import { readRupees } from './workspace-forms';

export type RegisterLoad<T> =
  { ok: true; data: T } | { ok: false; message: string; referenceId?: string };

export type VendorOption = { id: string; name: string };

export const VENDOR_REGISTER_ANCHORS = {
  vendors: 'vendors',
  contracts: 'contracts',
  checks: 'agency-checks',
  workOrders: 'work-orders',
  bills: 'bills',
  ratings: 'ratings',
} as const;

export const FREQUENCY_LABELS: Record<
  (typeof VENDOR_PAYMENT_FREQUENCIES)[number],
  string
> = {
  monthly: 'Monthly',
  quarterly: 'Quarterly',
  half_yearly: 'Half-yearly',
  yearly: 'Yearly',
  one_time: 'One-time',
};

export const text = (form: FormData, name: string) =>
  String(form.get(name) ?? '');

export function optionalInteger(form: FormData, name: string) {
  const value = text(form, name).trim();
  return value === '' ? null : Number(value);
}

export function optionalRupees(form: FormData, name: string, field: string) {
  return text(form, name).trim() === '' ? null : readRupees(form, name, field);
}

export function rupeesOrZero(form: FormData, name: string, field: string) {
  const paise = rupeesToPaise(text(form, name));
  if (paise === null || paise < 0) {
    throw new ValidationError({
      [field]: 'Enter an amount in rupees, for example 25000 or 1250.50.',
    });
  }
  return paise;
}

export function shiftDate(iso: string, days: number, years = 0) {
  const value = new Date(`${iso}T00:00:00Z`);
  value.setUTCFullYear(value.getUTCFullYear() + years);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

export function useMonth() {
  const { locale } = useVendorPresentation();
  return (value: string) =>
    formatLocalizedDate(new Date(value), locale ?? 'en', {
      month: 'long',
      year: 'numeric',
      timeZone: 'Asia/Kolkata',
    });
}

export function Section({ id, children }: { id: string; children: ReactNode }) {
  return (
    <div id={id} className="min-w-0">
      {children}
    </div>
  );
}

export function RegisterError({
  title,
  load,
}: {
  title: string;
  load: Extract<RegisterLoad<unknown>, { ok: false }>;
}) {
  const { t, translateFeedback } = useVendorPresentation();
  return (
    <ErrorPanel
      title={title}
      message={translateFeedback(load.message)}
      referenceId={load.referenceId}
      action={
        <a
          href=""
          className="inline-flex min-h-12 w-fit items-center text-brand underline"
        >
          {t('Retry')}
        </a>
      }
    />
  );
}

export function MoreForm({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <details className="rounded-md border border-rule p-space-3">
      <summary className="min-h-12 cursor-pointer content-center text-body-strong text-brand">
        {label}
      </summary>
      <div className="mt-space-3">{children}</div>
    </details>
  );
}

export function Row({ children }: { children: ReactNode }) {
  return (
    <li className="grid min-w-0 gap-space-2 rounded-md border border-rule p-space-4">
      {children}
    </li>
  );
}

export function VendorSummaryStrip({
  load,
  scoped = false,
}: {
  load: RegisterLoad<VendorSummary>;
  scoped?: boolean;
}) {
  const { t, money, number } = useVendorPresentation();
  if (!load.ok)
    return <RegisterError title={t('Vendor summary')} load={load} />;
  const summary = load.data;
  const anchor = (key: keyof typeof VENDOR_REGISTER_ANCHORS) =>
    `#${VENDOR_REGISTER_ANCHORS[key]}`;
  return (
    <section
      aria-label={t('Vendor summary')}
      className="grid grid-cols-1 gap-space-3 medium:grid-cols-3"
    >
      {summary.active_vendors !== null ? (
        <StatTile
          label={t('Active vendors')}
          value={number(summary.active_vendors)}
          href={anchor('vendors')}
        />
      ) : null}
      <StatTile
        label={t('Active contract value')}
        value={money(summary.active_contract_value_paise)}
        context={t('Per year')}
        href={anchor('contracts')}
      />
      <StatTile
        label={t('Renewals due')}
        value={number(summary.renewals_due)}
        context={t('{general} contracts · {amc} AMC', {
          general: number(summary.renewals_due_general),
          amc: number(summary.renewals_due_amc),
        })}
        href={anchor('contracts')}
      />
      <StatTile
        label={t('Average rating')}
        value={
          summary.rating_average === null
            ? '—'
            : t('{average} of 5', { average: summary.rating_average })
        }
        context={t('{count} ratings', { count: number(summary.rating_count) })}
        href={anchor(scoped ? 'ratings' : 'vendors')}
      />
      <StatTile
        label={t('Open work orders')}
        value={number(summary.open_work_orders)}
        href={anchor('workOrders')}
      />
      <StatTile
        label={t('Overdue AMC services')}
        value={number(summary.overdue_amc_services)}
        href="/admin/amc"
      />
      <StatTile
        label={t('Bills owed')}
        value={money(summary.bills_owed_paise)}
        context={t('{count} open bills', {
          count: number(summary.bills_owed_count),
        })}
        href={anchor('bills')}
      />
    </section>
  );
}
