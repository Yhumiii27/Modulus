# Modulus — données à fournir

Le propriétaire fournira ces données plus tard (24 novembre 2026). Chaque fichier a un modèle CSV dans `docs/donnees/`
(séparateur `;`, UTF-8, une ligne d'exemple à remplacer). Un fichier Excel convient aussi s'il garde les mêmes colonnes. Les
fichiers réels ne vont pas dans Git s'ils contiennent des prix ou des noms de clients : ils se déposent dans Codex et leur
référence est notée ici.

| # | Donnée | Modèle | Qui la tient sans doute | Utile pour | Livraison | Remarque |
| --- | --- | --- | --- | --- | --- | --- |
| DATA-0 | Filiales du groupe et pays | `00-filiales-pays.csv` | direction / DSI | cas 1 et 2 (D-3), devises, sites | L1 | les filiales, zones et sites font foi dans Matrix (`matrix.pub_filiales`, `pub_sites`, décision M-08) : la liste se saisit dans le référentiel de Matrix, Modulus la lit |
| DATA-1 | Types de machines et machines standard | `01-machines-standard.csv` | ingénierie, commerce | catalogue | L2 | le catalogue actuel de Keystone est repris automatiquement : ne lister que ce qui manque ou diffère |
| DATA-2 | Caractéristiques techniques par type | `02-caracteristiques-par-type.csv` | ingénierie | configurateur, règles, savoir-faire | L2 | liste de départ de D-6 ; complétée au fil de l'eau (D-6) |
| DATA-3 | Options courantes | `03-options.csv` | ingénierie, commerce | catalogue, configurateur | L2 | catégories : capacité, automatisme, sécurité, environnement, confort, service, autre |
| DATA-4 | Règles entre options | `04-regles-options.csv` | ingénierie | configurateur | L2 | règles : `exclut`, `impose`, `obligatoire_si`, `une_parmi` |
| DATA-5 | BOM préfaites (machines et options) | `05-bom-standard.csv` | bureau d'études | budget calculé, BOM des projets | L2 | articles par leur code Keystone (D-5) ; une option s'écrit en delta |
| DATA-6 | Budgets par poste et taux horaires | `06-budgets-et-taux.csv` | chiffrage, finance | budget (D-7) | L2 | postes : matière, sous-traitance, heures ingénierie / atelier / chantier, frais ; préciser les taux horaires en vigueur |
| DATA-7 | Grilles de prix de vente | `07-grilles-de-prix.csv` | direction commerciale | prix de vente, remises (D-4) | L2 | en euros (D-14) ; validité datée |
| DATA-8 | Clients et prospects | `08-clients-et-prospects.csv` | commerce | registre des clients (D-3, D-16) | L3 | depuis D-16 (30 nov. 2026) Modulus tient le registre ; les clients de Keystone y sont repris une fois (spec 07 § 6) : ne lister que les prospects et les contacts commerciaux |
| DATA-9 | Affaires passées à reprendre | `09-affaires-passees.csv` | commerce, chiffrage, Keystone | savoir-faire (D-12), références | L6 | au minimum les projets livrés des 3 à 5 dernières années ; le coût réel peut venir de Keystone |
| DATA-10 | Questions de cotation | `10-questions-cotation.csv` | ingénierie | questionnaire type (D-10) | L4 | tronc commun proposé dans `docs/spec/03-cotation-options.md` § 2 ; questions propres à chaque type × catégorie |

## Réponse du 30 novembre 2026 : la bêta n'a que des données fictives

Le propriétaire a répondu pour DATA-0 à DATA-10 : « La beta ne doit avoir que des données fictives. Crée donc des données pour
une entreprise fictive. » Aucune donnée réelle n'entre dans la bêta ; les modèles ci-dessus servent plus tard, à la sortie de la
bêta (question D-23). Pour DATA-8, la réponse D-16 du même jour fait de Modulus la source des clients : les clients et
prospects se saisissent dans Modulus (et les clients de Keystone y sont repris une fois, `docs/spec/07-crm.md` § 6).

## Jeu de démonstration (`MODULUS_SEED=demo`)

Une entreprise fictive : **Orvane Industries**, groupe industriel qui conçoit et installe des unités de production (nom commun
au jeu de démonstration de tous les outils de la suite, décision du propriétaire du 30 nov. 2026, comme Arche ; le « groupe »
n’est pas nommé dans l’application), son ingénierie qui conçoit et vend des unités de fabrication, et ses clients. Aucune
filiale du jeu n’est décrite par une activité précise (décision du 30 nov. 2026). Tout est inventé : sociétés, sites, personnes
(adresses e-mail sur des domaines `.example`, numéros de téléphone en zéros, personnes de Modulus sur `demo.example`). Les villes et régions sont
réelles, les mines et carrières ne le sont pas. Fichiers : `src/server/db/seed/demo.ts` (catalogue, affaires, offres, ventes,
cotations, retours de projet) et `src/server/db/seed/crm-demo.ts` (registre des clients).

| Donnée | Volume | Remarque |
| --- | --- | --- |
| DATA-0 filiales | 6 filiales clientes, 6 pays | `APM` Atlas Process Maroc (MA) et `SAI` Sahel Agro Industries (SN) gardent les codes de la démonstration d'Arche ; `BOR` (CA), `AUS` (AU), `KWE` (ZA), `ELA` (CI) ; code de filiale de Matrix = code court |
| DATA-1 à DATA-7 catalogue, BOM, prix | 3 types (EMP, MEMU, SPUR), 6 machines et 11 versions, 11 options du catalogue et 2 spécifiques, 4 règles, BOM et deltas, budgets par poste, 4 grilles datées (2024–2027) | inchangé depuis la livraison 1 |
| DATA-8 clients et prospects | 16 clients (9 clients, 7 prospects, 1 archivé), 10 pays, 21 sites, 28 contacts professionnels (dont un archivé), 30 entrées du journal d'activité | mines desservies par une filiale (cas 2), clients directs (cas 3), prospects sans affaire |
| DATA-9 affaires passées | 18 affaires (2024–2026) des trois cas de vente, dont une de pièces de rechange (`AF-2026-0052`, commandée avec le numéro du chrono `VLD-112`, DMO-1), 16 offres, 10 configurations vendues (11 versions, un avenant), 4 retours de projet | projets liés aux codes de démonstration de Keystone : `ALP-021`, `QFR-015`, `DRR-009`, `TTR-017`, `PRS-038`, `EWA-051`, `HLT-026` (une unité fixe et trois unités mobiles, comme le projet de Keystone), `WSA-044`, `NDC-031` |
| DATA-10 questions de cotation | tronc commun et 5 familles type × catégorie, 7 demandes de cotation à tous les états | inchangé |

Besoins CAPEX à la forme d'Arche (`CPX-APM-2026-01/B01`, `CPX-SAI-2026-01/B01`…). Base existante : `npm run db:migrate`
applique les migrations 0002–0003 sans toucher aux données ; pour voir le nouveau jeu, la base de démonstration se recrée
(schéma vidé puis `MODULUS_SEED=demo`), opération d'exploitation à faire avec l'accord du propriétaire.

## Comment les transmettre

1. Remplir le modèle (ou un export de l'outil actuel avec les mêmes colonnes).
2. Le déposer dans Codex (ou le transmettre dans la session) en indiquant le numéro DATA-n.
3. Claude contrôle le fichier (colonnes, codes, doublons, articles inconnus de Keystone), signale les écarts, puis l'importe
   dans la livraison concernée par un import journalisé, rejouable.
