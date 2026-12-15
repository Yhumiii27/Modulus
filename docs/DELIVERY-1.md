# Livraison 1 — de la maquette à la bêta (25 novembre 2026)

Demande du propriétaire (25 nov. 2026) : « Modulus a une barre en haut de la page disant que c'est une maquette : fais en sorte que
l'on fasse le nécessaire pour passer du stade de maquette au stade de beta. » Construite sur les réponses du questionnaire
(`docs/DECISIONS.md` § 2, relues le 25 nov. : D-1 à D-15, U-1, U-2) et sur les réponses par défaut des questions restées sans
réponse (D-16, D-17), comme Arche et Vector. Jeu de démonstration **entièrement fictif**. Branche `claude/quirky-brown-c7af5m`.

La maquette validée (`maquette/index.html`) reste dans le dépôt comme référence ; elle n'est plus servie. L'application n'a plus de
bandeau « maquette » : une marque « Bêta » discrète au pied de la barre latérale (`Tag` de la charte, jetons seulement).

## 1. Ce qui est construit

| Domaine | Où | Contenu |
| --- | --- | --- |
| Socle | `docs/SOCLE.md` | plateforme de Vector (elle-même de Clavis `main`), PostgreSQL seul, schéma `modulus`, rôle `modulus_app` ; connexion par Clavis et droits lus dans `clavis.pub_acces` (`MODULUS_ACCESS_FROM_CLAVIS=on`), « Voir en tant que » en démonstration (8 profils fictifs) ; journal d'audit en ajout seul ; configuration validée au démarrage ; i18n (anglais source, français par défaut, test de complétude) ; coque commune de Norma 2.1 ; CI |
| Schéma | `src/server/db/schema/catalogue.ts`, `commerce.ts`, `drizzle/0000`, `0001` | 38 tables, **134 contraintes CHECK** (codes `EMP-200`, `OPT-AUT-01`, `SPE-…`, `ART-…`, `AF-`/`DC-`/`CV-AAAA-NNNN`, `CPX-…/B01`, `GRILLE-AAAA`, pays ISO ; domaines d'états ; cohérences : cas 2 ⇔ filiale intermédiaire, cas 1 ⇔ besoin d'Arche, perdue/abandonnée ⇔ motif, offre envoyée ⇔ contenu figé, refus ⇔ motif, une version publiée par machine…) |
| Ce qui ne change plus | `drizzle/0001_frozen_and_append_only.sql` (test `src/server/db/frozen.test.ts`) | déclencheurs : version de machine publiée figée (seul publiée → retirée), BOM et caractéristiques modifiables sur un brouillon seulement, grille publiée figée et ses prix, **offre envoyée figée** (seul l'état et la référence Codex une fois), **configuration vendue immuable** (seul le projet Keystone, une fois), questionnaire publié figé ; journal d'audit, revues d'offre, fil des cotations et notes de savoir-faire en ajout seul |
| Règles pures | `src/domain/` (test `modulus.test.ts`) | configurateur (`configurator.ts` : obligatoire si, impose, exclut, une parmi ; règle citée), BOM calculée par deltas (`bom.ts`), budget saisi et calculé par poste avec l'écart, grille en vigueur, marge (`pricing.ts`, D-7, D-14), offre figée (`offer.ts`), revue d'offre (`review.ts`, D-8, D-4), niveaux de savoir-faire, propositions d'entrée au catalogue, options non vendues (`knowhow.ts`, D-12), jours ouvrés, échéance, retard, réponses manquantes, cas proches (`quotes.ts`, `working-days.ts`, D-11), pipeline pondéré et taux de transformation (`deals.ts`, D-2), délais et seuils réglables (`settings.ts`, D-11, D-12), droits (`rights.ts`, U-1, U-2, D-4, D-15) |
| Calculs | `src/server/commerce/world.ts` | tout est lu en un nombre fixe de requêtes puis **calculé à chaque lecture** : prix de vente de la grille en vigueur, budgets, BOM d'une configuration, niveaux de savoir-faire (par machine × option), montant d'une affaire ; rien n'est copié, sauf dans une offre envoyée ou une configuration vendue |
| Écritures | `src/features/commerce/actions.ts` (test `actions.test.ts`) | 42 Server Functions : catalogue (machine, version brouillon copiée, fiche, publication qui retire la précédente, BOM, options, règles, deltas), budgets et grilles (proposition, prix, validation par la direction commerciale, confirmation de la direction générale au-delà du seuil de remise), affaires (ouverture par cas de vente, prospect créé dans Modulus, équipe, lignes passées au configurateur, perte et abandon motivés), offres (brouillon, revue go / no-go, envoi qui fige, commande), configurations vendues (avenant, projet Keystone, retour du projet), cotations (ouverture, réponses, qualification refusée tant qu'il manque une réponse obligatoire, chiffrage, réponse qui crée l'option spécifique et l'ajoute à la ligne, annulation, fil), savoir-faire (note, « à éviter » motivé et sa levée), questionnaires (famille, brouillon, questions, publication), délais et seuils. Chacune valide ses entrées et le droit côté serveur, relit l'objet dans sa transaction et écrit son audit dans la même transaction |
| Écrans | `src/app/(app)/` | tous ceux de la maquette : Accueil, Affaires (+ fiche : lignes, offres, revue d'offre, journal), Configurateur, Demandes de cotation (+ fiche : questionnaire, qualification et cas proches, chiffrage, réponse et fil), Configurations vendues (+ fiche : versions, avenant, retour du projet), Machines standard (machines, options, grilles ; fiche : vue d'ensemble et versions, options, règles, BOM préfaite et deltas, budget, prix de vente), Carte du savoir-faire (+ preuves d'une case), Questionnaires types, Délais et seuils, Journal ; impressions `/print/offers/<affaire>/<lettre>` (l'offre en PDF par le navigateur, D-13) et `/print/questionnaire` (questionnaire pour un client sans accès, D-17) ; exports CSV `/export/deals`, `/export/knowhow` |
| Publications | `src/server/publications/definitions.ts` (testées) | requêtes de référence à donner à Matrix (M-2) : `modulus.pub_catalogue_machines` (contrat K-01 colonne pour colonne), `pub_catalogue_options`, `pub_cotations` (demandes d'Arche et réponses), `pub_configurations_vendues` — **jamais de budget ni de marge** — et `pub_budgets_configurations` (Keystone seulement). Aucune migration ne crée de vue `pub_` |
| Déploiement | `Dockerfile`, `deploy/start.sh`, `deploy/compose.shared.yaml`, `deploy/README.md` | un conteneur Coolify « Dockerfile » (`MODULUS_SINGLE_CONTAINER=on` : migration, worker, serveur sur 3800), `HEALTHCHECK` sur `/api/health` ; variante Compose sur le serveur commun |

### Les règles qui tiennent

- **Deux prix jamais mêlés** : budget (`cost_budgets`, `quote_estimates`) et prix de vente (`price_list_items`) dans des tables, des
  droits (`see_costs` : chiffreurs, direction commerciale, direction de portefeuille, direction générale — D-15) et des publications
  distincts ; l'écran masque le budget et la marge aux autres profils ; l'offre imprimée n'a jamais de budget.
- **Ce qui est vendu est figé** par déclencheur (ci-dessus) ; un avenant est une nouvelle version, motivée, tracée.
- **Calculé, jamais copié** : BOM, budgets calculés, prix, marges, niveaux de savoir-faire, échéances, indicateurs.
- **U-2** : la liste des affaires est visible de tous ; la fiche et les prix, de l'équipe de l'affaire et des directions (404 sinon).

## 2. Réponses du questionnaire appliquées

| Id | Application |
| --- | --- |
| D-1 | cotations et réponses aux besoins des CAPEX dans Modulus (`quote_requests`, `pub_cotations`) |
| D-2 | pipeline simple : état, probabilité, montant pondéré, motifs de perte |
| D-3 | cas de vente 1 / 2 / 3 portés par l'affaire, filiale intermédiaire du cas 2, besoin d'Arche du cas 1 (contraintes en base) |
| D-4 | grilles validées par la direction commerciale ; remise au-delà de 10 % (réglable) : la direction générale valide aussi (grille et revue d'offre) |
| D-5 | articles des BOM par leur code Keystone (`ART-…`) ; lecture de `keystone.pub_articles` à brancher (M-1) |
| D-6 | caractéristiques de départ par type (encombrement, puissance, air, eau), ajoutables par type (`characteristic_defs`) |
| D-7 | budget saisi par poste **et** calculé (BOM × derniers prix d'achat + heures × taux réglables), écart montré ; prix d'achat simulés jusqu'à la vue K-1 |
| D-8 | revue obligatoire au-delà de 150 k€ (réglable) ou avec une option « jamais fait » / « à éviter » ; l'envoi est refusé sans le go |
| D-9 | retour du projet à la clôture puis à la fin de garantie (`project_feedback.stage`) |
| D-10 | tronc commun + questionnaires par type × catégorie, versionnés, modifiables par l'ingénierie sans développement |
| D-11 | 5 / 15 / 30 jours ouvrés, **réglables** dans « Délais et seuils » ; le délai est figé dans la demande à sa réception |
| D-12 | seuils de la spec 04 § 2, **réglables** ; entrée au catalogue proposée après 2 ventes |
| D-13 | pas de portail client : offre imprimable (PDF par le navigateur), dépôt dans Codex par la file d'envoi (simulée) |
| D-14 | grilles en euros ; une autre devise au cours du jour, figé dans l'offre à l'envoi |
| D-15 | budget et marge : chiffreurs, direction commerciale, direction de portefeuille, direction générale |
| U-1 | rôles commercial, chiffreur, ingénierie, direction commerciale, lecture, administrateur — plus **direction générale** et **direction de portefeuille**, que D-4 et D-15 nomment (clés `Modulus.SalesDirector`… dans Clavis, demande C-1 mise à jour) |
| U-2 | affaire visible de son équipe et des directions ; les autres voient la liste sans les prix |
| D-16 (par défaut) | les clients se lisent dans Keystone (simulés : `customers.source = keystone`) ; un prospect se crée dans Modulus |
| D-17 (par défaut) | le commercial saisit l'affaire et les réponses ; Modulus imprime le questionnaire pour le client |

## 3. Ce qui est simulé ou attend un autre outil

| Sujet | Aujourd'hui | Passe en vrai quand |
| --- | --- | --- |
| Rôles Modulus dans Clavis | « Voir en tant que » (démonstration) | C-1 (rôles dans Clavis) et M-1 (lien de lecture `clavis.pub_acces`) |
| Clients, articles, prix d'achat de Keystone | tables de Modulus remplies par le jeu de démonstration | M-1 (liens de lecture), K-1 (vue des prix d'achat) |
| Coût réel et REX des projets | saisis par la direction de portefeuille (« Enregistrer le retour du projet ») ; démo marquée « Keystone (simulation) » | K-2 (vue du coût réel) |
| Dépôt des offres dans Codex | file `outbox`, la tâche `outbox` rend une référence `OFR-SIM-…` | connecteur Codex (`POST /api/documents`) |
| Demandes de cotation d'Arche | lignes du jeu de démonstration (origine `arche`) | `POST /api/v1/quote-requests` (livraison 4) et A-2 |
| Publications | requêtes de référence testées | M-2 (Matrix les définit et les applique) |
| Reprise du catalogue de Keystone | catalogue du jeu de démonstration | import journalisé de `keystone.pub_catalogue_machines` (livraison 2, transition spec 05 § 4) |

## 4. Vérifications

`npx next typegen && npm run typecheck && npm run lint && npm test` (28 fichiers, 146 tests, PostgreSQL : une base neuve par
fichier, laissée en place), `npm run norma:check`, `npm run build`, test de fumée `npm run test:smoke` (55 contrôles : chaque
écran, chaque onglet, les droits du commercial, du chiffreur et du lecteur, l'impression, les exports, la coque commune) sur
`next start --port 3810`. La CI rejoue tout cela et construit l'image.

## 5. Limites connues

- Pas d'API `/api/v1/quote-requests` pour Arche (livraison 4) ni de génération serveur du PDF (le navigateur enregistre la page).
- Jours ouvrés sans jours fériés (calendrier par pays à donner).
- Pas de modification d'une option ou d'une règle existante (ajout seulement) ; pas de retrait d'une option du catalogue.
- Les niveaux de savoir-faire se calculent par machine × option ; les caractéristiques ne sont pas encore des colonnes de la carte.
- Pas encore de parcours Playwright ni de contrôle d'accessibilité automatisé.

## 6. Lot du 30 novembre 2026 : CRM et données fictives

Réponses du propriétaire (page « Suivi Atrium ») : D-16 « Modulus doit être notre CRM, il tient donc toute la partie commerciale
et la liste des clients qu'il fournit à Keystone » ; D-17 par défaut ; DATA-0 à DATA-10 « La beta ne doit avoir que des données
fictives. Crée donc des données pour une entreprise fictive. » (`docs/DECISIONS.md` § 4 bis).

- **Registre des clients** (`docs/spec/07-crm.md`) : écrans `/customers` (filtres clients, prospects, archivés ; chiffres et
  prochaine étape par client) et `/customers/[code]` (vue d'ensemble et sites, affaires, contacts, journal d'activité, journal) ;
  tables `customer_sites`, `customer_contacts`, `customer_activities` et colonnes nouvelles de `customers` (statut, segment,
  chargé d'affaires, `code3`, code de filiale de Matrix, raison sociale, TVA, ville, site web, archivage), `deals.customer_site_id`
  (migration générée `0002_crm`) ; journal d'activité en ajout seul et reprise des statuts d'une base existante (`0003`).
  Règles pures `src/domain/crm.ts` ; Server Functions `src/features/crm/actions.ts` ; panneaux `src/features/crm/forms.tsx` ;
  droits `customers`, `archive_customers`, `see_contacts` (`src/domain/rights.ts`). La première commande fait d'un prospect
  un client (`recordOrder`, même transaction) ; un prospect saisi à l'ouverture d'une affaire entre dans le registre ; une
  affaire ouverte depuis la fiche prend un site du client. Export CSV `/export/customers` (sans contact).
- **Publication** `modulus.pub_clients` : requête de référence `PUB_CLIENTS` (mêmes quatre premières colonnes que
  `keystone.pub_clients`), testée ; demandes M-3 (Matrix) et K-4 (Keystone) en brouillon dans `docs/DEMANDES.md`.
- **Besoins CAPEX** à la forme d'Arche (`CPX-APM-2026-01/B01`) acceptés en plus de l'ancienne (`CPX-2026-014/B01`).
- **Jeu de démonstration** d'une entreprise fictive (`docs/DONNEES.md` § « Jeu de démonstration ») : 16 clients dans 10 pays,
  21 sites, 28 contacts, 30 entrées du journal, 17 affaires, 9 configurations vendues liées aux projets de démonstration de
  Keystone.
- Questions nouvelles D-18 à D-23 (réponses par défaut appliquées).

- **Reprise unique des clients de Keystone** (D-22, construite le 1er décembre 2026 ; spec 07 § 6, étape 2) :
  `npm run clients:import-keystone` (`scripts/clients-import-keystone.ts`) lit `keystone.pub_clients` avec la connexion de
  Modulus (`src/server/integrations/keystone/clients.ts`, lecture `to_jsonb` : une colonne ajoutée en fin ne casse rien) ;
  règles pures `src/domain/keystone-clients.ts`. Chaque client de Keystone est rapproché d'un client de Modulus par
  l'identifiant Keystone déjà repris, puis par `code3`, puis par le nom normalisé (accents, casse et espaces ignorés) ; un
  client rapproché n'est **jamais modifié ni dupliqué** (archivés compris) ; un client inconnu est créé comme **client** (jamais
  prospect), `source = keystone`, avec le nom, le `code3` et le code de filiale de Keystone (une filiale prend son code de
  Matrix comme code Modulus, nature `subsidiary` ; sinon `external`, code tiré du nom), le pays donné par `--country` (défaut
  `FR` : `keystone.pub_clients` n'en publie pas, à vérifier sur chaque fiche) et l'identifiant Keystone dans la colonne
  nouvelle `customers.keystone_client_id` (unique, seulement pour `source = keystone` ; migration générée `0005`). Sans option,
  la commande affiche le plan (à créer, déjà connus, ignorés avec la raison : ligne invalide, doublon dans Keystone, `code3`
  pris, aucun code possible) et n'écrit rien ; `--apply` crée en une transaction, derrière le verrou d'écriture : une ligne
  d'audit et une entrée du journal d'activité par client créé (« Client repris de Keystone (D-22) »), une ligne d'audit pour
  la reprise. La relancer ne crée rien. Permise quel que soit le jeu de données (opération d'exploitation).
  **La boucle avec K-4** : depuis K-4, Keystone recopie les clients de Modulus (`MODULUS_SOURCE=server`) ; ses clients venus de
  Modulus portent le nom et le `code3` de leur client Modulus, ils sont donc rapprochés et jamais repris. **Le retour** : la
  tâche `modulus-clients` de Keystone rapproche un client publié par `modulus.pub_clients` par `code3`, puis par nom (casse
  ignorée, `planClientMirror`) ; un client créé par la reprise porte exactement le nom et le `code3` de Keystone, il est donc
  rapproché et sa marque « absent de Modulus » levée. Un client connu de Modulus seulement par un nom normalisé différent (accents),
  ou dont le `code3` diffère, ne serait pas rapproché par Keystone (qui l'ajouterait en double) : le plan le signale
  (« WARNING Keystone will not link it ») pour aligner la fiche Modulus avant de passer `MODULUS_SOURCE=server`. Essais :
  `src/domain/keystone-clients.test.ts`, `src/server/integrations/keystone/clients.test.ts` (vue de remplacement créée par l'essai,
  jamais par une migration). Mode d'emploi : `deploy/README.md`.

Reste : la lecture de `matrix.pub_filiales` pour contrôler le code de filiale, et les rappels de prochaines étapes (aujourd'hui
une colonne et un indicateur).

## 7. Lot du 30 novembre 2026 : pièces de rechange et Vector (DMO-1)

Demande DMO-1 de Vector (`REQUESTS.md`), traitée avec le « validé » du propriétaire du 30 nov. 2026. Branche `claude/dmo1`.

- **Affaire de pièces de rechange** : `deals.kind` (`machines` | `spare_parts`, cas 2 ou 3), lignes de pièces `deal_parts`
  (article `ART-…`, désignation, quantité, unité, prix de vente unitaire, délai ; migration générée
  `0004_spare_parts_and_vector_outbox`). Le budget d'une pièce est calculé du dernier prix d'achat (jamais saisi, DMO-1-d).
  L'offre les fige à l'envoi (`FrozenConfiguration.parts`), mêmes revue et envoi ; la commande porte le numéro de projet du
  chrono et la date de besoin (`sold_configurations.chrono_number`, `needed_on` ; jamais avec un projet Keystone), pas
  d'avenant (DMO-1-c). Écrans : choix « Ce que vend l'affaire » à l'ouverture, table des pièces de l'affaire (panneaux
  « Ajouter une pièce », « Modifier »), commande avec le numéro du chrono, configuration vendue avec l'état de la demande à Vector.
- **Publication** `modulus.pub_commandes_pieces` (`PUB_COMMANDES_PIECES`, testée : une ligne par article, sans prix ni coût) ;
  `pub_configurations_vendues` ne publie plus que les affaires de machines. Demande M-4 à Matrix (brouillon).
- **File d'envoi vers Vector** : à la commande, dans la même transaction, une ligne `outbox` (cible `vector`, contenu figé
  `ShipmentRequestPayload` de `src/domain/spare-parts.ts`, sans prix) ; colonnes `attempts`, `next_try_at`, `last_error`,
  `sent_via`, état `refused`. Tâche `vector-outbox` (toutes les 5 min, `src/server/integrations/vector/outbox.ts`) selon
  `MODULUS_VECTOR` : `off` (défaut, la demande attend), `simulation` (réf. `SIM-<CV>`, rien ne sort), `api`
  (`POST <VECTOR_API_URL>/api/v1/shipment-requests`, `VECTOR_API_TOKEN` et / ou `VECTOR_API_SECRET`, `Idempotency-Key`) ; 5xx,
  408, 429 ou pas de réponse : reprise à 5, 15, 60, 240 min puis toutes les 12 h ; 4xx : refusée, visible avec la réponse de
  Vector, « Renvoyer à Vector » par l'équipe de l'affaire. Vector n'a pas encore ce point d'entrée : demande DV-1 (brouillon).
- **Démonstration** : affaire `AF-2026-0052` de Veldspar Quarries (trois pièces, offre A envoyée, commandée le 20 nov. 2026,
  chrono `VLD-112`), sa demande à Vector en file.
- Tests : `src/domain/spare-parts.test.ts`, `src/server/integrations/vector/outbox.test.ts`, bloc « spare parts (DMO-1) » de
  `src/features/commerce/actions.test.ts`, publication et configuration.

Reste : M-4 (Matrix) et DV-1 (Vector) à envoyer après « validé ».

## 8. Lot du 1er décembre 2026 : numéro du chrono réservé dans Keystone (DMO-1-a, DK-3)

Keystone réserve un numéro du chrono sans projet (`POST /api/v1/project-numbers`, clé par outil `PROJECT_NUMBERS_KEYS`, une
réservation par outil et référence : un nouvel essai rend le même numéro). Branche `claude/dk3-reservation`.

- **Connecteur** `src/server/integrations/keystone/project-numbers.ts` (`reserveChronoNumber`), règles pures
  `src/domain/chrono-numbers.ts` (demande, lecture de la réponse, numéro simulé). Mode `MODULUS_KEYSTONE_NUMBERS` : `off` (défaut,
  saisie comme avant), `simulation` (numéro calculé dans Modulus, au-delà du plus grand qu'il tient, 900 au moins ; rien ne sort),
  `api` (`MODULUS_KEYSTONE_URL`, `MODULUS_KEYSTONE_KEY` = la clé `modulus=` de Keystone ; `Authorization: Bearer`, ou `X-Api-Key`
  derrière l'authentification basique de l'hébergeur ; variables validées au démarrage, clé masquée).
- **Commande** (`recordOrderAction`) : pour une affaire de pièces, l'appel a lieu **avant** la transaction d'écriture (lecture de
  l'affaire et contrôles d'abord : offre envoyée, affaire ouverte, date, code court du client) ; référence envoyée
  `AF-AAAA-NNNN/<lettre>`, code client = `code3` du registre ; Keystone injoignable ou refusant : message clair, rien n'est écrit ;
  le numéro réservé est celui de la configuration vendue et de la demande à Vector, journalisé (« réservé dans Keystone » ou
  « donné par la simulation »). Le panneau « Enregistrer la commande » n'a plus le champ du numéro hors `off`.
- Client sans code court : refus (DMO-1-e). Jeu de démonstration : Veldspar Quarries prend le code court `VLD` (ajouté aussi par
  `npm run db:demo-topup`).
- Vector n'appelle pas la réservation : une demande de pièce de rechange vient toujours d'une commande de Modulus, qui porte déjà
  le numéro ; un appel de Vector en réserverait un second.
- Tests : `src/domain/chrono-numbers.test.ts`, `src/server/integrations/keystone/project-numbers.test.ts`, bloc « chrono number
  reserved in Keystone » de `src/features/commerce/actions.test.ts`, configuration, top-up.
- Exploitation : poser `PROJECT_NUMBERS_KEYS` dans Keystone (`modulus=<clé>`), puis `MODULUS_KEYSTONE_NUMBERS=api`,
  `MODULUS_KEYSTONE_URL`, `MODULUS_KEYSTONE_KEY` dans Modulus.

## 9. Lot du 3 décembre 2026 : tâches et approbations publiées à la suite (contrat taches-v1, Norma 2.4)

Décision du propriétaire du 27 nov. 2026 (TA-1 à TA-16) : chaque outil publie ses tâches et approbations ouvertes dans
`<outil>.pub_taches`, que Matrix réunit dans `matrix.pub_taches` (contrat `norma/contrats/taches-v1.md`). Branche `claude/pub-taches`.

- **Tâches publiées** (`src/domain/tasks.ts`), toutes tirées de règles que Modulus applique déjà ; aucune règle métier nouvelle :
  | Type | Nature | Destinataires | Ouverte tant que | Échéance |
  | --- | --- | --- | --- | --- |
  | `offer_review` | approbation | direction commerciale ; direction générale si la remise dépasse son seuil (D-4, D-8) | offre brouillon d'une affaire active, revue exigée, pas encore de décision du niveau | — |
  | `price_list` | approbation | direction commerciale (`en_attente` tant que la DG n'a pas confirmé la remise) | grille « à valider » | début de validité |
  | `price_list_discount` | approbation | direction générale | remise maximale au-delà du seuil non confirmée | début de validité |
  | `version_publish` | tâche | ingénierie (droit `catalogue`) | version de machine en brouillon | — |
  | `quote_qualification`, `quote_estimate` | tâche | ingénierie puis chiffreurs, et la personne qui suit la demande | demande en qualification / en chiffrage | cible de la classe (D-11) |
  | `offer_follow_up` | tâche | chargé d'affaires de l'affaire | offre envoyée sans réponse, affaire active | fin de validité de l'offre |
  | `next_step` | tâche | auteur de l'entrée du journal client | dernière entrée du client (et de l'affaire) portant une prochaine étape | date convenue |
  Une approbation décidée (go → `approuvee`, no-go → `refusee`), une grille publiée, une version publiée, une demande qualifiée ou
  répondue, une prochaine étape suivie d'une nouvelle entrée restent publiées 30 jours (`faite`), puis sortent.
- **Titres neutres** : une référence, une étape, le nom de la société cliente ; jamais un prix, un coût, une marge, une remise ni
  un texte saisi (la prochaine étape elle-même n'est pas publiée). Lien profond absolu vers la fiche (`MODULUS_PUBLIC_URL`, défaut
  `http://localhost:3800`, avertissement en production si absente).
- **Projection** `published_tasks` (migration générée `0006_published_tasks`, chaque colonne contrainte : domaines du contrat,
  destinataire `person:<oid Clavis>` ou `user:<id>`, résultat réservé à une approbation faite, lien absolu) réécrite par
  `src/server/tasks/projection.ts` à la fin de **chaque** transaction d'écriture (`tx()` de `src/server/commerce/write.ts`, dans
  un point de sauvegarde : un échec est journalisé et ne refuse jamais l'écriture), au remplissage de la démonstration
  (`seedIfEmpty`, `db:demo-topup`) et par la tâche planifiée `tasks-projection` (toutes les 15 min).
- **Destinataires** : un rôle est résolu en personnes d'après `clavis.pub_acces` (`MODULUS_ACCESS_FROM_CLAVIS=on`, Norma § 6 ;
  lecture impossible = projection laissée telle quelle), sinon (démonstration) d'après les personas de « Voir en tant que ». Une
  personne nommée (suivi d'une demande, chargé d'affaires, auteur d'une entrée) est l'utilisateur de Modulus, publié sous son
  identifiant Clavis (`users.oid`) dès sa première connexion par Clavis.
- **Requête de référence** `PUB_TACHES` (`src/server/publications/definitions.ts`) : les 24 colonnes du contrat dans l'ordre, les
  seules lignes à `personne_id` connu, `decision_a_distance` et `sensible` à faux (phase 1). Tests : `definitions.test.ts`
  (colonnes de `PUB_TACHES_COLUMNS`, `rowProblems` de la charte sur chaque ligne, titres sans prix), `src/server/tasks/projection.test.ts`.
- **Reste** : M-5 à Matrix (brouillon, `docs/DEMANDES.md`) ; « Mes tâches » / « Mes approbations » de Modulus sur
  `matrix.pub_taches` (charte `MyTasks`, `MyApprovals`) une fois la réunion appliquée ; décision à distance (phase 2) après
  l'échange de jeton de Clavis.

## 10. Lot du 15 décembre 2026 : tronc commun des menus, Mes tâches et Mes approbations (Norma 2.4)

Décision du propriétaire du 27 novembre 2026 (TA-11, TA-15, TA-16 ; `norma/charte/COQUE.md` § 2 bis) :

- **Barre latérale** : le bloc commun `BaseNav` de la charte juste sous la recherche ⌘K — Accueil, Mes tâches, Mes
  approbations, puis les deux entrées métier de Modulus (Mes affaires `/my/deals`, Catalogue `/catalogue`, § 2 bis.3) ; pastilles
  `baseCounts` (tâches et approbations ouvertes de la personne dans toute la suite). L'ancienne entrée fixe « Accueil » est le
  premier élément du bloc ; la section « Catalogue » garde ses entrées.
- **Connecteur** `src/server/integrations/matrix/tasks.ts` : `matrix.pub_taches` filtrée sur la personne Clavis connectée
  (`personne_id` ou `pour_le_compte_de`), `matrix.pub_taches_sources` pour le bandeau « source indisponible ». Variable
  `MODULUS_SUITE_TASKS` off | simulation | views (défaut : simulation avec `MODULUS_SEED=demo`, off sinon ; simulation refusée
  avec la graine de production). Jamais d'exception : vue illisible = bandeau « Matrix : source indisponible ». Les tâches
  propres de Modulus (projection `published_tasks`) sont toujours montrées, sans doublon avec les lignes de Matrix
  (`src/server/dal/tasks.ts`, `mergeTasks`).
- **Pages** `/my/tasks` (liste, kanban, calendrier ; « Toute la suite » / « Cet outil », `?vue=`, `?portee=`), `/my/approvals`
  (phase 1 : la décision se prend dans l'outil propriétaire — pour Modulus, sur la fiche de l'affaire ou le catalogue) et
  `/my/deals` (affaires dont la personne est dans l'équipe).
- **Accueil** : encart « À traiter » (trois premières tâches et approbations, vers Mes tâches) et « Mes affaires ».
- **i18n** : le français de la charte (`TACHES_FR`) entre dans le dictionnaire ; une source peut porter un contexte final
  (`'Open#fem'`, `'All#masc'`) pour garder le mot de Modulus à côté de celui de la charte (« Ouvrir », « Toutes »).
