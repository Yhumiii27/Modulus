# Requêtes inter-applications
Format d'une entrée :
## [YYYY-MM-DD] <app demandeuse> → <cette app> — <titre court>
- Statut : OUVERTE | ACCEPTÉE | REFUSÉE | FAITE
- Demande : (quoi)
- Justification : (pourquoi, impact sur l'app demandeuse)
- Détails techniques : (tables, champs, types, endpoints, exemples)
- Validé par Guillaume le : (date)

> Boîte aux lettres de Modulus (Norma, `REGLES.md` § 3) : les autres outils y déposent leurs demandes à Modulus. En début de
> session, signaler au propriétaire les entrées OUVERTES ; ne les traiter qu'avec son accord. Les demandes de Modulus aux
> autres outils sont rédigées dans `docs/DEMANDES.md`.

## [2026-11-30] Vector → Modulus — DMO-1 · Offres et commandes de pièces de rechange : publication `modulus.pub_commandes_pieces` et création des demandes par l'API de Vector (D-3)
- Statut : FAITE (côté Modulus, 30 nov. 2026 ; « validé » du propriétaire du même jour : « validé pour traiter les demandes dans chaque outil »)
- Demande :
  1. Modulus fait l'offre de pièces de rechange (affaire `AF-AAAA-NNNN`, offre A, B…) puis enregistre la commande ;
  2. publier `modulus.pub_commandes_pieces` (requête de référence de Modulus, publication appliquée par Matrix) : une ligne par commande — affaire, lettre de l'offre, n° de commande du client, n° de projet du chrono, client, site de livraison, date souhaitée, état — et une ligne par article — article `ART-…`, quantité — **sans prix ni marge** ; lien Matrix `vector_app` → `modulus.pub_commandes_pieces`, nature `lecture` ;
  3. ensuite, à la commande, Modulus crée la demande d'expédition par l'API de Vector (`POST /api/v1/shipment-requests`, origine `spare_part`).
- Justification : réponse D-3 du propriétaire (30/11/2026) : une pièce de rechange passe par Modulus, qui fait l'offre ; la commande est passée puis expédiée par Vector ; la demande porte l'affaire Modulus, la lettre de l'offre, le n° de commande du client et un numéro de projet pris dans le chrono des projets, sans projet Keystone. Sans cette demande, affaire, offre et numéro de projet sont saisis à la main dans Vector (contrôlés par leur forme seulement).
- Détails techniques : brouillon DMO-1 de `docs/DEMANDES.md` du dépôt de Vector ; spec `docs/spec/01-demandes-expeditions.md` § 1.1 et `docs/spec/05-echanges.md` de Vector (`shipment_requests.project_source` = `chrono`, `modulus_deal_ref`, `modulus_offer_letter`). Vector publie en retour l'état de ses demandes dans `vector.pub_demandes` (colonnes `affaire_modulus`, `offre_modulus`, `commande_ref` en fin ; lien `modulus_app` → lecture demandé à Matrix le même jour, DM-3 de Vector). Variante à trancher avec Modulus : c'est Modulus qui réserve le numéro du chrono à la commande (DK-3 de Vector à Keystone : `POST /api/v1/project-numbers` ou `keystone.pub_reserver_numero_projet`) et Vector le lit dans `pub_commandes_pieces`. Les deux prix ne se mélangent jamais : rien de la publication ne porte de coût, de prix ni de marge.
- Validé par Guillaume le : 2026-11-30
- Réponse de Modulus (30 nov. 2026, branche `claude/dmo1`, `docs/DELIVERY-1.md` § 7) :
  1. **Affaire de pièces de rechange** : une affaire porte ce qu'elle vend (`deals.kind` = `machines` | `spare_parts`, cas 2 ou
     3, jamais le cas 1) ; ses lignes sont des articles `ART-…` avec quantité, unité, prix de vente unitaire et délai
     (`deal_parts`) ; l'offre A, B… les fige à l'envoi comme une offre de machines ; la commande enregistre le n° de commande
     du client, le **numéro de projet du chrono** (forme `ABC-123`, saisi à la commande, jamais un projet Keystone) et la date
     de besoin. Pas d'avenant : une autre commande est une nouvelle affaire.
  2. **`modulus.pub_commandes_pieces`** : requête de référence `PUB_COMMANDES_PIECES` (`src/server/publications/definitions.ts`,
     testée), **une ligne par article de la commande**, les faits de la commande répétés : `affaire_ref`, `offre`,
     `commande_ref` (CV-…), `ref_commande_client`, `numero_projet`, `client_code`, `client`, `site_livraison_code`,
     `site_livraison`, `pays_livraison`, `ville_livraison`, `date_souhaitee`, `commandee_le`, `ligne`, `article`,
     `designation`, `quantite`, `unite`, `statut` (`commandee` | `demande_creee` | `demande_refusee`), `demande_vector_ref`,
     `maj_le`. **Aucun prix, coût, marge ni remise** (testé). Une commande de pièces n'apparaît pas dans
     `pub_configurations_vendues` (Keystone n'en fait pas un projet). Reste à demander à Matrix : appliquer la publication et
     le lien `vector_app` → `modulus.pub_commandes_pieces` (lecture) — brouillon M-4 de `docs/DEMANDES.md`.
  3. **Création de la demande dans Vector** : à la commande, dans la même transaction, la demande est mise en file
     (`outbox`, cible `vector`, contenu figé : `sourceRef` = `modulus:<CV-…>`, origine `spare_part`, affaire, offre, n° de
     commande du client, numéro du chrono, client, site de livraison, date de besoin, articles et quantités, sans prix). La
     tâche `vector-outbox` l'envoie selon `MODULUS_VECTOR` (`off` par défaut : elle attend ; `simulation` ; `api` :
     `POST <VECTOR_API_URL>/api/v1/shipment-requests`, jeton `VECTOR_API_TOKEN` et / ou signature `VECTOR_API_SECRET`,
     `Idempotency-Key`), avec reprises espacées ; un refus 4xx reste visible sur la configuration vendue et se renvoie à la main.
     **L'API de Vector n'a pas encore ce point d'entrée** : demande DV-1 de `docs/DEMANDES.md` (brouillon, à envoyer après
     « validé »).
  4. **Variante du chrono** : par défaut le numéro est saisi à la commande et contrôlé par sa forme ; quand Keystone aura la
     réservation (DK-3), Modulus pourra la demander à la commande (question DMO-1-a de `docs/DECISIONS.md`, non construit).
