// Modulus's publications (docs/spec/05 § 1). Matrix defines and applies the `pub_` views (decision M-18): these are the reference
// queries given to Matrix (request M-2), executed as they are by ./definitions.test.ts. A column is never removed or renamed;
// a new one goes at the end; an incompatible change is a `_v2`. Two prices never mixed (CLAUDE.md): the views read by Arche
// never carry a budget or a margin; the budgets go to Keystone only (pub_budgets_configurations).

/** The published price list in force today (the latest start when two overlap). */
const LIST_IN_FORCE = `(SELECT pl.id FROM modulus.price_lists pl WHERE pl.state = 'published' AND pl.valid_from <= current_date AND pl.valid_to >= current_date
   ORDER BY pl.valid_from DESC LIMIT 1)`;

/**
 * modulus.pub_catalogue_machines — contract K-01 of keystone.pub_catalogue_machines kept column for column (Arche switches its
 * reading to Modulus, transition docs/spec/05 § 4): one row per machine and version, published and retired (never a draft),
 * the indicative sale price of the list in force. No budget, no margin.
 */
export const PUB_CATALOGUE_MACHINES = `SELECT m.code,
       v.version,
       m.type_code                                         AS type_code,
       t.label                                             AS type_libelle,
       v.variant                                           AS variante,
       v.label                                             AS libelle,
       v.description,
       coalesce((SELECT jsonb_agg(jsonb_build_object('code', o.code, 'libelle', o.label, 'prix_indicatif_keur',
                  (SELECT i.sale_keur FROM modulus.price_list_items i WHERE i.option_id = o.id AND i.price_list_id = ${LIST_IN_FORCE})) ORDER BY o.code)
                 FROM modulus.option_machines om JOIN modulus.options o ON o.id = om.option_id
                 WHERE om.machine_id = m.id AND o.origin = 'catalogue' AND o.active), '[]'::jsonb) AS options,
       v.nominal_capacity                                  AS capacite_nominale,
       v.capacity_unit                                     AS unite_capacite,
       (SELECT i.sale_keur FROM modulus.price_list_items i WHERE i.machine_id = m.id AND i.price_list_id = ${LIST_IN_FORCE}) AS prix_indicatif_keur,
       v.lead_weeks                                        AS delai_type_semaines,
       CASE v.state WHEN 'published' THEN 'publie' ELSE 'retire' END AS statut,
       greatest(v.updated_at, m.updated_at)                AS maj_le
FROM modulus.machine_versions v
JOIN modulus.machines m ON m.id = v.machine_id
JOIN modulus.machine_types t ON t.code = m.type_code
WHERE v.state IN ('published', 'retired')`;

/** modulus.pub_catalogue_options — catalogue options per machine, their rules, indicative sale price and extra lead time. No budget. */
export const PUB_CATALOGUE_OPTIONS = `SELECT o.code                                    AS option_code,
       o.label                                             AS libelle,
       o.category                                          AS categorie,
       m.code                                              AS machine_code,
       (SELECT i.sale_keur FROM modulus.price_list_items i WHERE i.option_id = o.id AND i.price_list_id = ${LIST_IN_FORCE}) AS prix_indicatif_keur,
       o.extra_weeks                                       AS delai_additionnel_semaines,
       coalesce((SELECT jsonb_agg(jsonb_build_object('regle', r.kind, 'cible', tg.code, 'condition',
                  CASE WHEN r.kind = 'mandatory_if' THEN r.condition_key || ' ' || r.condition_op || ' ' || r.condition_value END, 'explication', r.explanation) ORDER BY r.kind, tg.code)
                 FROM modulus.option_rules r LEFT JOIN modulus.options tg ON tg.id = r.target_option_id WHERE r.option_id = o.id), '[]'::jsonb) AS regles,
       o.updated_at                                        AS maj_le
FROM modulus.options o
JOIN modulus.option_machines om ON om.option_id = o.id
JOIN modulus.machines m ON m.id = om.machine_id
WHERE o.origin = 'catalogue' AND o.active`;

