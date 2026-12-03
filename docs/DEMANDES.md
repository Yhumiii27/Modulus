# Demandes de Modulus aux autres outils (brouillons)

Chaque demande est présentée au propriétaire et ne part dans le `REQUESTS.md` de l'outil (ou en PR, si le propriétaire
autorise la session à modifier ce dépôt) qu'après son « validé ». Les demandes des autres outils à Modulus arrivent dans
`REQUESTS.md` (racine du dépôt).

## Clavis

- **C-1** : ajouter l'application `modulus` (état « prévu » puis « ouvert ») et ses rôles propres, clés lues par Modulus
  (`src/config/roles.ts`, livraison 1) : `Modulus.Sales` (commercial), `Modulus.Estimator` (chiffreur), `Modulus.Engineering`
  (ingénierie), `Modulus.SalesDirector` (direction commerciale), `Modulus.GeneralManagement` (direction générale, D-4),
  `Modulus.PortfolioManagement` (direction de portefeuille, D-15), `Modulus.Reader` (lecture), `Modulus.Admin` (administrateur),
  associés aux niveaux communs dans `src/domain/app-roles.ts`, et aux profils (commercial, chargé d'affaires, bureau d'études,
  direction).

## Matrix

- **M-1** : rôle `modulus_app` et schéma `modulus` dans le socle (`init/01`–`03`, `partage/90-droits.sql`, registre des
  outils, sauvegarde) ; liens de lecture de la spec 05 § 2. État au 25 nov. 2026 : le rôle et le schéma existent, le rôle reste
  `NOLOGIN` tant que son mot de passe n'est pas posé sur la ressource PostgreSQL du serveur commun (préalable du déploiement de la bêta).
- **M-2** : publications `modulus.pub_catalogue_machines` (K-01 v2), `pub_catalogue_options`, `pub_cotations` (K-02
  repris), `pub_budgets_configurations` (lecteur `keystone_app` seul), `pub_configurations_vendues`, d'après les requêtes de
  référence de Modulus (livraisons 2, 4, 5). Les cinq requêtes sont prêtes et testées depuis la livraison 1
  (`src/server/publications/definitions.ts`).
- **M-3** (réponse D-16 du propriétaire : « Modulus doit être notre CRM, il tient donc toute la partie commerciale et la
  liste des clients qu'il fournit à Keystone »). **Envoyée le 30 nov. 2026** (« validé » du propriétaire du même jour) :
  entrée OUVERTE du `REQUESTS.md` de Matrix, https://github.com/Yhumiii27/Matrix/pull/113.
  - **Demande** : (1) publier `modulus.pub_clients` d'après la requête de référence `PUB_CLIENTS` de
    `src/server/publications/definitions.ts` (13 colonnes ; les quatre premières sont celles de `keystone.pub_clients` :
    `id`, `name`, `code3`, `filiale_code` ; contrat `docs/spec/07-crm.md` § 5 ; jamais de contact ni de prix) ; (2) liens de
    lecture `keystone_app` → `modulus.pub_clients` (lecture : Keystone lit ses clients dans Modulus) et `modulus_app` →
    `keystone.pub_clients` (lecture : reprise unique des clients de Keystone dans le registre, spec 07 § 6) ; (3) plus tard,
    quand Codex, Cursus, Vigie et Matrix liront `modulus.pub_clients`, retirer `keystone.pub_clients`.
  - **Pourquoi** : une seule source par objet ; la liste des clients passe de Keystone à Modulus.
  - **Sans elle** : Keystone garde sa propre liste de clients, saisie deux fois et divergente de celle de Modulus ; la reprise
    des clients existants se fait à la main.

- **M-4** (DMO-1 de Vector, pièces de rechange). **Envoyée le 1er déc. 2026** (« validé » du propriétaire du même jour) :
  entrée OUVERTE du `REQUESTS.md` de Matrix, https://github.com/Yhumiii27/Matrix/pull/115.
  - **Demande** : (1) appliquer la publication `modulus.pub_commandes_pieces` d'après la requête de référence
    `PUB_COMMANDES_PIECES` de `src/server/publications/definitions.ts` (21 colonnes, une ligne par article d'une commande de
    pièces de rechange, **sans prix, coût, marge ni remise**) ; (2) lien `vector_app` → `modulus.pub_commandes_pieces`, nature
    `lecture` ; (3) la publication `modulus.pub_configurations_vendues` a désormais un filtre `WHERE d.kind = 'machines'` (même
    liste de colonnes) : la reprendre d'après la requête de référence.
  - **Pourquoi** : Vector rapproche ses demandes d'expédition de pièces de rechange des commandes faites dans Modulus (D-3 de
    Vector) et contrôle l'affaire, l'offre et le numéro de projet.
  - **Sans elle** : Vector ne contrôle l'affaire et l'offre que par leur forme ; une commande de pièces resterait visible de
    Keystone comme une configuration vendue (sans le filtre).

