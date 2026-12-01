// `npm run db:demo-topup`: adds to an existing demonstration database what later lots added to the data set (today the
// spare-parts deal of DMO-1), once, with the same code as the seed; refused on a production database.
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { auditEntries, counters, customers, dealParts, deals, offers, outbox, soldConfigurations } from '@/server/db/schema';
import { testDatabase, type TestDatabase } from '@/test/db';
import { seedDemo } from './demo';
import { NotADemoDatabaseError, topUpDemo } from './demo-topup';
import { writeSeedRecord } from './mode';
import { seedReference } from './reference';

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
    expect(r.sparePartsCode3).toBe('already there');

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
    expect(r.sparePartsCode3).toBe('already there');
    expect(await counts(older)).toEqual(before);
  });

  it('gives Veldspar its short code VLD on a register that lacks it (DK-3), once', async () => {
    await older.db.update(customers).set({ code3: null }).where(eq(customers.code, 'VELDSPAR'));
    expect((await older.db.transaction((tx) => topUpDemo(tx))).sparePartsCode3).toBe('added');
    const [c] = await older.db.select({ code3: customers.code3 }).from(customers).where(eq(customers.code, 'VELDSPAR'));
    expect(c.code3).toBe('VLD');
    expect((await older.db.transaction((tx) => topUpDemo(tx))).sparePartsCode3).toBe('already there');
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
