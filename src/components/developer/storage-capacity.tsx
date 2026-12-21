// Record developer-declared storage capacity and show aggregate warning states.
'use client';
import { useId } from 'react';
import { Card } from '@/components/ui/record-display';
import { ModuleActionForm } from '@/components/ui/module-action-form';
import { TextInput } from '@/components/ui/text-input';
import type { StorageSummary } from '@/core/schemas/privacy-exit';
import { storageCapacityInputSchema } from '@/core/schemas/privacy-exit';
import { setDeveloperStorageCapacityAction } from '@/app/developer/usage/actions';

export function DeveloperStorageCapacity({
  summary,
}: {
  summary: StorageSummary;
}) {
  const id = useId();
  const measuredBytes = summary.snapshots.reduce(
    (total, snapshot) => total + BigInt(snapshot.size_bytes),
    BigInt(0),
  );
  const capacity = summary.capacity_bytes
    ? BigInt(summary.capacity_bytes)
    : null;
  const ratio =
    capacity && capacity > BigInt(0)
      ? Number((measuredBytes * BigInt(100)) / capacity)
      : null;
  return (
    <Card title="Private Storage">
      {capacity === null ? (
        <p className="text-body text-danger">
          Capacity is unknown. No zero or percentage is inferred.
        </p>
      ) : (
        <p className="text-body">
          {measuredBytes.toString()} measured bytes / {capacity.toString()}{' '}
          declared bytes
          {ratio !== null ? ` · ${ratio}%` : ''}
          {ratio !== null && ratio >= 95
            ? ' · Critical threshold'
            : ratio !== null && ratio >= 80
              ? ' · Warning threshold'
              : ''}
        </p>
      )}
      <p className="text-caption text-ink-muted">
        {summary.unknown_ownership_count} unknown-ownership object(s). Counts
        and bytes only. No file names, contents, deletion or upload block.
      </p>
      {summary.threshold_events.length ? (
        <ul className="grid gap-space-2 text-caption text-danger">
          {summary.threshold_events.slice(0, 5).map((event) => (
            <li
              key={`${event.society_id}-${event.measured_on}-${event.threshold_percent}`}
            >
              {event.measured_on}: society {event.society_id.slice(0, 8)}{' '}
              crossed {event.threshold_percent}% ({event.measured_bytes}/
              {event.capacity_bytes} bytes).
            </li>
          ))}
        </ul>
      ) : null}
      <ModuleActionForm
        action={setDeveloperStorageCapacityAction}
        submitLabel="Save Declared Capacity"
        idempotent
        input={(form) =>
          storageCapacityInputSchema.parse({
            capacityBytes: Number(form.get('capacityBytes') ?? 0),
            reviewedOn: String(form.get('reviewedOn') ?? ''),
          })
        }
      >
        <div className="grid gap-space-3 medium:grid-cols-2">
          <TextInput
            id={`${id}-capacity`}
            name="capacityBytes"
            type="number"
            min={1}
            label="Total declared capacity in bytes"
            defaultValue={summary.capacity_bytes ?? ''}
            required
          />
          <TextInput
            id={`${id}-review`}
            name="reviewedOn"
            type="date"
            label="Reviewed on"
            defaultValue={summary.capacity_reviewed_on ?? ''}
            required
          />
        </div>
      </ModuleActionForm>
    </Card>
  );
}
