// Load permitted societies and role places for the P54 shell picker.
import type { SocietyRole } from '../permissions';
import { getResidentFlatOptions } from '../home/workspace-operations';
import type { RequestContext } from './request-context';

export interface ShellSociety {
  id: string;
  name: string;
}

export interface ShellPlace {
  societyId: string;
  societyName: string;
  href: string;
  label: string;
  active: boolean;
  allFlats?: boolean;
  unitId?: string | null;
}

export async function readShellSocietyContact(
  context: Pick<RequestContext, 'db' | 'logger' | 'societyId'>,
) {
  if (!context.societyId) return null;
  const { data, error } = await context.db
    .from('societies')
    .select('name, address, city, contact_email, contact_phone')
    .eq('id', context.societyId)
    .maybeSingle();
  if (error || !data) {
    context.logger.warn('shell.society_contact_unavailable', {
      societyId: context.societyId,
      databaseCode: error?.code,
    });
    return null;
  }
  return {
    name: data.name,
    address: data.address,
    city: data.city,
    contactEmail: data.contact_email,
    contactPhone: data.contact_phone,
  };
}

export async function getShellData(context: RequestContext) {
  const { data, error } = await context.db
    .from('societies')
    .select('id, name')
    .in(
      'id',
      context.memberships.map((membership) => membership.societyId),
    );
  if (error) {
    throw new Error('Could not load the society picker.', { cause: error });
  }
  const bodyNameResults = await Promise.all(
    context.memberships.map((membership) =>
      context.db.rpc('society_managing_body_name_get', {
        p_society_id: membership.societyId,
      }),
    ),
  );
  const failedBodyName = bodyNameResults.find((result) => result.error);
  if (failedBodyName?.error) {
    throw new Error('Could not load managing-body names.', {
      cause: failedBodyName.error,
    });
  }
  const bodyNames = new Map(
    context.memberships.map((membership, index) => [
      membership.societyId,
      bodyNameResults[index]?.data,
    ]),
  );
  const societyContact = await readShellSocietyContact(context);
  const societyNames = new Map(
    data.map((society) => [society.id, society.name]),
  );
  const places: ShellPlace[] = (
    await Promise.all(
      context.memberships.map(async (membership) => {
        const societyName = societyNames.get(membership.societyId) ?? 'Society';
        const roles = new Set<SocietyRole>(membership.roles);
        const societyPlaces: ShellPlace[] = [];
        if (roles.has('resident')) {
          const flatOptions = await getResidentFlatOptions(
            context,
            membership.societyId,
          );
          if (flatOptions.length > 1) {
            societyPlaces.push(
              ...flatOptions.map((option) => ({
                societyId: membership.societyId,
                societyName,
                href: '/home',
                label: `${option.label} · My home`,
                active: option.selected,
                unitId: option.unit_id,
                allFlats: false,
              })),
              {
                societyId: membership.societyId,
                societyName,
                href: '/home',
                label: 'All my flats · My home',
                active: flatOptions.some((option) => option.all_flats),
                unitId: null,
                allFlats: true,
              },
            );
          } else {
            societyPlaces.push({
              societyId: membership.societyId,
              societyName,
              href: '/home',
              label: flatOptions[0]
                ? `${flatOptions[0].label} · My home`
                : 'My home',
              active: true,
              unitId: flatOptions[0]?.unit_id,
              allFlats: false,
            });
          }
        }
        if (roles.has('admin') || roles.has('committee')) {
          societyPlaces.push({
            societyId: membership.societyId,
            societyName,
            href: '/admin',
            label: bodyNames.get(membership.societyId) ?? 'Association',
            active: false,
          });
        }
        if (roles.has('guard')) {
          societyPlaces.push({
            societyId: membership.societyId,
            societyName,
            href: '/guard',
            label: 'Gate desk',
            active: false,
          });
        }
        if (roles.has('hk_supervisor')) {
          societyPlaces.push({
            societyId: membership.societyId,
            societyName,
            href: '/housekeeping',
            label: 'Housekeeping',
            active: false,
          });
        }
        return societyPlaces;
      }),
    )
  ).flat();

  return {
    activeSocietyId: context.societyId,
    places,
    societies: data.map((society) => ({
      id: society.id,
      name: society.name,
    })),
    societyContact,
  };
}
