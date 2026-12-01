// The outbox to Vector (DMO-1): at the order of a spare-parts deal, Modulus queues the creation of a shipment request
// (src/server/commerce/core.ts `recordOrder`); this job sends it according to MODULUS_VECTOR (Norma § 5: a connector lives in
// src/server/integrations/<tool>/, writes through the other tool's API, never in its schema).
//   off         nothing is sent: the messages wait (shown "waiting" on the sold configuration).
//   simulation  each message is recorded as sent with the reference SIM-<CV ref>; nothing leaves the server (sandbox, demo).
//   api         POST <VECTOR_API_URL>/api/v1/shipment-requests with the payload fixed at the order:
//               Authorization: Bearer <VECTOR_API_TOKEN> and / or X-Modulus-Timestamp + X-Modulus-Signature
//               (v1=<hex HMAC-SHA256(VECTOR_API_SECRET, "<timestamp>." + body)>, the suite's signature convention), and
//               Idempotency-Key = the payload's sourceRef (modulus:<CV ref>): a retry never creates a second request.
//               Behind the host's HTTP basic authentication (beta server), VECTOR_API_URL carries it:
//               https://user:password@host — the credentials are taken out of the URL (Node's fetch refuses them) and sent
//               as Authorization: Basic …; the header is then the host's, so Vector is proved by the signature only
//               (VECTOR_API_SECRET; a VECTOR_API_TOKEN with such a URL is refused by the configuration). The credentials
//               are never written: Vector's answers and network errors are masked before they are kept (lastError, audit).
// A 2xx with the request's reference: sent. A 4xx (408 and 429 excepted): refused, kept visible with Vector's answer until the
// deal's team queues it again. Anything else (5xx, timeout, no network): retried, spaced (retryDelayMinutes).
// No `server-only`: the tests and the worker load it under plain Node.
import { createHmac } from 'node:crypto';
import { and, eq, isNull, lte, or } from 'drizzle-orm';
import { readVectorAnswer, retryDelayMinutes, VECTOR_REQUESTS_PATH } from '@/domain/spare-parts';
import { FORMATS } from '@/domain/vocab';
import type { VectorMode } from '@/server/config/parse';
import { writeAudit } from '@/server/db/helpers';
import { outbox } from '@/server/db/schema';
import type { DB } from '@/server/db/types';

export interface VectorConnector {
  mode: VectorMode;
  url: string | null;
  token: string | null;
  secret: string | null;
}

type Fetch = (url: string, init: { method: string; headers: Record<string, string>; body: string; signal?: AbortSignal }) => Promise<{ status: number; text(): Promise<string> }>;

const ACTOR = { api: 'Vector (API)', simulation: 'Vector (simulation)' } as const;

/** Where to call Vector: the URL without its credentials, and the host's Basic authorization when the URL carried some. */
export interface VectorTarget {
  url: string;
  basic: string | null;
  /** Texts to mask in anything kept or logged (the credentials, raw and decoded). */
  hide: string[];
}

/** Splits VECTOR_API_URL into its address and the host's HTTP basic credentials (null if the URL is invalid). */
export function vectorTarget(raw: string): VectorTarget | null {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return null;
  }
  if (!u.username && !u.password) return { url: raw.replace(/\/+$/, ''), basic: null, hide: [] };
  const user = decodeURIComponent(u.username);
  const password = decodeURIComponent(u.password);
  const hide = [...new Set([u.username, user, u.password, password, `${u.username}:${u.password}`])].filter((s) => s.length >= 3);
  u.username = '';
  u.password = '';
  return { url: u.toString().replace(/\/+$/, ''), basic: `Basic ${Buffer.from(`${user}:${password}`).toString('base64')}`, hide };
}

/** A text with every credential of the target replaced by ***, longest first. */
export function maskCredentials(text: string, target: Pick<VectorTarget, 'hide'>): string {
  return [...target.hide].sort((a, b) => b.length - a.length).reduce((acc, s) => acc.split(s).join('***'), text);
}

/** VECTOR_API_URL as it may be shown: user and password replaced by ***. */
export function redactVectorUrl(raw: string): string {
  try {
    const u = new URL(raw);
    if (u.username) u.username = '***';
    if (u.password) u.password = '***';
    return u.toString();
  } catch {
    return '[invalid URL]';
  }
}

