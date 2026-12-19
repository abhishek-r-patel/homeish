// Verify record-only transfer processing never fabricates a decision or Core ownership.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createTestDatabase,
  dbError,
  hasDatabase,
  newAuthUser,
  type TestDatabase,
} from './support/database';

const test = hasDatabase ? it : it.skip;

describe('transfer ownership comparison', () => {
  let database: TestDatabase;
  let societyId: string;
  let unitId: string;
  let adminId: string;
  let sellerId: string;
  let coOwnerId: string;
  let adminMembershipId: string;
  let sellerMembershipId: string;
  let coOwnerMembershipId: string;

  beforeAll(async () => {
    database = await createTestDatabase();
    const fixture = await database.asSuperuser(async (client) => {
      adminId = await newAuthUser(client, 'ownership-admin@example.test');
      sellerId = await newAuthUser(client, 'ownership-seller@example.test');
      coOwnerId = await newAuthUser(client, 'ownership-coowner@example.test');
      for (const [userId, name] of [
        [adminId, 'Ownership Admin'],
        [sellerId, 'Synthetic Seller'],
        [coOwnerId, 'Unaffected Co-owner'],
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
          `insert into public.societies(name,created_by) values('Ownership A',$1)
           returning id`,
          [adminId],
        )
      ).rows[0]!.id;
      const memberships = new Map<string, string>();
      for (const [name, userId, roles] of [
        ['admin', adminId, ['admin', 'resident']],
        ['seller', sellerId, ['resident']],
        ['coOwner', coOwnerId, ['resident']],
      ] as const) {
        const membership = (
          await client.query<{ id: string }>(
            `insert into public.memberships(society_id,user_id,roles,status)
             values($1,$2,$3,'active') returning id`,
            [society, userId, roles],
          )
        ).rows[0]!.id;
        memberships.set(name, membership);
      }
      const unit = (
        await client.query<{ id: string }>(
          `insert into public.units(society_id,number,created_by)
           values($1,'O-101',$2) returning id`,
          [society, adminId],
        )
      ).rows[0]!.id;
      for (const [membershipName, primary] of [
        ['seller', true],
        ['coOwner', false],
      ] as const) {
        await client.query(
          `insert into public.unit_occupants(
             society_id,unit_id,membership_id,relationship,status,
             is_primary,is_approver,started_at,created_by
           ) values($1,$2,$3,'owner','active',$4,true,current_date,$5)`,
          [society, unit, memberships.get(membershipName), primary, adminId],
        );
      }
      await client.query(
        `insert into public.module_configs(society_id,module_key,enabled,settings)
         values($1,'core',true,'{}'),
           ($1,'tenancy',true,jsonb_build_object(
             'transfer_record_mode','record_only',
             'handover_final_noc_required',false
           ))`,
        [society],
      );
      await client.query(
        `insert into public.tenancy_clearance_acknowledgements(
           society_id,warning_text,acknowledged_by,client_request_id
         ) values($1,$2,$3,$4)`,
        [
          society,
          'This tracker is not legal advice and is not proof of title transfer. Check the applicable state act or bye-laws.',
          adminId,
          crypto.randomUUID(),
        ],
      );
      return { society, unit, memberships };
    });
    societyId = fixture.society;
    unitId = fixture.unit;
    adminMembershipId = fixture.memberships.get('admin')!;
    sellerMembershipId = fixture.memberships.get('seller')!;
    coOwnerMembershipId = fixture.memberships.get('coOwner')!;
  });

  afterAll(async () => {
    await database.drop();
  });

  test('freezes record-only mode and finishes only the separate internal checklist', async () => {
    const caseId = await database.asRole(
      'authenticated',
      { sub: adminId },
      async (client) =>
        (
          await client.query<{ id: string }>(
            `select public.tenancy_transfer_case_save(
               $1,null,$2,current_date,
               jsonb_build_array(jsonb_build_object(
                 'membership_id',$3::uuid
               )),
               jsonb_build_object(
                 'name','Synthetic Buyer','membership_id',null,
                 'phone',null,'email',null
               ),
               null,$4,$5
             ) as id`,
            [
              societyId,
              unitId,
              sellerMembershipId,
              crypto.randomUUID(),
              crypto.randomUUID(),
            ],
          )
        ).rows[0]!.id,
      { commit: true },
    );
    const before = await database.asRole(
      'authenticated',
      { sub: adminId },
      async (client) =>
        (
          await client.query<{ value: unknown }>(
            'select public.tenancy_transfer_ownership_compare($1,$2) as value',
            [societyId, caseId],
          )
        ).rows[0]!.value as {
          transfer_record_mode: string;
          current_owners: { membership_id: string }[];
          expected_buyer: { has_verified_link: boolean };
          seller_access_mismatch: boolean;
        },
    );
    expect(before.transfer_record_mode).toBe('record_only');
    expect(before.current_owners).toHaveLength(2);
    expect(before.expected_buyer.has_verified_link).toBe(false);
    expect(before.seller_access_mismatch).toBe(false);
    const bypass = await database.asRole(
      'authenticated',
      { sub: adminId },
      (client) =>
        dbError(
          client.query(
            `select public.tenancy_transfer_decision_record(
               $1,$2,'approved','Fake resolution',current_date,null,
               '[]'::jsonb,null,$3,$4
             )`,
            [societyId, caseId, crypto.randomUUID(), crypto.randomUUID()],
          ),
        ),
    );
    expect(bypass.code).toBe('23505');

    await database.asRole(
      'authenticated',
      { sub: adminId },
      (client) =>
        client.query(
          `select public.tenancy_transfer_record_only_report(
             $1,$2,1,current_date,'Registry receipt 481',
             'Checked as a record-only society process.',$3,$4
           )`,
          [societyId, caseId, crypto.randomUUID(), crypto.randomUUID()],
        ),
      { commit: true },
    );
    await database.asRole(
      'authenticated',
      { sub: adminId },
      async (client) => {
        await client.query(
          `select public.tenancy_transfer_case_advance(
             $1,$2,2,'documents_checked',null,$3,false
           )`,
          [societyId, caseId, crypto.randomUUID()],
        );
        await client.query(
          `select public.tenancy_transfer_case_advance(
             $1,$2,3,'dues_settled',null,$3,false
           )`,
          [societyId, caseId, crypto.randomUUID()],
        );
        await client.query(
          `select public.tenancy_transfer_case_advance(
             $1,$2,4,'completed',null,$3,false
           )`,
          [societyId, caseId, crypto.randomUUID()],
        );
      },
      { commit: true },
    );
    await database.asRole(
      'authenticated',
      { sub: adminId },
      (client) =>
        client.query('select public.tenancy_transfer_finish($1,$2,5,$3)', [
          societyId,
          caseId,
          crypto.randomUUID(),
        ]),
      { commit: true },
    );

    const result = await database.asSuperuser(async (client) => {
      const transfer = (
        await client.query<{
          stage: string;
          transfer_record_mode: string;
          committee_decision_on: string | null;
          internal_checklist_completed_at: string | null;
        }>(
          `select stage,transfer_record_mode,committee_decision_on,
                  internal_checklist_completed_at
           from public.tenancy_transfer_cases where id=$1`,
          [caseId],
        )
      ).rows[0]!;
      const owners = (
        await client.query<{ count: number }>(
          `select count(*)::int as count from public.unit_occupants
           where society_id=$1 and unit_id=$2 and relationship='owner'
             and status='active'`,
          [societyId, unitId],
        )
      ).rows[0]!.count;
      return { transfer, owners };
    });
    expect(result.transfer).toMatchObject({
      stage: 'completed',
      transfer_record_mode: 'record_only',
      committee_decision_on: null,
    });
    expect(result.transfer.internal_checklist_completed_at).not.toBeNull();
    expect(result.owners).toBe(2);
    const unitSummary = await database.asRole(
      'authenticated',
      { sub: adminId },
      async (client) =>
        (
          await client.query<{ value: unknown }>(
            'select public.unit_tenancy_transfer_summary_get($1,$2) as value',
            [societyId, unitId],
          )
        ).rows[0]!.value,
    );
    expect(unitSummary).toMatchObject({
      case_id: caseId,
      transfer_record_mode: 'record_only',
      buyer_linked: false,
      active_tenant_count: 0,
      internal_checklist_finished: true,
    });
    expect(adminMembershipId).toBeTruthy();
    expect(coOwnerMembershipId).toBeTruthy();
  });

  test('rejects a fabricated record-only report for a formal case', async () => {
    await database.asSuperuser((client) =>
      client.query(
        `update public.module_configs
         set settings=jsonb_set(settings,'{transfer_record_mode}','\"formal\"')
         where society_id=$1 and module_key='tenancy'`,
        [societyId],
      ),
    );
    const formalCase = await database.asRole(
      'authenticated',
      { sub: adminId },
      async (client) =>
        (
          await client.query<{ id: string }>(
            `select public.tenancy_transfer_case_save(
               $1,null,$2,current_date,
               jsonb_build_array(jsonb_build_object(
                 'membership_id',$3::uuid
               )),
               jsonb_build_object(
                 'name','Another Buyer','membership_id',null,
                 'phone',null,'email',null
               ),null,$4,$5
             ) as id`,
            [
              societyId,
              unitId,
              sellerMembershipId,
              crypto.randomUUID(),
              crypto.randomUUID(),
            ],
          )
        ).rows[0]!.id,
      { commit: true },
    );
    const captured = await database.asRole(
      'authenticated',
      { sub: adminId },
      (client) =>
        dbError(
          client.query(
            `select public.tenancy_transfer_record_only_report(
               $1,$2,1,current_date,'Receipt 2','Record-only attestation',$3,$4
             )`,
            [societyId, formalCase, crypto.randomUUID(), crypto.randomUUID()],
          ),
        ),
    );
    expect(captured.code).toBe('22023');
  });
});
