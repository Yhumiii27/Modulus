# Déploiement de Modulus (livraison 1, bêta)

Même cible qu'Arche, Crucible et Clavis : **une ressource Coolify « Dockerfile »** derrière l'authentification HTTP basique de
Coolify, sur le serveur PostgreSQL commun de la suite Atrium.

- Image : `Dockerfile` (racine). Elle démarre par `deploy/start.sh` ; avec `MODULUS_SINGLE_CONTAINER=on`, le conteneur applique les
  migrations (et le jeu de données d'un schéma vide, `MODULUS_SEED`), lance le worker en arrière-plan (sauvegardes, file d'envoi vers
  Codex simulée, déclaration à Matrix), puis le serveur web sur le port **3800**. `HEALTHCHECK` : `GET /api/health`.
- Base : serveur commun, schéma `modulus`, rôle `modulus_app`, sur le réseau Docker `coolify`. Modulus ne fixe ni le nom de la
  base ni l'hôte : il lit `DATABASE_URL`, `postgresql://modulus_app:<mot de passe>@<hôte>:5432/<base>`. Aujourd'hui (avant le
  renommage du serveur par Matrix) : la base et l'hôte gardent leurs noms actuels, ceux de la ressource PostgreSQL de Matrix. Le
  rôle existe mais reste `NOLOGIN` tant que son mot de passe n'est pas posé sur cette ressource (Matrix).
- **Renommage du serveur commun** (Norma 3.0, opération séparée de Matrix : base `atrium`, hôte `atrium-postgres`) : Modulus
  marche avant et après sans changement de code.
  - Ressource « Dockerfile » : remplacer, dans `DATABASE_URL`, l'hôte par `atrium-postgres` et la base par `atrium`, puis
    redéployer — seulement une fois l'opération annoncée faite par Matrix.
  - `deploy/compose.shared.yaml` : `DATABASE_URL` y est construite à partir de `ATRIUM_PG_HOST`, `ATRIUM_PG_DB` (et
    `ATRIUM_PG_PORT`, défaut `5432`) ; sans elles, les noms actuels du serveur (défauts du fichier, ou les anciennes variables
    `EPC2I_PG_HOST` / `EPC2I_PG_DB` si elles sont posées, lues pendant la transition seulement). Après l'opération : poser
    `ATRIUM_PG_HOST=atrium-postgres` et `ATRIUM_PG_DB=atrium` sur la ressource et redéployer. Le réseau suit de même
    `ATRIUM_DOCKER_NETWORK` (défaut `coolify`).
  - Installation directe : fichier `/etc/atrium/modulus.env` une fois le dossier renommé par Matrix (guide
    `docs/installation-directe.md` du dépôt Matrix), même `DATABASE_URL` à changer.
- Bêta : `MODULUS_SEED=demo` (données fictives), `MODULUS_AUTH=demo` (« Voir en tant que ») — **seulement derrière l'authentification
  basique de Coolify**, rien dans Modulus ne la remplace. `MODULUS_CLOCK=2026-11-24` fige la date du jeu de démonstration (facultatif).
- **Compléter la démo d'un serveur existant** (`npm run db:demo-topup`) : une base n'est remplie qu'une fois, à sa création ; un
  serveur de démonstration créé avant un lot n'a pas ce que ce lot ajoute au jeu de démonstration (aujourd'hui : l'affaire de
  pièces de rechange AF-2026-0052 de Veldspar Quarries, DMO-1, offre A envoyée, commandée avec le numéro de chrono VLD-112, sa
  demande d'expédition mise en file pour Vector ; et le code court `code3` des clients de démonstration, sans lequel une commande
  de pièces est refusée, DMO-1-e : les dix clients fictifs du jeu de démonstration et les cinq clients fictifs repris de Keystone
  sans code — Airport operator AIR, Facilities FAC, Highways agency HWY, Operations OPS, People ops PPL —, reconnus par leur nom
  et leur origine « Repris de Keystone »). Un code court n'est donné qu'à un client connu qui n'en a pas, et seulement si aucun
  autre client ne le porte ; chaque code donné laisse une ligne d'audit et une note dans le journal d'activité du client ; un code
  déjà renseigné et un client inconnu ne sont jamais touchés. La sortie liste chaque code (`added`, `already there`, `skipped: …`). Après le déploiement de la nouvelle version, une fois : Coolify › ressource
  Modulus › *Terminal* › conteneur de l'application › `npm run db:demo-topup`. La commande ajoute ce qui manque en une
  transaction, avec le même code que le jeu de démonstration, sans rien modifier ni supprimer (une affaire dont la référence est
  déjà prise est laissée telle quelle ; le compteur des affaires n'est jamais baissé), puis affiche ce qu'elle a ajouté. La
  relancer n'ajoute rien. Refusée sur une base créée avec `MODULUS_SEED=production`. Installation directe : la même commande dans
  le dossier de l'application, avec `DATABASE_URL` de `/etc/atrium/modulus.env` (aujourd'hui le dossier actuel du serveur).
