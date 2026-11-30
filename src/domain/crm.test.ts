// Rules of the customer register (docs/spec/07): codes, the status after an order, the next step of the log, the figures.
import { describe, expect, it } from 'vitest';
import { codeFrom, customerFigures, freeCode, nextStepOf, statusAfterOrder } from './crm';

const entry = (occurredOn: string, nextStep: string | null = null, nextStepOn: string | null = null, hh = 9) => ({ occurredOn, createdAt: new Date(`${occurredOn}T${String(hh).padStart(2, '0')}:00:00Z`), nextStep, nextStepOn });

describe('customer register', () => {
  it('makes a code from a typed name and finds a free one', () => {
    expect(codeFrom('Mine de Kéréba')).toBe('MINE-DE-KEREBA');
    expect(codeFrom('Carrières du Val d’Orme')).toBe('CARRIERES-DU-VAL-D');
    expect(codeFrom('!')).toBe('');
    expect(freeCode('APM', new Set(['APM', 'APM-2']))).toBe('APM-3');
    expect(freeCode('VELDSPAR', new Set())).toBe('VELDSPAR');
  });
  it('an order makes a prospect a client, and a client stays one', () => {
    expect(statusAfterOrder('prospect')).toBe('client');
    expect(statusAfterOrder('client')).toBe('client');
  });
  it('the next step is the one of the latest entry; late once its date is past', () => {
    expect(nextStepOf([], '2026-11-24')).toBeNull();
    const log = [entry('2026-10-01', 'Relancer', '2026-10-15'), entry('2026-11-02', 'Visite', '2026-11-20')];
    expect(nextStepOf(log, '2026-11-24')).toEqual({ text: 'Visite', on: '2026-11-20', late: true });
    expect(nextStepOf(log, '2026-11-19')!.late).toBe(false);
    // A later entry without a next step closes it; the same day, the later entry wins.
    expect(nextStepOf([...log, entry('2026-11-21')], '2026-11-24')).toBeNull();
    expect(nextStepOf([entry('2026-11-21', 'A', null, 9), entry('2026-11-21', 'B', null, 15)], '2026-11-24')!.text).toBe('B');
  });
  it('figures: deals in progress, weighted pipeline, won amount, win rate of the closed deals', () => {
    const f = customerFigures([
      { state: 'quoting', amountKeur: 1000, probability: 40 },
      { state: 'offer_sent', amountKeur: null, probability: 50 },
      { state: 'won', amountKeur: 900, probability: 100 },
      { state: 'lost', amountKeur: 700, probability: 0 },
    ]);
    expect(f).toEqual({ active: 2, weightedKeur: 400, won: 1, wonKeur: 900, winRate: 0.5 });
    expect(customerFigures([]).winRate).toBeNull();
  });
});
