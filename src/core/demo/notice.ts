// Decide whether the authenticated shell should show the host-locked demo notice.
import 'server-only';
import { headers } from 'next/headers';
import { serverEnvironment } from '../config/server-env';
import { resolveSiteSurface } from '../config/host-routing';
import type { RequestContext } from '../tenancy/request-context';

export async function getDemoShellNotice(context: RequestContext) {
  const host = (await headers()).get('host');
  if (
    resolveSiteSurface(host, serverEnvironment.routing) !== 'demo' ||
    !context.societyId
  ) {
    return { isDemo: false, nextResetDay: null };
  }
  const { data: value, error } = await context.db.rpc('demo_notice_get', {
    p_society_id: context.societyId,
  });
  if (error) {
    throw new Error('Could not load the demo notice.', { cause: error });
  }
  if (
    typeof value !== 'object' ||
    value === null ||
    !('isDemo' in value) ||
    value.isDemo !== true
  ) {
    throw new Error('The demo host has no labelled demo society session.');
  }
  const nextReset =
    'nextResetDay' in value && value.nextResetDay !== null
      ? String(value.nextResetDay)
      : null;
  if (nextReset && !/^\d{4}-\d{2}-\d{2}$/.test(nextReset)) {
    throw new Error('The next demo reset date is invalid.');
  }
  return { isDemo: true, nextResetDay: nextReset };
}
