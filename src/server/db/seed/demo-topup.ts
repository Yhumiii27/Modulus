// Top-up of an existing demonstration database (`npm run db:demo-topup`, scripts/db-demo-topup.ts; like Arche's): a database is
// seeded once, when it is created, so a demonstration server created before a lot lacks what that lot added to the data set.
// This adds, in the caller's transaction, only what is missing, without changing or removing anything that exists; a second
// run adds nothing. Refused on a database not seeded with the demonstration data set. Parts covered today:
//   - the spare-parts deal of DMO-1 (AF-2026-0052, ./spare-parts-demo.ts — the same code as the seed): skipped when its
//     reference is taken, or when the customer register predates the CRM (customer VELDSPAR or Hugo Lemaire missing);
//   - the short codes (`code3`) of the demonstration customers (./demo-code3.ts; DK-3 reserves the chrono number of a spare-parts
//     order in Keystone by this code, DMO-1-e refuses an order without it): given to a known customer that has none, when no other
//     customer holds it, with an audit row and an entry of its activity log; a code already given is never changed.
import { and, eq, sql } from 'drizzle-orm';
import { counters, customerSites, customers, deals, users } from '../schema';
import type { Tx } from '../types';
import { readSeedRecord } from './mode';
import { DEMO_COLLEAGUES, DEMO_PERSONAS } from './personas';
import { completeDemoCode3, type Code3Result } from './demo-code3';
import { SPARE_PARTS_CUSTOMER, SPARE_PARTS_DEAL_REF, SPARE_PARTS_OWNER, SPARE_PARTS_SITE, seedSparePartsDeal } from './spare-parts-demo';

export class NotADemoDatabaseError extends Error {
  constructor(found: string | null) {
    super(found
      ? `This database was seeded with MODULUS_SEED=${found}: the demonstration data set is only added to a demonstration database`
      : 'This database is not seeded yet: run npm run db:migrate with MODULUS_SEED=demo first');
    this.name = 'NotADemoDatabaseError';
  }
}

export type PartOutcome = 'added' | 'already there' | `skipped: ${string}`;

export interface TopUpResult {
  /** The spare-parts deal AF-2026-0052 (DMO-1). */
  sparePartsDeal: PartOutcome;
  /** The short codes of the demonstration customers (DK-3, DMO-1-e), one result per known customer. */
  code3: Code3Result[];
}

/** Raises a counter to at least `value` (never lowers it). */
async function raiseCounter(tx: Tx, prefix: 'AF' | 'DC' | 'CV', year: number, value: number): Promise<void> {
  await tx.insert(counters).values({ prefix, year, value })
    .onConflictDoUpdate({ target: [counters.prefix, counters.year], set: { value: sql`greatest(${counters.value}, excluded.value)` } });
}

async function topUpSparePartsDeal(tx: Tx): Promise<PartOutcome> {
  const [taken] = await tx.select({ id: deals.id }).from(deals).where(eq(deals.ref, SPARE_PARTS_DEAL_REF));
  if (taken) return 'already there';
  const [customer] = await tx.select({ id: customers.id }).from(customers).where(eq(customers.code, SPARE_PARTS_CUSTOMER));
  if (!customer) return `skipped: customer ${SPARE_PARTS_CUSTOMER} missing (customer register older than the CRM)`;
  const email = [...DEMO_PERSONAS, ...DEMO_COLLEAGUES].find((p) => p.name === SPARE_PARTS_OWNER)!.email;
  const [owner] = await tx.select({ id: users.id }).from(users).where(eq(users.email, email));
  if (!owner) return `skipped: user ${SPARE_PARTS_OWNER} missing`;
  const [site] = await tx.select({ id: customerSites.id }).from(customerSites)
    .where(and(eq(customerSites.customerId, customer.id), eq(customerSites.code, SPARE_PARTS_SITE)));
  await seedSparePartsDeal(tx, { ownerUserId: owner.id, customerId: customer.id, siteId: site?.id ?? null });
  await raiseCounter(tx, 'AF', 2026, 52);
  return 'added';
}

/** Adds what later lots added to the demonstration data set and is missing (in the caller's transaction). */
export async function topUpDemo(tx: Tx): Promise<TopUpResult> {
  const seed = await readSeedRecord(tx);
  if (seed?.mode !== 'demo') throw new NotADemoDatabaseError(seed?.mode ?? null);
  const sparePartsDeal = await topUpSparePartsDeal(tx);
  const code3 = await completeDemoCode3(tx);
  // The tasks published to the suite (modulus.pub_taches): a database seeded before the projection gets its rows here.
  const { rebuildPublishedTasks } = await import('@/server/tasks/projection');
  await rebuildPublishedTasks(tx);
  return { sparePartsDeal, code3 };
}
