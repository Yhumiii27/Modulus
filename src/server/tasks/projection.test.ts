// The projection of Modulus's tasks (contract taches-v1 of Norma): rewritten in the transaction of a Server Function (a review
// decided, a price list validated, a version published close their task at once), recipients by role and by person, closed
// approvals kept with their result, and a role register that cannot be read leaves the projection as it is without refusing
// the write.
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { RoleKey } from '@/config/roles';
import { keptClosed, recipientOf } from '@/domain/tasks';
import { publishedTasks, users } from '@/server/db/schema';
import { testDatabase, type TestDatabase } from '@/test/db';
import { rebuildPublishedTasks, roleHolders } from './projection';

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
const rowsOf = (taskId: string) => t.db.select().from(publishedTasks).where(eq(publishedTasks.taskId, taskId));

beforeAll(async () => {
  t = await testDatabase();
  ids = Object.fromEntries((await t.db.select().from(users)).map((u) => [u.name, u.id]));
});
afterAll(() => t.close());

describe('pure rules', () => {
  it('a closed task stays 30 days', () => {
    expect(keptClosed('2026-10-25', '2026-11-24')).toBe(true);
    expect(keptClosed('2026-10-24', '2026-11-24')).toBe(false);
    expect(keptClosed(null, '2026-11-24')).toBe(false);
  });
  it('the recipient is the Clavis person once known, else the Modulus user', () => {
    const id = '11111111-2222-4333-8444-555555555555';
    expect(recipientOf({ id, oid: null })).toEqual({ key: `user:${id}`, personId: null });
    expect(recipientOf({ id, oid: 'AAAAAAAA-2222-4333-8444-555555555555' })).toEqual({ key: 'person:aaaaaaaa-2222-4333-8444-555555555555', personId: 'aaaaaaaa-2222-4333-8444-555555555555' });
    expect(recipientOf({ id, oid: 'not-a-guid' }).personId).toBeNull();
  });
});

describe('projection', () => {
  it('the seed published the tasks; a review goes to the sales direction only', async () => {
    const r = await rowsOf('offer_review:AF-2026-0042:B:sales_director');
    expect(r.map((x) => x.recipient)).toEqual([`user:${ids['Sophie Vidal']}`]);
    expect(r[0]).toMatchObject({ nature: 'approbation', state: 'a_faire', result: null, typeLabel: 'Revue d’offre', link: 'http://localhost:3800/deals/AF-2026-0042?tab=review' });
  });

  it('a no-go of the sales direction closes the review in the same transaction, with its result', async () => {
    const A = await import('@/features/commerce/actions');
    actAs('sales_director', 'Sophie Vidal');
    expect(await A.reviewOfferAction(null, fd({ ref: 'AF-2026-0042', letter: 'B', decision: 'no_go', comment: 'Revoir les hypothèses' }))).toEqual({ ok: true });
    const [r] = await rowsOf('offer_review:AF-2026-0042:B:sales_director');
    expect(r).toMatchObject({ state: 'faite', result: 'refusee' });
    expect(+r.updatedAt).toBeGreaterThan(+r.createdAt);
  });

  it('a price list validated, a version published: their task is done at once', async () => {
    const A = await import('@/features/commerce/actions');
    actAs('sales_director', 'Sophie Vidal');
    expect(await A.validatePriceListAction('GRILLE-2027')).toEqual({ ok: true });
    expect(await rowsOf('price_list:GRILLE-2027')).toMatchObject([{ state: 'faite', result: 'approuvee', dueOn: null }]);
    actAs('engineering', 'Marc Lenoir');
    expect(await A.publishVersionAction('EMP-200')).toEqual({ ok: true });
    expect(await rowsOf('version_publish:EMP-200:4')).toMatchObject([{ state: 'faite', recipient: `user:${ids['Marc Lenoir']}` }]);
  });

  it('a quotation request goes to the qualifiers and to the person who follows it, due on the target of its class', async () => {
    const r = await rowsOf('quote_qualification:DC-2026-0020');
    expect(r.length).toBeGreaterThanOrEqual(1);
    expect(r.map((x) => x.recipient)).toContain(`user:${ids['Marc Lenoir']}`);
    expect(r.every((x) => x.state === 'a_faire' && x.dueOn === '2026-12-30')).toBe(true);
  });

  it('a user who signed in through Clavis is addressed by their Clavis person id; unchanged rows keep their instant', async () => {
    const oid = '0f0f0f0f-1111-4222-8333-444444444444';
    await t.db.update(users).set({ oid }).where(eq(users.id, ids['Marc Lenoir']));
    const before = await t.db.select().from(publishedTasks).where(eq(publishedTasks.taskId, 'version_publish:MEMU-120:1'));
    await t.db.transaction((tx) => rebuildPublishedTasks(tx));
    const after = await t.db.select().from(publishedTasks).where(eq(publishedTasks.taskId, 'version_publish:MEMU-120:1'));
    expect(after).toMatchObject([{ recipient: `person:${oid}`, personId: oid }]);
    expect(+after[0].createdAt).toBeGreaterThanOrEqual(+before[0].createdAt);
    const again = await t.db.transaction(async (tx) => {
      await rebuildPublishedTasks(tx);
      return tx.select().from(publishedTasks).where(and(eq(publishedTasks.taskId, 'version_publish:MEMU-120:1'), eq(publishedTasks.recipient, `person:${oid}`)));
    });
    expect(+again[0].updatedAt).toBe(+after[0].updatedAt);
  });

  it('with MODULUS_ACCESS_FROM_CLAVIS=on and clavis.pub_acces unreadable, the projection is left as it is and the transaction goes on', async () => {
    const env = { MODULUS_ACCESS_FROM_CLAVIS: 'on' };
    const count = await t.db.transaction(async (tx) => {
      expect(await roleHolders(tx, env)).toBeNull();
      expect(await rebuildPublishedTasks(tx, { env })).toBeNull();
      return (await tx.select().from(publishedTasks)).length;
    });
    expect(count).toBeGreaterThan(0);
  });
});
