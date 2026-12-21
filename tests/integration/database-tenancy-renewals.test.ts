// Verify renewal privacy, exact confirmations and unchanged Core occupancy.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createTestDatabase,
  dbError,
  hasDatabase,
  newAuthUser,
  type TestDatabase,
} from './support/database';

const test = hasDatabase ? it : it.skip;

describe('tenancy renewals', () => {
  let database: TestDatabase;
  let societyId: string;
  let unitId: string;
  let occupancyId: string;
  let moveId: string;
  let adminId: string;
  let ownerId: string;
  let tenantId: string;

  beforeAll(async () => {
    database = await createTestDatabase();
    const fixture = await database.asSuperuser(async (client) => {
      adminId = await newAuthUser(client, 'renewal-admin@example.test');
      ownerId = await newAuthUser(client, 'renewal-owner@example.test');
      tenantId = await newAuthUser(client, 'renewal-tenant@example.test');
      for (const [userId, name] of [
        [adminId, 'Renewal Admin'],
        [ownerId, 'Renewal Owner'],
        [tenantId, 'Renewal Tenant'],
      ]) {
        await client.query(
          `insert into public.profiles(id,email,full_name) values($1,$2,$3)`,
          [
            userId,
            `${name!.toLowerCase().replaceAll(' ', '-')}@example.test`,
            name,
          ],
        );
      }
      const society = (
        await client.query<{ id: string }>(
          `insert into public.societies(name,created_by) values('Renewal A',$1)
           returning id`,
          [adminId],
        )
      ).rows[0]!.id;
      const membership = async (userId: string, roles: string[]) =>
        (
          await client.query<{ id: string }>(
            `insert into public.memberships(society_id,user_id,roles,status)
             values($1,$2,$3,'active') returning id`,
            [society, userId, roles],
          )
        ).rows[0]!.id;
      await membership(adminId, ['admin', 'resident']);
      const ownerMembershipId = await membership(ownerId, ['resident']);
      const tenantMembershipId = await membership(tenantId, ['resident']);
      const unit = (
        await client.query<{ id: string }>(
          `insert into public.units(society_id,number,created_by)
           values($1,'R-101',$2) returning id`,
          [society, adminId],
        )
      ).rows[0]!.id;
      const ownerOccupancy = (
        await client.query<{ id: string }>(
          `insert into public.unit_occupants(
             society_id,unit_id,membership_id,relationship,status,
             is_primary,is_approver,started_at,created_by
           ) values($1,$2,$3,'owner','active',true,true,current_date,$4)
           returning id`,
          [society, unit, ownerMembershipId, adminId],
        )
      ).rows[0]!.id;
      const tenantOccupancy = (
        await client.query<{ id: string }>(
          `insert into public.unit_occupants(
             society_id,unit_id,membership_id,relationship,status,
             is_primary,is_approver,started_at,created_by
           ) values($1,$2,$3,'tenant','active',false,true,current_date,$4)
           returning id`,
          [society, unit, tenantMembershipId, adminId],
        )
      ).rows[0]!.id;
      const move = (
        await client.query<{ id: string }>(
          `insert into public.tenancy_moves(
             society_id,unit_id,tenant_membership_id,occupancy_id,kind,
             starts_at,ends_at,agreement_expires_on,status,version,
             owner_consent_occupancy_id,consented_at,consented_by,
             approved_at,approved_by,completed_at,completed_by,
             agreement_type,agreement_starts_on,
             client_request_id,created_by,updated_by
           ) values(
             $1,$2,$3,$4,'move_in',clock_timestamp()-interval '10 days',
             clock_timestamp()-interval '9 days',
             '2027-01-31','completed',1,$5,clock_timestamp(),$6,
             clock_timestamp(),$7,clock_timestamp(),$7,
             'rental','2026-02-01',$8,$7,$7
           ) returning id`,
          [
            society,
            unit,
            tenantMembershipId,
            tenantOccupancy,
            ownerOccupancy,
            ownerId,
            adminId,
            crypto.randomUUID(),
          ],
        )
      ).rows[0]!.id;
      await client.query(
        `insert into public.module_configs(society_id,module_key,enabled,settings)
         values($1,'core',true,'{}'),($1,'tenancy',true,'{}')`,
        [society],
      );
      return { society, unit, tenantOccupancy, move };
    });
    societyId = fixture.society;
    unitId = fixture.unit;
    occupancyId = fixture.tenantOccupancy;
    moveId = fixture.move;
  });

  afterAll(async () => {
    await database.drop();
  });

  async function uploadAgreement() {
    const path = `${societyId}/renewals/${occupancyId}/${crypto.randomUUID()}.pdf`;
    await database.asSuperuser((client) =>
      client.query(
        `insert into storage.objects(bucket_id,name,metadata)
         values('tenancy-files',$1,jsonb_build_object(
           'mimetype','application/pdf','size',1024
         ))`,
        [path],
      ),
    );
    return path;
  }

  async function propose(
    path: string,
    clientRequestId = crypto.randomUUID(),
    startsOn = '2027-02-01',
    expiresOn = '2028-01-31',
  ) {
    return database.asRole(
      'authenticated',
      { sub: ownerId },
      async (client) =>
        (
          await client.query<{ id: string }>(
            `select public.tenancy_renewal_propose(
               $1,null,$2,$3::date,$4::date,'rental',
               $5,'application/pdf',1024,null,$6,$7
             ) as id`,
            [
              societyId,
              occupancyId,
              startsOn,
              expiresOn,
              path,
              clientRequestId,
              crypto.randomUUID(),
            ],
          )
        ).rows[0]!.id,
      { commit: true },
    );
  }

  test('updates term and reminders only after exact tenant and owner confirmation', async () => {
    const renewalId = await propose(await uploadAgreement());
    for (const userId of [tenantId, ownerId]) {
      await database.asRole(
        'authenticated',
        { sub: userId },
        (client) =>
          client.query('select public.tenancy_renewal_confirm($1,$2,1,$3)', [
            societyId,
            renewalId,
            crypto.randomUUID(),
          ]),
        { commit: true },
      );
    }
    await database.asRole(
      'authenticated',
      { sub: adminId },
      (client) =>
        client.query(
          `select public.tenancy_renewal_decide(
             $1,$2,1,'approved',null,$3
           )`,
          [societyId, renewalId, crypto.randomUUID()],
        ),
      { commit: true },
    );
    const result = await database.asSuperuser(async (client) => {
      const move = (
        await client.query<{ starts_on: string; expires_on: string }>(
          `select agreement_starts_on::text as starts_on,
                  agreement_expires_on::text as expires_on
           from public.tenancy_moves where id=$1`,
          [moveId],
        )
      ).rows[0]!;
      const occupancyCount = (
        await client.query<{ count: number }>(
          `select count(*)::int as count from public.unit_occupants
           where society_id=$1 and unit_id=$2 and status='active'`,
          [societyId, unitId],
        )
      ).rows[0]!.count;
      return { move, occupancyCount };
    });
    expect(result.move.starts_on).toBe('2027-02-01');
    expect(result.move.expires_on).toBe('2028-01-31');
    expect(result.occupancyCount).toBe(2);
  });

  test('invalidates old confirmations after amendment and blocks a concurrent departure', async () => {
    const renewalId = await propose(
      await uploadAgreement(),
      crypto.randomUUID(),
      '2028-02-01',
      '2029-01-31',
    );
    for (const userId of [tenantId, ownerId]) {
      await database.asRole(
        'authenticated',
        { sub: userId },
        (client) =>
          client.query('select public.tenancy_renewal_confirm($1,$2,1,$3)', [
            societyId,
            renewalId,
            crypto.randomUUID(),
          ]),
        { commit: true },
      );
    }
    const amendedPath = await uploadAgreement();
    await database.asRole(
      'authenticated',
      { sub: ownerId },
      (client) =>
        client.query(
          `select public.tenancy_renewal_propose(
             $1,$2,$3,'2028-03-01','2029-02-28','rental',
             $4,'application/pdf',1024,1,$5,$6
           )`,
          [
            societyId,
            renewalId,
            occupancyId,
            amendedPath,
            crypto.randomUUID(),
            crypto.randomUUID(),
          ],
        ),
      { commit: true },
    );
    const view = await database.asRole(
      'authenticated',
      { sub: adminId },
      async (client) =>
        (
          await client.query<{ value: unknown }>(
            'select public.tenancy_move_renewals_get($1,$2) as value',
            [societyId, moveId],
          )
        ).rows[0]!.value as {
          renewals: {
            id: string;
            version: number;
            tenant_confirmed: boolean;
          }[];
        },
    );
    const current = view.renewals.find((renewal) => renewal.id === renewalId);
    expect(current).toMatchObject({ version: 2, tenant_confirmed: false });
    for (const userId of [tenantId, ownerId]) {
      await database.asRole(
        'authenticated',
        { sub: userId },
        (client) =>
          client.query('select public.tenancy_renewal_confirm($1,$2,2,$3)', [
            societyId,
            renewalId,
            crypto.randomUUID(),
          ]),
        { commit: true },
      );
    }

    await database.asSuperuser(async (client) => {
      const tenantMembershipId = (
        await client.query<{ membership_id: string }>(
          'select membership_id from public.unit_occupants where id=$1',
          [occupancyId],
        )
      ).rows[0]!.membership_id;
      await client.query(
        `insert into public.tenancy_moves(
           society_id,unit_id,tenant_membership_id,occupancy_id,kind,
           starts_at,ends_at,status,approved_at,approved_by,
           client_request_id,created_by,updated_by
         ) values(
           $1,$2,$3,$4,'move_out',clock_timestamp()+interval '1 day',
           clock_timestamp()+interval '1 day 1 hour','approved',
           clock_timestamp(),$5,$6,$5,$5
         )`,
        [
          societyId,
          unitId,
          tenantMembershipId,
          occupancyId,
          adminId,
          crypto.randomUUID(),
        ],
      );
    });
    const captured = await database.asRole(
      'authenticated',
      { sub: adminId },
      (client) =>
        dbError(
          client.query(
            `select public.tenancy_renewal_decide(
               $1,$2,2,'approved',null,$3
             )`,
            [societyId, renewalId, crypto.randomUUID()],
          ),
        ),
    );
    expect(captured.code).toBe('23505');
    await database.asRole(
      'authenticated',
      { sub: adminId },
      (client) =>
        client.query(
          `select public.tenancy_renewal_decide(
             $1,$2,2,'rejected','A pending departure changed the term.',$3
           )`,
          [societyId, renewalId, crypto.randomUUID()],
        ),
      { commit: true },
    );
    const rejected = await database.asSuperuser(
      async (client) =>
        (
          await client.query<{ status: string; purge_after: string | null }>(
            'select status,purge_after from public.tenancy_renewals where id=$1',
            [renewalId],
          )
        ).rows[0]!,
    );
    expect(rejected.status).toBe('rejected');
    expect(rejected.purge_after).not.toBeNull();
    await database.asSuperuser((client) =>
      client.query(
        `update public.tenancy_moves set status='cancelled'
         where society_id=$1 and kind='move_out' and status='approved'`,
        [societyId],
      ),
    );
  });

  test('rejects approval after the confirming owner loses current authority', async () => {
    const renewalId = await propose(
      await uploadAgreement(),
      crypto.randomUUID(),
      '2028-02-01',
      '2029-01-31',
    );
    for (const userId of [tenantId, ownerId]) {
      await database.asRole(
        'authenticated',
        { sub: userId },
        (client) =>
          client.query('select public.tenancy_renewal_confirm($1,$2,1,$3)', [
            societyId,
            renewalId,
            crypto.randomUUID(),
          ]),
        { commit: true },
      );
    }
    await database.asSuperuser((client) =>
      client.query(
        `update public.unit_occupants as occupant
         set status='ended',ended_at=current_date
         from public.memberships as membership
         where occupant.society_id=$1 and occupant.unit_id=$2
           and occupant.relationship='owner'
           and membership.society_id=occupant.society_id
           and membership.id=occupant.membership_id
           and membership.user_id=$3`,
        [societyId, unitId, ownerId],
      ),
    );
    const captured = await database.asRole(
      'authenticated',
      { sub: adminId },
      (client) =>
        dbError(
          client.query(
            `select public.tenancy_renewal_decide(
               $1,$2,1,'approved',null,$3
             )`,
            [societyId, renewalId, crypto.randomUUID()],
          ),
        ),
    );
    expect(captured.code).toBe('23514');
  });

  test('purges rejected renewal files only after the Storage object is gone', async () => {
    const rejectedPath = await database.asSuperuser(async (client) => {
      await client.query(
        `update public.tenancy_renewals
         set purge_after=clock_timestamp()-interval '1 minute'
         where status='rejected'`,
      );
      return (
        await client.query<{ path: string }>(
          `select agreement_path as path from public.tenancy_renewals
           where status='rejected' limit 1`,
        )
      ).rows[0]!.path;
    });
    const files = await database.asRole(
      'service_role',
      null,
      (client) =>
        client.query<{ bucket: string; path: string }>(
          `select * from public.tenancy_retention_files_list((now() at time zone 'Asia/Kolkata')::date)`,
        ),
      { commit: true },
    );
    expect(files.rows).toContainEqual({
      bucket: 'tenancy-files',
      path: rejectedPath,
    });
    await database.asSuperuser((client) =>
      client.query(
        `delete from storage.objects
         where bucket_id='tenancy-files' and name=$1`,
        [rejectedPath],
      ),
    );
    await database.asRole(
      'service_role',
      null,
      (client) =>
        client.query(
          `select public.tenancy_retention_run((now() at time zone 'Asia/Kolkata')::date,$1)`,
          [crypto.randomUUID()],
        ),
      { commit: true },
    );
    const deleted = await database.asSuperuser(
      async (client) =>
        (
          await client.query<{ deleted: boolean }>(
            `select file_deleted_at is not null as deleted
             from public.tenancy_renewals where agreement_path=$1`,
            [rejectedPath],
          )
        ).rows[0]!.deleted,
    );
    expect(deleted).toBe(true);
  });
});
