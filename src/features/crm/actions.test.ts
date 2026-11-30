// The Server Functions of the customer register on a fresh demonstration database (docs/spec/07): rights checked server-side,
// formats refused, a customer archived with a reason and never while a deal is in progress, professional contacts, the
// activity log append-only (trigger), a prospect made a client by its first order, everything audited.
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { RoleKey } from '@/config/roles';
import { auditEntries, customerActivities, customerContacts, customerSites, customers, deals, users } from '@/server/db/schema';
import { testDatabase, type TestDatabase } from '@/test/db';

let t: TestDatabase;
let as: { role: RoleKey; userId: string; name: string } = { role: 'sales', userId: '', name: '' };
let ids: Record<string, string> = {};

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/server/session', () => ({
  getViewer: async () => ({ userId: as.userId, name: as.name, email: 'x@demo.example', initials: 'XX', role: as.role, roles: [as.role], demo: true }),
}));

const fd = (o: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.append(k, v);
  return f;
};
const actAs = (role: RoleKey, name: string) => { as = { role, userId: ids[name], name }; };
const FORBIDDEN = { ok: false, error: 'You do not have the right to do this' };
const customer = async (code: string) => (await t.db.select().from(customers).where(eq(customers.code, code)))[0];

beforeAll(async () => {
  t = await testDatabase();
  ids = Object.fromEntries((await t.db.select().from(users)).map((u) => [u.name, u.id]));
});
afterAll(() => t.close());

