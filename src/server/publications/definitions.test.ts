// The reference queries of Modulus's publications run on the demonstration database, pub_catalogue_machines keeps the K-01
// contract, and the views read by Arche never publish a budget, a cost or a margin (two prices never mixed).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { PUB_TACHES_COLUMNS, rowProblems } from '@norma/charte/ds/task-rules';
import { rebuildPublishedTasks } from '@/server/tasks/projection';
import { testDatabase, type TestDatabase } from '@/test/db';
import { K01_COLUMNS, PUBLICATIONS, PUB_CLIENTS_COLUMNS, PUB_COMMANDES_PIECES_COLUMNS } from './definitions';

let t: TestDatabase;
beforeAll(async () => {
  t = await testDatabase();
  // pub_taches publishes only the recipients known to Clavis: the demonstration personas are given a Clavis person id here.
  const users = await t.handle.pool.query('select id from modulus.users');
  for (const u of users.rows) await t.handle.pool.query('update modulus.users set oid = $1 where id = $2', [randomUUID(), u.id]);
  await t.db.transaction((tx) => rebuildPublishedTasks(tx));
});
afterAll(() => t.close());

describe('publications', () => {
  it('every reference query runs and returns rows', async () => {
    for (const [name, q] of Object.entries(PUBLICATIONS)) {
      const r = await t.handle.pool.query(q);
      expect(r.rows.length, name).toBeGreaterThan(0);
    }
  });
  it('pub_catalogue_machines keeps the K-01 contract and never publishes a draft', async () => {
    const r = await t.handle.pool.query(PUBLICATIONS.pub_catalogue_machines);
    expect(r.fields.map((f) => f.name).slice(0, K01_COLUMNS.length)).toEqual([...K01_COLUMNS]);
    expect(new Set(r.rows.map((x) => x.statut))).toEqual(new Set(['publie', 'retire']));
    expect(r.rows.some((x) => x.code === 'MEMU-120')).toBe(false);
  });
  it('pub_clients starts with the columns of keystone.pub_clients and publishes no contact', async () => {
    const r = await t.handle.pool.query(PUBLICATIONS.pub_clients);
    expect(r.fields.map((f) => f.name)).toEqual([...PUB_CLIENTS_COLUMNS]);
    const json = JSON.stringify(r.rows);
    expect(json).not.toMatch(/@|\+\d{2} ?\d/);
    const internal = r.rows.filter((x) => x.type === 'filiale');
    expect(internal.length).toBeGreaterThan(0);
    for (const x of internal) expect(x.filiale_code).toMatch(/^[A-Z]{3}$/);
    expect(new Set(r.rows.map((x) => x.statut))).toEqual(new Set(['prospect', 'client']));
    expect(r.rows.some((x) => Array.isArray(x.sites) && x.sites.length > 0)).toBe(true);
  });
  it('pub_commandes_pieces: one row per part of an order of spare parts (DMO-1), its columns in order, read by Vector', async () => {
    const r = await t.handle.pool.query(PUBLICATIONS.pub_commandes_pieces);
    expect(r.fields.map((f) => f.name)).toEqual([...PUB_COMMANDES_PIECES_COLUMNS]);
    expect(r.rows.map((x) => [x.affaire_ref, x.offre, x.ligne, x.article, Number(x.quantite), x.unite])).toEqual([
      ['AF-2026-0052', 'A', 1, 'ART-930101', 2, 'u'], ['AF-2026-0052', 'A', 2, 'ART-930102', 6, 'u'], ['AF-2026-0052', 'A', 3, 'ART-930103', 1, 'u'],
    ]);
    expect(r.rows[0]).toMatchObject({ ref_commande_client: 'PO-VQ-2026-0311', numero_projet: 'VLD-112', client_code: 'VELDSPAR', site_livraison_code: 'RIETFONTEIN', pays_livraison: 'ZA', statut: 'commandee', demande_vector_ref: null });
    expect(r.rows[0].commande_ref).toMatch(/^CV-2026-\d{4}$/);
    // A spare-parts order never reaches Keystone's sold configurations (no project to create).
    const sold = await t.handle.pool.query(PUBLICATIONS.pub_configurations_vendues);
    expect(sold.rows.some((x) => x.affaire_ref === 'AF-2026-0052')).toBe(false);
  });
  it('no price, cost or margin in pub_commandes_pieces (two prices never mixed)', async () => {
    const r = await t.handle.pool.query(PUBLICATIONS.pub_commandes_pieces);
    for (const f of r.fields) expect(f.name).not.toMatch(/prix|price|keur|budget|cout|cost|marge|margin|remise|discount|montant|amount/);
    expect(JSON.stringify(r.rows)).not.toMatch(/0\.6|0\.95|0\.12|Keur|udget/);
  });
  it('no budget, cost or margin in the views read by Arche and Keystone', async () => {
    for (const name of ['pub_catalogue_machines', 'pub_catalogue_options', 'pub_cotations', 'pub_configurations_vendues', 'pub_clients', 'pub_commandes_pieces'] as const) {
      const r = await t.handle.pool.query(PUBLICATIONS[name]);
      for (const f of r.fields) expect(f.name, name).not.toMatch(/budget|cout|cost|marge|margin/);
      expect(JSON.stringify(r.rows), name).not.toMatch(/udget/);
    }
  });
  it('pub_taches keeps the columns of the contract taches-v1 (Norma 2.4), in order, and every row passes its checks', async () => {
    const r = await t.handle.pool.query(PUBLICATIONS.pub_taches);
    expect(r.fields.map((f) => f.name)).toEqual([...PUB_TACHES_COLUMNS]);
    for (const x of r.rows) {
      const row = { ...x, maj_le: new Date(x.maj_le).toISOString(), echeance: x.echeance == null ? null : String(x.echeance instanceof Date ? x.echeance.toISOString().slice(0, 10) : x.echeance) };
      expect(rowProblems(row), x.tache_id).toEqual([]);
      expect(x.outil).toBe('modulus');
      expect(x.lien).toMatch(/^http:\/\/localhost:3800\//);
    }
    // One row per task and recipient.
    expect(new Set(r.rows.map((x) => `${x.tache_id}|${x.personne_id}`)).size).toBe(r.rows.length);
  });
  it('pub_taches: the demo publishes offer reviews, price lists, versions, quotation requests, follow-ups and next steps', async () => {
    const r = await t.handle.pool.query(PUBLICATIONS.pub_taches);
    const types = new Set(r.rows.map((x) => x.type));
    for (const type of ['offer_review', 'version_publish', 'quote_qualification', 'quote_estimate', 'offer_follow_up', 'next_step']) expect(types, type).toContain(type);
    for (const x of r.rows.filter((y) => y.type === 'offer_review')) expect(x.nature).toBe('approbation');
  });
  it('pub_taches: neutral titles — never a price, a cost, a margin or a discount', async () => {
    const r = await t.handle.pool.query(PUBLICATIONS.pub_taches);
    for (const x of r.rows) expect(`${x.titre} ${x.objet_ref ?? ''}`, x.tache_id).not.toMatch(/€|k€|%|keur|budget|marge|margin|remise de|prix de/i);
  });
});
