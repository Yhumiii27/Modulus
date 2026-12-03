// D-22: the one-time takeover of keystone.pub_clients into the customer register, on a database where a stand-in of Keystone's
// view is created for the test (never by a migration of Modulus: Matrix publishes the real one).
import { eq } from 'drizzle-orm';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { auditEntries, customerActivities, customers } from '@/server/db/schema';
import { APP_ROLE, withDatabase } from '@/server/db/provision';
import { TEST_ADMIN_URL, testDatabase, type TestDatabase } from '@/test/db';
import { takeOverKeystoneClients, TAKEOVER_ACTOR } from './clients';

let t: TestDatabase;
let admin: pg.Client;
const K = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

beforeAll(async () => {
  t = await testDatabase({ useAsDefault: false });
  admin = new pg.Client({ connectionString: withDatabase(TEST_ADMIN_URL, t.name) });
  await admin.connect();
  // Keystone's clients, as keystone.pub_clients publishes them (contract D16 v1 + filiale_code): a client that comes from
  // Modulus (same name and code3 as the demo customer APM), one known by its name only, and two new ones.
  await admin.query(`create schema keystone;
    create table keystone.clients (id uuid primary key, name text not null unique, code3 text unique, subsidiary_code text);
    create view keystone.pub_clients as select c.id, c.name, c.code3, c.subsidiary_code as filiale_code from keystone.clients c;
    grant usage on schema keystone to ${APP_ROLE}; grant select on keystone.pub_clients to ${APP_ROLE};`);
  await admin.query(`insert into keystone.clients values ($1, 'Atlas Process Maroc', 'APM', 'APM'), ($2, 'carriere des trois puits', null, null),
    ($3, 'Mine de Kéréba Nord', 'KRN', null), ($4, 'Usine Delta Ouest', null, 'DLO')`, [K(1), K(2), K(3), K(4)]);
}, 120_000);
afterAll(async () => {
  await admin?.end();
  await t?.close();
});

describe('clients:import-keystone (D-22)', () => {
  it('the dry run writes nothing', async () => {
    const before = await t.db.$count(customers);
    const plan = await t.db.transaction((tx) => takeOverKeystoneClients(tx, { country: 'FR', apply: false, today: '2026-11-24' }));
    expect(plan.create.map((c) => c.name)).toEqual(['Mine de Kéréba Nord', 'Usine Delta Ouest']);
    expect(plan.known.map((k) => [k.name, k.customerCode, k.by])).toEqual([['Atlas Process Maroc', 'APM', 'code3'], ['carriere des trois puits', 'TROIS-PUITS', 'name']]);
    expect(await t.db.$count(customers)).toBe(before);
  });

  it('applied: creates the missing clients, traced, without touching the known ones; a second run adds nothing', async () => {
    const [apm] = await t.db.select().from(customers).where(eq(customers.code, 'APM'));
    const before = await t.db.$count(customers);
    const plan = await t.db.transaction((tx) => takeOverKeystoneClients(tx, { country: 'FR', apply: true, today: '2026-11-24' }));
    expect(plan.create).toHaveLength(2);
    expect(await t.db.$count(customers)).toBe(before + 2);
    const [kereba] = await t.db.select().from(customers).where(eq(customers.keystoneClientId, K(3)));
    expect(kereba).toMatchObject({ name: 'Mine de Kéréba Nord', code3: 'KRN', code: 'MINE-DE-KEREBA-NORD', status: 'client', source: 'keystone', kind: 'external', country: 'FR', subsidiaryCode: null });
    const [delta] = await t.db.select().from(customers).where(eq(customers.keystoneClientId, K(4)));
    expect(delta).toMatchObject({ code: 'DLO', kind: 'subsidiary', subsidiaryCode: 'DLO', code3: null });
    expect(await t.db.$count(customerActivities, eq(customerActivities.customerId, kereba.id))).toBe(1);
    expect(await t.db.$count(auditEntries, eq(auditEntries.actorName, TAKEOVER_ACTOR))).toBe(3);
    const [apmAfter] = await t.db.select().from(customers).where(eq(customers.code, 'APM'));
    expect(apmAfter).toEqual(apm);

    const again = await t.db.transaction((tx) => takeOverKeystoneClients(tx, { country: 'FR', apply: true, today: '2026-11-24' }));
    expect(again.create).toEqual([]);
    expect(again.known.filter((k) => k.by === 'keystone id')).toHaveLength(2);
    expect(await t.db.$count(customers)).toBe(before + 2);
    expect(await t.db.$count(auditEntries, eq(auditEntries.actorName, TAKEOVER_ACTOR))).toBe(3);
  });

  it('the database refuses a Keystone id on a customer created in Modulus', async () => {
    await expect(t.db.update(customers).set({ keystoneClientId: K(99) }).where(eq(customers.code, 'MINE-KOPANO'))).rejects.toThrow();
  });
});
