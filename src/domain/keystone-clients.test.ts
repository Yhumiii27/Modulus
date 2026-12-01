// D-22: the plan of the one-time takeover of Keystone's clients (keystone.pub_clients) into the customer register.
import { describe, expect, it } from 'vitest';
import { describeTakeover, nameKey, parseKeystoneClientRow, planKeystoneTakeover, type RegisterCustomer } from './keystone-clients';

const K = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const row = (n: number, name: string, code3: string | null = null, filiale_code: string | null = null) => ({ id: K(n), name, code3, filiale_code });
const cust = (code: string, name: string, code3: string | null = null, keystoneClientId: string | null = null): RegisterCustomer => ({ id: `id-${code}`, code, name, code3, keystoneClientId });

describe('Keystone clients takeover (D-22)', () => {
  it('parses a published row and refuses a malformed one', () => {
    expect(parseKeystoneClientRow({ ...row(1, ' Mine de Kéréba ', 'KER'), extra: 1 })).toEqual({ client: { id: K(1), name: 'Mine de Kéréba', code3: 'KER', subsidiaryCode: null } });
    expect(parseKeystoneClientRow({ id: 'x', name: 'A' })).toEqual({ refused: 'invalid id', name: 'A' });
    expect(parseKeystoneClientRow({ id: K(2), name: '  ' })).toMatchObject({ refused: 'blank name' });
    expect(parseKeystoneClientRow(row(3, 'A', 'ab'))).toMatchObject({ refused: 'invalid code3' });
    expect(parseKeystoneClientRow(row(4, 'A', null, 'A1C'))).toMatchObject({ refused: 'invalid subsidiary code' });
  });

  it('normalises names: accents, case and spaces ignored', () => {
    expect(nameKey('  Carrière  des Trois Puits ')).toBe(nameKey('carriere des trois puits'));
    expect(nameKey('Val d’Orme')).toBe(nameKey("VAL D'ORME"));
  });

  it('matches by Keystone id, then code3, then name; never changes a known customer; creates the others as clients', () => {
    const register = [cust('APM', 'Atlas Process Maroc', 'APM'), cust('TROIS-PUITS', 'Carrière des Trois Puits'), cust('OLD', 'Ancien nom', null, K(9))];
    const plan = planKeystoneTakeover([
      row(1, 'Atlas Process (ancien nom)', 'APM'),
      row(2, 'carriere des trois puits'),
      row(9, 'Nom changé dans Keystone'),
      row(4, 'Mine de Kéréba', 'KER'),
      row(5, 'Sahel Agro Industries', 'SAI', 'SAI'),
    ], register, { country: 'FR' });
    expect(plan.known.map((k) => [k.name, k.customerCode, k.by])).toEqual([
      ['Atlas Process (ancien nom)', 'APM', 'code3'],
      ['carriere des trois puits', 'TROIS-PUITS', 'name'],
      ['Nom changé dans Keystone', 'OLD', 'keystone id'],
    ]);
    expect(plan.create).toEqual([
      { keystoneClientId: K(4), code: 'MINE-DE-KEREBA', name: 'Mine de Kéréba', code3: 'KER', subsidiaryCode: null, kind: 'external', country: 'FR' },
      { keystoneClientId: K(5), code: 'SAI', name: 'Sahel Agro Industries', code3: 'SAI', subsidiaryCode: 'SAI', kind: 'subsidiary', country: 'FR' },
    ]);
    expect(plan.ignored).toEqual([]);
  });

  it('reports the known clients Keystone will not link back (name or code3 differ)', () => {
    const plan = planKeystoneTakeover([row(1, 'ACME', 'ACM'), row(2, 'Carrière Nord'), row(3, 'Mine Sud', 'MSD'), row(4, 'Mine Est', 'EST')],
      [cust('ACME', 'Acme', 'ACM'), cust('NORD', 'Carriere Nord'), cust('SUD', 'mine sud'), cust('EST', 'Autre', 'EST')], { country: 'FR' });
    expect(plan.known.map((k) => [k.name, k.keystoneMatch])).toEqual([
      ['ACME', null], ['Carrière Nord', 'name differs'], ['Mine Est', null], ['Mine Sud', null],
    ]);
    const differ = planKeystoneTakeover([row(1, 'Mine Ouest', 'OUE')], [cust('OUEST', 'mine ouest', 'OUS')], { country: 'FR' });
    expect(differ.known[0]).toMatchObject({ by: 'name', keystoneMatch: 'code3 differs' });
    expect(describeTakeover(differ, false)).toContain('WARNING Keystone will not link it (code3 differs)');
  });

  it('a second run creates nothing; duplicates and malformed rows are ignored with the reason; codes stay free', () => {
    const rows = [row(1, 'Mine de Kéréba', 'KER'), row(2, 'MINE DE KÉRÉBA'), row(1, 'Mine de Kéréba', 'KER'), { id: 'bad', name: 'X' }, row(6, 'Zeta Kereba', 'KER'), row(7, '!!!')];
    const first = planKeystoneTakeover(rows, [cust('MINE-DE-KEREBA', 'Autre client')], { country: 'MA' });
    expect(first.create.map((c) => [c.code, c.name, c.country])).toEqual([['MINE-DE-KEREBA-2', 'Mine de Kéréba', 'MA']]);
    expect(first.ignored.map((i) => i.reason).sort()).toEqual(['code3 taken by another client of the takeover', 'duplicate in Keystone', 'duplicate in Keystone', 'invalid id', 'no code can be made from the name'].sort());
    const register = [cust('MINE-DE-KEREBA', 'Autre client'), ...first.create.map((c) => cust(c.code, c.name, c.code3, c.keystoneClientId))];
    const second = planKeystoneTakeover(rows, register, { country: 'MA' });
    expect(second.create).toEqual([]);
    expect(() => planKeystoneTakeover([], [], { country: 'France' })).toThrow();
  });
});
