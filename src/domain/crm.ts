// The customer register of Modulus (answer D-16 of 30 Nov 2026: « Modulus doit être notre CRM », docs/spec/07): codes made
// from a name, the status a customer takes at its first order, the next step agreed in its activity log and its figures —
// computed, never stored (Norma § 4). Pure: no I/O.
import { ACTIVE_DEAL_STATES, type CustomerStatus, type DealState } from './vocab';

/** A code from a typed name: capitals, digits and dashes, accents dropped (« Mine de Kervala » → MINE-DE-KERVALA). */
export function codeFrom(name: string, max = 20): string {
  const full = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  let c = full.slice(0, max);
  // Too long: cut at the end of a word when one ends past the first characters.
  if (full.length > max && full[max] !== '-' && c.lastIndexOf('-') > 2) c = c.slice(0, c.lastIndexOf('-'));
  c = c.replace(/-+$/, '');
  return c.length >= 2 ? c : '';
}

/** The first free code among `base`, `base-2`, `base-3`… (the register keeps one code per customer, or per site of a customer). */
export function freeCode(base: string, taken: ReadonlySet<string>, max = 24): string {
  const b = base.slice(0, max - 3).replace(/-+$/, '');
  if (!taken.has(b)) return b;
  for (let n = 2; n < 100; n++) if (!taken.has(`${b}-${n}`)) return `${b}-${n}`;
  throw new Error('No free code');
}

/** The status after an order: a prospect becomes a client; a client stays one. */
export const statusAfterOrder = (current: CustomerStatus): CustomerStatus => (current === 'prospect' ? 'client' : current);

export interface ActivityFact {
  occurredOn: string;
  createdAt: Date;
  nextStep: string | null;
  nextStepOn: string | null;
}

/** Entries of a log, the latest first (by day, then by time of entry). */
export const latestFirst = <A extends ActivityFact>(a: readonly A[]) =>
  [...a].sort((x, y) => (x.occurredOn === y.occurredOn ? +y.createdAt - +x.createdAt : y.occurredOn.localeCompare(x.occurredOn)));

/**
 * The next step of a customer: the one agreed in its latest entry (an entry without a next step closes the previous one);
 * `late` when its date is past.
 */
export function nextStepOf(activities: readonly ActivityFact[], today: string): { text: string; on: string | null; late: boolean } | null {
  const last = latestFirst(activities)[0];
  if (!last?.nextStep) return null;
  return { text: last.nextStep, on: last.nextStepOn, late: !!last.nextStepOn && last.nextStepOn < today };
}

export interface CustomerDealFact {
  state: DealState;
  amountKeur: number | null;
  probability: number;
}

/** A customer's figures: deals in progress, weighted pipeline (k€), deals won and their amount, win rate of the closed ones. */
export function customerFigures(deals: readonly CustomerDealFact[]) {
  const active = deals.filter((d) => ACTIVE_DEAL_STATES.includes(d.state));
  const won = deals.filter((d) => d.state === 'won');
  const closed = deals.filter((d) => d.state === 'won' || d.state === 'lost' || d.state === 'abandoned');
  return {
    active: active.length,
    weightedKeur: Math.round(active.reduce((n, d) => n + ((d.amountKeur ?? 0) * d.probability) / 100, 0)),
    won: won.length,
    wonKeur: Math.round(won.reduce((n, d) => n + (d.amountKeur ?? 0), 0)),
    winRate: closed.length ? Math.round((won.length / closed.length) * 1000) / 1000 : null,
  };
}
