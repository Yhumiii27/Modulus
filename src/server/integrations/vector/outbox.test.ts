// The outbox to Vector (DMO-1) on a fresh demonstration database: the demo order of spare parts (AF-2026-0052) queued its
// shipment request; off sends nothing, simulation records it as sent, api posts it with its proofs and reads Vector's answer
// (created, refused on a 4xx and kept visible, retried and spaced otherwise).
import { createHmac } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { auditEntries, outbox } from '@/server/db/schema';
import { testDatabase, type TestDatabase } from '@/test/db';
import { maskCredentials, redactVectorUrl, runVectorOutbox, vectorTarget } from './outbox';

let t: TestDatabase;
beforeAll(async () => {
  t = await testDatabase();
});
afterAll(() => t.close());

const message = async () => (await t.db.select().from(outbox).where(eq(outbox.target, 'vector')))[0];
const reset = async () => {
  const m = await message();
  await t.db.update(outbox).set({ state: 'pending', sentAt: null, sentVia: null, resultRef: null, attempts: 0, lastError: null, nextTryAt: null }).where(eq(outbox.id, m.id));
};
const SECRET = 's'.repeat(40);
const TOKEN = 't'.repeat(40);
const api = { mode: 'api' as const, url: 'https://vector.example', token: TOKEN, secret: SECRET };

