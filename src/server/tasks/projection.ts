// Projection of Modulus's tasks and approvals (contract norma/contrats/taches-v1.md § 1, `taches_publiees`): computed from the
// rules Modulus applies on its own screens (src/domain/tasks.ts lists them), rewritten in the transaction of every write
// (src/server/commerce/write.ts `tx`), by the demo seed and by the job `tasks-projection` every 15 minutes (due dates, people
// who signed in since). A row keeps its creation instant; its `updated_at` moves only when its content changes. Never read
// back to decide anything. No `server-only`: the seed loads it under plain Node.
//
// Recipients: a task addressed to a role goes to every holder of that role — read in clavis.pub_acces with
// MODULUS_ACCESS_FROM_CLAVIS=on (Norma § 6), else (demo mode) the "View as" personas; a task addressed to a person (the one
// who follows a quotation request, the deal's account manager, the author of a customer log entry) goes to that user. When the
// holders cannot be read, the projection is left as it is (it is rewritten at the next write or run).
import { and, eq, sql } from 'drizzle-orm';
import type { RoleKey } from '@/config/roles';
import { grantedRolesFromClavisAccess } from '@/domain/auth';
import { can, type Right } from '@/domain/rights';
import { dueOn } from '@/domain/quotes';
import {
  TASK_TYPE, keptClosed, natureOf, recipientOf, resultOfDecision, type OwnTask, type PublishedState, type TaskType,
} from '@/domain/tasks';
import { addDaysIso } from '@/lib/dates';
import { accessFromClavis } from '@/server/auth/config';
import { offerReview } from '@/server/commerce/core';
import { loadModulus, type ModulusWorld } from '@/server/commerce/world';
import { businessToday } from '@/server/clock';
import { getConfig } from '@/server/config';
import { DEMO_PERSONAS } from '@/server/db/seed/personas';
import { publishedTasks, users } from '@/server/db/schema';
import type { Tx } from '@/server/db/types';
import { log } from '@/server/log';

export interface Holder {
  key: string;
  personId: string | null;
  roles: readonly RoleKey[];
}

/** The holders of Modulus's roles, or null when they cannot be read (Clavis's view missing or refused). */
export async function roleHolders(tx: Tx, env: Record<string, string | undefined> = process.env): Promise<Holder[] | null> {
  if (accessFromClavis(env)) {
    try {
      // In a savepoint: a refused read must not abort the caller's transaction.
      const rows = await tx.transaction(async (sp) => {
        const r = (await sp.execute(sql`select to_jsonb(v) as r from clavis.pub_acces v where v.application = 'modulus'`)) as unknown as { rows: { r: Record<string, unknown> | string }[] };
        return r.rows.map((x) => (typeof x.r === 'string' ? (JSON.parse(x.r) as Record<string, unknown>) : x.r));
      });
      const out: Holder[] = [];
      for (const row of rows) {
        const roles = grantedRolesFromClavisAccess(row);
        const id = String(row.personne_id ?? '').toLowerCase();
        if (roles.length && /^[0-9a-f-]{36}$/.test(id)) out.push({ key: `person:${id}`, personId: id, roles });
      }
      return out;
    } catch (e) {
      log.warn('Tasks projection: clavis.pub_acces not read, projection left as it is', { component: 'tasks', error: e instanceof Error ? e.message : String(e) });
      return null;
    }
  }
  const byEmail = new Map((await tx.select().from(users).where(eq(users.active, true))).map((u) => [u.email, u]));
  return DEMO_PERSONAS.flatMap((p) => {
    const u = byEmail.get(p.email);
    return u ? [{ ...recipientOf(u), roles: [p.role] }] : [];
  });
}

