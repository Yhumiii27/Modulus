// Modulus's tasks and approvals as published to the suite (contract norma/contrats/taches-v1.md, Norma 2.4): the types, their
// labels and the closed vocabularies of the projection `published_tasks`. Every task comes from a rule Modulus already applies
// on its own screens (Home « My deadlines », the review of an offer, the validation of a price list, the publication of a
// machine version, the quotation requests, the offers sent and the next steps of the customer log); nothing new is decided
// here. Titles are neutral (contract § 3): a reference, a step and a customer's company name — never a price, a cost, a
// margin, a discount or text typed in a form. Pure.

/** The French codes of the contract are stored as such. */
export const TASK_NATURES = ['tache', 'approbation'] as const;
export type TaskNature = (typeof TASK_NATURES)[number];
export const PUBLISHED_STATES = ['a_faire', 'en_cours', 'en_attente', 'faite', 'annulee'] as const;
export type PublishedState = (typeof PUBLISHED_STATES)[number];
export const TASK_RESULTS = ['approuvee', 'refusee'] as const;
export type TaskResult = (typeof TASK_RESULTS)[number];
export const TASK_PRIORITIES = ['normale', 'haute'] as const;
export const TASK_ACTIONS = ['ouvrir', 'commenter', 'approuver', 'refuser', 'demarrer', 'suspendre', 'reprendre', 'terminer'] as const;
export type TaskActionCode = (typeof TASK_ACTIONS)[number];

/** A task closed (done or cancelled) stays published this many days (contract § 1), then leaves the projection. */
export const CLOSED_KEPT_DAYS = 30;

export const TASK_TYPES = ['offer_review', 'price_list', 'price_list_discount', 'version_publish', 'quote_qualification', 'quote_estimate', 'offer_follow_up', 'next_step'] as const;
export type TaskType = (typeof TASK_TYPES)[number];

export const TASK_TYPE: Record<TaskType, { nature: TaskNature; fr: string; en: string; actions: readonly TaskActionCode[] }> = {
  // reviewOfferAction: go / no-go of the sales direction, then of the general management beyond the discount threshold (D-4, D-8).
  offer_review: { nature: 'approbation', fr: 'Revue d’offre', en: 'Offer review', actions: ['ouvrir', 'approuver', 'refuser'] },
  // validatePriceListAction: the sales direction validates and publishes a price list to validate.
  price_list: { nature: 'approbation', fr: 'Grille de prix à valider', en: 'Price list to validate', actions: ['ouvrir', 'approuver'] },
  // validatePriceListAction: the general management first confirms a maximum discount beyond the threshold (D-4).
  price_list_discount: { nature: 'approbation', fr: 'Remise maximale à confirmer', en: 'Maximum discount to confirm', actions: ['ouvrir', 'approuver'] },
  // publishVersionAction: a draft machine version, published by engineering.
  version_publish: { nature: 'tache', fr: 'Version de machine à publier', en: 'Machine version to publish', actions: ['ouvrir'] },
  // Quotation requests (Home « My deadlines »): qualified by engineering, then estimated and answered by the estimators.
  quote_qualification: { nature: 'tache', fr: 'Demande de cotation à qualifier', en: 'Quotation request to qualify', actions: ['ouvrir'] },
  quote_estimate: { nature: 'tache', fr: 'Demande de cotation à chiffrer', en: 'Quotation request to estimate', actions: ['ouvrir'] },
  // A sent offer waiting for the customer's answer, until the end of its validity: the account manager follows it up.
  offer_follow_up: { nature: 'tache', fr: 'Offre à relancer', en: 'Offer to follow up', actions: ['ouvrir'] },
  // The next step agreed in the latest entry of a customer's activity log (docs/spec/07 § 3), for its author.
  next_step: { nature: 'tache', fr: 'Prochaine étape client', en: 'Customer next step', actions: ['ouvrir'] },
};

/** A recipient: a Clavis person (`person:<oid>`) or, without one (demonstration personas), a Modulus user (`user:<id>`). */
export const RECIPIENT_RE = /^(person|user):[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const PG_RECIPIENT = '^(person|user):[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The recipient of a Modulus user: their Clavis person once they signed in through Clavis, else the user. */
export function recipientOf(u: { id: string; oid: string | null }): { key: string; personId: string | null } {
  const oid = u.oid?.toLowerCase() ?? null;
  return oid && UUID_RE.test(oid) ? { key: `person:${oid}`, personId: oid } : { key: `user:${u.id}`, personId: null };
}

/** One task for one recipient (a row of the projection). */
export interface OwnTask {
  taskId: string;
  recipient: string;
  personId: string | null;
  type: TaskType;
  objectRef: string | null;
  title: string;
  state: PublishedState;
  result: TaskResult | null;
  dueOn: string | null;
  /** Path inside Modulus (made absolute with MODULUS_PUBLIC_URL). */
  path: string;
  version: string;
}

export const natureOf = (t: TaskType) => TASK_TYPE[t].nature;

/** Whether a task closed on `closedOn` (ISO day) is still published on `today`. */
export function keptClosed(closedOn: string | null, today: string): boolean {
  if (!closedOn) return false;
  const d = new Date(`${today}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - CLOSED_KEPT_DAYS);
  return closedOn >= d.toISOString().slice(0, 10);
}

/** The result of an approval from the last decision of its level (offer review: go / no-go). */
export const resultOfDecision = (decision: string): TaskResult => (decision === 'go' ? 'approuvee' : 'refusee');
