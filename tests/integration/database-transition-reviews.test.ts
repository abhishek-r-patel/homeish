// Verify live transition checks, party acknowledgements and follow-up privacy.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createTestDatabase,
  dbError,
  hasDatabase,
  newAuthUser,
  type TestDatabase,
} from './support/database';

const test = hasDatabase ? it : it.skip;

describe('household transition reviews', () => {
  let database: TestDatabase;
  let societyId: string;
  let otherSocietyId: string;
  let unitId: string;
  let moveId: string;
  let handoverItemId: string;
  let adminId: string;
  let ownerId: string;
  let otherId: string;
  let adminMembershipId: string;
  let ownerMembershipId: string;

  beforeAll(async () => {
    database = await createTestDatabase();
    const fixture = await database.asSuperuser(async (client) => {
      adminId = await newAuthUser(client, 'transition-admin@example.test');
      ownerId = await newAuthUser(client, 'transition-owner@example.test');
      otherId = await newAuthUser(client, 'transition-other@example.test');
      for (const [userId, name] of [
        [adminId, 'Transition Admin'],
        [ownerId, 'Transition Owner'],
        [otherId, 'Other Resident'],
      ]) {
        await client.query(
          `insert into public.profiles(id,email,full_name)
           values($1,$2,$3) on conflict(id) do update set full_name=excluded.full_name`,
          [
            userId,
            `${name!.toLowerCase().replaceAll(' ', '-')}@example.test`,
            name,
          ],
        );
      }
      const society = (
        await client.query<{ id: string }>(
          `insert into public.societies(name,created_by)
           values('Transition A',$1) returning id`,
          [adminId],
        )
      ).rows[0]!.id;
      const otherSociety = (
        await client.query<{ id: string }>(
          `insert into public.societies(name,created_by)
           values('Transition B',$1) returning id`,
          [adminId],
        )
      ).rows[0]!.id;
      const adminMembership = (
        await client.query<{ id: string }>(
          `insert into public.memberships(society_id,user_id,roles,status)
           values($1,$2,array['admin','resident'],'active') returning id`,
          [society, adminId],
        )
      ).rows[0]!.id;
      const ownerMembership = (
        await client.query<{ id: string }>(
          `insert into public.memberships(society_id,user_id,roles,status)
           values($1,$2,array['resident'],'active') returning id`,
          [society, ownerId],
        )
      ).rows[0]!.id;
      await client.query(
        `insert into public.memberships(society_id,user_id,roles,status)
         values($1,$2,array['resident'],'active')`,
        [otherSociety, otherId],
      );
      const unit = (
        await client.query<{ id: string }>(
          `insert into public.units(society_id,number,created_by)
           values($1,'T-101',$2) returning id`,
          [society, adminId],
        )
      ).rows[0]!.id;
      const ownerOccupancy = (
        await client.query<{ id: string }>(
          `insert into public.unit_occupants(
             society_id,unit_id,membership_id,relationship,status,is_primary,
             is_approver,started_at,created_by
           ) values($1,$2,$3,'owner','active',true,true,current_date,$4)
           returning id`,
          [society, unit, ownerMembership, adminId],
        )
      ).rows[0]!.id;
      const move = (
        await client.query<{ id: string }>(
          `insert into public.tenancy_moves(
             society_id,unit_id,tenant_membership_id,occupancy_id,kind,
             starts_at,ends_at,status,client_request_id,created_by,updated_by
           ) values(
             $1,$2,$3,$4,'move_out',clock_timestamp()+interval '1 day',
             clock_timestamp()+interval '1 day 1 hour','pending_review',$5,$6,$6
           ) returning id`,
          [
            society,
            unit,
            ownerMembership,
            ownerOccupancy,
            crypto.randomUUID(),
            adminId,
          ],
        )
      ).rows[0]!.id;
      const handover = (
        await client.query<{ id: string }>(
          `insert into public.unit_handovers(
             society_id,unit_id,event_type,move_id,handover_on,status,
             client_request_id,created_by,updated_by
           ) values($1,$2,'tenant_move_out',$3,current_date,'open',$4,$5,$5)
           returning id`,
          [society, unit, move, crypto.randomUUID(), adminId],
        )
      ).rows[0]!.id;
      const item = (
        await client.query<{ id: string }>(
          `insert into public.unit_handover_items(
             society_id,handover_id,position,item_key,label,response
           ) values($1,$2,1,'keys','Keys','no') returning id`,
          [society, handover],
        )
      ).rows[0]!.id;
      await client.query(
        `insert into public.module_configs(society_id,module_key,enabled,settings)
         values($1,'core',true,'{}'),($1,'tenancy',true,'{}'),
           ($2,'core',true,'{}'),($2,'tenancy',true,'{}')`,
        [society, otherSociety],
      );
      return {
        society,
        otherSociety,
        unit,
        move,
        item,
        adminMembership,
        ownerMembership,
      };
    });
    societyId = fixture.society;
    otherSocietyId = fixture.otherSociety;
    unitId = fixture.unit;
    moveId = fixture.move;
    handoverItemId = fixture.item;
    adminMembershipId = fixture.adminMembership;
    ownerMembershipId = fixture.ownerMembership;
  });

  afterAll(async () => {
    await database.drop();
  });

  test('returns safe live counts, assigns exact items and records only own acknowledgement', async () => {
    const review = await database.asRole(
      'authenticated',
      { sub: adminId },
      async (client) =>
        (
          await client.query<{ value: unknown }>(
            'select public.tenancy_transition_review_get($1,$2,null) as value',
            [societyId, moveId],
          )
        ).rows[0]!.value,
    );
    expect(review).toMatchObject({
      can_manage: true,
      unit_id: unitId,
      move_id: moveId,
    });
    expect(
      (review as { sources: { key: string; count: number }[] }).sources.find(
        ({ key }) => key === 'unit_handover_item',
      )?.count,
    ).toBe(1);

    const actionId = await database.asRole(
      'authenticated',
      { sub: adminId },
      async (client) =>
        (
          await client.query<{ id: string }>(
            `select public.tenancy_transition_followup_assign(
               $1,$2,null,'unit_handover_item',$3,$4,
               'Confirm the keys are returned.',current_date+1,$5,1,$6,$7
             ) as id`,
            [
              societyId,
              moveId,
              handoverItemId,
              adminMembershipId,
              null,
              crypto.randomUUID(),
              crypto.randomUUID(),
            ],
          )
        ).rows[0]!.id,
      { commit: true },
    );
    await database.asRole(
      'authenticated',
      { sub: ownerId },
      (client) =>
        client.query(
          `select public.tenancy_transition_acknowledge(
             $1,$2,1,null,null,$3
           )`,
          [societyId, actionId, crypto.randomUUID()],
        ),
      { commit: true },
    );
    const acknowledgement = await database.asRole(
      'authenticated',
      { sub: ownerId },
      async (client) =>
        (
          await client.query<{ value: unknown }>(
            'select public.tenancy_transition_followups_get($1,$2,null) as value',
            [societyId, moveId],
          )
        ).rows[0]!.value as { id: string; acknowledgements: unknown[] }[],
    );
    expect(acknowledgement[0]?.id).toBe(actionId);
    expect(acknowledgement[0]?.acknowledgements).toHaveLength(1);
    expect(
      await database.asRole('authenticated', { sub: otherId }, (client) =>
        dbError(
          client.query(
            'select public.tenancy_transition_followups_get($1,$2,null)',
            [otherSocietyId, moveId],
          ),
        ),
      ),
    ).toMatchObject({ code: 'P0002' });
  });

  test('keeps overdue reminders idempotent and marks lost assignees for reassignment', async () => {
    const created = await database.asRole(
      'authenticated',
      { sub: adminId },
      async (client) =>
        (
          await client.query<{ id: string }>(
            `select public.tenancy_transition_followup_assign(
               $1,$2,null,'parcels',null,$3,
               'Coordinate a parcel still in custody.',current_date,
               null,1,$4,$5
             ) as id`,
            [
              societyId,
              moveId,
              adminMembershipId,
              crypto.randomUUID(),
              crypto.randomUUID(),
            ],
          )
        ).rows[0]!.id,
      { commit: true },
    );
    const reminders = await database.asRole(
      'service_role',
      { sub: adminId },
      async (client) => {
        const first = await client.query<{ sent: number }>(
          'select public.tenancy_transition_reminders_run($1,$2) as sent',
          [societyId, crypto.randomUUID()],
        );
        const second = await client.query<{ sent: number }>(
          'select public.tenancy_transition_reminders_run($1,$2) as sent',
          [societyId, crypto.randomUUID()],
        );
        return [first.rows[0]!.sent, second.rows[0]!.sent];
      },
      { commit: true },
    );
    expect(reminders).toEqual([1, 0]);

    await database.asSuperuser((client) =>
      client.query(
        `update public.memberships set status='deactivated' where id=$1`,
        [adminMembershipId],
      ),
    );
    await database.asRole(
      'service_role',
      { sub: adminId },
      (client) =>
        client.query('select public.tenancy_transition_reminders_run($1,$2)', [
          societyId,
          crypto.randomUUID(),
        ]),
      { commit: true },
    );
    const reassigned = await database.asSuperuser(
      async (client) =>
        (
          await client.query<{ status: string }>(
            'select status from public.tenancy_transition_actions where id=$1',
            [created],
          )
        ).rows[0]!.status,
    );
    expect(reassigned).toBe('needs_reassignment');
    expect(ownerMembershipId).toBeTruthy();
  });
});