/** Every task of Modulus for every recipient, computed now (not stored). */
export function computeTasks(w: ModulusWorld, holders: readonly Holder[], userRows: readonly { id: string; oid: string | null; active: boolean }[]): OwnTask[] {
  const today = w.today;
  const out: OwnTask[] = [];
  const userBy = new Map(userRows.filter((u) => u.active).map((u) => [u.id, u]));
  const withRight = (right: Right, also?: (h: Holder) => boolean) => holders.filter((h) => can(h.roles, right) && (!also || also(h)));
  const userRecipient = (id: string | null | undefined) => {
    const u = id ? userBy.get(id) : undefined;
    return u ? [recipientOf(u)] : [];
  };
  const add = (to: readonly { key: string; personId: string | null }[], t: Omit<OwnTask, 'recipient' | 'personId'>) => {
    const seen = new Set<string>();
    for (const r of to) {
      if (seen.has(r.key)) continue;
      seen.add(r.key);
      out.push({ ...t, recipient: r.key, personId: r.personId });
    }
  };
  const customerName = (id: string | null | undefined) => (id ? w.customerBy.get(id)?.name ?? null : null);
  const day = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);

  // ── Offer reviews (D-8, D-4; reviewOfferAction): the sales direction (right `deal` + `validate_prices`), then the general
  // management (`validate_prices` without `deal`) when the discount is beyond its threshold. Open while the offer is a draft of an
  // active deal and the level has not decided; the last decision of the level is the result, published 30 days.
  const salesDirection = withRight('validate_prices', (h) => can(h.roles, 'deal'));
  const generalManagement = withRight('validate_prices', (h) => !can(h.roles, 'deal'));
  for (const o of w.rows.offerRows) {
    const d = w.dealBy.get(o.dealId);
    if (!d) continue;
    const draftOpen = o.state === 'draft' && ['open', 'quoting', 'offer_sent'].includes(d.state);
    const check = draftOpen ? offerReview(w, o) : null;
    const reviews = w.reviewsOf.get(o.id) ?? [];
    for (const level of ['sales_director', 'general_management'] as const) {
      const decisions = reviews.filter((r) => r.level === level).sort((a, b) => +b.decidedAt - +a.decidedAt);
      const last = decisions[0];
      const required = !!check && check.required && (level === 'sales_director' || check.needsGeneralManagement);
      let state: PublishedState;
      if (last) {
        if (!keptClosed(day(last.decidedAt), today)) continue;
        state = 'faite';
      } else if (required) state = 'a_faire';
      else continue;
      const customer = customerName(d.customerId);
      add(level === 'sales_director' ? salesDirection : generalManagement, {
        taskId: `offer_review:${d.ref}:${o.letter}:${level}`, type: 'offer_review', objectRef: `${d.ref} · ${o.letter}`,
        title: `Revue de l’offre ${o.letter} — ${d.ref}${customer ? ` · ${customer}` : ''}${level === 'general_management' ? ' (direction générale)' : ''}`,
        state, result: last ? resultOfDecision(last.decision) : null, dueOn: null, path: `/deals/${d.ref}?tab=review`, version: `${o.state}:${decisions.length}`,
      });
    }
  }

  // ── Price lists to validate (validatePriceListAction): the general management confirms a maximum discount beyond its
  // threshold first, then the sales direction validates and publishes.
  for (const l of w.rows.listRows) {
    const needsGm = l.maxDiscountPct > w.settings.discountGeneralPct;
    const published = l.state === 'published' && keptClosed(day(l.validatedAt), today);
    if (l.state === 'to_validate' || published) {
      add(salesDirection, {
        taskId: `price_list:${l.code}`, type: 'price_list', objectRef: l.code, title: `Grille de prix ${l.code} à valider et publier`,
        state: published ? 'faite' : needsGm && !l.confirmedByName ? 'en_attente' : 'a_faire', result: published ? 'approuvee' : null,
        dueOn: published ? null : l.validFrom, path: '/catalogue?tab=prices', version: `${l.state}:${l.confirmedByName ? 'confirmed' : 'pending'}`,
      });
    }
    if (needsGm && (l.state === 'to_validate' || published)) {
      const confirmed = !!l.confirmedByName;
      add(generalManagement, {
        taskId: `price_list_discount:${l.code}`, type: 'price_list_discount', objectRef: l.code, title: `Grille de prix ${l.code} : remise maximale à confirmer`,
        state: confirmed ? 'faite' : 'a_faire', result: confirmed ? 'approuvee' : null, dueOn: confirmed ? null : l.validFrom, path: '/catalogue?tab=prices',
        version: `${l.state}:${confirmed ? 'confirmed' : 'pending'}`,
      });
    }
  }

  // ── Machine versions (publishVersionAction): a draft version is published by engineering (right `catalogue`).
  const engineering = withRight('catalogue');
  for (const v of w.rows.versionRows) {
    const m = w.machineBy.get(v.machineId);
    if (!m) continue;
    const done = v.state !== 'draft' && keptClosed(day(v.publishedAt), today);
    if (v.state !== 'draft' && !done) continue;
    add(engineering, {
      taskId: `version_publish:${m.code}:${v.version}`, type: 'version_publish', objectRef: `${m.code} v${v.version}`,
      title: `Publier la version ${v.version} de ${m.code}`, state: done ? 'faite' : 'a_faire', result: null, dueOn: null,
      path: `/catalogue/${m.code}`, version: v.state,
    });
  }

  // ── Quotation requests (Home « My deadlines »): qualified by engineering (`qualify`), estimated by the estimators
  // (`estimate`); the person who follows the request sees it too. Due on the target of its class (D-11).
  const qualifiers = withRight('qualify');
  const estimators = withRight('estimate');
  for (const q of w.rows.quoteRows) {
    const m = w.machineBy.get(q.machineId);
    const due = dueOn(q.receivedOn, q.targetDays);
    const machine = m ? ` — ${m.code}` : '';
    if (q.state === 'qualification' || (q.state !== 'cancelled' && keptClosed(q.qualifiedOn, today)))
      add([...qualifiers, ...userRecipient(q.followedById)], {
        taskId: `quote_qualification:${q.ref}`, type: 'quote_qualification', objectRef: q.ref, title: `Qualifier la demande de cotation ${q.ref}${machine}`,
        state: q.state === 'qualification' ? 'a_faire' : 'faite', result: null, dueOn: due, path: `/quotes/${q.ref}`, version: q.state,
      });
    if (q.state === 'estimating' || (q.state === 'answered' && keptClosed(q.answeredOn, today)))
      add([...estimators, ...userRecipient(q.followedById)], {
        taskId: `quote_estimate:${q.ref}`, type: 'quote_estimate', objectRef: q.ref, title: `Chiffrer et répondre à la demande de cotation ${q.ref}${machine}`,
        state: q.state === 'estimating' ? 'a_faire' : 'faite', result: null, dueOn: due, path: `/quotes/${q.ref}`, version: q.state,
      });
  }

  // ── Offers sent, waiting for the customer's answer: the deal's account manager follows them up until their validity ends.
  // The task leaves the projection with the customer's answer (order, decline) or the deal's closing.
  for (const o of w.rows.offerRows) {
    const d = w.dealBy.get(o.dealId);
    if (!d || o.state !== 'sent' || !o.sentOn || !['open', 'quoting', 'offer_sent'].includes(d.state)) continue;
    const customer = customerName(d.customerId);
    add(userRecipient(d.ownerId), {
      taskId: `offer_follow_up:${d.ref}:${o.letter}`, type: 'offer_follow_up', objectRef: `${d.ref} · ${o.letter}`,
      title: `Relancer le client sur l’offre ${o.letter} — ${d.ref}${customer ? ` · ${customer}` : ''}`,
      state: 'a_faire', result: null, dueOn: addDaysIso(o.sentOn, o.validityDays), path: `/deals/${d.ref}`, version: `${o.state}:${d.state}`,
    });
  }

  // ── Next steps of the customer log (docs/spec/07 § 3): the latest entry of a customer (and deal) carries the next step agreed,
  // for its author; a newer entry on the same customer and deal closes it. The step itself (typed text) is never published.
  const latest = new Map<string, (typeof w.rows.activityRows)[number][]>();
  for (const a of w.rows.activityRows) {
    const k = `${a.customerId}|${a.dealId ?? ''}`;
    latest.set(k, [...(latest.get(k) ?? []), a]);
  }
  for (const list of latest.values()) {
    list.sort((a, b) => (a.occurredOn === b.occurredOn ? +b.createdAt - +a.createdAt : b.occurredOn.localeCompare(a.occurredOn)));
    list.forEach((a, i) => {
      if (!a.nextStep || !a.authorId) return;
      const newer = i > 0 ? list[i - 1] : null;
      if (newer && (i > 1 || !keptClosed(day(newer.createdAt), today))) return;
      const c = w.customerBy.get(a.customerId);
      if (!c) return;
      const deal = a.dealId ? w.dealBy.get(a.dealId) : undefined;
      add(userRecipient(a.authorId), {
        taskId: `next_step:${a.id}`, type: 'next_step', objectRef: deal ? `${c.code} · ${deal.ref}` : c.code,
        title: `Prochaine étape avec ${c.name}${deal ? ` — ${deal.ref}` : ''}`, state: newer ? 'faite' : 'a_faire', result: null,
        dueOn: newer ? null : a.nextStepOn, path: `/customers/${c.code}`, version: newer ? `done:${newer.id}` : 'open',
      });
    });
  }
  return out;
}