/**
 * modulus.pub_cotations — the quotation requests of a CAPEX machine need (Arche, contract K-02 taken over) and their answer:
 * qualification, sale price, extra lead time, validity. No budget.
 */
export const PUB_COTATIONS = `SELECT q.ref                                     AS demande_ref,
       q.capex_need                                        AS besoin_ref,
       q.title                                             AS titre,
       m.code                                              AS machine_code,
       q.category                                          AS categorie,
       q.estimate_class                                    AS classe_estimation,
       q.received_on                                       AS recue_le,
       q.target_days                                       AS delai_cible_jours_ouvres,
       q.state                                             AS statut,
       q.feasibility                                       AS faisabilite,
       CASE WHEN q.state = 'answered' THEN e.sale_keur END AS prix_vente_keur,
       CASE WHEN q.state = 'answered' THEN e.extra_weeks END AS delai_additionnel_semaines,
       CASE WHEN q.state = 'answered' THEN e.validity_days END AS validite_jours,
       q.answered_on                                       AS repondue_le,
       (SELECT o.code FROM modulus.options o WHERE o.quote_request_id = q.id) AS option_code,
       q.updated_at                                        AS maj_le
FROM modulus.quote_requests q
JOIN modulus.machines m ON m.id = q.machine_id
LEFT JOIN modulus.quote_estimates e ON e.request_id = q.id
WHERE q.capex_need IS NOT NULL`;

/** modulus.pub_budgets_configurations — for keystone_app only: budget per line and the BOM frozen of each sold configuration version. */
export const PUB_BUDGETS_CONFIGURATIONS = `SELECT c.ref                                AS configuration_ref,
       c.version,
       (l.value ->> 'number')::int                         AS ligne,
       l.value ->> 'machine'                               AS machine_code,
       (l.value ->> 'version')::int                        AS version_machine,
       (l.value ->> 'quantity')::int                       AS quantite,
       (l.value ->> 'unitBudgetKeur')::numeric             AS budget_unitaire_keur,
       (l.value ->> 'unitSaleKeur')::numeric               AS prix_unitaire_keur,
       l.value -> 'bom'                                    AS bom,
       c.total_budget_keur                                 AS budget_total_keur,
       c.created_at                                        AS maj_le
FROM modulus.sold_configurations c
CROSS JOIN LATERAL jsonb_array_elements(c.content -> 'lines') l`;

/**
 * modulus.pub_configurations_vendues — Keystone creates the project from it; Arche reads "ordered" (G2 Go of the CAPEX). One row
 * per version; the lines without budget.
 */
export const PUB_CONFIGURATIONS_VENDUES = `SELECT c.ref                                AS configuration_ref,
       c.version,
       c.version = (SELECT max(x.version) FROM modulus.sold_configurations x WHERE x.ref = c.ref) AS en_vigueur,
       d.ref                                               AS affaire_ref,
       d.sale_case                                         AS cas_vente,
       cu.name                                             AS client,
       d.capex_need                                        AS besoin_ref,
       c.ordered_on                                        AS commandee_le,
       c.customer_order_ref                                AS ref_commande_client,
       c.keystone_project                                  AS projet_code,
       c.total_sale_keur                                   AS prix_vente_keur,
       c.lead_weeks                                        AS delai_semaines,
       (SELECT jsonb_agg(jsonb_build_object('ligne', l.value -> 'number', 'machine', l.value -> 'machine', 'version', l.value -> 'version', 'quantite', l.value -> 'quantity',
                 'options', (SELECT jsonb_agg(op.value -> 'code') FROM jsonb_array_elements(l.value -> 'options') op)))
          FROM jsonb_array_elements(c.content -> 'lines') l) AS lignes,
       c.amendment_reason                                  AS motif_avenant,
       c.created_at                                        AS maj_le
FROM modulus.sold_configurations c
JOIN modulus.deals d ON d.id = c.deal_id
JOIN modulus.customers cu ON cu.id = d.customer_id
WHERE d.kind = 'machines'`;

