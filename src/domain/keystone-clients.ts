// D-22 (docs/DECISIONS.md; docs/spec/07-crm.md § 6, step 2): the one-time takeover of Keystone's clients into the customer
// register — `npm run clients:import-keystone` (scripts/clients-import-keystone.ts), read in keystone.pub_clients
// (src/server/integrations/keystone/clients.ts). Pure rules: parsing a published row and the plan of the takeover.
//
// The plan: each Keystone client is matched to a Modulus customer — by the Keystone id a previous takeover recorded, then by
// `code3`, then by name (normalised: accents, case and spaces ignored). A matched client is « already known » and its customer is
// never changed; an unmatched one is created as a client (never a prospect), `source = keystone`, with Keystone's name, code3
// and subsidiary code. The loop with K-4: since Keystone mirrors Modulus (MODULUS_SOURCE=server), its clients that come from
// Modulus carry the name and code3 of their customer, so they are matched and never taken back. A second run creates nothing.
//
// The plan also checks the way back: once created and published by modulus.pub_clients, Keystone's job `modulus-clients` links a
// customer to its client by `code3`, then by name (trimmed, case ignored: planClientMirror of Keystone's
// src/domain/modulus-clients.ts). A created customer carries Keystone's exact name and code3, so it always matches; a client
// matched here only by a normalised name, or whose code3 differs from its customer's, is reported (`keystoneMatch`): Keystone
// would not link them and would add the customer as a new client.
import { codeFrom, freeCode } from './crm';
import { FORMATS, type CustomerKind } from './vocab';

/** One row of keystone.pub_clients (contract D16 v1 + filiale_code of D21), checked. */
export interface KeystoneClient {
  /** keystone.clients.id (uuid). */
  id: string;
  name: string;
  code3: string | null;
  subsidiaryCode: string | null;
}

/** A Modulus customer as the plan reads it (archived ones included: they are known, never duplicated). */
export interface RegisterCustomer {
  id: string;
  code: string;
  name: string;
  code3: string | null;
  keystoneClientId: string | null;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);

export type RowRefusal = 'invalid id' | 'blank name' | 'name too long' | 'invalid code3' | 'invalid subsidiary code';

/** Parses one row (`to_jsonb` of the view: a new column at the end never breaks the read). */
export function parseKeystoneClientRow(row: Record<string, unknown>): { client: KeystoneClient } | { refused: RowRefusal; name: string | null } {
  const id = str(row.id);
  const name = str(row.name);
  const code3 = str(row.code3);
  const subsidiaryCode = str(row.filiale_code);
  if (!id || !UUID_RE.test(id)) return { refused: 'invalid id', name };
  if (!name) return { refused: 'blank name', name };
  if (name.length > 160) return { refused: 'name too long', name };
  if (code3 && !FORMATS.code3.test(code3)) return { refused: 'invalid code3', name };
  if (subsidiaryCode && !FORMATS.code3.test(subsidiaryCode)) return { refused: 'invalid subsidiary code', name };
  return { client: { id: id.toLowerCase(), name, code3, subsidiaryCode } };
}

