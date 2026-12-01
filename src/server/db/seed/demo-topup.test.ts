// `npm run db:demo-topup`: adds to an existing demonstration database what later lots added to the data set (today the
// spare-parts deal of DMO-1), once, with the same code as the seed; refused on a production database.
import { and, eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { auditEntries, counters, customerActivities, customers, dealParts, deals, offers, outbox, soldConfigurations } from '@/server/db/schema';
import { testDatabase, type TestDatabase } from '@/test/db';
import { seedDemo } from './demo';
import { DEMO_CODE3 } from './demo-code3';
import { NotADemoDatabaseError, topUpDemo } from './demo-topup';
import { writeSeedRecord } from './mode';
import { seedReference } from './reference';

const SEED_CODES = DEMO_CODE3.flatMap((c) => (c.by === 'code' ? [c.code] : []));

let older: TestDatabase;
let current: TestDatabase;
let production: TestDatabase;
beforeAll(async () => {
  // A demonstration database created before DMO-1: the current data set without the spare-parts deal.
  older = await testDatabase({ seed: null, useAsDefault: false });
  await older.db.transaction(async (tx) => {
    await seedReference(tx);
    await seedDemo(tx, { sparePartsDeal: false });
    await writeSeedRecord(tx, 'demo');
  });
  current = await testDatabase({ useAsDefault: false });
  production = await testDatabase({ seed: 'production', useAsDefault: false });
}, 120_000);
afterAll(async () => {
  await older?.close();
  await current?.close();
  await production?.close();
});

const counts = async (t: TestDatabase) => ({
  deals: await t.db.$count(deals), offers: await t.db.$count(offers), parts: await t.db.$count(dealParts), sold: await t.db.$count(soldConfigurations),
  outbox: await t.db.$count(outbox), audit: await t.db.$count(auditEntries),
});

describe('db:demo-topup', () => {
  it('adds the spare-parts deal once, ordered and queued for Vector like the seed', async () => {
    expect(await older.db.$count(deals, eq(deals.ref, 'AF-2026-0052'))).toBe(0);
    const r = await older.db.transaction((tx) => topUpDemo(tx));
    expect(r.sparePartsDeal).toBe('added');
    // The seed already gave its customers their short codes; the clients taken over from Keystone are not there.
    expect(r.code3.filter((c) => c.outcome === 'already there')).toHaveLength(10);
    expect(r.code3.filter((c) => c.outcome === 'skipped: customer missing').map((c) => c.name))
      .toEqual(['Airport operator', 'Facilities', 'Highways agency', 'Operations', 'People ops']);

    const [d] = await older.db.select().from(deals).where(eq(deals.ref, 'AF-2026-0052'));
    expect(d).toMatchObject({ kind: 'spare_parts', state: 'won', saleCase: 3, ownerName: 'Hugo Lemaire' });
    expect(await older.db.$count(dealParts, eq(dealParts.dealId, d.id))).toBe(3);
    const [o] = await older.db.select().from(offers).where(eq(offers.dealId, d.id));
    expect(o).toMatchObject({ letter: 'A', state: 'accepted', sentOn: '2026-11-09' });
    const [s] = await older.db.select().from(soldConfigurations).where(eq(soldConfigurations.dealId, d.id));
    expect(s).toMatchObject({ chronoNumber: 'VLD-112', customerOrderRef: 'PO-VQ-2026-0311', orderedOn: '2026-11-20', keystoneProject: null });
    const queued = await older.db.select().from(outbox).where(and(eq(outbox.target, 'vector'), eq(outbox.objectRef, s.ref)));
    expect(queued).toHaveLength(1);
    expect(queued[0].kind).toBe('shipment_request');
    const [c] = await older.db.select({ status: customers.status }).from(customers).where(eq(customers.code, 'VELDSPAR'));
    expect(c.status).toBe('client');
    const [af] = await older.db.select().from(counters).where(and(eq(counters.prefix, 'AF'), eq(counters.year, 2026)));
    expect(af.value).toBeGreaterThanOrEqual(52);

    // The same deal as the current seed's (same code path).
    const [ref] = await current.db.select().from(deals).where(eq(deals.ref, 'AF-2026-0052'));
    const [refSold] = await current.db.select().from(soldConfigurations).where(eq(soldConfigurations.dealId, ref.id));
    expect({ ...d, id: null, customerId: null, customerSiteId: null, ownerId: null, createdAt: null, updatedAt: null })
      .toEqual({ ...ref, id: null, customerId: null, customerSiteId: null, ownerId: null, createdAt: null, updatedAt: null });
    expect(s.totalSaleKeur).toBe(refSold.totalSaleKeur);
    expect(s.content).toEqual(refSold.content);
  });

  it('a second run adds nothing', async () => {
    const before = await counts(older);
    const r = await older.db.transaction((tx) => topUpDemo(tx));
    expect(r.sparePartsDeal).toBe('already there');
    expect(r.code3.some((c) => c.outcome === 'added')).toBe(false);
    expect(await counts(older)).toEqual(before);
  });

  it('gives the known demonstration customers their short codes (DMO-1-e), once, never touching a given code or an unknown customer', async () => {
    // A register of before DMO-1-e: the CRM customers without their code, the fictitious clients taken over from Keystone.
    await older.db.update(customers).set({ code3: null }).where(inArray(customers.code, SEED_CODES));
    await older.db.update(customers).set({ code3: 'NOR' }).where(eq(customers.code, 'NORDHAVEN'));
    const keystone = (name: string, code: string, code3: string | null = null) =>
      ({ code, name, kind: 'external', country: 'FR', source: 'keystone', status: 'client', segment: 'other', code3 });
    await older.db.insert(customers).values([
      keystone('Airport operator', 'AIRPORT-OPERATOR'), keystone('Facilities', 'FACILITIES'), keystone('Highways agency', 'HIGHWAYS-AGENCY'),
      keystone('Operations', 'OPERATIONS'), keystone('People ops', 'PEOPLE-OPS'),
      keystone('Retail BU', 'RETAIL-BU'), keystone('Port authority', 'PORT-AUTHORITY', 'HAV'),
    ]);
    // A Modulus customer called « Operations » is not the Keystone client of that name.
    await older.db.insert(customers).values({ ...keystone('Operations', 'OPERATIONS-MOD'), source: 'modulus', status: 'prospect' });
    const before = await counts(older);
    const activities = await older.db.$count(customerActivities);

    const r = await older.db.transaction((tx) => topUpDemo(tx));
    const added = r.code3.filter((c) => c.outcome === 'added');
    expect(added).toHaveLength(14);
    expect(r.code3.find((c) => c.name === 'Nordhaven Mining')?.outcome).toBe('already there');
    const codeOf = async (code: string) => (await older.db.select({ code3: customers.code3 }).from(customers).where(eq(customers.code, code)))[0].code3;
    expect(await codeOf('VELDSPAR')).toBe('VLD');
    expect(await codeOf('TROIS-PUITS')).toBe('TPU');
    expect(await codeOf('AIRPORT-OPERATOR')).toBe('AIR');
    expect(await codeOf('OPERATIONS')).toBe('OPS');
    expect(await codeOf('OPERATIONS-MOD')).toBeNull();
    expect(await codeOf('NORDHAVEN')).toBe('NOR');
    expect(await codeOf('RETAIL-BU')).toBeNull();
    expect(await codeOf('PORT-AUTHORITY')).toBe('HAV');
    expect((await counts(older)).audit).toBe(before.audit + 14);
    expect(await older.db.$count(customerActivities)).toBe(activities + 14);
    const [row] = await older.db.select().from(auditEntries).where(and(eq(auditEntries.objectRef, 'PEOPLE-OPS'), eq(auditEntries.area, 'Customers')));
    expect(row).toMatchObject({ change: 'customer updated: short code PPL', after: { code3: 'PPL' } });

    // A second run changes nothing.
    const again = await older.db.transaction((tx) => topUpDemo(tx));
    expect(again.code3.some((c) => c.outcome === 'added')).toBe(false);
    expect((await counts(older)).audit).toBe(before.audit + 14);
    expect(await older.db.$count(customerActivities)).toBe(activities + 14);
  });

  it('every short code of the demonstration is well formed, unique and not a prefix of a Keystone demonstration project', () => {
    const codes = DEMO_CODE3.map((c) => c.code3);
    expect(codes).toHaveLength(15);
    expect(new Set(codes).size).toBe(codes.length);
    for (const c of codes) expect(c).toMatch(/^[A-Z]{3}$/);
    const taken = ['APM', 'AUS', 'BOR', 'ELA', 'KWE', 'SAI', 'CPL', 'HAV', 'KEY', 'LOG', 'NGD', 'RTM', 'SGP', 'TLN', 'WFE', 'HLT', 'NDC', 'EWA', 'PRS', 'WSA', 'RDP', 'ALP', 'DRR', 'QFR', 'TTR', 'EMP'];
    expect(codes.filter((c) => taken.includes(c))).toEqual([]);
  });

  it('adds nothing to a database seeded with the current data set and never lowers a counter', async () => {
    await current.db.update(counters).set({ value: 60 }).where(and(eq(counters.prefix, 'AF'), eq(counters.year, 2026)));
    const before = await counts(current);
    expect((await current.db.transaction((tx) => topUpDemo(tx))).sparePartsDeal).toBe('already there');
    expect(await counts(current)).toEqual(before);
    const [af] = await current.db.select().from(counters).where(and(eq(counters.prefix, 'AF'), eq(counters.year, 2026)));
    expect(af.value).toBe(60);
  });

  it('is refused on a production database', async () => {
    const before = await production.db.$count(deals);
    await expect(production.db.transaction((tx) => topUpDemo(tx))).rejects.toBeInstanceOf(NotADemoDatabaseError);
    expect(await production.db.$count(deals)).toBe(before);
  });
});