describe('customer register', () => {
  it('the demonstration register: subsidiaries, mining sites, direct customers; clients made by their orders', async () => {
    expect((await customer('APM'))).toMatchObject({ kind: 'subsidiary', subsidiaryCode: 'APM', code3: 'APM', status: 'client' });
    // A direct customer seeded as a prospect became a client at its order (AF-2026-0035), in the same transaction.
    expect((await customer('VAL-DORME')).status).toBe('client');
    expect((await customer('NORDHAVEN')).status).toBe('prospect');
    expect(await t.db.$count(auditEntries, eq(auditEntries.objectRef, 'VAL-DORME'))).toBeGreaterThan(0);
  });

  it('an account manager creates a customer; a reader or the engineering may not; formats are refused', async () => {
    const A = await import('./actions');
    actAs('reader', 'Anne Duval');
    expect(await A.createCustomerAction(null, fd({ name: 'Carrière Essai', kind: 'external', country: 'FR', segment: 'quarry' }))).toEqual(FORBIDDEN);
    actAs('engineering', 'Marc Lenoir');
    expect(await A.createCustomerAction(null, fd({ name: 'Carrière Essai', kind: 'external', country: 'FR', segment: 'quarry' }))).toEqual(FORBIDDEN);
    actAs('sales', 'Hugo Lemaire');
    expect(await A.createCustomerAction(null, fd({ name: 'Carrière Essai', kind: 'external', country: 'FRA', segment: 'quarry' }))).toEqual({ ok: false, error: 'A country code (ISO, two letters) is expected' });
    expect(await A.createCustomerAction(null, fd({ name: 'Carrière Essai', kind: 'external', country: 'FR', segment: 'quarry', subsidiary: 'ESS' }))).toEqual({ ok: false, error: 'Only a subsidiary of the group has a Matrix subsidiary code' });
    expect(await A.createCustomerAction(null, fd({ name: 'Carrière Essai', kind: 'external', country: 'fr', segment: 'quarry', vat: 'fr 00 111 222 333' }))).toEqual({ ok: true });
    const c = await customer('CARRIERE-ESSAI');
    expect(c).toMatchObject({ status: 'prospect', source: 'modulus', ownerName: 'Hugo Lemaire', vatNumber: 'FR00111222333', country: 'FR' });
    expect(await A.createCustomerAction(null, fd({ name: 'carrière essai', kind: 'external', country: 'FR', segment: 'quarry' }))).toEqual({ ok: false, error: 'A customer of this name already exists in this country' });
  });

  it('sites and professional contacts; one main contact; a contact who left is archived with a reason', async () => {
    const A = await import('./actions');
    actAs('sales', 'Hugo Lemaire');
    expect(await A.addSiteAction(null, fd({ customer: 'CARRIERE-ESSAI', name: 'Carrière du Haut', kind: 'quarry', altitude: '7000' }))).toEqual({ ok: false, error: 'Altitude between −500 and 6 000 m' });
    expect(await A.addSiteAction(null, fd({ customer: 'CARRIERE-ESSAI', name: 'Carrière du Haut', kind: 'quarry', altitude: '320', city: 'Creuse' }))).toEqual({ ok: true });
    const c = await customer('CARRIERE-ESSAI');
    const [site] = await t.db.select().from(customerSites).where(eq(customerSites.customerId, c.id));
    expect(site).toMatchObject({ code: 'CARRIERE-DU-HAUT', country: 'FR', altitudeM: 320 });
    expect(await A.saveContactAction(null, fd({ customer: c.code, fullName: 'Jeanne Essai', jobTitle: 'Directrice', role: 'decision_maker' }))).toEqual({ ok: false, error: 'A professional e-mail or phone is required' });
    expect(await A.saveContactAction(null, fd({ customer: c.code, fullName: 'Jeanne Essai', jobTitle: 'Directrice', role: 'decision_maker', email: 'pas-un-email' }))).toEqual({ ok: false, error: 'A professional e-mail address is expected' });
    expect(await A.saveContactAction(null, fd({ customer: c.code, fullName: 'Jeanne Essai', jobTitle: 'Directrice', role: 'decision_maker', email: 'J.Essai@carriere-essai.example', main: 'on' }))).toEqual({ ok: true });
    expect(await A.saveContactAction(null, fd({ customer: c.code, fullName: 'Paul Essai', jobTitle: 'Chef de carrière', role: 'operations', phone: '+33 5 00 00 00 10', site: site.id, main: 'on' }))).toEqual({ ok: true });
    const contacts = await t.db.select().from(customerContacts).where(eq(customerContacts.customerId, c.id));
    expect(contacts.filter((x) => x.main).map((x) => x.fullName)).toEqual(['Paul Essai']);
    expect(contacts.find((x) => x.fullName === 'Jeanne Essai')!.email).toBe('j.essai@carriere-essai.example');
    const paul = contacts.find((x) => x.fullName === 'Paul Essai')!;
    expect(await A.archiveContactAction(null, fd({ customer: c.code, contact: paul.id, reason: '' }))).toEqual({ ok: false, error: 'A reason is required' });
    expect(await A.archiveContactAction(null, fd({ customer: c.code, contact: paul.id, reason: 'A quitté l’entreprise' }))).toEqual({ ok: true });
    const [after] = await t.db.select().from(customerContacts).where(eq(customerContacts.id, paul.id));
    expect(after).toMatchObject({ main: false, archiveReason: 'A quitté l’entreprise' });
    expect(after.archivedAt).not.toBeNull();
  });

  it('the activity log: dated today or before, a next step after the entry; append-only in the database', async () => {
    const A = await import('./actions');
    actAs('sales', 'Hugo Lemaire');
    expect(await A.logActivityAction(null, fd({ customer: 'CARRIERE-ESSAI', kind: 'call', on: '2099-01-01', subject: 'Appel' }))).toEqual({ ok: false, error: 'An entry is dated today or before' });
    expect(await A.logActivityAction(null, fd({ customer: 'CARRIERE-ESSAI', kind: 'call', on: '2026-11-10', subject: 'Appel', nextStepOn: '2026-11-20' }))).toEqual({ ok: false, error: 'A date needs its next step' });
    expect(await A.logActivityAction(null, fd({ customer: 'CARRIERE-ESSAI', kind: 'call', on: '2026-11-10', subject: 'Appel', deal: 'AF-2026-0042' }))).toEqual({ ok: false, error: 'Deal not found' });
    expect(await A.logActivityAction(null, fd({ customer: 'CARRIERE-ESSAI', kind: 'visit', on: '2026-11-10', subject: 'Visite de la carrière', body: 'Deux fronts de taille.', nextStep: 'Envoyer une offre', nextStepOn: '2026-12-01' }))).toEqual({ ok: true });
    const c = await customer('CARRIERE-ESSAI');
    const [a] = await t.db.select().from(customerActivities).where(eq(customerActivities.customerId, c.id));
    expect(a).toMatchObject({ kind: 'visit', authorName: 'Hugo Lemaire', nextStep: 'Envoyer une offre' });
    await expect(t.db.execute(sql`update modulus.customer_activities set subject = 'x' where id = ${a.id}`)).rejects.toThrow();
    await expect(t.db.execute(sql`delete from modulus.customer_activities where id = ${a.id}`)).rejects.toThrow();
    actAs('estimator', 'Camille Arnaud');
    expect(await A.logActivityAction(null, fd({ customer: 'CARRIERE-ESSAI', kind: 'note', on: '2026-11-10', subject: 'Note' }))).toEqual(FORBIDDEN);
  });

  it('archive: the sales direction only, never while a deal is in progress; an archived customer takes no change', async () => {
    const A = await import('./actions');
    actAs('sales', 'Hugo Lemaire');
    expect(await A.archiveCustomerAction(null, fd({ code: 'CARRIERE-ESSAI', reason: 'Fermée' }))).toEqual(FORBIDDEN);
    actAs('sales_director', 'Sophie Vidal');
    expect(await A.archiveCustomerAction(null, fd({ code: 'BOR', reason: 'Essai' }))).toEqual({ ok: false, error: 'A deal of this customer is still in progress' });
    expect(await A.archiveCustomerAction(null, fd({ code: 'CARRIERE-ESSAI', reason: 'Carrière vendue' }))).toEqual({ ok: true });
    expect((await customer('CARRIERE-ESSAI')).archiveReason).toBe('Carrière vendue');
    expect(await A.addSiteAction(null, fd({ customer: 'CARRIERE-ESSAI', name: 'Autre', kind: 'quarry' }))).toEqual({ ok: false, error: 'This customer is archived' });
    expect(await A.restoreCustomerAction(null, fd({ code: 'CARRIERE-ESSAI', reason: 'Rachetée, reprise du contact' }))).toEqual({ ok: true });
    expect((await customer('CARRIERE-ESSAI')).archivedAt).toBeNull();
    expect(await t.db.$count(auditEntries, eq(auditEntries.objectRef, 'CARRIERE-ESSAI'))).toBe(7);
  });

  it('a deal opened from the register takes the customer’s site; a prospect typed in a deal joins the register', async () => {
    const C = await import('@/features/commerce/actions');
    actAs('sales', 'Hugo Lemaire');
    const c = await customer('CARRIERE-ESSAI');
    const [site] = await t.db.select().from(customerSites).where(eq(customerSites.customerId, c.id));
    expect(await C.createDealAction(null, fd({ saleCase: '3', customer: c.id, customerSite: site.id, need: 'Une unité de stockage', origin: 'customer_request' }))).toEqual({ ok: true });
    const [d] = await t.db.select().from(deals).where(eq(deals.customerId, c.id));
    expect(d).toMatchObject({ deliverySite: 'Carrière du Haut', customerSiteId: site.id });
    expect(await C.createDealAction(null, fd({ saleCase: '3', prospectName: 'Granulats du Plateau', prospectCountry: 'BE', site: 'Carrière du Plateau', need: 'Une unité mobile' }))).toEqual({ ok: true });
    expect(await customer('GRANULATS-DU-PLATEAU')).toMatchObject({ status: 'prospect', ownerName: 'Hugo Lemaire', country: 'BE' });
  });
});
