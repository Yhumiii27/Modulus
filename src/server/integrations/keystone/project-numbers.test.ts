// The call to Keystone's reservation of a chrono number (DK-3): headers, answers, credentials never kept, simulation.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { testDatabase, type TestDatabase } from '@/test/db';
import { keystoneHeaders, reserveChronoNumber } from './project-numbers';

let t: TestDatabase;
beforeAll(async () => { t = await testDatabase(); });
afterAll(() => t.close());

const req = { clientCode3: 'VLD', clientName: 'Veldspar Quarries', purpose: 'Spare parts — AF-2026-0060 · A — x', reference: 'AF-2026-0060/A' };
const KEY = 'modulus-key-0123456789';

describe('reserveChronoNumber', () => {
  it('headers: the key as bearer, or as X-Api-Key behind the host’s basic authentication', () => {
    expect(keystoneHeaders(KEY, null).Authorization).toBe(`Bearer ${KEY}`);
    expect(keystoneHeaders(KEY, 'Basic abc')).toMatchObject({ Authorization: 'Basic abc', 'X-Api-Key': KEY });
  });

  it('api: posts the request to Keystone and reads the number reserved', async () => {
    const calls: { url: string; headers: Record<string, string>; body: string }[] = [];
    const fetch = async (url: string, init: { headers: Record<string, string>; body: string }) => {
      calls.push({ url, headers: init.headers, body: init.body });
      return { status: 201, text: async () => JSON.stringify({ ok: true, reservation: { number: '#113', code: 'VLD-113' } }) };
    };
    const r = await reserveChronoNumber(t.db, { mode: 'api', url: 'https://bot:h0st-pass@keystone.example', key: KEY }, req, { fetch });
    expect(r).toEqual({ ok: true, code: 'VLD-113', via: 'api', duplicate: false });
    expect(calls[0].url).toBe('https://keystone.example/api/v1/project-numbers');
    expect(calls[0].headers['X-Api-Key']).toBe(KEY);
    expect(calls[0].headers.Authorization).toBe(`Basic ${Buffer.from('bot:h0st-pass').toString('base64')}`);
    expect(JSON.parse(calls[0].body)).toEqual(req);
  });

  it('api: an unreachable Keystone or a refusal is a result, the key never in it', async () => {
    const down = async () => { throw new Error(`connect refused with ${KEY}`); };
    const r = await reserveChronoNumber(t.db, { mode: 'api', url: 'https://keystone.example', key: KEY }, req, { fetch: down });
    expect(r).toMatchObject({ ok: false, reason: 'unavailable' });
    expect(JSON.stringify(r)).not.toContain(KEY);
    const refused = async () => ({ status: 401, text: async () => '{"ok":false,"error":"Invalid API key"}' });
    expect(await reserveChronoNumber(t.db, { mode: 'api', url: 'https://keystone.example', key: KEY }, req, { fetch: refused })).toEqual({ ok: false, reason: 'refused', error: 'HTTP 401: Invalid API key' });
  });

  it('simulation: past the chrono numbers Modulus holds, nothing called', async () => {
    const r = await reserveChronoNumber(t.db, { mode: 'simulation', url: null, key: null }, req, { fetch: async () => { throw new Error('no call'); } });
    expect(r).toMatchObject({ ok: true, via: 'simulation' });
    expect(r.ok && r.code).toMatch(/^VLD-9\d\d$/);
  });
});
