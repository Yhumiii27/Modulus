// D-22 (docs/spec/07-crm.md § 6, step 2): the one-time takeover of Keystone's clients — read keystone.pub_clients with Modulus's
// own connection (role modulus_app, read link asked of Matrix, M-3), plan it (src/domain/keystone-clients.ts) and, when applied,
// create the missing customers in the caller's transaction (behind Modulus's write lock). Never writes in Keystone. A customer
// already in the register is never changed; a second run creates nothing (the Keystone id is kept on the customer).
// Each created customer gets an audit row (area Customers) and an entry of its activity log; the run gets one audit row.
// No `server-only`: the script and the tests load it under plain Node.
import { sql } from 'drizzle-orm';
import { planKeystoneTakeover, type TakeoverPlan } from '@/domain/keystone-clients';
import { writeAudit } from '@/server/db/helpers';
import { customerActivities, customers } from '@/server/db/schema';
import type { Tx } from '@/server/db/types';

export const KEYSTONE_CLIENTS_VIEW = 'keystone.pub_clients';
export const TAKEOVER_ACTOR = 'Keystone takeover (D-22)';

/** Reads every row of keystone.pub_clients (`to_jsonb`: a column added at the end never breaks the read). Throws when unreadable. */
export async function readKeystoneClients(q: Tx): Promise<Record<string, unknown>[]> {
  const res = (await q.execute(sql`select to_jsonb(v) as r from ${sql.raw(KEYSTONE_CLIENTS_VIEW)} v`)) as unknown as { rows: { r: Record<string, unknown> | string }[] };
  return res.rows.map(({ r }) => (typeof r === 'string' ? (JSON.parse(r) as Record<string, unknown>) : r));
}

/** The plan of the takeover against the register as it stands (archived customers included). */
export async function planTakeover(q: Tx, opts: { country: string }): Promise<TakeoverPlan> {
  const rows = await readKeystoneClients(q);
  const register = await q.select({ id: customers.id, code: customers.code, name: customers.name, code3: customers.code3, keystoneClientId: customers.keystoneClientId }).from(customers);
  return planKeystoneTakeover(rows, register, opts);
}

/** Plans and, when `apply`, creates the missing customers in the caller's transaction. */
export async function takeOverKeystoneClients(q: Tx, opts: { country: string; apply: boolean; today: string }): Promise<TakeoverPlan> {
  const plan = await planTakeover(q, opts);
  if (!opts.apply || !plan.create.length) return plan;
  for (const c of plan.create) {
    const [row] = await q.insert(customers).values({
      code: c.code, name: c.name, kind: c.kind, country: c.country, source: 'keystone', status: 'client', segment: 'other',
      code3: c.code3, subsidiaryCode: c.subsidiaryCode, keystoneClientId: c.keystoneClientId,
    }).returning({ id: customers.id });
    await writeAudit(q, {
      actorName: TAKEOVER_ACTOR, actorUserId: null, objectRef: c.code, change: 'customer created (client), taken over from Keystone', area: 'Customers',
      entityType: 'customer', entityId: row.id, after: { keystoneClientId: c.keystoneClientId, name: c.name, code3: c.code3, subsidiaryCode: c.subsidiaryCode, country: c.country },
    });
    await q.insert(customerActivities).values({
      customerId: row.id, kind: 'note', occurredOn: opts.today, authorName: TAKEOVER_ACTOR,
      subject: 'Client repris de Keystone (D-22)',
      body: `Fiche créée par la reprise unique des clients de Keystone (keystone.pub_clients, client ${c.keystoneClientId}). Pays posé par défaut (${c.country}) : à vérifier, ainsi que la nature, le segment et le chargé d'affaires.`,
    });
  }
  await writeAudit(q, {
    actorName: TAKEOVER_ACTOR, actorUserId: null, objectRef: 'keystone.pub_clients', area: 'Customers',
    change: `Keystone clients taken over: ${plan.create.length} created, ${plan.known.length} already known, ${plan.ignored.length} ignored`,
    after: { created: plan.create.map((c) => c.code), ignored: plan.ignored.map((i) => ({ name: i.name, reason: i.reason })) },
  });
  return plan;
}
