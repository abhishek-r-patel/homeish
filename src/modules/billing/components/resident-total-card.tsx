// Show the resident's exact billing total on the one allowed Bills holo card.
import Link from 'next/link';
import { RiArrowRightLine } from '@remixicon/react';
import { ModuleIconTile } from '@/components/ui/module-icon';

export function ResidentBillsTotalCard({
  amount,
  awaitingLine,
  dueLine,
  label,
  missingPaymentDetails,
  overdue = false,
  payHref,
  payLabel,
}: {
  amount: string;
  awaitingLine?: string;
  dueLine?: string | null;
  label: string;
  missingPaymentDetails?: string;
  overdue?: boolean;
  payHref?: string;
  payLabel?: string;
}) {
  return (
    <section
      aria-label={label}
      className="holo-surface rounded-lg p-space-5 shadow-card medium:p-space-6"
    >
      <div className="relative z-10 grid gap-space-4">
        <div className="flex items-center justify-between gap-space-3">
          <h2 className="text-body-strong">{label}</h2>
          <ModuleIconTile moduleKey="billing" size="sm" />
        </div>
        <p
          className={`break-all text-display font-extrabold tracking-tight tabular-nums ${overdue ? 'text-danger' : ''}`}
        >
          {amount}
        </p>
        {dueLine ? <p className="text-body">{dueLine}</p> : null}
        {awaitingLine ? <p className="text-body">{awaitingLine}</p> : null}
        {payHref && payLabel ? (
          <div>
            <Link
              className="inline-flex min-h-12 items-center gap-space-2 rounded-full bg-holo-action px-space-5 text-body-strong text-on-holo-action transition duration-motion-fast ease-out hover:gap-space-3 active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
              href={payHref}
            >
              {payLabel}
              <RiArrowRightLine aria-hidden="true" className="size-5" />
            </Link>
          </div>
        ) : null}
        {missingPaymentDetails ? (
          <p className="text-body">{missingPaymentDetails}</p>
        ) : null}
      </div>
    </section>
  );
}