const same = (a: typeof publishedTasks.$inferSelect, b: OwnTask, link: string) =>
  a.personId === b.personId && a.title === b.title && a.state === b.state && a.result === b.result && a.dueOn === b.dueOn && a.objectRef === b.objectRef &&
  a.link === link && a.version === b.version && a.actions.join() === TASK_TYPE[b.type].actions.join();

/**
 * Rewrites the projection in the caller's transaction. Returns the number of rows, or null when the role holders could not be
 * read (the projection is then left as it is).
 */
export async function rebuildPublishedTasks(tx: Tx, opts: { today?: string; now?: Date; env?: Record<string, string | undefined> } = {}): Promise<number | null> {
  const now = opts.now ?? new Date();
  const holders = await roleHolders(tx, opts.env);
  if (!holders) return null;
  const today = opts.today ?? (await businessToday(tx));
  const w = await loadModulus(tx, today);
  const userRows = await tx.select({ id: users.id, oid: users.oid, active: users.active }).from(users);
  const tasks = computeTasks(w, holders, userRows);
  const base = getConfig().publicUrl;
  const current = new Map((await tx.select().from(publishedTasks)).map((r) => [`${r.taskId}\u0000${r.recipient}`, r]));
  const keep = new Set<string>();
  for (const t of tasks) {
    const key = `${t.taskId}\u0000${t.recipient}`;
    if (keep.has(key)) continue;
    keep.add(key);
    const link = `${base}${t.path}`;
    const prev = current.get(key);
    if (prev && same(prev, t, link)) continue;
    const def = TASK_TYPE[t.type as TaskType];
    const values = {
      personId: t.personId, nature: natureOf(t.type), type: t.type, typeLabel: def.fr, typeLabelEn: def.en, objectRef: t.objectRef, title: t.title.slice(0, 200),
      state: t.state, result: t.result, dueOn: t.dueOn, priority: 'normale', actions: [...def.actions], link, version: t.version, updatedAt: now,
    };
    if (prev) await tx.update(publishedTasks).set(values).where(and(eq(publishedTasks.taskId, t.taskId), eq(publishedTasks.recipient, t.recipient)));
    else await tx.insert(publishedTasks).values({ ...values, taskId: t.taskId, recipient: t.recipient, createdAt: now });
  }
  for (const [key, r] of current)
    if (!keep.has(key)) await tx.delete(publishedTasks).where(and(eq(publishedTasks.taskId, r.taskId), eq(publishedTasks.recipient, r.recipient)));
  return keep.size;
}

/**
 * The projection rewritten inside a write transaction, in a savepoint: a failure is logged and never refuses the business
 * write (the job `tasks-projection` repairs it within 15 minutes).
 */
export async function refreshPublishedTasks(tx: Tx, today: string): Promise<void> {
  try {
    await tx.transaction((sp) => rebuildPublishedTasks(sp, { today }));
  } catch (e) {
    log.warn('Tasks projection not rewritten', { component: 'tasks', error: e instanceof Error ? e.message : String(e) });
  }
}