/** The name key of the takeover: accents, case, punctuation spacing and repeated spaces ignored. */
export const nameKey = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[’']/g, "'").replace(/\s+/g, ' ').trim();
/** Keystone's own name key (planClientMirror: trimmed, case ignored). */
const keystoneNameKey = (s: string) => s.trim().toLowerCase();

/** The values of a customer created from a Keystone client. */
export interface NewCustomer {
  keystoneClientId: string;
  code: string;
  name: string;
  code3: string | null;
  subsidiaryCode: string | null;
  kind: CustomerKind;
  country: string;
}

export type MatchedBy = 'keystone id' | 'code3' | 'name';

export interface KnownClient {
  keystoneClientId: string;
  name: string;
  code3: string | null;
  customerCode: string;
  customerName: string;
  by: MatchedBy;
  /** Will Keystone's job `modulus-clients` link this customer to the client? (null: yes) Else the reason it will not. */
  keystoneMatch: null | 'name differs' | 'code3 differs';
}

export interface IgnoredClient {
  keystoneClientId: string | null;
  name: string | null;
  reason: RowRefusal | 'duplicate in Keystone' | 'code3 taken by another client of the takeover' | 'no code can be made from the name';
}

export interface TakeoverPlan {
  create: NewCustomer[];
  known: KnownClient[];
  ignored: IgnoredClient[];
}

/**
 * The plan of the takeover: `rows` = keystone.pub_clients, `register` = every Modulus customer, `country` = the country given to
 * the created customers (keystone.pub_clients has none: to be checked on each sheet). Order: Keystone's names.
 */
export function planKeystoneTakeover(rows: readonly Record<string, unknown>[], register: readonly RegisterCustomer[], opts: { country: string }): TakeoverPlan {
  if (!FORMATS.country.test(opts.country)) throw new Error(`Invalid country code: ${opts.country}`);
  const byKeystoneId = new Map(register.filter((c) => c.keystoneClientId).map((c) => [c.keystoneClientId!.toLowerCase(), c]));
  const byCode3 = new Map(register.filter((c) => c.code3).map((c) => [c.code3!, c]));
  const byName = new Map<string, RegisterCustomer>();
  for (const c of register) if (!byName.has(nameKey(c.name))) byName.set(nameKey(c.name), c);
  const takenCodes = new Set(register.map((c) => c.code));

  const plan: TakeoverPlan = { create: [], known: [], ignored: [] };
  const clients: KeystoneClient[] = [];
  for (const row of rows) {
    const p = parseKeystoneClientRow(row);
    if ('refused' in p) plan.ignored.push({ keystoneClientId: str(row.id), name: p.name, reason: p.refused });
    else clients.push(p.client);
  }
  clients.sort((a, b) => a.name.localeCompare(b.name, 'fr'));

  const seenIds = new Set<string>();
  const newNames = new Set<string>();
  const newCode3 = new Set<string>();
  for (const k of clients) {
    if (seenIds.has(k.id)) {
      plan.ignored.push({ keystoneClientId: k.id, name: k.name, reason: 'duplicate in Keystone' });
      continue;
    }
    seenIds.add(k.id);
    const linked = byKeystoneId.get(k.id);
    const byCode = k.code3 ? byCode3.get(k.code3) : undefined;
    const named = byName.get(nameKey(k.name));
    const match = linked ? { c: linked, by: 'keystone id' as const } : byCode ? { c: byCode, by: 'code3' as const } : named ? { c: named, by: 'name' as const } : null;
    if (match) {
      const { c } = match;
      // Keystone links by code3 first, then by its name key; a code3 on both sides that differs sends it to another client.
      const sameCode = !!k.code3 && c.code3 === k.code3;
      const keystoneMatch = sameCode ? null
        : k.code3 && c.code3 ? 'code3 differs'
          : keystoneNameKey(c.name) === keystoneNameKey(k.name) ? null : 'name differs';
      plan.known.push({ keystoneClientId: k.id, name: k.name, code3: k.code3, customerCode: c.code, customerName: c.name, by: match.by, keystoneMatch });
      continue;
    }
    if (newNames.has(nameKey(k.name))) {
      plan.ignored.push({ keystoneClientId: k.id, name: k.name, reason: 'duplicate in Keystone' });
      continue;
    }
    if (k.code3 && newCode3.has(k.code3)) {
      plan.ignored.push({ keystoneClientId: k.id, name: k.name, reason: 'code3 taken by another client of the takeover' });
      continue;
    }
    // A subsidiary of the group is coded by its Matrix code (like APM, SAI in the register); another client from its name.
    const base = k.subsidiaryCode ?? (codeFrom(k.name) || (k.code3 ?? ''));
    if (!base) {
      plan.ignored.push({ keystoneClientId: k.id, name: k.name, reason: 'no code can be made from the name' });
      continue;
    }
    const code = freeCode(base, takenCodes);
    takenCodes.add(code);
    newNames.add(nameKey(k.name));
    if (k.code3) newCode3.add(k.code3);
    plan.create.push({
      keystoneClientId: k.id, code, name: k.name, code3: k.code3, subsidiaryCode: k.subsidiaryCode,
      kind: k.subsidiaryCode ? 'subsidiary' : 'external', country: opts.country,
    });
  }
  return plan;
}

/** The plan as text (dry run and applied run): created, already known, ignored with the reason. EN, for the operator's terminal. */
export function describeTakeover(plan: TakeoverPlan, applied: boolean): string {
  const lines: string[] = [];
  lines.push(`${applied ? 'Created' : 'To create'}: ${plan.create.length} customer(s) (status client, source keystone)`);
  for (const c of plan.create) lines.push(`  + ${c.code}  ${c.name}${c.code3 ? `  [code3 ${c.code3}]` : ''}${c.subsidiaryCode ? `  [subsidiary ${c.subsidiaryCode}]` : ''}  country ${c.country}`);
  lines.push(`Already known in Modulus (never changed): ${plan.known.length}`);
  for (const k of plan.known) {
    const warn = k.keystoneMatch ? `  WARNING Keystone will not link it (${k.keystoneMatch}): align the name or code3 in Modulus before MODULUS_SOURCE=server` : '';
    lines.push(`  = ${k.name} → ${k.customerCode} (${k.customerName}), by ${k.by}${warn}`);
  }
  lines.push(`Ignored: ${plan.ignored.length}`);
  for (const i of plan.ignored) lines.push(`  - ${i.name ?? '(no name)'}${i.keystoneClientId ? ` [${i.keystoneClientId}]` : ''}: ${i.reason}`);
  return lines.join('\n');
}
