// Build disposable P70 societies for focused database tests.
import type { Client } from 'pg';
import { newAuthUser } from './database';

export async function createDeliveryCustodyFixture(client: Client) {
  const adminId = await newAuthUser(client, 'custody-admin@example.test');
  const guardId = await newAuthUser(client, 'custody-guard@example.test');
  const residentId = await newAuthUser(client, 'custody-resident@example.test');
  const secondResidentId = await newAuthUser(
    client,
    'custody-second-resident@example.test',
  );
  const outsiderId = await newAuthUser(client, 'custody-outsider@example.test');
  await client.query(
    `insert into public.profiles (id, email, full_name)
     values ($1, 'custody-admin@example.test', 'Synthetic Admin'),
       ($2, 'custody-guard@example.test', 'Synthetic Guard'),
       ($3, 'custody-resident@example.test', 'Synthetic Resident'),
       ($4, 'custody-second-resident@example.test', 'Second Resident'),
       ($5, 'custody-outsider@example.test', 'Outsider')`,
    [adminId, guardId, residentId, secondResidentId, outsiderId],
  );
  const societyId = (
    await client.query<{ id: string }>(
      `insert into public.societies (name, created_by)
       values ('Custody Society', $1) returning id`,
      [adminId],
    )
  ).rows[0]?.id;
  if (!societyId) throw new Error('Custody society was not created.');
  await client.query(
    `insert into public.module_configs (society_id, module_key, enabled, settings)
     values ($1, 'core', true, '{}'::jsonb),
       ($1, 'delivery', true,
        '{"response_timeout_minutes":3,"uncollected_days":3,"leave_at_gate_enabled":true}'::jsonb)`,
    [societyId],
  );
  await client.query(
    `insert into public.memberships (society_id, user_id, roles, status)
     values ($1, $2, ARRAY['admin']::text[], 'active'),
       ($1, $3, ARRAY['guard']::text[], 'active'),
       ($1, $4, ARRAY['resident']::text[], 'active'),
       ($1, $5, ARRAY['resident']::text[], 'active'),
       ($1, $6, ARRAY['resident']::text[], 'active')`,
    [societyId, adminId, guardId, residentId, secondResidentId, outsiderId],
  );
  const units = (
    await client.query<{ id: string; number: string }>(
      `insert into public.units (society_id, number, created_by)
       values ($1, 'A-101', $2), ($1, 'A-102', $2) returning id, number`,
      [societyId, adminId],
    )
  ).rows;
  const membershipRows = await client.query<{
    id: string;
    user_id: string;
  }>(
    `select id, user_id from public.memberships
     where society_id = $1 and user_id = any($2::uuid[])`,
    [societyId, [residentId, secondResidentId, outsiderId]],
  );
  const membershipId = (userId: string) =>
    membershipRows.rows.find((row) => row.user_id === userId)?.id;
  const residentMembershipId = membershipId(residentId);
  const secondResidentMembershipId = membershipId(secondResidentId);
  const outsiderMembershipId = membershipId(outsiderId);
  const [firstUnit, secondUnit] = units;
  if (
    !firstUnit ||
    !secondUnit ||
    !residentMembershipId ||
    !secondResidentMembershipId ||
    !outsiderMembershipId
  ) {
    throw new Error('Custody memberships or units were not created.');
  }
  await client.query(
    `insert into public.unit_occupants (
      society_id, unit_id, membership_id, relationship, is_primary,
      is_approver, status, created_by
    ) values
      ($1, $2, $3, 'owner', true, true, 'active', $4),
      ($1, $2, $5, 'family', false, false, 'active', $4),
      ($1, $6, $7, 'owner', true, true, 'active', $4)`,
    [
      societyId,
      firstUnit.id,
      residentMembershipId,
      adminId,
      secondResidentMembershipId,
      secondUnit.id,
      outsiderMembershipId,
    ],
  );
  const guardRosterId = (
    await client.query<{ id: string }>(
      `insert into public.guard_roster (
         society_id, name, membership_id, created_by
       ) values ($1, 'Synthetic Guard', null, $2) returning id`,
      [societyId, adminId],
    )
  ).rows[0]?.id;
  if (!guardRosterId) throw new Error('Custody guard was not created.');
  const activated = await client.query<{
    activated: { deskId?: string; shelfId?: string };
  }>(
    `select public.delivery_custody_activate(
       $1, $2, 'custody-activate'
     ) as activated`,
    [societyId, adminId],
  );
  const state = activated.rows[0]?.activated as
    { deskId?: string; shelfId?: string } | undefined;
  if (!state?.deskId || !state?.shelfId) {
    throw new Error('Custody locations were not created.');
  }
  return {
    adminId,
    guardId,
    guardRosterId,
    outsiderId,
    residentId,
    secondResidentId,
    societyId,
    unitId: firstUnit.id,
    secondUnitId: secondUnit.id,
    deskId: state.deskId,
    shelfId: state.shelfId,
  };
}

export async function createReadyPackage(
  client: Client,
  fixture: Awaited<ReturnType<typeof createDeliveryCustodyFixture>>,
  label: string,
) {
  const created = await client.query<{ id: string }>(
    `select id from public.delivery_custody_create_entry(
       $1, $2, $3, $4, $5, null, 'parcel', null, $6, $7
     )`,
    [
      fixture.guardId,
      fixture.societyId,
      fixture.unitId,
      fixture.guardRosterId,
      label,
      crypto.randomUUID(),
      `${label}-create`,
    ],
  );
  const entryId = created.rows[0]?.id;
  if (!entryId) throw new Error('Custody entry was not created.');
  return entryId;
}
