// Spare parts (DMO-1, answer D-3 of Vector, 30 Nov 2026): Modulus makes the offer of spare parts and records the order; the
// order creates a shipment request in Vector (origin `spare_part`), through Vector's API. Pure: the request sent (built once,
// at the order, and kept in the outbox as it is sent), the spacing of the retries and the reading of Vector's answer.
// Two prices never mixed (CLAUDE.md): the request carries no price, no cost, no margin — the parts, their quantities and where
// they go. The declared value for customs stays Vector's business (question DMO-1-b, docs/DECISIONS.md).
import type { FrozenPart } from './offer';

/** The endpoint of Vector that creates a shipment request (to be built by Vector: request DV-1 of docs/DEMANDES.md). */
export const VECTOR_REQUESTS_PATH = '/api/v1/shipment-requests';

export interface SparePartsOrder {
  /** The sold configuration (CV-AAAA-NNNN) created by the order. */
  soldRef: string;
  dealRef: string;
  offerLetter: string;
  customerOrderRef: string;
  orderedOn: string;
  neededOn: string | null;
  chronoNumber: string;
  customer: { code: string; name: string };
  /** The delivery site: the customer's site when it is registered, else the text of the deal. */
  site: { code: string | null; name: string; country: string; city: string | null };
  parts: readonly FrozenPart[];
}

/** The body of POST /api/v1/shipment-requests: Vector's own fields (docs/spec/01 § 1.1 of Vector), never a price. */
export interface ShipmentRequestPayload {
  /** `modulus:<CV ref>`: makes the call replayable (Vector answers the request already created). */
  sourceRef: string;
  origin: 'spare_part';
  title: string;
  modulusDeal: string;
  modulusOffer: string;
  orderRef: string;
  chronoNumber: string;
  customer: { code: string; name: string };
  to: { siteCode: string | null; name: string; country: string; city: string | null };
  orderedOn: string;
  neededOn: string | null;
  description: string;
  items: { line: number; article: string; designation: string; quantity: number; unit: string }[];
}

const qty = (n: number) => (Number.isInteger(n) ? String(n) : String(Math.round(n * 1000) / 1000));

/** The shipment request Modulus asks Vector to create for an order of spare parts. */
export function shipmentRequestOf(o: SparePartsOrder): ShipmentRequestPayload {
  const items = o.parts.map((p) => ({ line: p.number, article: p.article, designation: p.designation, quantity: p.quantity, unit: p.unit }));
  return {
    sourceRef: `modulus:${o.soldRef}`,
    origin: 'spare_part',
    title: `${o.dealRef} · ${o.offerLetter} — ${o.customer.name}`,
    modulusDeal: o.dealRef,
    modulusOffer: o.offerLetter,
    orderRef: o.customerOrderRef,
    chronoNumber: o.chronoNumber,
    customer: { ...o.customer },
    to: { siteCode: o.site.code, name: o.site.name, country: o.site.country, city: o.site.city },
    orderedOn: o.orderedOn,
    neededOn: o.neededOn,
    description: items.map((i) => `${qty(i.quantity)} ${i.unit} × ${i.article} ${i.designation}`).join('\n'),
    items,
  };
}

/** Minutes before the next try after `attempts` failed tries: 5, 15, 60, 240, then every 12 hours. */
export function retryDelayMinutes(attempts: number): number {
  const steps = [5, 15, 60, 240];
  return attempts <= 0 ? 0 : steps[attempts - 1] ?? 720;
}

export type VectorAnswer =
  | { kind: 'created'; ref: string }
  | { kind: 'refused'; error: string }
  | { kind: 'retry'; error: string };

const short = (s: string) => s.replace(/\s+/g, ' ').trim().slice(0, 300);

/**
 * Vector's answer read: a 2xx with the reference of the request is created (also when Vector answers a replay); a 4xx is a
 * refusal kept visible (the request is wrong: retrying would not help) — except 408 and 429, retried like a 5xx or no answer.
 */
export function readVectorAnswer(status: number | null, body: string, refFormat: RegExp): VectorAnswer {
  if (status == null) return { kind: 'retry', error: short(body) || 'no answer' };
  if (status >= 200 && status < 300) {
    let ref: unknown;
    try {
      const j = JSON.parse(body) as { ref?: unknown; request?: { ref?: unknown } };
      ref = j.ref ?? j.request?.ref;
    } catch {
      ref = undefined;
    }
    return typeof ref === 'string' && refFormat.test(ref) ? { kind: 'created', ref } : { kind: 'retry', error: `HTTP ${status}: answer without the reference of the request` };
  }
  if (status >= 400 && status < 500 && status !== 408 && status !== 429) return { kind: 'refused', error: `HTTP ${status}: ${short(body) || 'refused'}` };
  return { kind: 'retry', error: `HTTP ${status}${body.trim() ? `: ${short(body)}` : ''}` };
}

/** State of an order of spare parts as published (pub_commandes_pieces.statut) from its message to Vector. */
export function orderStatus(message: { state: string } | null): 'commandee' | 'demande_creee' | 'demande_refusee' {
  if (message?.state === 'sent') return 'demande_creee';
  if (message?.state === 'refused') return 'demande_refusee';
  return 'commandee';
}