/**
 * modulus.pub_clients — the customer register of Modulus (answer D-16 of 30 Nov 2026: Modulus is the group's CRM and gives the
 * customer list to Keystone; contract docs/spec/07-crm.md § 5). It starts with the columns of keystone.pub_clients (contract D16
 * v1 + filiale_code of D21: id, name, code3, filiale_code), so that its readers switch without change, then the register's own
 * columns. One row per customer, prospects and archived customers included (statut, archive_le). Never a contact, a price, a
 * cost or an activity: the professional contacts stay in Modulus.
 */
export const PUB_CLIENTS = `SELECT c.id,
       c.name,
       c.code3,
       c.subsidiary_code                                   AS filiale_code,
       c.code,
       CASE c.kind WHEN 'subsidiary' THEN 'filiale' WHEN 'mining_site' THEN 'site_minier' ELSE 'externe' END AS type,
       c.status                                            AS statut,
       c.segment,
       c.country                                           AS pays,
       c.city                                              AS ville,
       coalesce((SELECT jsonb_agg(jsonb_build_object('code', s.code, 'nom', s.name, 'type', s.kind, 'pays', s.country, 'ville', s.city) ORDER BY s.name)
                 FROM modulus.customer_sites s WHERE s.customer_id = c.id AND s.archived_at IS NULL), '[]'::jsonb) AS sites,
       c.archived_at                                       AS archive_le,
       greatest(c.updated_at, (SELECT max(s.updated_at) FROM modulus.customer_sites s WHERE s.customer_id = c.id)) AS maj_le
FROM modulus.customers c`;

/**
 * modulus.pub_commandes_pieces — the orders of spare parts (DMO-1, answer D-3 of Vector): one row per part of an order, with the
 * order's facts repeated — deal, offer letter, sold configuration, customer's order reference, project number of the chrono,
 * customer, delivery site, date of need, order date — and the article, its designation, quantity and unit. Read by Vector
 * (link vector_app → lecture, asked of Matrix). **No price, no cost, no margin** (two prices never mixed): the part lines are
 * read from the frozen content without their unit sale price and budget. `statut` follows the shipment request sent to
 * Vector: commandee (waiting), demande_creee (created, `demande_vector_ref`), demande_refusee (refused by Vector, visible in
 * Modulus until queued again).
 */
export const PUB_COMMANDES_PIECES = `SELECT d.ref                               AS affaire_ref,
       o.letter                                            AS offre,
       c.ref                                               AS commande_ref,
       c.customer_order_ref                                AS ref_commande_client,
       c.chrono_number                                     AS numero_projet,
       cu.code                                             AS client_code,
       cu.name                                             AS client,
       s.code                                              AS site_livraison_code,
       coalesce(s.name, d.delivery_site)                   AS site_livraison,
       coalesce(s.country, cu.country)                     AS pays_livraison,
       s.city                                              AS ville_livraison,
       c.needed_on                                         AS date_souhaitee,
       c.ordered_on                                        AS commandee_le,
       (p.value ->> 'number')::int                         AS ligne,
       p.value ->> 'article'                               AS article,
       p.value ->> 'designation'                           AS designation,
       (p.value ->> 'quantity')::numeric                   AS quantite,
       p.value ->> 'unit'                                  AS unite,
       CASE x.state WHEN 'sent' THEN 'demande_creee' WHEN 'refused' THEN 'demande_refusee' ELSE 'commandee' END AS statut,
       CASE WHEN x.sent_via = 'api' THEN x.result_ref END  AS demande_vector_ref,
       greatest(c.created_at, x.sent_at)                   AS maj_le
FROM modulus.sold_configurations c
JOIN modulus.deals d ON d.id = c.deal_id AND d.kind = 'spare_parts'
JOIN modulus.offers o ON o.id = c.offer_id
JOIN modulus.customers cu ON cu.id = d.customer_id
LEFT JOIN modulus.customer_sites s ON s.id = d.customer_site_id
LEFT JOIN modulus.outbox x ON x.target = 'vector' AND x.object_ref = c.ref
CROSS JOIN LATERAL jsonb_array_elements(coalesce(c.content -> 'parts', '[]'::jsonb)) p
WHERE c.version = 1`;

