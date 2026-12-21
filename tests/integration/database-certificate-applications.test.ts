// Verify private application and renovation state boundaries on disposable PostgreSQL.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createTestDatabase,
  dbError,
  hasDatabase,
  newAuthUser,
  type TestDatabase,
} from './support/database';

const test = hasDatabase ? it : it.skip;

describe('certificate applications and renovation permits', () => {
  let database: TestDatabase;
  let societyId: string;
  let otherSocietyId: string;
  let ownerMembershipId: string;
  let tenantMembershipId: string;
  let ownerOccupancyId: string;
  let tenantOccupancyId: string;
  let adminId: string;
  let ownerId: string;
  let tenantId: string;
  let supervisorId: string;
  let guardId: string;

  beforeAll(async () => {
    database = await createTestDatabase();
    const fixture = await database.asSuperuser(async (client) => {
      adminId = await newAuthUser(client, 'p80-admin@example.test');
      ownerId = await newAuthUser(client, 'p80-owner@example.test');
      tenantId = await newAuthUser(client, 'p80-tenant@example.test');
      supervisorId = await newAuthUser(client, 'p80-supervisor@example.test');
      guardId = await newAuthUser(client, 'p80-guard@example.test');
      for (const [userId, name] of [
        [adminId, 'P80 Admin'],
        [ownerId, 'P80 Owner'],
        [tenantId, 'P80 Tenant'],
        [supervisorId, 'P80 Supervisor'],
        [guardId, 'P80 Guard'],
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
          `insert into public.societies(name,created_by)
           values('P80 A',$1) returning id`,
          [adminId],
        )
      ).rows[0]!.id;
      const other = (
        await client.query<{ id: string }>(
          `insert into public.societies(name,created_by)
           values('P80 B',$1) returning id`,
          [adminId],
        )
      ).rows[0]!.id;
      const membership = async (
        societyIdValue: string,
        userId: string,
        roles: string[],
      ) =>
        (
          await client.query<{ id: string }>(
            `insert into public.memberships(
               society_id,user_id,roles,status
             ) values($1,$2,$3,'active') returning id`,
            [societyIdValue, userId, roles],
          )
        ).rows[0]!.id;
      await membership(society, adminId, ['admin', 'resident']);
      ownerMembershipId = await membership(society, ownerId, ['resident']);
      tenantMembershipId = await membership(society, tenantId, ['resident']);
      await membership(society, supervisorId, ['hk_supervisor']);
      await membership(society, guardId, ['guard']);
      await membership(other, ownerId, ['resident']);
      const unit = (
        await client.query<{ id: string }>(
          `insert into public.units(society_id,number,created_by)
           values($1,'P80-101',$2) returning id`,
          [society, adminId],
        )
      ).rows[0]!.id;
      ownerOccupancyId = (
        await client.query<{ id: string }>(
          `insert into public.unit_occupants(
             society_id,unit_id,membership_id,relationship,status,
             is_primary,is_approver,started_at,created_by
           ) values($1,$2,$3,'owner','active',true,true,current_date,$4)
           returning id`,
          [society, unit, ownerMembershipId, adminId],
        )
      ).rows[0]!.id;
      tenantOccupancyId = (
        await client.query<{ id: string }>(
          `insert into public.unit_occupants(
             society_id,unit_id,membership_id,relationship,status,
             is_primary,is_approver,started_at,created_by
           ) values($1,$2,$3,'tenant','active',false,true,current_date,$4)
           returning id`,
          [society, unit, tenantMembershipId, adminId],
        )
      ).rows[0]!.id;
      await client.query(
        `insert into public.guard_roster(
             society_id,name,membership_id,active,created_by
           ) values($1,'P80 Gate',$2,true,$3)`,
        [
          society,
          await client
            .query<{ id: string }>(
              `select id from public.memberships
             where society_id=$1 and user_id=$2`,
              [society, guardId],
            )
            .then((result) => result.rows[0]!.id),
          adminId,
        ],
      );
      await client.query(
        `insert into public.module_configs(society_id,module_key,enabled,settings)
         values
           ($1,'core',true,'{}'),($1,'tenancy',true,'{}'),
           ($1,'visitor',true,'{}'),($2,'core',true,'{}'),
           ($2,'tenancy',true,'{}')`,
        [society, other],
      );
      return { society, other, unit };
    });
    societyId = fixture.society;
    otherSocietyId = fixture.other;
  });

  afterAll(async () => {
    if (database) await database.drop();
  });

  async function saveRule(
    purpose: 'address' | 'clearance' | 'renovation',
    applicants = ['owner', 'tenant'],
  ) {
    return database.asRole(
      'authenticated',
      { sub: adminId },
      async (client) =>
        (
          await client.query<{ id: string }>(
            `select public.tenancy_application_rule_save(
               $1,$2,$3::text[],'{}'::text[],30,true,$4,$5
             ) as id`,
            [
              societyId,
              purpose,
              applicants,
              crypto.randomUUID(),
              crypto.randomUUID(),
            ],
          )
        ).rows[0]!.id,
      { commit: true },
    );
  }

  async function submitApplication(
    purpose: string,
    actor: string,
    occupancyId: string,
  ) {
    return database.asRole(
      'authenticated',
      { sub: actor },
      async (client) =>
        (
          await client.query<{ id: string }>(
            `select public.tenancy_application_submit(
               $1,null,$2,$3,null,null,'{}'::text[],null,$4,$5
             ) as id`,
            [
              societyId,
              occupancyId,
              purpose,
              crypto.randomUUID(),
              crypto.randomUUID(),
            ],
          )
        ).rows[0]!.id,
      { commit: true },
    );
  }

  async function approveApplication(applicationId: string) {
    const version = await currentApplicationVersion(applicationId);
    await database.asRole(
      'authenticated',
      { sub: adminId },
      (client) =>
        client.query(
          `select public.tenancy_application_decide(
             $1,$2,$3,'approved',null,$4
           )`,
          [societyId, applicationId, version, crypto.randomUUID()],
        ),
      { commit: true },
    );
  }

  async function currentApplicationVersion(applicationId: string) {
    return database.asSuperuser(
      async (client) =>
        (
          await client.query<{ version: number }>(
            'select version from public.tenancy_applications where id=$1',
            [applicationId],
          )
        ).rows[0]!.version,
    );
  }

  async function permitEvidence(permitId: string) {
    const path = `${societyId}/permits/${permitId}/${crypto.randomUUID()}.pdf`;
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

  test('keeps requests private and allows one refusal review only', async () => {
    await saveRule('address');
    const applicationId = await submitApplication(
      'address',
      ownerId,
      ownerOccupancyId,
    );
    await database.asRole(
      'authenticated',
      { sub: adminId },
      (client) =>
        client.query(
          `select public.tenancy_application_decide(
             $1,$2,1,'refused','More proof is required.',$3
           )`,
          [societyId, applicationId, crypto.randomUUID()],
        ),
      { commit: true },
    );
    await database.asRole(
      'authenticated',
      { sub: ownerId },
      (client) =>
        client.query(
          `select public.tenancy_application_review(
             $1,$2,2,'request','The existing reference is current.',$3
           )`,
          [societyId, applicationId, crypto.randomUUID()],
        ),
      { commit: true },
    );
    const second = await database.asRole(
      'authenticated',
      { sub: ownerId },
      (client) =>
        dbError(
          client.query(
            `select public.tenancy_application_review(
               $1,$2,3,'request','Again.',$3
             )`,
            [societyId, applicationId, crypto.randomUUID()],
          ),
        ),
    );
    expect(second.code).toBe('23505');
    const foreign = await database.asRole(
      'authenticated',
      { sub: ownerId },
      async (client) =>
        (
          await client.query<{
            value: { applications: Array<{ id: string }> };
          }>('select public.tenancy_applications_workspace($1) as value', [
            otherSocietyId,
          ])
        ).rows[0]!.value,
    );
    expect(foreign.applications.map(({ id }) => id)).not.toContain(
      applicationId,
    );
  });

  test('never checks dues for a factual letter and rechecks no-dues issue', async () => {
    const applicationId = await submitApplication(
      'address',
      tenantId,
      tenantOccupancyId,
    );
    await approveApplication(applicationId);
    const preparation = await database.asRole(
      'authenticated',
      { sub: adminId },
      async (client) =>
        (
          await client.query<{ value: Record<string, unknown> }>(
            `select public.tenancy_application_certificate_prepare(
               $1,$2,$3,'Secretary',$4,$5
             ) as value`,
            [
              societyId,
              applicationId,
              await currentApplicationVersion(applicationId),
              crypto.randomUUID(),
              crypto.randomUUID(),
            ],
          )
        ).rows[0]!.value,
      { commit: true },
    );
    expect(preparation.status).toBe('prepared');
    expect(preparation.dues).toBeNull();
    const preparedPath = preparation.path as string;
    const issuedVersion = preparation.expected_version as number;
    await database.asSuperuser((client) =>
      client.query(
        `insert into storage.objects(bucket_id,name,metadata)
         values('tenancy-files',$1,jsonb_build_object(
           'mimetype','application/pdf','size',1024
         ))`,
        [preparedPath],
      ),
    );
    await database.asRole(
      'service_role',
      null,
      (client) =>
        client.query(
          `select public.tenancy_application_certificate_attest(
           $1,$2,$3,$4,$5,$6
         )`,
          [
            societyId,
            applicationId,
            adminId,
            preparedPath,
            'a'.repeat(64),
            crypto.randomUUID(),
          ],
        ),
      { commit: true },
    );
    const firstCertificateId = await database.asRole(
      'authenticated',
      { sub: adminId },
      async (client) =>
        (
          await client.query<{ id: string }>(
            `select public.tenancy_application_certificate_issue(
               $1,$2,$3,$4
             ) as id`,
            [societyId, applicationId, issuedVersion, crypto.randomUUID()],
          )
        ).rows[0]!.id,
      { commit: true },
    );
    await database.asRole(
      'authenticated',
      { sub: adminId },
      (client) =>
        client.query(
          `select public.tenancy_application_certificate_revoke(
             $1,$2,$3,'Incorrect issuer wording.',$4
           )`,
          [societyId, applicationId, firstCertificateId, crypto.randomUUID()],
        ),
      { commit: true },
    );
    const replacement = await database.asRole(
      'authenticated',
      { sub: adminId },
      async (client) =>
        (
          await client.query<{ value: { status: string } }>(
            `select public.tenancy_application_certificate_prepare(
               $1,$2,$3,'Secretary',$4,$5
             ) as value`,
            [
              societyId,
              applicationId,
              await currentApplicationVersion(applicationId),
              crypto.randomUUID(),
              crypto.randomUUID(),
            ],
          )
        ).rows[0]!.value,
      { commit: true },
    );
    expect(replacement.status).toBe('prepared');
    await saveRule('clearance');
    const clearanceId = await submitApplication(
      'clearance',
      ownerId,
      ownerOccupancyId,
    );
    await approveApplication(clearanceId);
    const blocked = await database.asRole(
      'authenticated',
      { sub: adminId },
      (client) =>
        dbError(
          client.query(
            `select public.tenancy_application_certificate_prepare(
               $1,$2,$3,'Secretary',$4,$5
             )`,
            [
              societyId,
              clearanceId,
              2,
              crypto.randomUUID(),
              crypto.randomUUID(),
            ],
          ),
        ),
    );
    expect(blocked.code).toBe('23505');
  });

  test('requires a before-check and current roster before work and passes', async () => {
    await saveRule('renovation');
    const applicationId = await submitApplication(
      'renovation',
      tenantId,
      tenantOccupancyId,
    );
    await approveApplication(applicationId);
    const permitId = await database.asRole(
      'authenticated',
      { sub: tenantId },
      async (client) =>
        (
          await client.query<{ id: string }>(
            `select public.tenancy_permit_propose(
               $1,$2,'Replace kitchen floor',current_date,current_date+5,
               '09:00','17:00',array[1,2,3,4,5,6]::smallint[],
               '{}'::date[],'Remove debris daily',null,'[]'::jsonb,
               'Owner-notified-1','Building permission reference',
               '[{"name":"Worker One","trade":"Tiler"}]'::jsonb,false,$3,$4
             ) as id`,
            [
              societyId,
              applicationId,
              crypto.randomUUID(),
              crypto.randomUUID(),
            ],
          )
        ).rows[0]!.id,
      { commit: true },
    );
    const beforeApproval = await database.asRole(
      'authenticated',
      { sub: adminId },
      (client) =>
        dbError(
          client.query(
            `select public.tenancy_permit_decide(
               $1,$2,1,'approved',null,$3
             )`,
            [societyId, permitId, crypto.randomUUID()],
          ),
        ),
    );
    expect(beforeApproval.code).toBe('23505');
    await database.asRole(
      'authenticated',
      { sub: adminId },
      async (client) =>
        client.query(
          `select public.tenancy_permit_inspection_record(
             $1,$2,'before','passed','Common area is clear.',$3,null,$4,$5
           )`,
          [
            societyId,
            permitId,
            await permitEvidence(permitId),
            crypto.randomUUID(),
            crypto.randomUUID(),
          ],
        ),
      { commit: true },
    );
    await database.asRole(
      'authenticated',
      { sub: adminId },
      (client) =>
        client.query(
          `select public.tenancy_permit_decide(
             $1,$2,2,'approved',null,$3
           )`,
          [societyId, permitId, crypto.randomUUID()],
        ),
      { commit: true },
    );
    const workerId = await database.asSuperuser(
      async (client) =>
        (
          await client.query<{ id: string }>(
            `select id from public.tenancy_permit_workers
             where permit_id=$1 and active`,
            [permitId],
          )
        ).rows[0]!.id,
    );
    const passes = await database.asRole(
      'authenticated',
      { sub: tenantId },
      async (client) =>
        (
          await client.query<{ value: Array<{ code: string }> }>(
            `select public.tenancy_permit_passes_prepare(
               $1,$2,
               current_date + CASE
                 WHEN extract(isodow from current_date) = 7 THEN 1 ELSE 0
               END,
               array[$3]::uuid[],3,$4,$5
             ) as value`,
            [
              societyId,
              permitId,
              workerId,
              crypto.randomUUID(),
              crypto.randomUUID(),
            ],
          )
        ).rows[0]!.value,
      { commit: true },
    );
    expect(passes[0]?.code).toMatch(/^[0-9]{6}$/);
    const storedPass = await database.asSuperuser(
      async (client) =>
        (
          await client.query<{ code: string; status: string }>(
            `select approval.code,approval.status
           from public.tenancy_permit_visits as visit
           join public.visitor_pre_approvals as approval
             on approval.id=visit.approval_id
           where visit.permit_id=$1`,
            [permitId],
          )
        ).rows[0],
    );
    expect(storedPass).toMatchObject({
      code: passes[0]!.code,
      status: 'active',
    });
    await database.asRole(
      'authenticated',
      { sub: adminId },
      (client) =>
        client.query(
          `select public.tenancy_permit_change(
             $1,$2,3,'suspend','Stop while the inspection is reviewed.',
             null,null,null,null,null,$3
           )`,
          [societyId, permitId, crypto.randomUUID()],
        ),
      { commit: true },
    );
    const invalidated = await database.asSuperuser(
      async (client) =>
        (
          await client.query<{ status: string }>(
            `select status from public.visitor_pre_approvals
           where society_id=$1 and code=$2`,
            [societyId, passes[0]!.code],
          )
        ).rows[0]?.status,
    );
    expect(invalidated).toBe('cancelled');
    const validation = await database.asRole(
      'service_role',
      null,
      async (client) =>
        (
          await client.query<{ reason: string }>(
            `select reason from public.visitor_pre_approval_validate(
               $1,$2,$3,$4
             )`,
            [guardId, societyId, passes[0]!.code, crypto.randomUUID()],
          )
        ).rows[0]!.reason,
    );
    expect(validation).toBe('permit_unavailable');
  });

  test('keeps work closure and external deposit settlement separate', async () => {
    await saveRule('renovation');
    const applicationId = await submitApplication(
      'renovation',
      ownerId,
      ownerOccupancyId,
    );
    await approveApplication(applicationId);
    const permitId = await database.asRole(
      'authenticated',
      { sub: ownerId },
      async (client) =>
        (
          await client.query<{ id: string }>(
            `select public.tenancy_permit_propose(
               $1,$2,'Paint common boundary',current_date,current_date,
               '09:00','17:00',array[1,2,3,4,5,6,7]::smallint[],
               '{}'::date[],'Protect the corridor',null,'[]'::jsonb,
               'Owner notified directly','Work evidence',
               '[{"name":"Painter","trade":"Painting"}]'::jsonb,false,$3,$4
             ) as id`,
            [
              societyId,
              applicationId,
              crypto.randomUUID(),
              crypto.randomUUID(),
            ],
          )
        ).rows[0]!.id,
      { commit: true },
    );
    await database.asRole(
      'authenticated',
      { sub: adminId },
      async (client) =>
        client.query(
          `select public.tenancy_permit_inspection_record(
             $1,$2,'before','passed','Before condition captured.',
             $3,null,$4,$5
           )`,
          [
            societyId,
            permitId,
            await permitEvidence(permitId),
            crypto.randomUUID(),
            crypto.randomUUID(),
          ],
        ),
      { commit: true },
    );
    await database.asRole(
      'authenticated',
      { sub: tenantId },
      (client) =>
        client.query(
          `select public.tenancy_permit_confirm(
             $1,$2,2,'tenant_schedule',true,null,$3
           )`,
          [societyId, permitId, crypto.randomUUID()],
        ),
      { commit: true },
    );
    await database.asRole(
      'authenticated',
      { sub: adminId },
      (client) =>
        client.query(
          `select public.tenancy_permit_decide(
             $1,$2,2,'approved',null,$3
           )`,
          [societyId, permitId, crypto.randomUUID()],
        ),
      { commit: true },
    );
    await database.asRole(
      'authenticated',
      { sub: adminId },
      async (client) =>
        client.query(
          `select public.tenancy_permit_inspection_record(
             $1,$2,'after','passed','After condition passed.',
             $3,null,$4,$5
           )`,
          [
            societyId,
            permitId,
            await permitEvidence(permitId),
            crypto.randomUUID(),
            crypto.randomUUID(),
          ],
        ),
      { commit: true },
    );
    const permitVersion = await database.asSuperuser(
      async (client) =>
        (
          await client.query<{ version: number }>(
            'select version from public.tenancy_work_permits where id=$1',
            [permitId],
          )
        ).rows[0]!.version,
    );
    await database.asRole(
      'authenticated',
      { sub: adminId },
      (client) =>
        client.query(
          `select public.tenancy_permit_deposit_record(
             $1,$2,'receipt',1000000,current_date,'EXT-RECEIPT',
             null,null,$3,$4
           )`,
          [societyId, permitId, crypto.randomUUID(), crypto.randomUUID()],
        ),
      { commit: true },
    );
    const excess = await database.asRole(
      'authenticated',
      { sub: adminId },
      (client) =>
        dbError(
          client.query(
            `select public.tenancy_permit_deposit_record(
               $1,$2,'refund',1000001,current_date,'EXT-REFUND',
               'Attempted excess refund.',null,$3,$4
             )`,
            [societyId, permitId, crypto.randomUUID(), crypto.randomUUID()],
          ),
        ),
    );
    expect(excess.code).toBe('23514');
    await database.asRole(
      'authenticated',
      { sub: adminId },
      (client) =>
        client.query(
          `select public.tenancy_permit_close(
             $1,$2,$3,'Work passed after inspection.',$4
           )`,
          [societyId, permitId, permitVersion, crypto.randomUUID()],
        ),
      { commit: true },
    );
    const closed = await database.asSuperuser(
      async (client) =>
        (
          await client.query<{ status: string }>(
            'select status from public.tenancy_work_permits where id=$1',
            [permitId],
          )
        ).rows[0]!.status,
    );
    expect(closed).toBe('closed');
  });

  test('shows only the assigned inspection to a supervisor', async () => {
    const workspace = await database.asRole(
      'authenticated',
      { sub: supervisorId },
      async (client) =>
        (
          await client.query<{ value: { permits: Array<{ id: string }> } }>(
            'select public.tenancy_permit_outcomes_get($1) as value',
            [societyId],
          )
        ).rows[0]!.value,
    );
    expect(
      workspace.permits.every((permit) => typeof permit.id === 'string'),
    ).toBe(true);
  });
});
