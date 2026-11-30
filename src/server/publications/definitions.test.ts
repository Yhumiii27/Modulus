// The reference queries of Modulus's publications run on the demonstration database, pub_catalogue_machines keeps the K-01
// contract, and the views read by Arche never publish a budget, a cost or a margin (two prices never mixed).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { testDatabase, type TestDatabase } from '@/test/db';
import { K01_COLUMNS, PUBLICATIONS, PUB_CLIENTS_COLUMNS, PUB_COMMANDES_PIECES_COLUMNS } from './definitions';

let t: TestDatabase;
beforeAll(async () => {
  t = await testDatabase();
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
});
