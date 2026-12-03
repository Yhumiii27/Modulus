// Short codes (`code3`) of the demonstration customers (DMO-1-e, owner, 1 Dec 2026: a spare-parts order is refused when its
// customer has no short code, « un site qui a besoin de pièces de rechange a forcément un identifiant dans le système »). Keystone
// reserves the chrono number of an order by this code (DK-3), so every demonstration customer gets one: fictitious, readable,
// unique, and never a prefix of a project code of Keystone's demonstration data set (HLT, NDC, EWA, PRS, WSA, RDP…).
//   - the customers of the CRM data set (./crm-demo.ts) carry theirs in DEMO_CUSTOMERS (given by the seed);
//   - the fictitious clients taken over from Keystone (`npm run clients:import-keystone`, source keystone) that Keystone
//     publishes without a code are known here by their exact name.
// `completeDemoCode3` (npm run db:demo-topup) gives a known customer its code when it has none and no other customer holds it,
// with an audit row and an entry of its activity log; it never touches a code already given nor a customer it does not know.
import { and, eq, isNull } from 'drizzle-orm';
import { businessToday } from '@/server/clock';
import { writeAudit } from '../helpers';
import { customerActivities, customers } from '../schema';
import type { Tx } from '../types';
import { DEMO_CUSTOMERS } from './crm-demo';

export const CODE3_TOPUP_ACTOR = 'Demo top-up (DMO-1-e)';

/** A demonstration customer and its short code: by its code in the register (CRM data set) or by its name (taken over from Keystone). */
export type DemoCode3 =
  | { by: 'code'; code: string; name: string; code3: string }
  | { by: 'keystone name'; name: string; code3: string };

/** The fictitious clients Keystone's demonstration data set publishes without a short code, taken over by D-22. */
export const KEYSTONE_DEMO_CODE3: readonly { name: string; code3: string }[] = [
  { name: 'Airport operator', code3: 'AIR' },
  { name: 'Facilities', code3: 'FAC' },
  { name: 'Highways agency', code3: 'HWY' },
  { name: 'Operations', code3: 'OPS' },
  { name: 'People ops', code3: 'PPL' },
];

/** Every short code the top-up may give (the subsidiaries' codes come from Matrix and are left out). */
export const DEMO_CODE3: readonly DemoCode3[] = [
  ...DEMO_CUSTOMERS.filter((c) => c.kind !== 'subsidiary' && c.code3).map((c) => ({ by: 'code' as const, code: c.code, name: c.name, code3: c.code3! })),
  ...KEYSTONE_DEMO_CODE3.map((k) => ({ by: 'keystone name' as const, ...k })),
];

export type Code3Outcome = 'added' | 'already there' | `skipped: ${string}`;
export interface Code3Result { name: string; code3: string; outcome: Code3Outcome }

async function giveCode3(tx: Tx, e: DemoCode3, today: string): Promise<Code3Outcome> {
  const where = e.by === 'code' ? eq(customers.code, e.code) : and(eq(customers.name, e.name), eq(customers.source, 'keystone'));
  const found = await tx.select({ id: customers.id, code: customers.code, code3: customers.code3 }).from(customers).where(where);
  if (!found.length) return 'skipped: customer missing';
  if (found.length > 1) return 'skipped: several customers of that name';
  const [c] = found;
  if (c.code3) return 'already there';
  const [holder] = await tx.select({ code: customers.code }).from(customers).where(eq(customers.code3, e.code3));
  if (holder) return `skipped: ${e.code3} is the code of ${holder.code}`;
  const changed = await tx.update(customers).set({ code3: e.code3, updatedAt: new Date() })
    .where(and(eq(customers.id, c.id), isNull(customers.code3))).returning({ id: customers.id });
  if (!changed.length) return 'already there';
  await writeAudit(tx, {
    actorName: CODE3_TOPUP_ACTOR, actorUserId: null, objectRef: c.code, change: `customer updated: short code ${e.code3}`, area: 'Customers',
    entityType: 'customer', entityId: c.id, before: { code3: null }, after: { code3: e.code3 },
  });
  await tx.insert(customerActivities).values({
    customerId: c.id, kind: 'note', occurredOn: today, authorName: CODE3_TOPUP_ACTOR,
    subject: `Code court ${e.code3} donné (DMO-1-e)`,
    body: `Code court ajouté au registre par le complément du jeu de démonstration : Keystone réserve le numéro de chrono d'une commande de pièces par ce code (${e.code3}-nnn).`,
  });
  return 'added';
}

/** Gives each known demonstration customer without a short code its code (in the caller's transaction). */
export async function completeDemoCode3(tx: Tx): Promise<Code3Result[]> {
  const today = await businessToday(tx);
  const out: Code3Result[] = [];
  for (const e of DEMO_CODE3) out.push({ name: e.name, code3: e.code3, outcome: await giveCode3(tx, e, today) });
  return out;
}
