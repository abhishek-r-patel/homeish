// Verify desk moves and stale stock reconciliation.
import { describe, expect, it } from 'vitest';
import { createTestDatabase, dbError, hasDatabase } from './support/database';
import {
  createDeliveryCustodyFixture,
  createReadyPackage,
} from './support/delivery-custody';

describe.skipIf(!hasDatabase)('database delivery counts', () => {
  it('moves once and signs only reconciled stock lines', async () => {
    const database = await createTestDatabase();
    try {
      const fixture = await database.asSuperuser((client) =>
        createDeliveryCustodyFixture(client),
      );
      const entryId = await database.asRole(
        'service_role',
        null,
        (client) => createReadyPackage(client, fixture, 'Count Parcel'),
        { commit: true },
      );
      await database.asRole(
        'authenticated',
        { sub: fixture.residentId },
        (client) =>
          client.query(
            `select * from public.delivery_custody_respond(
               $1, 'left_at_gate', 'count-respond'
             )`,
            [entryId],
          ),
        { commit: true },
      );
      await database.asRole(
        'service_role',
        null,
        (client) =>
          client.query(
            `select * from public.delivery_custody_receive(
               $1, $2, $3, 'COUNT-1', 'Sealed', $4, $5, 1, 'count-receive'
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
      const started = await database.asRole(
        'service_role',
        null,
        (client) =>
          client.query<{ result: { countId: string } }>(
            `select public.delivery_start_count(
               $1, $2, $3, 'count-start'
             ) as result`,
            [fixture.guardId, fixture.guardRosterId, fixture.deskId],
          ),
        { commit: true },
      );
      const countId = started.rows[0]?.result.countId;
      if (!countId) throw new Error('Count was not started.');
      const stale = await dbError(
        database.asRole('service_role', null, (client) =>
          client.query(
            `select public.delivery_sign_count(
               $1, $2, $3, 1, 'count-stale'
             )`,
            [fixture.guardId, fixture.guardRosterId, countId],
          ),
        ),
      );
      expect(stale.code).toBe('23514');
      const line = await database.asSuperuser((client) =>
        client.query<{ id: string }>(
          `select id from public.delivery_count_lines
           where count_id = $1 and entry_id = $2`,
          [countId, entryId],
        ),
      );
      await database.asRole(
        'service_role',
        null,
        (client) =>
          client.query(
            `select public.delivery_check_count_line(
               $1, $2, $3, 'found', 'COUNT-1', 'count-line'
             )`,
            [fixture.guardId, fixture.guardRosterId, line.rows[0]?.id],
          ),
        { commit: true },
      );
      await database.asRole(
        'service_role',
        null,
        (client) =>
          client.query(
            `select public.delivery_sign_count(
               $1, $2, $3, 1, 'count-sign'
             )`,
            [fixture.guardId, fixture.guardRosterId, countId],
          ),
        { commit: true },
      );
      const signed = await database.asSuperuser((client) =>
        client.query<{ state: string }>(
          `select state from public.delivery_counts where id = $1`,
          [countId],
        ),
      );
      expect(signed.rows[0]?.state).toBe('signed');
    } finally {
      await database.drop();
    }
  });
});
