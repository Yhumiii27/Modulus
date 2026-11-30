# 07 — Registre des clients (CRM)

Réponse du propriétaire à D-16 (30 novembre 2026, « autre ») : « Modulus doit être notre CRM, il tient donc toute la partie
commerciale et la liste des clients qu'il fournit à Keystone. » Modulus devient la **source des clients** de la suite ; Keystone
(et les autres outils) les lisent dans Modulus. La réponse D-17 (par défaut) est inchangée : le commercial saisit le besoin d'un
client qui n'a pas accès aux outils.

## 1. Client

- **Fiche** : code (stable, `[A-Z0-9-]`, formé du nom si on ne le saisit pas), nom, nature (filiale du groupe, site minier,
  client externe — D-3), segment de marché (mine à ciel ouvert, mine souterraine, carrière, travaux publics et tunnels,
  production d'explosifs, autre), pays (ISO 2), ville, chargé d'affaires (un utilisateur de Modulus), raison sociale, numéro de
  TVA, site web ; **code court** à trois majuscules (le `code3` sous lequel Keystone range ses clients et ses projets, gardé pour
  la transition) et, pour une filiale, son **code de filiale de Matrix** (`matrix.pub_filiales.code`). Origine de la fiche :
  créée dans Modulus, ou reprise de Keystone (§ 6).
- **Statut** : `prospect` tant qu'aucune commande n'est enregistrée ; la première commande le fait passer `client` dans la même
  transaction (journalisé) ; un client ne redevient jamais prospect. Un client connu avant Modulus peut être marqué client à la
  création ou en modification.
- **Archivage** : motif obligatoire, direction commerciale seulement, refusé tant qu'une affaire du client est en cours ; la
  fiche reste avec son historique, plus aucune modification ni nouvelle affaire ; rétablissement motivé. Jamais de suppression.
- **Sites** : code (unique pour le client), nom, nature (mine à ciel ouvert, mine souterraine, carrière, usine, dépôt, bureau),
  pays, ville ou région, altitude (un fait d'environnement que les questionnaires de cotation demandent) ; archivés avec motif,
  jamais pendant une affaire en cours livrée sur le site. Une affaire peut désigner le **site du client** livré
  (`deals.customer_site_id`) ; le site de livraison saisi reste le texte affiché.
- **Chiffres** (calculés à la lecture, jamais stockés) : affaires en cours, pipeline pondéré, affaires gagnées et leur montant,
  taux de réussite des affaires closes — avec les montants des seules affaires dont la personne voit les prix (U-2).

## 2. Contacts

Données professionnelles seulement (Norma § 3 et § 6 : aucune donnée personnelle hors de l'annuaire interne ; ici des
correspondants d'entreprises clientes) : nom, fonction, rôle dans la décision (décideur, technique, achats, exploitation, HSE,
autre), site éventuel, **e-mail professionnel**, **téléphone professionnel** (l'un des deux au moins), contact principal (un seul
par client). Jamais d'adresse personnelle, de date de naissance ni de numéro privé. Un contact qui quitte son entreprise est
archivé avec motif (il reste cité par le journal d'activité).

## 3. Journal d'activité

Appels, réunions, visites de site, e-mails, notes écrites : date (aujourd'hui ou avant), objet, texte saisi (affiché tel quel),
affaire et contact éventuels, **prochaine étape** et sa date (après l'entrée). Ajout seul (déclencheur, migration 0003) : une
correction est une nouvelle entrée. La prochaine étape d'un client est celle de sa dernière entrée ; elle est **en retard** quand
sa date est passée (calculé).

## 4. Droits

| Droit | Rôles |
| --- | --- |
| Voir le registre (fiches, sites, affaires) | tous les rôles de Modulus |
| Créer et modifier un client, ses sites et contacts ; noter une activité | commercial, direction commerciale |
| Archiver ou rétablir un client | direction commerciale |
| Voir les contacts et le journal d'activité | commercial, direction commerciale, direction générale, chiffreur |

Chaque Server Function (`src/features/crm/actions.ts`) refait ses contrôles côté serveur ; les formats sont des contraintes de
la base (migration 0002) : nature, segment, statut, codes, pays, TVA, e-mail, téléphone, site web, altitude, cohérence de
l'archivage et du chargé d'affaires.

## 5. Publication `modulus.pub_clients` (contrat)

Requête de référence : `PUB_CLIENTS` de `src/server/publications/definitions.ts` (testée sur la base de démonstration). Matrix
définit et applique la vue (M-18) ; aucune migration de Modulus ne la crée. Lecteurs demandés : `keystone_app` (puis, à la place
de `keystone.pub_clients`, `codex_app`, `cursus_app`, `vigie_app`, `matrix_app`).

Une ligne par client, prospects et clients archivés compris. Les quatre premières colonnes sont celles de
`keystone.pub_clients` (contrat D16 v1 + `filiale_code` de D21), dans le même ordre, pour que ses lecteurs basculent sans
changement ; les suivantes sont propres à Modulus. Une colonne publiée ne se retire ni ne se renomme ; une colonne nouvelle va
en fin.

| # | Colonne | Type | Contenu |
| --- | --- | --- | --- |
| 1 | `id` | uuid | identifiant stable de la fiche dans Modulus |
| 2 | `name` | text | nom du client |
| 3 | `code3` | text, nul | code court à trois majuscules (celui de Keystone), nul s'il n'en a pas |
| 4 | `filiale_code` | text, nul | code de la filiale dans Matrix, pour une filiale du groupe ; nul sinon |
| 5 | `code` | text | code du client dans Modulus (identifiant métier, ne change jamais) |
| 6 | `type` | text | `filiale` \| `site_minier` \| `externe` |
| 7 | `statut` | text | `prospect` \| `client` |
| 8 | `segment` | text | `open_pit` \| `underground` \| `quarry` \| `construction` \| `explosives` \| `other` |
| 9 | `pays` | text | code ISO 3166-1 alpha-2 |
| 10 | `ville` | text, nul | ville du siège |
| 11 | `sites` | jsonb | sites en service : `[{code, nom, type, pays, ville}]` |
| 12 | `archive_le` | timestamptz, nul | date d'archivage, nul pour un client actif |
| 13 | `maj_le` | timestamptz | dernière modification de la fiche ou de ses sites |

Jamais : un contact, un e-mail, un téléphone, une activité, un prix, un budget ou une marge (contrôlé par le test des
publications).

## 6. Transition depuis Keystone (une seule source par objet)

1. Matrix publie `modulus.pub_clients` (demande M-3) et déclare le lien de lecture `keystone_app` → `modulus.pub_clients`.
2. **Reprise unique** : Modulus lit `keystone.pub_clients` une fois (lien de lecture `modulus_app`, M-3) et crée, pour chaque
   client de Keystone absent du registre, une fiche `source = keystone` avec le même nom, `code3` et `filiale_code` (import
   journalisé, rejouable, rapproché par `code3` puis par nom) ; le registre fait foi dès cette reprise.
3. Keystone lit ses clients dans `modulus.pub_clients` (demande K-4) : sa table `clients` devient un miroir écrit par son
   connecteur seulement ; son écran de saisie des clients passe en lecture seule avec un lien vers la fiche Modulus ; un projet
   se rattache au client par `code3` (ou par `code` de Modulus, colonne à ajouter chez Keystone).
4. `keystone.pub_clients` reste tant qu'un lecteur en dépend (Codex, Cursus, Vigie, Matrix), puis Matrix la retire quand ils
   lisent `modulus.pub_clients` (mêmes quatre premières colonnes).
5. Pendant la transition, une seule source fait foi : Keystone jusqu'à la reprise (étape 2), Modulus ensuite.
