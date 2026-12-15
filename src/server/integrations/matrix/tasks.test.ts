// Tasks of the whole suite (Norma 2.4, contract taches-v1 § 4): the simulation follows the contract; the views give the signed-in
// person's rows only (also those held as a stand-in); a view that cannot be read is the banner « Matrix: source unavailable »,
// never an error; a source Matrix could not read is named in the banner.
import { rowProblems } from '@norma/charte/ds/task-rules';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { testDatabase, type TestDatabase } from '@/test/db';
import { readSuiteTasks, simulatedSuiteTasks, taskRowOf } from './tasks';

const ME = '0b7f6f0e-1111-4c1d-9a0e-2f3a4b5c6d01';
const OTHER = '0b7f6f0e-2222-4c1d-9a0e-2f3a4b5c6d02';
const TODAY = '2026-11-24';

let t: TestDatabase;
beforeAll(async () => {
  t = await testDatabase({ seed: 'production' });
});
afterAll(() => t.close());

/** Builds a stand-in of Matrix's publications in the test database (as the administrator), readable by modulus_app. */
async function withMatrixViews(rows: { personne: string; pour?: string | null; id: string }[], sourcesDown: string[]) {
  const c = new pg.Client({ connectionString: t.url });
  await c.connect();
  try {
    await c.query(`create schema if not exists matrix;
      drop table if exists matrix.pub_taches; drop table if exists matrix.pub_taches_sources;
      create table matrix.pub_taches (outil text, tache_id text, nature text, type text, type_libelle text, type_libelle_en text, objet_ref text,
        titre text, personne_id uuid, pour_le_compte_de uuid, etat text, resultat text, echeance date, priorite text, actions text[],
        decision_a_distance boolean, sensible boolean, projet text, site text, filiale text, lien text, version text, cree_le timestamptz, maj_le timestamptz);
      create table matrix.pub_taches_sources (outil text, etat text);
      grant usage on schema matrix to ${t.role}; grant select on matrix.pub_taches, matrix.pub_taches_sources to ${t.role};`);
    for (const r of rows)
      await c.query(`insert into matrix.pub_taches values ('keystone', $1, 'tache', 'activity', 'Activité', 'Activity', 'HLT-026', 'Titre', $2, $3, 'a_faire', null,
        '2026-11-30', 'normale', array['ouvrir'], false, false, null, null, null, 'https://keystone.example/x', '1', now(), now())`, [r.id, r.personne, r.pour ?? null]);
    for (const o of ['keystone', 'codex']) await c.query(`insert into matrix.pub_taches_sources values ($1, $2)`, [o, sourcesDown.includes(o) ? 'indisponible' : 'ok']);
  } finally {
    await c.end();
  }
}

describe('suite tasks', () => {
  it('the simulated rows follow the contract, are dated from the business day and never come from Modulus', () => {
    const rows = simulatedSuiteTasks(TODAY);
    for (const r of rows) expect(rowProblems(r), r.tache_id).toEqual([]);
    expect(rows.some((r) => r.echeance! < TODAY && r.etat !== 'faite')).toBe(true);
    expect(rows.every((r) => r.outil !== 'modulus')).toBe(true);
  });

  it('a row breaking the contract is left out', () => {
    expect(taskRowOf({ outil: 'x' })).toBeNull();
  });

  it('off: nothing; simulation: flagged; views without the view: « matrix » unavailable, no error', async () => {
    expect(await readSuiteTasks(t.db, { mode: 'off', personId: ME, today: TODAY })).toEqual({ rows: [], unavailable: [], simulated: false });
    expect((await readSuiteTasks(t.db, { mode: 'simulation', personId: null, today: TODAY })).simulated).toBe(true);
    expect(await readSuiteTasks(t.db, { mode: 'views', personId: ME, today: TODAY })).toEqual({ rows: [], unavailable: ['matrix'], simulated: false });
  });

  it('views: the person\'s rows only (and those held as a stand-in), the sources not read in the banner', async () => {
    await withMatrixViews([{ personne: ME, id: 'a:1' }, { personne: OTHER, id: 'a:2' }, { personne: OTHER, pour: ME, id: 'a:3' }], ['codex']);
    const r = await readSuiteTasks(t.db, { mode: 'views', personId: ME, today: TODAY });
    expect(r.rows.map((x) => x.tache_id).sort()).toEqual(['a:1', 'a:3']);
    expect(r.rows[0].echeance).toBe('2026-11-30');
    expect(r.unavailable).toEqual(['codex']);
    expect(await readSuiteTasks(t.db, { mode: 'views', personId: null, today: TODAY })).toEqual({ rows: [], unavailable: [], simulated: false });
  });

  it('views: an empty publication is an empty list, not an error', async () => {
    await withMatrixViews([], []);
    expect(await readSuiteTasks(t.db, { mode: 'views', personId: ME, today: TODAY })).toEqual({ rows: [], unavailable: [], simulated: false });
  });
});
