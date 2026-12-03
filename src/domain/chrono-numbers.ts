// The project number of the chrono of an order of spare parts (DMO-1-a, DK-3 of Keystone): the chrono lives in Keystone
// (`projects.number` « #nnn », code « ABC-nnn »); Keystone reserves the next number without a project through
// POST /api/v1/project-numbers (contract: Keystone's docs/delivery-9/notes-k4-dk3.md). Pure: the request Modulus sends, the
// reading of Keystone's answer and the number a simulation gives. The call itself: src/server/integrations/keystone/project-numbers.ts.
import { FORMATS } from './vocab';

/** Keystone's endpoint (DK-3). */
export const KEYSTONE_NUMBERS_PATH = '/api/v1/project-numbers';

/** The body of POST /api/v1/project-numbers (Keystone's English names). */
export interface ChronoReservationRequest {
  clientCode3: string;
  clientName: string | null;
  purpose: string;
  /** Modulus's reference of the order: one reservation per tool and reference in Keystone (a retry gets the same number). */
  reference: string;
}

/** Keystone's limits on the fields (src/domain/project-numbers.ts of Keystone). */
const MAX_PURPOSE = 200;
const MAX_REFERENCE = 80;
const MAX_CLIENT = 200;

/**
 * The reservation asked for the order of a spare-parts deal: keyed by the deal and the offer retained (`AF-2026-0052/A`), so a
 * second click, or an order whose transaction failed after the call, gets the same number back from Keystone.
 */
export function chronoReservationOf(i: { dealRef: string; offerLetter: string; customer: { code3: string; name: string }; need: string }): ChronoReservationRequest {
  return {
    clientCode3: i.customer.code3,
    clientName: i.customer.name.slice(0, MAX_CLIENT) || null,
    purpose: `Spare parts — ${i.dealRef} · ${i.offerLetter} — ${i.need}`.replace(/\s+/g, ' ').trim().slice(0, MAX_PURPOSE),
    reference: `${i.dealRef}/${i.offerLetter}`.slice(0, MAX_REFERENCE),
  };
}

export type ChronoAnswer =
  | { kind: 'reserved'; code: string; number: string | null; duplicate: boolean }
  | { kind: 'refused'; error: string }
  | { kind: 'unavailable'; error: string };

const short = (s: string) => s.replace(/\s+/g, ' ').trim().slice(0, 200);

/**
 * Keystone's answer read: 201 (new) or 200 with `duplicate` (the same reference already holds it) carry the reservation, whose
 * code must be a chrono number for the client code asked; 409, 400, 401 are refusals (the call would fail again the same way);
 * anything else — 5xx, 429, 503 keys not set yet, no answer — is « Keystone unavailable ».
 */
export function readChronoAnswer(status: number | null, body: string, clientCode3: string): ChronoAnswer {
  if (status == null) return { kind: 'unavailable', error: short(body) || 'no answer' };
  let j: { ok?: unknown; duplicate?: unknown; error?: unknown; reservation?: { code?: unknown; number?: unknown; clientCode3?: unknown } } = {};
  try {
    j = JSON.parse(body) ?? {};
  } catch {
    j = {};
  }
  const error = typeof j.error === 'string' ? short(j.error) : '';
  if (status === 200 || status === 201) {
    const code = j.reservation?.code;
    if (j.ok === true && typeof code === 'string' && FORMATS.chronoNumber.test(code) && code.startsWith(`${clientCode3}-`))
      return { kind: 'reserved', code, number: typeof j.reservation?.number === 'string' ? j.reservation.number : null, duplicate: j.duplicate === true };
    return { kind: 'unavailable', error: `HTTP ${status}: answer without a valid reservation` };
  }
  if (status === 409) return { kind: 'refused', error: error || 'this order already holds a number for another client code' };
  if (status === 400 || status === 401 || status === 403 || status === 404 || status === 413) return { kind: 'refused', error: `HTTP ${status}${error ? `: ${error}` : ''}` };
  return { kind: 'unavailable', error: `HTTP ${status}${error ? `: ${error}` : ''}` };
}

/**
 * The number a simulation gives (MODULUS_KEYSTONE_NUMBERS=simulation, demo and sandbox: nothing leaves the server): the client
 * code and the next number after the highest chrono number Modulus already holds, 900 at least so that it reads as simulated.
 */
export function simulatedChronoNumber(clientCode3: string, held: readonly string[]): string {
  const top = held.map((c) => (FORMATS.chronoNumber.test(c) ? Number(c.slice(4)) : 0)).reduce((a, b) => Math.max(a, b), 0);
  const next = Math.max(top + 1, 900);
  if (next > 9999) throw new Error('The simulated chrono is full');
  return `${clientCode3}-${String(next).padStart(3, '0')}`;
}
