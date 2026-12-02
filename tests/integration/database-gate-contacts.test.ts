// Verify gate-contact replacement, audit, tenant boundaries and role-safe reads.
import { describe, expect, it } from 'vitest';
import {
  createTestDatabase,
  dbError,
  hasDatabase,
  newAuthUser,
} from './support/database';

describe.skipIf(!hasDatabase)('database gate contacts', () => {
  it('allows only admins to replace contacts and exposes them to approved roles', async () => {
    const database = await createTestDatabase();
    try {
      const fixture = await database.asSuperuser(async (client) => {
        const roles = [
          'admin',
          'committee',
          'guard',
          'resident',
          'hk_supervisor',
        ] as const;
        const ids: Record<(typeof roles)[number], string> = {} as never;
        for (const role of roles) {
          ids[role] = await newAuthUser(client, `${role}@example.test`);
          await client.query(
            `insert into public.profiles (id, email, full_name)
             values ($1, $2, $3)`,
            [ids[role], `${role}@example.test`, role],
          );
        }
        const societyId = (
          await client.query<{ id: string }>(
            `insert into public.societies (name, created_by)
             values ('Gate Contacts Society', $1) returning id`,
            [ids.admin],
          )
        ).rows[0]?.id;
        if (!societyId) throw new Error('Society fixture was not created.');
        const otherSocietyId = (
          await client.query<{ id: string }>(
            `insert into public.societies (name, created_by)
             values ('Other Gate Society', $1) returning id`,
            [ids.admin],
          )
        ).rows[0]?.id;
        if (!otherSocietyId) {
          throw new Error('Other society fixture was not created.');
        }
        for (const role of roles) {
          await client.query(
            `insert into public.memberships (
              society_id, user_id, roles, status
            ) values ($1, $2, ARRAY[$3]::text[], 'active')`,
            [societyId, ids[role], role],
          );
        }
        return { ...ids, otherSocietyId, societyId };
      });

      const saved = await database.asRole(
        'authenticated',
        { sub: fixture.admin },
        (client) =>
          client.query<{ contacts: unknown }>(
            `select public.society_gate_contacts_save(
              $1,
              '[{"label":"Main gate","phone":"+91 98765-43210"},
                {"label":"Back gate","phone":"080-2345 6789"},
                {"label":"Desk","phone":"112"}]'::jsonb,
              'gate-contacts-save'
            ) as contacts`,
            [fixture.societyId],
          ),
        { commit: true },
      );
      expect(saved.rows[0]?.contacts).toEqual([
        {
          label: 'Main gate',
          phone: '+91 98765-43210',
          sort_order: 0,
        },
        {
          label: 'Back gate',
          phone: '080-2345 6789',
          sort_order: 1,
        },
        { label: 'Desk', phone: '112', sort_order: 2 },
      ]);

      for (const role of [
        'admin',
        'committee',
        'resident',
        'hk_supervisor',
      ] as const) {
        const contacts = await database.asRole(
          'authenticated',
          { sub: fixture[role] },
          (client) =>
            client.query<{ contacts: unknown }>(
              `select public.society_gate_contacts_get($1) as contacts`,
              [fixture.societyId],
            ),
        );
        expect(contacts.rows[0]?.contacts).toHaveLength(3);
      }

      const guardRead = await dbError(
        database.asRole('authenticated', { sub: fixture.guard }, (client) =>
          client.query(`select public.society_gate_contacts_get($1)`, [
            fixture.societyId,
          ]),
        ),
      );
      expect(guardRead.code).toBe('42501');
      expect(
        (
          await dbError(
            database.asRole('authenticated', { sub: fixture.admin }, (client) =>
              client.query(`select public.society_gate_contacts_get($1)`, [
                fixture.otherSocietyId,
              ]),
            ),
          )
        ).code,
      ).toBe('42501');

      const directRead = await dbError(
        database.asRole('authenticated', { sub: fixture.resident }, (client) =>
          client.query(
            `select label, phone from public.society_gate_contacts
             where society_id = $1`,
            [fixture.societyId],
          ),
        ),
      );
      expect(directRead.code).toBe('42501');
      const directWrite = await dbError(
        database.asRole('authenticated', { sub: fixture.admin }, (client) =>
          client.query(
            `insert into public.society_gate_contacts (
              society_id, label, phone, sort_order
            ) values ($1, 'Direct', '100', 0)`,
            [fixture.societyId],
          ),
        ),
      );
      expect(directWrite.code).toBe('42501');

      const deniedWrite = await dbError(
        database.asRole('authenticated', { sub: fixture.committee }, (client) =>
          client.query(
            `select public.society_gate_contacts_save(
                $1, '[]'::jsonb, 'gate-contacts-denied'
              )`,
            [fixture.societyId],
          ),
        ),
      );
      expect(deniedWrite.code).toBe('42501');

      for (const input of [
        '[{"label":"Bad","phone":"--"}]',
        '[{"label":"One","phone":"12"}]',
        '[{"label":123,"phone":100}]',
        `[{"label":"A","phone":"1000"},
          {"label":"B","phone":"1001"},
          {"label":"C","phone":"1002"},
          {"label":"D","phone":"1003"}]`,
        '[{"label":"Bad","phone":"1000","unknown":true}]',
      ]) {
        const invalid = await dbError(
          database.asRole('authenticated', { sub: fixture.admin }, (client) =>
            client.query(
              `select public.society_gate_contacts_save(
                  $1, $2::jsonb, 'gate-contacts-invalid'
                )`,
              [fixture.societyId, input],
            ),
          ),
        );
        expect(invalid.code).toBe('22023');
      }

      const crossSociety = await dbError(
        database.asRole('authenticated', { sub: fixture.admin }, (client) =>
          client.query(
            `select public.society_gate_contacts_get(
              '00000000-0000-0000-0000-000000000000'
            )`,
          ),
        ),
      );
      expect(crossSociety.code).toBe('42501');

      for (const status of ['suspended', 'archived'] as const) {
        await database.asSuperuser((client) =>
          client.query(
            `update public.societies set status = $1 where id = $2`,
            [status, fixture.societyId],
          ),
        );
        const blockedWrite = await dbError(
          database.asRole('authenticated', { sub: fixture.admin }, (client) =>
            client.query(
              `select public.society_gate_contacts_save(
                  $1, '[]'::jsonb, 'gate-contacts-status'
                )`,
              [fixture.societyId],
            ),
          ),
        );
        expect(blockedWrite.code).toBe('42501');
        if (status === 'archived') {
          const blockedRead = await dbError(
            database.asRole(
              'authenticated',
              { sub: fixture.resident },
              (client) =>
                client.query(`select public.society_gate_contacts_get($1)`, [
                  fixture.societyId,
                ]),
            ),
          );
          expect(blockedRead.code).toBe('42501');
        } else {
          const suspendedRead = await database.asRole(
            'authenticated',
            { sub: fixture.resident },
            (client) =>
              client.query<{ contacts: unknown }>(
                `select public.society_gate_contacts_get($1) as contacts`,
                [fixture.societyId],
              ),
          );
          expect(suspendedRead.rows[0]?.contacts).toHaveLength(3);
        }
        await database.asSuperuser((client) =>
          client.query(
            `update public.societies set status = 'active' where id = $1`,
            [fixture.societyId],
          ),
        );
      }

      await database.asRole(
        'authenticated',
        { sub: fixture.admin },
        (client) =>
          client.query(
            `select public.society_gate_contacts_save(
              $1, '[{"label":"Only gate","phone":"100"}]'::jsonb,
              'gate-contacts-replace'
            )`,
            [fixture.societyId],
          ),
        { commit: true },
      );
      const rows = await database.asSuperuser((client) =>
        client.query<{ label: string }>(
          `select label from public.society_gate_contacts
           where society_id = $1 order by sort_order`,
          [fixture.societyId],
        ),
      );
      expect(rows.rows).toEqual([{ label: 'Only gate' }]);
      const audits = await database.asSuperuser((client) =>
        client.query<{ count: string }>(
          `select count(*)::text as count from public.audit_logs
           where society_id = $1
             and action = 'society.gate_contacts.updated'`,
          [fixture.societyId],
        ),
      );
      expect(audits.rows[0]?.count).toBe('2');
    } finally {
      await database.drop();
    }
  });
});
