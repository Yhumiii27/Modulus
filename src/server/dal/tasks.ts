import 'server-only';
// « My tasks » and « My approvals » (Norma 2.4, COQUE.md § 2 bis): the viewer's own rows of Modulus (the projection
// `published_tasks`, src/server/tasks/projection.ts) and the rows of the whole suite (matrix.pub_taches,
// src/server/integrations/matrix/tasks.ts), each counted once, memoised per request. Modulus's own rows are shown whatever
// Matrix answers (« This tool »); a row of Modulus that Matrix also gives is taken from the projection.
import { dedupe, type TaskRow } from '@norma/charte/ds/task-rules';
import { eq } from 'drizzle-orm';
import { cache } from 'react';
import { recipientOf } from '@/domain/tasks';
import { getConfig } from '@/server/config';
import { getDb } from '@/server/db/client';
import { publishedTasks, users } from '@/server/db/schema';
import { readSuiteTasks, type SuiteTasks } from '@/server/integrations/matrix/tasks';
import type { Viewer } from '@/server/viewer';

/** A row of the projection shaped like a row of matrix.pub_taches. */
export function ownTaskRow(r: typeof publishedTasks.$inferSelect, personId: string): TaskRow {
  return {
    outil: 'modulus', tache_id: r.taskId, nature: r.nature as TaskRow['nature'], type: r.type, type_libelle: r.typeLabel, type_libelle_en: r.typeLabelEn,
    objet_ref: r.objectRef, titre: r.title, personne_id: r.personId ?? personId, pour_le_compte_de: null, etat: r.state as TaskRow['etat'],
    resultat: (r.result ?? null) as TaskRow['resultat'], echeance: r.dueOn, priorite: r.priority as TaskRow['priorite'], actions: r.actions as TaskRow['actions'],
    decision_a_distance: false, sensible: false, projet: null, site: null, filiale: null, lien: r.link, version: r.version,
    cree_le: r.createdAt.toISOString(), maj_le: r.updatedAt.toISOString(),
  };
}

/** The Clavis person (`oid`) of the viewer's user, null for a demonstration persona. */
const oidOf = cache(async (userId: string): Promise<string | null> => {
  const [u] = await (await getDb()).select({ oid: users.oid }).from(users).where(eq(users.id, userId));
  return u?.oid?.toLowerCase() ?? null;
});

/** The viewer's own rows of Modulus (the projection), by recipient. */
export const ownTasksOf = cache(async (v: Viewer): Promise<TaskRow[]> => {
  const recipient = recipientOf({ id: v.userId, oid: await oidOf(v.userId) });
  const rows = await (await getDb()).select().from(publishedTasks).where(eq(publishedTasks.recipient, recipient.key));
  return rows.map((r) => ownTaskRow(r, recipient.personId ?? v.userId));
});

export const suiteTasksOf = cache(async (v: Viewer, today: string): Promise<SuiteTasks> =>
  readSuiteTasks(await getDb(), { mode: getConfig().suiteTasks, personId: await oidOf(v.userId), today }));

/** Merges the rows of the suite with Modulus's own: a row of Modulus is taken from the projection. Pure. */
export function mergeTasks(suite: readonly TaskRow[], own: readonly TaskRow[]): TaskRow[] {
  const mine = new Set(own.map((o) => o.tache_id));
  return dedupe([...suite.filter((r) => r.outil !== 'modulus' || !mine.has(r.tache_id)), ...own]);
}

/** Every task of the viewer: Modulus's own rows and those of the whole suite, each counted once. */
export const allTasksOf = cache(async (v: Viewer, today: string): Promise<SuiteTasks> => {
  const [suite, own] = await Promise.all([suiteTasksOf(v, today), ownTasksOf(v)]);
  return { ...suite, rows: mergeTasks(suite.rows, own) };
});