- **M-5** (contrat « tâches et approbations » v1 de Norma 2.4, décision TA-1 à TA-16 du propriétaire du 27 nov. 2026).
  **Brouillon, non envoyé** (attend le « validé » du propriétaire).
  - **Demande** : (1) appliquer la publication `modulus.pub_taches` d'après la requête de référence `PUB_TACHES` de
    `src/server/publications/definitions.ts` (24 colonnes du contrat `norma/contrats/taches-v1.md` § 2, dans l'ordre ; lit la
    table `modulus.published_tasks`, migration `0005_published_tasks` ; titres neutres, sans prix, coût, marge ni remise) ;
    (2) lien `matrix_app` → `modulus.pub_taches`, nature `lecture`, pour la réunion `matrix.pub_taches`
    (`infra/postgres/partage/97-matrix-taches.sql`) ; (3) lien `modulus_app` → `matrix.pub_taches`, nature `lecture`, pour
    « Mes tâches » et « Mes approbations » de Modulus ; (4) le lien `modulus_app` → `clavis.pub_acces` (lecture, M-1) sert aussi
    à résoudre les rôles en personnes destinataires (aucun nouveau droit).
  - **Pourquoi** : « Mes tâches » et « Mes approbations » de chaque outil montrent toutes les tâches de la personne, revues
    d'offre, grilles de prix et versions à publier de Modulus comprises (TA-16).
  - **Sans elle** : les tâches de Modulus n'apparaissent que dans Modulus ; la source « modulus » reste « absente » dans
    `matrix.pub_taches_sources`.

## Vector