describe('outbox to Vector', () => {
  it('the demo order of spare parts queued one shipment request, without any price', async () => {
    const m = await message();
    expect(m).toMatchObject({ kind: 'shipment_request', state: 'pending' });
    expect(m.payload).toMatchObject({ origin: 'spare_part', modulusDeal: 'AF-2026-0052', modulusOffer: 'A', chronoNumber: 'VLD-112', orderRef: 'PO-VQ-2026-0311' });
    expect((m.payload.items as unknown[]).length).toBe(3);
    expect(JSON.stringify(m.payload)).not.toMatch(/Keur|budget|price|prix/i);
  });

  it('off: nothing is sent; simulation: recorded as sent with SIM-…, audited, nothing leaves', async () => {
    expect(await runVectorOutbox(t.db, { mode: 'off', url: null, token: null, secret: null })).toBe(0);
    expect((await message()).state).toBe('pending');
    let called = false;
    expect(await runVectorOutbox(t.db, { mode: 'simulation', url: null, token: null, secret: null }, { fetch: async () => { called = true; return { status: 201, text: async () => '{}' }; } })).toBe(1);
    const m = await message();
    expect(called).toBe(false);
    expect(m).toMatchObject({ state: 'sent', sentVia: 'simulation', resultRef: `SIM-${m.objectRef}`, attempts: 1 });
    expect(await t.db.$count(auditEntries, and(eq(auditEntries.objectRef, m.objectRef), eq(auditEntries.actorName, 'Vector (simulation)')))).toBe(1);
    expect(await runVectorOutbox(t.db, { mode: 'simulation', url: null, token: null, secret: null })).toBe(0);
  });

  it('api: a 5xx is retried later, spaced; then created with the reference Vector returns; the call is signed and replayable', async () => {
    await reset();
    const now = new Date('2026-11-30T10:00:00Z');
    const calls: { url: string; headers: Record<string, string>; body: string }[] = [];
    const answer = (status: number, body: string) => async (url: string, init: { headers: Record<string, string>; body: string }) => {
      calls.push({ url, headers: init.headers, body: init.body });
      return { status, text: async () => body };
    };
    expect(await runVectorOutbox(t.db, api, { now, fetch: answer(503, 'maintenance') })).toBe(1);
    let m = await message();
    expect(m).toMatchObject({ state: 'pending', attempts: 1, lastError: 'HTTP 503: maintenance' });
    expect(m.nextTryAt!.toISOString()).toBe('2026-11-30T10:05:00.000Z');
    expect(await runVectorOutbox(t.db, api, { now: new Date('2026-11-30T10:03:00Z'), fetch: answer(201, '{}') })).toBe(0);
    expect(await runVectorOutbox(t.db, api, { now: new Date('2026-11-30T10:06:00Z'), fetch: answer(201, JSON.stringify({ ref: 'DE-2026-0042' })) })).toBe(1);
    m = await message();
    expect(m).toMatchObject({ state: 'sent', sentVia: 'api', resultRef: 'DE-2026-0042', attempts: 2, lastError: null });
    const c = calls.at(-1)!;
    expect(c.url).toBe('https://vector.example/api/v1/shipment-requests');
    expect(c.headers.Authorization).toBe(`Bearer ${TOKEN}`);
    expect(c.headers['Idempotency-Key']).toBe(`modulus:${m.objectRef}`);
    const ts = c.headers['X-Modulus-Timestamp'];
    expect(c.headers['X-Modulus-Signature']).toBe(`v1=${createHmac('sha256', SECRET).update(`${ts}.${c.body}`).digest('hex')}`);
    expect(JSON.parse(c.body)).toEqual(m.payload);
  });

  it('api: a 4xx is a refusal kept visible with Vector’s answer, never retried on its own', async () => {
    await reset();
    expect(await runVectorOutbox(t.db, api, { fetch: async () => ({ status: 422, text: async () => '{"error":"chrono_number_taken"}' }) })).toBe(1);
    const m = await message();
    expect(m).toMatchObject({ state: 'refused', attempts: 1, lastError: 'HTTP 422: {"error":"chrono_number_taken"}' });
    expect(await runVectorOutbox(t.db, api, { fetch: async () => ({ status: 201, text: async () => '{"ref":"DE-1"}' }) })).toBe(0);
    expect(await t.db.$count(auditEntries, and(eq(auditEntries.objectRef, m.objectRef), eq(auditEntries.change, 'shipment request refused by Vector')))).toBe(1);
  });

  it('api without an address or a proof sends nothing; no network is a retry', async () => {
    await reset();
    expect(await runVectorOutbox(t.db, { mode: 'api', url: 'https://vector.example', token: null, secret: null })).toBe(0);
    expect(await runVectorOutbox(t.db, api, { fetch: async () => { throw new Error('connect ECONNREFUSED'); } })).toBe(1);
    expect(await message()).toMatchObject({ state: 'pending', attempts: 1, lastError: 'connect ECONNREFUSED' });
  });

  it('splits the host\'s credentials out of the URL; masks them in texts and in a shown URL', () => {
    expect(vectorTarget('https://vector.example/')).toEqual({ url: 'https://vector.example', basic: null, hide: [] });
    const tg = vectorTarget('https://bot:p%40ss-word@vector.example/')!;
    expect(tg.url).toBe('https://vector.example');
    expect(tg.basic).toBe(`Basic ${Buffer.from('bot:p@ss-word').toString('base64')}`);
    expect(maskCredentials('fetch failed for https://bot:p%40ss-word@vector.example (p@ss-word)', tg)).not.toMatch(/p%40ss-word|p@ss-word/);
    expect(redactVectorUrl('https://bot:secret@vector.example/x')).toBe('https://***:***@vector.example/x');
    expect(vectorTarget('nope')).toBeNull();
  });

  it('api behind the host\'s basic authentication: credentials sent as Basic, never in the URL nor kept; Vector proved by the signature', async () => {
    await reset();
    const url = 'https://bot:h0st%40pass@vector.example';
    // A bearer token cannot share the Authorization header with the host's credentials: nothing is sent.
    expect(await runVectorOutbox(t.db, { mode: 'api', url, token: TOKEN, secret: SECRET })).toBe(0);
    expect(await runVectorOutbox(t.db, { mode: 'api', url, token: null, secret: null })).toBe(0);
    const calls: { url: string; headers: Record<string, string>; body: string }[] = [];
    const now = new Date('2026-12-01T10:00:00Z');
    expect(await runVectorOutbox(t.db, { mode: 'api', url, token: null, secret: SECRET }, { now, fetch: async (u, init) => {
      calls.push({ url: u, headers: init.headers, body: init.body });
      return { status: 503, text: async () => 'upstream https://bot:h0st%40pass@vector.example down (h0st@pass)' };
    } })).toBe(1);
    expect(calls[0].url).toBe('https://vector.example/api/v1/shipment-requests');
    expect(calls[0].headers.Authorization).toBe(`Basic ${Buffer.from('bot:h0st@pass').toString('base64')}`);
    const ts = calls[0].headers['X-Modulus-Timestamp'];
    expect(calls[0].headers['X-Modulus-Signature']).toBe(`v1=${createHmac('sha256', SECRET).update(`${ts}.`).update(calls[0].body).digest('hex')}`);
    const kept = await message();
    expect(kept.state).toBe('pending');
    expect(kept.lastError ?? '').not.toMatch(/h0st/);
    const audits = await t.db.select().from(auditEntries).where(and(eq(auditEntries.area, 'Connectors')));
    expect(JSON.stringify(audits)).not.toMatch(/h0st/);
  });
});
