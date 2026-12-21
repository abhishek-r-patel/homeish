// Verify private adult declarations and dated owner-residence isolation.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createTestDatabase,
  dbError,
  hasDatabase,
  newAuthUser,
  type TestDatabase,
} from './support/database';

const ACTORS = ['admin', 'owner', 'tenant', 'foreign'] as const;
type Actor = (typeof ACTORS)[number];

describe.skipIf(!hasDatabase)(
  'household eligibility database contracts',
  () => {
    let database: TestDatabase;
    const users = new Map<Actor, string>();
    const memberships = new Map<Actor, string>();
    let society = '';
    let foreignSociety = '';
    let unit = '';
    let ownerLink = '';
    let selfOwnerLink = '';
    let selfUnit = '';

    const user = (actor: Actor) => users.get(actor)!;
    const call = async (actor: Actor, name: string, args: unknown[]) => {
      const result = await database.asRole(
        'authenticated',
        { sub: user(actor) },
        (client) =>
          client.query<{ value: unknown }>(
            `select public.${name}(${args
              .map((_, index) => `$${index + 1}`)
              .join(',')}) as value`,
            args,
          ),
        { commit: true },
      );
      return result.rows[0]?.value;
    };

    beforeAll(async () => {
      database = await createTestDatabase();
      await database.asSuperuser(async (client) => {
        for (const actor of ACTORS) {
          const id = await newAuthUser(
            client,
            `eligibility-${actor}@example.test`,
          );
          users.set(actor, id);
          await client.query(
            `insert into public.profiles(id,email,full_name)
           values($1,$2,$3)`,
            [id, `eligibility-${actor}@example.test`, actor],
          );
        }
        society = (
          await client.query<{ id: string }>(
            `insert into public.societies(name,created_by) values('Eligibility A',$1) returning id`,
            [user('admin')],
          )
        ).rows[0]!.id;
        foreignSociety = (
          await client.query<{ id: string }>(
            `insert into public.societies(name,created_by) values('Eligibility B',$1) returning id`,
            [user('foreign')],
          )
        ).rows[0]!.id;
        for (const actor of ACTORS) {
          memberships.set(
            actor,
            (
              await client.query<{ id: string }>(
                `insert into public.memberships(society_id,user_id,roles,status)
               values($1,$2,array[$3]::text[],'active') returning id`,
                [
                  actor === 'foreign' ? foreignSociety : society,
                  user(actor),
                  actor === 'admin' || actor === 'foreign'
                    ? 'admin'
                    : 'resident',
                ],
              )
            ).rows[0]!.id,
          );
        }
        unit = (
          await client.query<{ id: string }>(
            `insert into public.units(society_id,number,created_by)
           values($1,'A-101',$2) returning id`,
            [society, user('admin')],
          )
        ).rows[0]!.id;
        ownerLink = (
          await client.query<{ id: string }>(
            `insert into public.unit_occupants(
             society_id,unit_id,membership_id,relationship,is_primary,
             status,created_by
           ) values($1,$2,$3,'owner',true,'active',$4) returning id`,
            [society, unit, memberships.get('owner'), user('admin')],
          )
        ).rows[0]!.id;
        selfUnit = (
          await client.query<{ id: string }>(
            `insert into public.units(society_id,number,created_by)
             values($1,'B-202',$2) returning id`,
            [society, user('admin')],
          )
        ).rows[0]!.id;
        selfOwnerLink = (
          await client.query<{ id: string }>(
            `insert into public.unit_occupants(
               society_id,unit_id,membership_id,relationship,is_primary,status,
               created_by
             ) values($1,$2,$3,'owner',true,'active',$4) returning id`,
            [society, selfUnit, memberships.get('admin'), user('admin')],
          )
        ).rows[0]!.id;
      });
    });

    afterAll(async () => database?.drop());

    it('keeps the adult declaration private to the membership owner', async () => {
      const declaration = (await call(
        'owner',
        'membership_adult_declaration_set',
        [society, true, 0, crypto.randomUUID(), crypto.randomUUID()],
      )) as { declared: boolean; version: number };
      expect(declaration).toMatchObject({ declared: true, version: 1 });
      expect(
        (
          await dbError(
            database.asRole(
              'authenticated',
              { sub: user('admin') },
              (client) =>
                client.query(
                  'select adult_declared_at from public.memberships where id=$1',
                  [memberships.get('owner')],
                ),
              { commit: true },
            ),
          )
        ).code,
      ).toBe('42501');
      expect(
        await call('owner', 'membership_adult_declaration_set', [
          society,
          false,
          1,
          crypto.randomUUID(),
          crypto.randomUUID(),
        ]),
      ).toMatchObject({ declared: false, version: 2 });
    });

    it('verifies owner residence without inferring tenancy or another society', async () => {
      await call('owner', 'owner_residence_submit', [
        society,
        ownerLink,
        'resident',
        '2027-01-17',
        null,
        crypto.randomUUID(),
        crypto.randomUUID(),
      ]);
      const review = (await call('admin', 'owner_residence_links_get', [
        society,
        unit,
      ])) as { state: string; version: number }[];
      expect(review[0]).toMatchObject({ state: 'pending', version: 1 });
      expect(
        (
          await dbError(
            call('foreign', 'owner_residence_links_get', [society, unit]),
          )
        ).code,
      ).toBe('42501');
      await call('admin', 'owner_residence_decide', [
        society,
        ownerLink,
        'resident',
        '2027-01-17',
        null,
        1,
        crypto.randomUUID(),
      ]);
      await database.asSuperuser((client) =>
        client.query(
          `insert into public.unit_occupants(
           society_id,unit_id,membership_id,relationship,is_primary,
           status,created_by
         ) values($1,$2,$3,'tenant',false,'active',$4)`,
          [society, unit, memberships.get('tenant'), user('admin')],
        ),
      );
      expect(
        (
          await dbError(
            call('admin', 'owner_residence_decide', [
              society,
              ownerLink,
              'resident',
              '2027-01-17',
              'Earlier dated tenancy exception.',
              2,
              crypto.randomUUID(),
            ]),
          )
        ).code,
      ).toBe('23514');
      await call('tenant', 'owner_residence_report', [
        society,
        ownerLink,
        'Move-out needs documented review.',
        2,
        crypto.randomUUID(),
      ]);
      expect(
        (await call('admin', 'owner_residence_links_get', [society, unit])) as {
          state: string;
          version: number;
        }[],
      ).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ state: 'disputed', version: 3 }),
        ]),
      );
    });

    it('records an admin self-confirmation and its private audit outcome', async () => {
      const effectiveOn = await database.asSuperuser((client) =>
        client.query<{ value: string }>(
          `select greatest(current_date, started_at)::text as value
           from public.unit_occupants
           where id=$1`,
          [selfOwnerLink],
        ),
      );
      await call('admin', 'owner_residence_decide', [
        society,
        selfOwnerLink,
        'resident',
        effectiveOn.rows[0]!.value,
        null,
        0,
        crypto.randomUUID(),
      ]);
      const audit = await database.asSuperuser((client) =>
        client.query<{ self_confirmed: boolean }>(
          `select "after"->>'selfConfirmed' = 'true' as self_confirmed
           from public.audit_logs
           where society_id=$1
             and action='privacy.owner_residence.decide'
             and entity_id in (
               select id::text
               from public.owner_residence_decisions
               where occupant_link_id=$2
             )
           order by created_at desc
           limit 1`,
          [society, selfOwnerLink],
        ),
      );
      expect(audit.rows[0]?.self_confirmed).toBe(true);
    });
  },
);
