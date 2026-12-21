// Verify household-only numbered pickup, one final event and cross-unit denial.
import { describe, expect, it } from 'vitest';
import { createTestDatabase, dbError, hasDatabase } from './support/database';
import {
  createDeliveryCustodyFixture,
  createReadyPackage,
} from './support/delivery-custody';

describe.skipIf(!hasDatabase)('database delivery pickup', () => {
  it('requires a six-digit number and one two-minute confirmation', async () => {
    const database = await createTestDatabase();
    try {
      const fixture = await database.asSuperuser((client) =>
        createDeliveryCustodyFixture(client),
      );
      const entryId = await database.asRole(
        'service_role',
        null,
        (client) => createReadyPackage(client, fixture, 'Pickup Parcel'),
        { commit: true },
      );
      await database.asRole(
        'authenticated',
        { sub: fixture.residentId },
        (client) =>
          client.query(
            `select * from public.delivery_custody_respond(
               $1, 'left_at_gate', 'pickup-respond'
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
               $1, $2, $3, 'PICK-1', 'Sealed', $4, $5, 1, 'pickup-receive'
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
      const household = await database.asRole(
        'authenticated',
        { sub: fixture.residentId },
        (client) =>
          client.query<{ result: { pickupNumber: string } }>(
            `select public.delivery_household_package($1) as result`,
            [entryId],
          ),
      );
      const number = household.rows[0]?.result.pickupNumber;
      expect(number).toMatch(/^[0-9]{6}$/);
      const replaced = await database.asRole(
        'authenticated',
        { sub: fixture.residentId },
        (client) =>
          client.query<{
            result: { pickupNumber: string; generation: number };
          }>(
            `select public.delivery_replace_number(
               $1, 'pickup-replace'
             ) as result`,
            [entryId],
          ),
        { commit: true },
      );
      const replacement = replaced.rows[0]?.result;
      expect(replacement?.pickupNumber).toMatch(/^[0-9]{6}$/);
      expect(replacement?.pickupNumber).not.toBe(number);
      expect(replacement?.generation).toBe(2);
      const foreign = await dbError(
        database.asRole(
          'authenticated',
          { sub: fixture.outsiderId },
          (client) =>
            client.query(`select public.delivery_household_package($1)`, [
              entryId,
            ]),
        ),
      );
      expect(foreign.code).toBe('P0002');
      const verifyNumber = (candidate: string | undefined) =>
        database.asRole(
          'service_role',
          null,
          (client) =>
            client.query<{
              result: { valid: boolean; handle?: string };
            }>(
              `select public.delivery_verify_pickup(
                 $1, $2, $3, $4, $5, $6, $7, $8
               ) as result`,
              [
                fixture.guardId,
                fixture.guardRosterId,
                'a'.repeat(64),
                fixture.societyId,
                fixture.deskId,
                fixture.unitId,
                candidate,
                entryId,
              ],
            ),
          { commit: true },
        );
      const stale = await verifyNumber(number);
      expect(stale.rows[0]?.result.valid).toBe(false);
      const verified = await verifyNumber(replacement?.pickupNumber);
      expect(verified.rows[0]?.result.valid).toBe(true);
      const handle = verified.rows[0]?.result.handle;
      if (!handle) throw new Error('Pickup verification handle was missing.');
      const check = await database.asSuperuser((client) =>
        client.query<{
          matches: boolean;
          guard_matches: boolean;
          valid: boolean;
        }>(
          `select
             handle_digest = encode(extensions.digest($1, 'sha256'), 'hex') as matches,
             guard_id = $2 as guard_matches,
             expires_at > now() as valid
           from public.delivery_pickup_checks
           where entry_id = $3`,
          [handle, fixture.guardRosterId, entryId],
        ),
      );
      expect(check.rows[0]).toEqual({
        matches: true,
        guard_matches: true,
        valid: true,
      });
      const confirmationId = crypto.randomUUID();
      const confirm = () =>
        database.asRole(
          'service_role',
          null,
          (client) =>
            client.query(
              `select public.delivery_confirm_pickup(
                 $1, $2, $3, $4, true, $5, null, $6, 'pickup-confirm'
               )`,
              [
                fixture.guardId,
                fixture.guardRosterId,
                'a'.repeat(64),
                handle,
                fixture.residentId,
                confirmationId,
              ],
            ),
          { commit: true },
        );
      await Promise.all([confirm(), confirm()]);
      await confirm();
      const outcome = await database.asSuperuser((client) =>
        client.query<{ status: string; terminal: string }>(
          `select entry.status,
             (select count(*)::text from public.delivery_events
              where entry_id = entry.id and action = 'collected') as terminal
           from public.delivery_entries entry where id = $1`,
          [entryId],
        ),
      );
      expect(outcome.rows[0]).toEqual({ status: 'collected', terminal: '1' });
    } finally {
      await database.drop();
    }
  });
});
