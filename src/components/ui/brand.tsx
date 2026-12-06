// Shared Homeish lockup: the roof-and-entry mark beside the Quicksand wordmark, with an optional line under it.

// The mark stretches to the text column's height, and the column trims to cap height and baseline, so the mark's top meets the wordmark and its foot meets the last line.
const sizes = {
  default: {
    gap: 'gap-space-3',
    name: 'text-display',
    subtitle: 'text-body',
  },
  compact: {
    gap: 'gap-space-2',
    name: 'text-heading',
    subtitle: 'max-w-48 text-caption',
  },
} as const;

export function Brand({
  size = 'default',
  subtitle,
}: {
  size?: keyof typeof sizes;
  subtitle?: string | undefined;
}) {
  const style = sizes[size];
  return (
    <span className={`inline-grid grid-flow-col ${style.gap}`}>
      {/* contain-size stops the mark's own drawing from setting the row height, so it takes the text column's height instead. */}
      <span aria-hidden="true" className="block aspect-square contain-size">
        <svg
          className="block size-full"
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
          viewBox="9 12 66 64"
        >
          <path
            className="stroke-brand"
            d="M12 41 42 15l30 26M20 36v37h44V36"
            strokeWidth="5"
          />
          <path
            className="stroke-ink"
            d="M32 73V49h20v24M34 30h16"
            strokeWidth="4"
          />
          <circle className="fill-brand" cx="42" cy="42" r="3" />
        </svg>
      </span>
      <span className="text-trim-cap grid min-w-0 content-between gap-space-1">
        <span
          className={`font-heading font-bold leading-none text-ink ${style.name}`}
        >
          Homeish
        </span>
        {subtitle ? (
          <span
            className={`truncate leading-tight text-ink-muted ${style.subtitle}`}
            title={subtitle}
          >
            {' '}
            {subtitle}
          </span>
        ) : null}
      </span>
    </span>
  );
}
