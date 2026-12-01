// The spare-parts deal of the demonstration data set (DMO-1, 30 Nov 2026): Veldspar Quarries asked for spare parts after a year
// (activity of 14 Oct 2026); offer A sent, then ordered with the project number of the chrono; the order queues the creation
// of its shipment request in Vector (sent by the job when MODULUS_VECTOR is simulation or api). Shared by the seed (./demo.ts)
// and the top-up of an existing demonstration database (./demo-topup.ts), so both build it with the same code paths.
import { and, eq, isNull } from 'drizzle-orm';
import { recordOrder, sendOffer, type Actor } from '@/server/commerce/core';
import { loadModulus } from '@/server/commerce/world';
import { customers, dealMembers, dealParts, deals, offers } from '../schema';
import type { Tx } from '../types';

type Id = string;
const at = (iso: string, hh = 9) => new Date(`${iso}T${String(hh).padStart(2, '0')}:00:00Z`);

export const SPARE_PARTS_DEAL_REF = 'AF-2026-0052';
export const SPARE_PARTS_CUSTOMER = 'VELDSPAR';
export const SPARE_PARTS_SITE = 'RIETFONTEIN';
export const SPARE_PARTS_OWNER = 'Hugo Lemaire';
/** Veldspar's short code (the code Keystone keys its projects by): the chrono numbers of its orders are VLD-nnn (DK-3). */
export const SPARE_PARTS_CODE3 = 'VLD';

/**
 * Gives Veldspar its short code when it has none and no other customer holds it (DK-3: the chrono number is reserved in Keystone
 * by this code). Shared by the CRM seed's data and the top-up. Returns whether it changed something.
 */
export async function giveSparePartsCustomerCode3(tx: Tx): Promise<'added' | 'already there' | `skipped: ${string}`> {
  const [c] = await tx.select({ id: customers.id, code3: customers.code3 }).from(customers).where(eq(customers.code, SPARE_PARTS_CUSTOMER));
  if (!c) return `skipped: customer ${SPARE_PARTS_CUSTOMER} missing`;
  if (c.code3) return 'already there';
  const [holder] = await tx.select({ id: customers.id }).from(customers).where(eq(customers.code3, SPARE_PARTS_CODE3));
  if (holder) return `skipped: ${SPARE_PARTS_CODE3} is another customer's code`;
  await tx.update(customers).set({ code3: SPARE_PARTS_CODE3, updatedAt: new Date() }).where(and(eq(customers.id, c.id), isNull(customers.code3)));
  return 'added';
}

const PARTS = [
  [1, 'ART-930101', 'Garniture mécanique de pompe', 2, 'u', 0.6, 3],
  [2, 'ART-930102', 'Kit de joints de vanne', 6, 'u', 0.12, 1],
  [3, 'ART-930103', 'Capteur de niveau radar', 1, 'u', 0.95, 4],
] as const;

export interface SparePartsDealIds {
  /** Id of the user Hugo Lemaire (owner and actor of the deal). */
  ownerUserId: Id;
  customerId: Id;
  /** Id of the customer site Rietfontein, or null. */
  siteId: Id | null;
}

/** Creates AF-2026-0052 with its parts, sends offer A and records the order (chrono VLD-112); returns the deal id. */
export async function seedSparePartsDeal(tx: Tx, ids: SparePartsDealIds): Promise<Id> {
  const actor: Actor = { userId: ids.ownerUserId, name: SPARE_PARTS_OWNER, role: 'sales' };
  const [d] = await tx.insert(deals).values({
    ref: SPARE_PARTS_DEAL_REF, saleCase: 3, customerId: ids.customerId, intermediaryId: null, capexNeed: null, deliverySite: 'Carrière de Rietfontein',
    customerSiteId: ids.siteId, origin: 'customer_request', ownerId: ids.ownerUserId, ownerName: SPARE_PARTS_OWNER,
    need: 'Pièces de rechange pour l’unité de stockage et de pompage livrée en 2025.', wishedFor: 'déc. 2026', probability: 80, createdAt: at('2026-10-20'),
  }).returning({ id: deals.id });
  await tx.insert(dealMembers).values({ dealId: d.id, userId: ids.ownerUserId, userName: SPARE_PARTS_OWNER, role: 'sales' }).onConflictDoNothing();
  await tx.update(deals).set({ kind: 'spare_parts' }).where(eq(deals.id, d.id));
  for (const [n, art, des, q, u, sale, weeks] of PARTS)
    await tx.insert(dealParts).values({ dealId: d.id, number: n, article: art, designation: des, quantity: q, unit: u, unitSaleKeur: sale, leadWeeks: weeks, createdAt: at('2026-10-22') });
  const [o] = await tx.insert(offers).values({
    dealId: d.id, letter: 'A', discountPct: 0, validityDays: 90, assumptions: 'Livraison rendue carrière (DAP). Pièces d’origine du constructeur.', reservations: null, note: null,
    createdAt: at('2026-11-05'),
  }).returning({ id: offers.id });
  {
    const w = await loadModulus(tx, '2026-11-09');
    await sendOffer(tx, w, w.rows.offerRows.find((x) => x.id === o.id)!, actor, { rate: null, on: '2026-11-09' });
  }
  {
    const w = await loadModulus(tx, '2026-11-20');
    await recordOrder(tx, w, w.rows.offerRows.find((x) => x.id === o.id)!, actor, {
      orderedOn: '2026-11-20', customerOrderRef: 'PO-VQ-2026-0311', keystoneProject: null, chronoNumber: 'VLD-112', neededOn: '2026-12-15',
    });
  }
  return d.id;
}
