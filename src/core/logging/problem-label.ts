// Build stable, safe problem labels from operation names and routes.
export function problemLabelFromRoute(route: string): string {
  const normalized = route
    .split('?')[0]
    ?.replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .toUpperCase();
  const stem = normalized || 'APPLICATION';
  return `${stem}_FAILED`.slice(0, 100);
}

export function normalizeProblemLabel(value: string): string {
  const normalized = value
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .toUpperCase();
  return (normalized || 'APPLICATION_FAILED').slice(0, 100);
}
