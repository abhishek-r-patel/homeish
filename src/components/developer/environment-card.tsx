// Read-only Homeish environment links and health.
import { Chip } from '@/components/ui/data-display';
import { Card } from '@/components/ui/record-display';
import type {
  EnvironmentHealth,
  EnvironmentStatus,
} from '@/core/developer/environment-status';

const healthPresentation: Record<
  EnvironmentHealth,
  { label: string; tone: 'success' | 'danger' | 'info' }
> = {
  up: { label: 'Up', tone: 'success' },
  down: { label: 'Not Responding', tone: 'danger' },
  checking: { label: 'Checking', tone: 'info' },
};

export function DeveloperEnvironmentCard({
  environments,
}: {
  environments: EnvironmentStatus[];
}) {
  return (
    <Card
      description="Read-only address, branch, database and health for each Homeish environment."
      title="Environments"
    >
      <ul className="grid divide-y divide-rule rounded-md border border-rule">
        {environments.map((environment) => {
          const health = healthPresentation[environment.health];
          return (
            <li
              className="grid gap-space-3 p-space-4 medium:grid-cols-[minmax(0,1fr)_auto] medium:items-center"
              key={environment.key}
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-space-2">
                  <a
                    className="min-w-0 break-all text-body-strong text-brand underline underline-offset-2 hover:text-brand-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                    href={`https://${environment.address}`}
                    rel="noreferrer"
                    target="_blank"
                  >
                    {environment.name}
                    <span className="sr-only"> (opens in a new tab)</span>
                  </a>
                  {environment.isCurrent ? (
                    <span className="text-caption text-ink-muted">
                      You are here
                    </span>
                  ) : null}
                </div>
                <p className="mt-space-1 break-all text-caption text-ink-muted">
                  {environment.address}
                </p>
                <p className="mt-space-1 text-caption text-ink-muted">
                  Branch: {environment.branch} · Database:{' '}
                  {environment.database}
                </p>
              </div>
              <Chip tone={health.tone}>{health.label}</Chip>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
