import { baseNavProblems } from '@norma/charte/ds/base-nav';
import { describe, expect, it } from 'vitest';
import { SECTION_LABEL } from '@/config/screens';
import { makeT } from '@/i18n/translate';
import SAME from '@/i18n/same-in-french.json';
import { buildNav } from './nav-model';

describe('sidebar model', () => {
  it('the journal is for the administrator and the sales director only', () => {
    const sales = buildNav(['sales'], '/');
    expect(sales.sections.map((s) => s.key)).toEqual(['commerce', 'catalogue', 'admin']);
    expect(sales.sections.find((s) => s.key === 'admin')!.entries.map((e) => e.id)).not.toContain('journal');
    expect(buildNav(['admin'], '/').sections.find((s) => s.key === 'admin')!.entries.map((e) => e.id)).toContain('journal');
  });
  it('a deal sheet keeps "Deals" active', () => {
    const n = buildNav(['sales'], '/deals/AF-2026-0042', { deals: 4 });
    const e = n.sections.find((s) => s.key === 'commerce')!.entries.find((x) => x.id === 'deals')!;
    expect(e).toMatchObject({ active: true, count: 4 });
  });
  it('the common block of Norma 2.4 comes first: Home, My tasks, My approvals, My deals, Catalogue, with the suite\'s badges', () => {
    const n = buildNav(['reader'], '/my/tasks', {}, { tasks: 3, approvals: 0 });
    expect(baseNavProblems(n.base)).toEqual([]);
    expect(n.base.map((e) => [e.id, e.href])).toEqual([['home', '/'], ['tasks', '/my/tasks'], ['approvals', '/my/approvals'], ['mydeals', '/my/deals'], ['catalogue', '/catalogue']]);
    expect(n.base.find((e) => e.id === 'tasks')!.badge).toBe(3);
    expect(n.base.find((e) => e.id === 'approvals')!.badge).toBeUndefined();
    expect(n.sections.flatMap((s) => s.entries.map((e) => e.id))).not.toContain('home');
  });
  it('every section title is translated into French', () => {
    const fr = makeT('fr');
    for (const label of Object.values(SECTION_LABEL)) expect(fr(label) !== label || SAME.strings.includes(label)).toBe(true);
  });
});
