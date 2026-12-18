// Verify damage holds, household return/disposal control and switch-off blocking.
import { describe, expect, it } from 'vitest';
import { createTestDatabase, dbError, hasDatabase } from './support/database';
import {
  createDeliveryCustodyFixture,
  createReadyPackage,
} from './support/delivery-custody';

describe.skipIf(!hasDatabase)('database delivery exceptions', () => {
  it('keeps damage, return and disposal as separate household decisions', async () => {
    const database = await createTestDatabase();
    try {
      const fixture = await database.asSuperuser((client) =>
        createDeliveryCustodyFixture(client),
      );
      const entryId = await database.asRole(
        'service_role',
        null,
        (client) => createReadyPackage(client, fixture, 'Exception Food'),
        { commit: true },
      );
      await database.asSuperuser((client) =>
        client.query(
          `update public.delivery_entries
           set delivery_type = 'food' where id = $1`,
          [entryId],
        ),
      );
      await database.asRole(
        'authenticated',
        { sub: fixture.residentId },
        (client) =>
          client.query(
            `select * from public.delivery_custody_respond(
               $1, 'left_at_gate', 'exception-respond'
             )`,
            [entryId],
          ),
        { commit: true },
      );
      const damage = await database.asRole(
        'service_role',
        null,
        async (client) => {
          await client.query(
            `select public.delivery_damage_upload_issue(
               $1, $2, $3, $4, 'image/jpeg', 1024
             )`,
            [
              fixture.guardId,
              entryId,
              fixture.guardRosterId,
              `${fixture.societyId}/damage/${entryId}/proof.jpg`,
            ],
          );
          return client.query<{ result: { caseId: string } }>(
            `select public.delivery_damage_prepare(
               $1, $2, $3, $4, 'image/jpeg', 1024, 1, 'damage-photo'
             ) as result`,
            [
              fixture.guardId,
              entryId,
              fixture.guardRosterId,
              `${fixture.societyId}/damage/${entryId}/proof.jpg`,
            ],
          );
        },
        { commit: true },
      );
      await database.asRole(
        'service_role',
        null,
        (client) =>
          client.query(
            `select * from public.delivery_custody_receive(
               $1, $2, $3, 'DAMAGE-1', 'Sealed', $4, $5, 2, 'damage-receive'
             )`,
            [
              fixture.guardId,
              entryId,
              fixture.guardRosterId,
              fixture.deskId,
              fixture.shelfId,
            ],
          ),
        { commit: true },
      );
      await database.asRole(
        'authenticated',
        { sub: fixture.residentId },
        (client) =>
          client.query(
            `select public.delivery_damage_decide(
               $1, 'keep', 'damage-keep'
             )`,
            [damage.rows[0]?.result.caseId],
          ),
        { commit: true },
      );
      const disposal = await database.asRole(
        'authenticated',
        { sub: fixture.residentId },
        (client) =>
          client.query<{ result: { caseId: string } }>(
            `select public.delivery_request_disposal(
               $1, 'Too spoiled to keep', 'disposal-request'
             ) as result`,
            [entryId],
          ),
        { commit: true },
      );
      const blocked = await dbError(
        database.asSuperuser((client) =>
          client.query(
            `update public.module_configs set enabled = false
             where society_id = $1 and module_key = 'delivery'`,
            [fixture.societyId],
          ),
        ),
      );
      expect(blocked.code).toBe('23514');
      await database.asRole(
        'authenticated',
        { sub: fixture.residentId },
        (client) =>
          client.query(
            `select public.delivery_cancel_disposal(
               $1, 'disposal-cancel'
             )`,
            [disposal.rows[0]?.result.caseId],
          ),
        { commit: true },
      );
      const returnCase = await database.asRole(
        'authenticated',
        { sub: fixture.residentId },
        (client) =>
          client.query<{ result: { caseId: string } }>(
            `select public.delivery_request_return(
               $1, 'Wrong item', 'return-request'
             ) as result`,
            [entryId],
          ),
        { commit: true },
      );
      const version = await database.asSuperuser((client) =>
        client.query<{ custody_version: number }>(
          `select custody_version from public.delivery_entries where id = $1`,
          [entryId],
        ),
      );
      await database.asRole(
        'service_role',
        null,
        (client) =>
          client.query(
            `select public.delivery_hand_back(
               $1, $2, $3, 'Courier Co', null, 'No reference printed',
               $4, 'return-handback'
             )`,
            [
              fixture.guardId,
              fixture.guardRosterId,
              returnCase.rows[0]?.result.caseId,
              version.rows[0]?.custody_version,
            ],
          ),
        { commit: true },
      );
      const terminal = await database.asSuperuser((client) =>
        client.query<{ status: string }>(
          `select status from public.delivery_entries where id = $1`,
          [entryId],
        ),
      );
      expect(terminal.rows[0]?.status).toBe('returned');
    } finally {
      await database.drop();
    }
  });
});
