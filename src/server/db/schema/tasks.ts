// The projection of Modulus's tasks and approvals (contract norma/contrats/taches-v1.md § 1: `taches_publiees`): one row per task
// and recipient, rewritten from Modulus's own rules by src/server/tasks/projection.ts in the transaction of every write and by the
// job `tasks-projection`. The view modulus.pub_taches (defined by Matrix from the reference query of
// src/server/publications/definitions.ts) reads it. Never read back to decide anything. The French codes of the contract are stored
// as such; titles are neutral (no price, cost, margin, discount nor typed text).
import { sql } from 'drizzle-orm';
import { check, date, index, primaryKey, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { PG_RECIPIENT, PUBLISHED_STATES, TASK_ACTIONS, TASK_NATURES, TASK_PRIORITIES, TASK_RESULTS, TASK_TYPES } from '@/domain/tasks';
import { modulus } from './_schema';
import { inList, matches, notBlank } from './_common';

export const publishedTasks = modulus.table('published_tasks', {
  taskId: text('task_id').notNull(),
  /** `person:<Clavis oid>` or, for a user without one (demonstration personas), `user:<users.id>`. */
  recipient: text('recipient').notNull(),
  /** Clavis person id (`oid`) of the recipient; the publication keeps only the rows that have one. */
  personId: uuid('person_id'),
  nature: text('nature').notNull(),
  type: text('type').notNull(),
  typeLabel: text('type_label').notNull(),
  typeLabelEn: text('type_label_en').notNull(),
  objectRef: text('object_ref'),
  title: text('title').notNull(),
  state: text('state').notNull(),
  result: text('result'),
  dueOn: date('due_on', { mode: 'string' }),
  priority: text('priority').notNull().default('normale'),
  actions: text('actions').array().notNull(),
  link: text('link').notNull(),
  version: text('version').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
}, (t) => [
  primaryKey({ columns: [t.taskId, t.recipient] }),
  index('published_tasks_person_idx').on(t.personId),
  check('published_tasks_task_check', sql`${t.taskId} ~ '^[a-z_]+:[A-Za-z0-9:._-]+$'`),
  check('published_tasks_recipient_check', matches(t.recipient, PG_RECIPIENT)),
  check('published_tasks_person_check', sql`${t.personId} is null or ${t.recipient} = 'person:' || ${t.personId}::text`),
  check('published_tasks_nature_check', inList(t.nature, TASK_NATURES)),
  check('published_tasks_type_check', inList(t.type, TASK_TYPES)),
  check('published_tasks_labels_check', sql`${notBlank(t.typeLabel)} and ${notBlank(t.typeLabelEn)} and ${notBlank(t.title)} and length(${t.title}) <= 200`),
  check('published_tasks_object_check', sql`${t.objectRef} is null or btrim(${t.objectRef}) <> ''`),
  check('published_tasks_state_check', inList(t.state, PUBLISHED_STATES)),
  check('published_tasks_result_check', sql`${t.result} is null or (${inList(t.result, TASK_RESULTS)} and ${t.nature} = 'approbation' and ${t.state} = 'faite')`),
  check('published_tasks_priority_check', inList(t.priority, TASK_PRIORITIES)),
  check('published_tasks_actions_check', sql`cardinality(${t.actions}) > 0 and ${t.actions} <@ array[${sql.raw(TASK_ACTIONS.map((a) => `'${a}'`).join(', '))}]::text[]`),
  check('published_tasks_link_check', sql`${t.link} ~ '^https?://[^[:space:]]+$'`),
  check('published_tasks_version_check', notBlank(t.version)),
  check('published_tasks_dates_check', sql`${t.updatedAt} >= ${t.createdAt}`),
]);
