// Verify P70 receipt separation, household snapshots and activation isolation.
import { describe, expect, it } from 'vitest';
import { createTestDatabase, hasDatabase } from './support/database';
import {
  createDeliveryCustodyFixture,
  createReadyPackage,
} from './support/delivery-custody';

describe.skipIf(!hasDatabase)('database delivery custody', () => {
  it('records an instruction separately from physical receipt', async () => {
    const database = await createTestDatabase();
    try {
      const fixture = await database.asSuperuser((client) =>
        createDeliveryCustodyFixture(client),
      );
      const entryId = await database.asRole(
        'service_role',
        null,
        (client) => createReadyPackage(client, fixture, 'Instruction Parcel'),
        { commit: true },
      );
      await database.asRole(
        'authenticated',
        { sub: fixture.residentId },
        (client) =>
          client.query(
            `select * from public.delivery_custody_respond(
               $1, 'left_at_gate', 'custody-respond'
             )`,
            [entryId],
          ),
        { commit: true },
      );
      const instructed = await database.asSuperuser((client) =>
        client.query<{
          status: string;
          received_at: string | null;
          members: string;
        }>(
          `select entry.status, entry.received_at,
             (select count(*)::text from public.delivery_household_members
              where entry_id = entry.id and eligible) as members
           from public.delivery_entries entry where entry.id = $1`,
          [entryId],
        ),
      );
      expect(instructed.rows[0]).toEqual({
        status: 'desk_requested',
        received_at: null,
        members: '2',
      });
      await database.asRole(
        'service_role',
        null,
        (client) =>
          client.query(
            `select * from public.delivery_custody_receive(
               $1, $2, $3, 'REF-101', 'Sealed', $4, $5, 1, 'custody-receive'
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
      const received = await database.asSuperuser((client) =>
        client.query<{
          status: string;
          custody_version: number;
          number: string;
        }>(
          `select entry.status, entry.custody_version,
             pickup.pickup_number as number
           from public.delivery_entries entry
           join public.delivery_pickups pickup on pickup.entry_id = entry.id
           where entry.id = $1`,
          [entryId],
        ),
      );
      expect(received.rows[0]?.status).toBe('left_at_gate');
      expect(received.rows[0]?.custody_version).toBe(2);
      expect(received.rows[0]?.number).toMatch(/^[0-9]{6}$/);
    } finally {
      await database.drop();
    }
  });
});
