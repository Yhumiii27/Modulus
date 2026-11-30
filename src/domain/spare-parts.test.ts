// Spare parts (DMO-1): the shipment request built for Vector carries no price, the retries are spaced, Vector's answer read.
import { describe, expect, it } from 'vitest';
import { orderStatus, readVectorAnswer, retryDelayMinutes, shipmentRequestOf } from './spare-parts';
import { FORMATS } from './vocab';

describe('shipment request of an order of spare parts', () => {
  const order = {
    soldRef: 'CV-2026-0009', dealRef: 'AF-2026-0052', offerLetter: 'A', customerOrderRef: 'PO-1', orderedOn: '2026-11-20', neededOn: '2026-12-15', chronoNumber: 'VLD-112',
    customer: { code: 'VELDSPAR', name: 'Veldspar Quarries' }, site: { code: 'RIETFONTEIN', name: 'Carrière de Rietfontein', country: 'ZA', city: null },
    parts: [{ number: 1, article: 'ART-930101', designation: 'Garniture', quantity: 2, unit: 'u', unitSaleKeur: 0.6, unitBudgetKeur: 0.42, leadWeeks: 3 }, { number: 2, article: 'ART-930102', designation: 'Joints', quantity: 1.5, unit: 'kg', unitSaleKeur: 0.1, unitBudgetKeur: null, leadWeeks: 0 }],
  };
  it('carries the deal, offer, order, chrono number, site and items — never a price, a budget or a lead time', () => {
    const p = shipmentRequestOf(order);
    expect(p).toMatchObject({ sourceRef: 'modulus:CV-2026-0009', origin: 'spare_part', modulusDeal: 'AF-2026-0052', modulusOffer: 'A', orderRef: 'PO-1', chronoNumber: 'VLD-112', neededOn: '2026-12-15', to: { siteCode: 'RIETFONTEIN', country: 'ZA' } });
    expect(p.items).toEqual([{ line: 1, article: 'ART-930101', designation: 'Garniture', quantity: 2, unit: 'u' }, { line: 2, article: 'ART-930102', designation: 'Joints', quantity: 1.5, unit: 'kg' }]);
    expect(p.description).toBe('2 u × ART-930101 Garniture\n1.5 kg × ART-930102 Joints');
    expect(JSON.stringify(p)).not.toMatch(/Keur|budget|leadWeeks|price/i);
  });
  it('retries spaced: 5, 15, 60, 240 minutes, then every 12 hours', () => {
    expect([1, 2, 3, 4, 5, 9].map(retryDelayMinutes)).toEqual([5, 15, 60, 240, 720, 720]);
  });
  it('Vector’s answer: created with its reference, refused on a 4xx, retried otherwise', () => {
    const f = FORMATS.vectorRequestRef;
    expect(readVectorAnswer(201, '{"ref":"DE-2026-0042"}', f)).toEqual({ kind: 'created', ref: 'DE-2026-0042' });
    expect(readVectorAnswer(200, '{"request":{"ref":"DE-2026-0042"},"replayed":true}', f)).toEqual({ kind: 'created', ref: 'DE-2026-0042' });
    expect(readVectorAnswer(201, 'ok', f).kind).toBe('retry');
    expect(readVectorAnswer(400, ' bad\n request ', f)).toEqual({ kind: 'refused', error: 'HTTP 400: bad request' });
    expect(readVectorAnswer(429, '', f)).toEqual({ kind: 'retry', error: 'HTTP 429' });
    expect(readVectorAnswer(500, 'x', f)).toEqual({ kind: 'retry', error: 'HTTP 500: x' });
    expect(readVectorAnswer(null, 'timeout', f)).toEqual({ kind: 'retry', error: 'timeout' });
  });
  it('the published state follows the message', () => {
    expect([null, { state: 'pending' }, { state: 'sent' }, { state: 'refused' }].map(orderStatus)).toEqual(['commandee', 'commandee', 'demande_creee', 'demande_refusee']);
  });
});
