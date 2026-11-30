// The outbox to Vector (DMO-1): at the order of a spare-parts deal, Modulus queues the creation of a shipment request
// (src/server/commerce/core.ts `recordOrder`); this job sends it according to MODULUS_VECTOR (Norma § 5: a connector lives in
// src/server/integrations/<tool>/, writes through the other tool's API, never in its schema).
//   off         nothing is sent: the messages wait (shown "waiting" on the sold configuration).
//   simulation  each message is recorded as sent with the reference SIM-<CV ref>; nothing leaves the server (sandbox, demo).
//   api         POST <VECTOR_API_URL>/api/v1/shipment-requests with the payload fixed at the order:
//               Authorization: Bearer <VECTOR_API_TOKEN> and / or X-Modulus-Timestamp + X-Modulus-Signature
//               (v1=<hex HMAC-SHA256(VECTOR_API_SECRET, "<timestamp>." + body)>, the suite's signature convention), and
//               Idempotency-Key = the payload's sourceRef (modulus:<CV ref>): a retry never creates a second request.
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

/** Headers of a call: the bearer token and / or the signature of the raw body. */
export function vectorHeaders(c: Pick<VectorConnector, 'token' | 'secret'>, body: string, sourceRef: string, now: Date): Record<string, string> {
  const h: Record<string, string> = { 'Content-Type': 'application/json', Accept: 'application/json', 'Idempotency-Key': sourceRef };
  if (c.token) h.Authorization = `Bearer ${c.token}`;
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
        const r = await doFetch(`${c.url}${VECTOR_REQUESTS_PATH}`, { method: 'POST', headers: vectorHeaders(c, body, String(m.payload.sourceRef ?? `modulus:${m.objectRef}`), now), body, signal: AbortSignal.timeout(15_000) });
        status = r.status;
        text = await r.text().catch(() => '');
      } catch (e) {
        text = e instanceof Error ? e.message : 'no answer';
      }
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