- **DV-1** (DMO-1). **Envoyée le 1er déc. 2026** (« validé » du propriétaire du même jour) : entrée OUVERTE du
  `REQUESTS.md` de Vector, https://github.com/Yhumiii27/Vector/pull/8.
  - **Demande** : un point d'entrée `POST /api/v1/shipment-requests` (clé d'un client d'API de Vector en `Authorization:
    Bearer`, et / ou signature `X-Modulus-Timestamp` + `X-Modulus-Signature: v1=<hex HMAC-SHA256(secret, "<horodatage>." +
    corps)>`, convention de la suite) qui crée une demande d'expédition d'origine `spare_part` en brouillon (ou soumise, au
    choix de Vector) avec les contrôles de Vector (`requestOriginCheck`), et qui **rejoue** : même `sourceRef` (ou même en-tête
    `Idempotency-Key`) → la demande déjà créée. Réponse `201 { "ref": "<réf. de la demande>" }` (`200` au rejeu) ; un refus
    `4xx` avec un code (`chrono_number_taken`, `invalid_site`…). Corps envoyé par Modulus (`ShipmentRequestPayload`,
    `src/domain/spare-parts.ts`) : `sourceRef` (`modulus:CV-AAAA-NNNN`), `origin` (`spare_part`), `title`, `modulusDeal`
    (`AF-AAAA-NNNN`), `modulusOffer` (lettre), `orderRef` (n° de commande du client), `chronoNumber` (`ABC-123`), `customer`
    (`code`, `name`), `to` (`siteCode`, `name`, `country`, `city`), `orderedOn`, `neededOn`, `description` (une ligne par
    article) et `items` (`line`, `article`, `designation`, `quantity`, `unit`). **Jamais de prix** : la valeur déclarée en douane
    reste à Vector (question DMO-1-b). Le site de départ, les dates de mise à disposition et le colisage sont complétés dans
    Vector.
  - **Pourquoi** : DMO-1 § 3 ; Modulus a construit la file d'envoi (`src/server/integrations/vector/outbox.ts`, tâche
    `vector-outbox`, `MODULUS_VECTOR` off | simulation | api) et attend ce point d'entrée.
  - **Sans elle** : `MODULUS_VECTOR` reste à `off` ou `simulation` ; la demande d'expédition d'une commande de pièces se saisit
    à la main dans Vector (affaire, offre et numéro contrôlés par leur forme seulement), en s'aidant de `modulus.pub_commandes_pieces`.

## Keystone

- **K-1** : une vue des prix d'achat des articles (dernier prix, date, fournisseur) et des taux horaires, pour le budget
  calculé (D-7).
- **K-2** : une vue du coût réel par projet et par poste, et des options livrées, à la clôture (D-9).
- **K-3** : la transition du catalogue (spec 05 § 4) : lecture du catalogue dans Modulus, écran du catalogue en lecture
  seule avec lien vers Modulus, création du projet depuis une configuration vendue.
- **K-4** (réponse D-16 : Modulus est le CRM du groupe et fournit la liste des clients à Keystone). **Envoyée le 30 nov.
  2026** (« validé » du propriétaire du même jour) : entrée OUVERTE du `REQUESTS.md` de Keystone,
  https://github.com/Yhumiii27/Keystone/pull/94.
  - **Demande** : lire les clients dans `modulus.pub_clients` (contrat `docs/spec/07-crm.md` § 5) au lieu de les saisir —
    la table `clients` de Keystone devient un miroir écrit par son connecteur seulement (rapprochement par `code3`, puis par
    nom ; le `code` de Modulus en colonne de plus) ; l'écran de saisie des clients passe en lecture seule avec un lien vers la
    fiche Modulus ; un nouveau client se crée dans Modulus ; à la commande, le projet prend le client de la configuration
    vendue (`modulus.pub_configurations_vendues`). Transition « une seule source par objet » : Keystone fait foi jusqu'à la
    reprise unique de ses clients par Modulus, Modulus ensuite (spec 07 § 6, comme la transition du catalogue, spec 05 § 4).
  - **Pourquoi** : réponse D-16 du propriétaire ; éviter deux listes de clients.
  - **Sans elle** : deux listes de clients, et les clients créés dans Modulus (prospects devenus clients) inconnus de Keystone
    jusqu'à une saisie manuelle.
  - **Note sur la démonstration** : les projets de démonstration de Keystone cités par les configurations vendues de Modulus
    (`ALP-021`, `QFR-015`, `DRR-009`, `TTR-017`, `PRS-038`, `EWA-051`, `HLT-026`, `WSA-044`, `NDC-031`) y ont des clients du
    prototype (« Port authority »…) ; une fois K-4 faite, les clients de ces projets viendraient du registre fictif de Modulus
    (`src/server/db/seed/crm-demo.ts`).

## Arche

- **A-1** : lire le catalogue dans `modulus.pub_catalogue_machines` et `pub_catalogue_options` au lieu de Keystone.
- **A-2** : à l'ouverture d'un CAPEX, une option absente du catalogue ouvre une demande de cotation envoyée par l'API de
  Modulus ; la réponse se lit dans `modulus.pub_cotations` (remplace K-02).
