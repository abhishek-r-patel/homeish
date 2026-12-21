// Shared status, identity and record display components.
'use client';

import type { ReactNode } from 'react';
import { useId } from 'react';

import { StatusChip, type ProductStatus } from './data-display';

type CardProps = {
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  description?: ReactNode;
  title?: string;
};

type ListItemBaseProps = {
  className?: string;
  secondary?: ReactNode;
  status?: ProductStatus;
  title: ReactNode;
  trailing?: ReactNode;
};

type ListItemProps = ListItemBaseProps &
  (
    | { href: string; onClick?: never }
    | { href?: never; onClick: () => void }
    | { href?: never; onClick?: never }
  );

type StatTileProps = {
  context?: ReactNode;
  href?: string;
  icon?: ReactNode;
  label: string;
  value: ReactNode;
};

export function Card({
  action,
  children,
  className = '',
  description,
  title,
}: CardProps) {
  const headingId = useId();
  const content = (
    <>
      {title || action ? (
        <header className="mb-space-4 flex items-start justify-between gap-space-3">
          {title ? (
            <div className="grid min-w-0 gap-space-1">
              <h2 className="text-subheading" id={headingId}>
                {title}
              </h2>
              {description ? (
                <p className="text-caption text-ink-muted">{description}</p>
              ) : null}
            </div>
          ) : null}
          {action}
        </header>
      ) : null}
      {children}
    </>
  );
  const classNames = `min-w-0 rounded-lg border border-rule bg-surface p-space-4 shadow-card medium:p-space-5 ${className}`;

  return title ? (
    <section aria-labelledby={headingId} className={classNames}>
      {content}
    </section>
  ) : (
    <div className={classNames}>{content}</div>
  );
}

export function ListItem({
  className = '',
  href,
  onClick,
  secondary,
  status,
  title,
  trailing,
}: ListItemProps) {
  const content = (
    <>
      <span className="min-w-0 flex-1">
        <span className="block text-body-strong">{title}</span>
        {secondary ? (
          <span className="mt-space-1 block text-caption text-ink-muted">
            {secondary}
          </span>
        ) : null}
      </span>
      {status ? <StatusChip status={status} /> : null}
      {trailing ? <span className="shrink-0">{trailing}</span> : null}
      {href ? (
        <span aria-hidden="true" className="text-ink-muted">
          ›
        </span>
      ) : null}
    </>
  );
  const classNames = `flex min-h-14 w-full items-center gap-space-3 border-b border-rule px-space-4 py-space-3 text-left text-ink ${className}`;

  if (href) {
    return (
      <a className={classNames} href={href}>
        {content}
      </a>
    );
  }
  if (onClick) {
    return (
      <button className={classNames} onClick={onClick} type="button">
        {content}
      </button>
    );
  }
  return <div className={classNames}>{content}</div>;
}

export function StatTile({ context, href, icon, label, value }: StatTileProps) {
  const valueText = String(value);
  const commaParts = valueText.split(',');
  let valueParts = commaParts.map((part, index) =>
    index < commaParts.length - 1 ? `${part},` : part,
  );
  if (commaParts.length === 1) {
    const currencyAmount = /^(.*?(?:Rs\.|₹)\s*-?)(\d+)(\.\d+)?$/.exec(
      valueText,
    );
    if (currencyAmount) {
      const [, prefix, integer, fraction = ''] = currencyAmount;
      const boundaries: number[] = [];
      for (let boundary = integer.length - 3; boundary > 0; boundary -= 2) {
        boundaries.push(boundary);
      }
      if (boundaries.length) {
        const groups = [...boundaries]
          .reverse()
          .map((boundary, index, ordered) =>
            integer.slice(index === 0 ? 0 : ordered[index - 1], boundary),
          );
        groups.push(integer.slice(boundaries[0]));
        valueParts = groups.map((group, index) =>
          index === 0
            ? `${prefix}${group}`
            : index === groups.length - 1
              ? `${group}${fraction}`
              : group,
        );
      }
    }
  }
  const content = (
    <>
      <span className="block pr-space-10 text-caption text-ink-muted">
        {label}
      </span>
      {icon ? (
        <span className="absolute right-space-4 top-space-4" aria-hidden="true">
          {icon}
        </span>
      ) : null}
      <span
        className={`mt-space-1 block ${valueParts.length > 1 ? 'break-normal' : 'break-all'} text-display font-semibold tabular-nums`}
      >
        {valueParts.map((part, index) => (
          <span key={index}>
            {part}
            {index < valueParts.length - 1 ? <wbr /> : null}
          </span>
        ))}
      </span>
      {context ? (
        <span className="mt-space-1 block text-caption text-ink-muted">
          {context}
        </span>
      ) : null}
    </>
  );
  const className =
    'relative block overflow-hidden rounded-lg border border-rule bg-surface p-space-4 shadow-card before:absolute before:inset-x-0 before:top-0 before:h-1 before:bg-brand/20';

  return href ? (
    <a
      className={`${className} transition duration-motion-base ease-out hover:-translate-y-0.5 hover:border-brand/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus active:scale-[0.98]`}
      href={href}
    >
      <span className="flex items-start justify-between gap-space-2">
        <span className="min-w-0 flex-1">{content}</span>
        <span aria-hidden="true" className="text-ink-muted">
          ›
        </span>
      </span>
    </a>
  ) : (
    <div className={className}>{content}</div>
  );
}