/** Headers of a call: the host's Basic authorization or the bearer token, and / or the signature of the raw body. */
export function vectorHeaders(c: Pick<VectorConnector, 'token' | 'secret'>, body: string, sourceRef: string, now: Date, basic: string | null = null): Record<string, string> {
  const h: Record<string, string> = { 'Content-Type': 'application/json', Accept: 'application/json', 'Idempotency-Key': sourceRef };
  if (basic) h.Authorization = basic;
  else if (c.token) h.Authorization = `Bearer ${c.token}`;
  if (c.secret) {
    const ts = String(Math.floor(now.getTime() / 1000));
    h['X-Modulus-Timestamp'] = ts;
    h['X-Modulus-Signature'] = `v1=${createHmac('sha256', c.secret).update(`${ts}.`).update(body).digest('hex')}`;
  }
  return h;
}

/** Sends the messages due. Returns how many were handled (sent, refused or put back for later). */
export async function runVectorOutbox(db: DB, c: VectorConnector, o: { now?: Date; fetch?: Fetch } = {}): Promise<number> {
  if (c.mode === 'off') return 0;
  if (c.mode === 'api' && (!c.url || (!c.token && !c.secret))) return 0;
  const target = c.mode === 'api' ? vectorTarget(c.url!) : null;
  // With the host's credentials in the URL, Authorization is the host's: only the signature can prove Modulus to Vector
  // (the configuration refuses this combination at startup; checked again here for a direct call).
  if (c.mode === 'api' && (!target || (target.basic && (c.token || !c.secret)))) return 0;
  const now = o.now ?? new Date();
  const doFetch: Fetch = o.fetch ?? ((url, init) => fetch(url, init));
  const due = await db.select({ id: outbox.id }).from(outbox)
    .where(and(eq(outbox.target, 'vector'), eq(outbox.state, 'pending'), or(isNull(outbox.nextTryAt), lte(outbox.nextTryAt, now))));
  let handled = 0;
  for (const { id } of due) {
    await db.transaction(async (t) => {
      // Re-read and lock the message: another worker may have taken it.
      const [m] = await t.select().from(outbox).where(and(eq(outbox.id, id), eq(outbox.state, 'pending'))).for('update', { skipLocked: true });
      if (!m) return;
      handled++;
      const attempts = m.attempts + 1;
      if (c.mode === 'simulation') {
        const ref = `SIM-${m.objectRef}`;
        await t.update(outbox).set({ state: 'sent', sentAt: now, resultRef: ref, sentVia: 'simulation', attempts, lastError: null, nextTryAt: null }).where(eq(outbox.id, m.id));
        await writeAudit(t, { actorName: ACTOR.simulation, actorUserId: null, objectRef: m.objectRef, change: `shipment request recorded as sent (simulation, nothing left the server): ${ref}`, area: 'Connectors', occurredAt: now });
        return;
      }
      const body = JSON.stringify(m.payload);
      let status: number | null = null;
      let text = '';
      try {
        const r = await doFetch(`${target!.url}${VECTOR_REQUESTS_PATH}`, { method: 'POST', headers: vectorHeaders(c, body, String(m.payload.sourceRef ?? `modulus:${m.objectRef}`), now, target!.basic), body, signal: AbortSignal.timeout(15_000) });
        status = r.status;
        text = await r.text().catch(() => '');
      } catch (e) {
        text = e instanceof Error ? e.message : 'no answer';
      }
      text = maskCredentials(text, target!);
      const a = readVectorAnswer(status, text, FORMATS.vectorRequestRef);
      if (a.kind === 'created') {
        await t.update(outbox).set({ state: 'sent', sentAt: now, resultRef: a.ref, sentVia: 'api', attempts, lastError: null, nextTryAt: null }).where(eq(outbox.id, m.id));
        await writeAudit(t, { actorName: ACTOR.api, actorUserId: null, objectRef: m.objectRef, change: `shipment request created in Vector: ${a.ref}`, area: 'Connectors', occurredAt: now });
      } else if (a.kind === 'refused') {
        await t.update(outbox).set({ state: 'refused', attempts, lastError: a.error, nextTryAt: null }).where(eq(outbox.id, m.id));
        await writeAudit(t, { actorName: ACTOR.api, actorUserId: null, objectRef: m.objectRef, change: 'shipment request refused by Vector', area: 'Connectors', reason: a.error, occurredAt: now });
      } else {
        const next = new Date(now.getTime() + retryDelayMinutes(attempts) * 60_000);
        await t.update(outbox).set({ attempts, lastError: a.error, nextTryAt: next }).where(eq(outbox.id, m.id));
      }
    });
  }
  return handled;
}

