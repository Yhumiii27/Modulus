// The chrono number of a spare-parts order reserved in Keystone (DMO-1-a, DK-3): the request, Keystone's answers, the simulation.
import { describe, expect, it } from 'vitest';
import { chronoReservationOf, readChronoAnswer, simulatedChronoNumber } from './chrono-numbers';

describe('chrono numbers (DK-3)', () => {
  it('the request is keyed by the deal and the offer retained, within Keystone’s limits', () => {
    const r = chronoReservationOf({ dealRef: 'AF-2026-0052', offerLetter: 'A', customer: { code3: 'VLD', name: 'Veldspar Quarries' }, need: 'Pièces  d’usure\nconcasseur' });
    expect(r).toEqual({ clientCode3: 'VLD', clientName: 'Veldspar Quarries', purpose: 'Spare parts — AF-2026-0052 · A — Pièces d’usure concasseur', reference: 'AF-2026-0052/A' });
    expect(chronoReservationOf({ dealRef: 'AF-2026-0052', offerLetter: 'B', customer: { code3: 'VLD', name: 'V' }, need: 'x'.repeat(400) }).purpose).toHaveLength(200);
  });

  it('reads Keystone’s answers: reserved (new or retry), refused, unavailable', () => {
    const body = (o: unknown) => JSON.stringify(o);
    expect(readChronoAnswer(201, body({ ok: true, reservation: { number: '#113', code: 'VLD-113', clientCode3: 'VLD' } }), 'VLD')).toEqual({ kind: 'reserved', code: 'VLD-113', number: '#113', duplicate: false });
    expect(readChronoAnswer(200, body({ ok: true, duplicate: true, reservation: { number: '#113', code: 'VLD-113' } }), 'VLD')).toMatchObject({ kind: 'reserved', duplicate: true });
    expect(readChronoAnswer(201, body({ ok: true, reservation: { code: 'ABC-113' } }), 'VLD').kind).toBe('unavailable');
    expect(readChronoAnswer(201, 'not json', 'VLD').kind).toBe('unavailable');
    expect(readChronoAnswer(409, body({ ok: false, error: 'This reference already holds a number for another client code' }), 'VLD')).toEqual({ kind: 'refused', error: 'This reference already holds a number for another client code' });
    expect(readChronoAnswer(401, body({ ok: false, error: 'Invalid API key' }), 'VLD')).toEqual({ kind: 'refused', error: 'HTTP 401: Invalid API key' });
    expect(readChronoAnswer(503, body({ ok: false, error: 'Reservations are not accepted yet' }), 'VLD')).toEqual({ kind: 'unavailable', error: 'HTTP 503: Reservations are not accepted yet' });
    expect(readChronoAnswer(429, '', 'VLD').kind).toBe('unavailable');
    expect(readChronoAnswer(null, 'connect ECONNREFUSED', 'VLD')).toEqual({ kind: 'unavailable', error: 'connect ECONNREFUSED' });
  });

  it('the simulation goes past the highest number held, from 900', () => {
    expect(simulatedChronoNumber('VLD', [])).toBe('VLD-900');
    expect(simulatedChronoNumber('VLD', ['VLD-112', 'XYZ-950', 'bad'])).toBe('VLD-951');
  });
});