- **Reprise unique des clients de Keystone** (D-22, `npm run clients:import-keystone`) : une fois, quand Matrix a publié
  `keystone.pub_clients` pour `modulus_app` (lien de lecture M-3), **avant** que Keystone ne passe `MODULUS_SOURCE=server`.
  Coolify › ressource Modulus › *Terminal* › conteneur de l'application :
  1. `npm run clients:import-keystone` — essai à blanc : affiche les clients à créer, ceux déjà connus de Modulus (jamais
     modifiés) et ceux ignorés avec la raison ; n'écrit rien. Lire les lignes « WARNING Keystone will not link it » : aligner
     le nom ou le `code3` de ces fiches dans Modulus avant de continuer.
  2. `npm run clients:import-keystone -- --apply` (ajouter `--country MA`… si les clients ne sont pas en France ; défaut `FR`,
     `keystone.pub_clients` ne publie pas le pays) — crée les clients manquants en une transaction (statut client, origine
     « Repris de Keystone », journal et audit), puis affiche le bilan. La relancer ne crée rien.
  Vue illisible (non publiée, droit manquant) : message clair, rien n'est écrit. Installation directe : la même commande dans le
  dossier de l'application, avec `DATABASE_URL` de `/etc/atrium/modulus.env` (aujourd'hui le dossier actuel du serveur).
- **Envoi des demandes d'expédition à Vector** (`MODULUS_VECTOR=api`, pièces de rechange, DMO-1) : Vector est lui aussi derrière
  l'authentification HTTP basique de l'hébergeur. Les identifiants de l'hôte se mettent dans l'adresse :
  `VECTOR_API_URL=https://<utilisateur>:<mot de passe>@<hôte de Vector>` (caractères spéciaux encodés : `@` → `%40`, `:` → `%3A`).
  Modulus les retire de l'adresse et les envoie en `Authorization: Basic …` ; l'en-tête `Authorization` étant pris par l'hôte,
  Modulus se prouve auprès de Vector par la **signature** seulement : poser `VECTOR_API_SECRET` (≥ 32 caractères, le secret donné
  par Vector) et **ne pas** poser `VECTOR_API_TOKEN` (refusé au démarrage avec une telle adresse). Les identifiants ne sont jamais
  journalisés ni affichés (masqués dans les erreurs gardées et dans l'état de la configuration vendue).
- **Numéro du chrono d'une commande de pièces réservé dans Keystone** (`MODULUS_KEYSTONE_NUMBERS=api`, DMO-1-a, DK-3 de Keystone) :
  `MODULUS_KEYSTONE_URL=https://<hôte de Keystone>` (derrière l'authentification basique de l'hébergeur :
  `https://<utilisateur>:<mot de passe>@<hôte>`, la clé part alors en `X-Api-Key`) et `MODULUS_KEYSTONE_KEY` = la clé de Modulus
  posée dans `PROJECT_NUMBERS_KEYS` de Keystone (`modulus=<clé>`, ≥ 16 caractères). Sans ces variables (`off`, défaut), le
  commercial saisit le numéro comme avant.
- Variante Docker Compose sur le serveur commun (installation directe ou Coolify « Docker Compose ») : `deploy/compose.shared.yaml`.

Variables (noms seulement ; toutes décrites dans `.env.example`) : `DATABASE_URL`, `MODULUS_SINGLE_CONTAINER`, `MODULUS_SEED`,
`MODULUS_AUTH`, `MODULUS_CLOCK`, puis, pour la connexion réelle par Clavis : `MODULUS_SESSION_SECRET`, `ENTRA_ISSUER`,
`ENTRA_CLIENT_ID`, `ENTRA_CLIENT_SECRET`, `ENTRA_REDIRECT_URI`, `MODULUS_ACCESS_FROM_CLAVIS` ; facultatives : `MODULUS_BACKUP_DIR`,
`MATRIX_URL`, `MATRIX_TOKEN`, `NEXT_PUBLIC_KEYSTONE_URL`, `NEXT_PUBLIC_CODEX_URL` (au build), `LOG_LEVEL`, `MODULUS_VECTOR`, `VECTOR_API_URL`, `VECTOR_API_SECRET`
(`VECTOR_API_TOKEN` seulement sans identifiants dans l'adresse), `MODULUS_KEYSTONE_NUMBERS`, `MODULUS_KEYSTONE_URL`, `MODULUS_KEYSTONE_KEY` ; pour
`deploy/compose.shared.yaml` seulement : `ATRIUM_PG_HOST`, `ATRIUM_PG_DB`, `ATRIUM_PG_PORT`, `ATRIUM_DOCKER_NETWORK`.