/** Every column of modulus.pub_commandes_pieces, in order (a column is never removed nor renamed; a new one goes at the end). */
export const PUB_COMMANDES_PIECES_COLUMNS = [
  'affaire_ref', 'offre', 'commande_ref', 'ref_commande_client', 'numero_projet', 'client_code', 'client', 'site_livraison_code', 'site_livraison', 'pays_livraison',
  'ville_livraison', 'date_souhaitee', 'commandee_le', 'ligne', 'article', 'designation', 'quantite', 'unite', 'statut', 'demande_vector_ref', 'maj_le',
] as const;

/**
 * modulus.pub_taches — contract norma/contrats/taches-v1.md § 2 (Norma 2.4): Modulus's open tasks and approvals (offer reviews of
 * the sales direction and the general management, price lists and maximum discounts to validate, machine versions to publish,
 * quotation requests to qualify and estimate, offers to follow up, next steps of the customer log) and those closed in the last
 * 30 days, one row per recipient, from the projection `published_tasks` (src/server/tasks/projection.ts). Only the recipients
 * known to Clavis are published (`personne_id` = their Clavis person id). Titles are neutral: never a price, a cost, a margin, a
 * discount or typed text. No decision from another tool yet (phase 1): `decision_a_distance` is false.
 */
export const PUB_TACHES = `SELECT 'modulus'::text            AS outil,
       t.task_id                  AS tache_id,
       t.nature                   AS nature,
       t.type                     AS type,
       t.type_label               AS type_libelle,
       t.type_label_en            AS type_libelle_en,
       t.object_ref               AS objet_ref,
       t.title                    AS titre,
       t.person_id                AS personne_id,
       NULL::uuid                 AS pour_le_compte_de,
       t.state                    AS etat,
       t.result                   AS resultat,
       t.due_on                   AS echeance,
       t.priority                 AS priorite,
       t.actions                  AS actions,
       false                      AS decision_a_distance,
       false                      AS sensible,
       NULL::text                 AS projet,
       NULL::text                 AS site,
       NULL::text                 AS filiale,
       t.link                     AS lien,
       t.version                  AS version,
       t.created_at               AS cree_le,
       t.updated_at               AS maj_le
FROM modulus.published_tasks t
WHERE t.person_id IS NOT NULL`;

export const PUBLICATIONS = {
  pub_catalogue_machines: PUB_CATALOGUE_MACHINES, pub_catalogue_options: PUB_CATALOGUE_OPTIONS, pub_cotations: PUB_COTATIONS,
  pub_budgets_configurations: PUB_BUDGETS_CONFIGURATIONS, pub_configurations_vendues: PUB_CONFIGURATIONS_VENDUES, pub_clients: PUB_CLIENTS,
  pub_commandes_pieces: PUB_COMMANDES_PIECES, pub_taches: PUB_TACHES,
} as const;

/** Columns of keystone.pub_clients (contract D16 v1 + D21), in order: modulus.pub_clients starts with them. */
export const D16_COLUMNS = ['id', 'name', 'code3', 'filiale_code'] as const;

/** Every column of modulus.pub_clients, in order (a column is never removed nor renamed; a new one goes at the end). */
export const PUB_CLIENTS_COLUMNS = [...D16_COLUMNS, 'code', 'type', 'statut', 'segment', 'pays', 'ville', 'sites', 'archive_le', 'maj_le'] as const;

/** Columns of the K-01 contract (keystone.pub_catalogue_machines), in order: modulus.pub_catalogue_machines starts with them. */
export const K01_COLUMNS = [
  'code', 'version', 'type_code', 'type_libelle', 'variante', 'libelle', 'description', 'options', 'capacite_nominale', 'unite_capacite', 'prix_indicatif_keur',
  'delai_type_semaines', 'statut', 'maj_le',
] as const;
