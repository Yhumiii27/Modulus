// The reservation of a project number of the chrono in Keystone (DK-3 of Keystone, DMO-1-a of Modulus): at the order of a
// spare-parts deal, Modulus asks Keystone for the next number of the chrono instead of having it typed (Norma § 5: a connector
// lives in src/server/integrations/<tool>/ and writes through the other tool's API, never in its schema). Called BEFORE the
// order's write transaction (like the deposit in Codex of the other tools): Keystone keeps one reservation per tool and
// reference, so a retry — a second click, an order whose transaction failed — gets the same number back.
//   off         nothing is called: the account manager types the number at the order (as before DK-3; default).
//   simulation  a number is computed in Modulus (src/domain/chrono-numbers.ts simulatedChronoNumber); nothing leaves the server.
//   api         POST <MODULUS_KEYSTONE_URL>/api/v1/project-numbers with Modulus's key of Keystone's PROJECT_NUMBERS_KEYS
//               (Authorization: Bearer <KEYSTONE_API_KEY>; X-Api-Key when the URL carries the host's basic credentials, which
//               then take the Authorization header — they are taken out of the URL and never written).
// An unreachable or refusing Keystone is a clear message to the person, never a page error; nothing is written.
// No `server-only`: the tests load it under plain Node.
import { isNotNull } from 'drizzle-orm';
import { KEYSTONE_NUMBERS_PATH, readChronoAnswer, simulatedChronoNumber, type ChronoReservationRequest } from '@/domain/chrono-numbers';
import type { KeystoneNumbersMode } from '@/server/config/parse';
import { soldConfigurations } from '@/server/db/schema';
import type { DB, Tx } from '@/server/db/types';
import { maskCredentials, vectorTarget } from '@/server/integrations/vector/outbox';

export interface KeystoneNumbersConnector {
  mode: KeystoneNumbersMode;
  url: string | null;
  key: string | null;
}

type Fetch = (url: string, init: { method: string; headers: Record<string, string>; body: string; signal?: AbortSignal }) => Promise<{ status: number; text(): Promise<string> }>;

export type ChronoReservation =
  | { ok: true; code: string; via: 'api' | 'simulation'; duplicate: boolean }
  | { ok: false; reason: 'unavailable' | 'refused'; error: string };

/** Headers of the call: the key as bearer, or as X-Api-Key behind the host's basic authentication. */
export function keystoneHeaders(key: string, basic: string | null): Record<string, string> {
  const h: Record<string, string> = { 'Content-Type': 'application/json', Accept: 'application/json' };
  if (basic) {
    h.Authorization = basic;
    h['X-Api-Key'] = key;
  } else h.Authorization = `Bearer ${key}`;
  return h;
}

/** Reserves the chrono number of an order (mode simulation or api; `off` is never called: the number is typed). */
export async function reserveChronoNumber(q: DB | Tx, c: KeystoneNumbersConnector, req: ChronoReservationRequest, o: { fetch?: Fetch } = {}): Promise<ChronoReservation> {
  if (c.mode === 'off') return { ok: false, reason: 'refused', error: 'the reservation in Keystone is off' };
  if (c.mode === 'simulation') {
    const held = await q.select({ n: soldConfigurations.chronoNumber }).from(soldConfigurations).where(isNotNull(soldConfigurations.chronoNumber));
    return { ok: true, code: simulatedChronoNumber(req.clientCode3, held.map((h) => h.n!)), via: 'simulation', duplicate: false };
  }
  const target = c.url ? vectorTarget(c.url) : null;
  if (!target || !c.key) return { ok: false, reason: 'unavailable', error: 'Keystone’s address or key is not set' };
  const doFetch: Fetch = o.fetch ?? ((url, init) => fetch(url, init));
  let status: number | null = null;
  let text = '';
  try {
    const r = await doFetch(`${target.url}${KEYSTONE_NUMBERS_PATH}`, { method: 'POST', headers: keystoneHeaders(c.key, target.basic), body: JSON.stringify(req), signal: AbortSignal.timeout(10_000) });
    status = r.status;
    text = await r.text().catch(() => '');
  } catch (e) {
    text = e instanceof Error ? e.message : 'no answer';
  }
  text = maskCredentials(text, { hide: [...target.hide, c.key] });
  const a = readChronoAnswer(status, text, req.clientCode3);
  if (a.kind === 'reserved') return { ok: true, code: a.code, via: 'api', duplicate: a.duplicate };
  return { ok: false, reason: a.kind, error: a.error };
}
