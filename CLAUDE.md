@norma/REGLES.md

Les règles ci-dessus sont celles de toute la suite (copie versionnée de `Yhumiii27/Norma`, `norma/VERSION`) : elles se
changent dans Norma, jamais ici. Ce qui suit est propre à Modulus.

# Modulus — instructions for Claude sessions

Modulus is the group's tool for the **sales and estimating department**: the standard machine catalogue (versions,
options, compatibility rules), the ready-made BOM of each standard machine and option, the prices (cost budget for
Keystone, sale price for Arche and the customers), the deals and their offers, the **configuration sold** in each project
(frozen at the order) and the options developed for it, and the **know-how map** built from all of this (what we know how
to do, have done once, have only quoted, never did, or should avoid).

## Where the project stands

- **Delivery 0 (framing) is done** (24 Nov 2026): `docs/spec/00`–`06`, `docs/DECISIONS.md`, `docs/PLAN.md`, `docs/DEMANDES.md`
  (requests to Clavis, Matrix, Keystone, Arche — drafts until the owner's « validé »), `docs/DONNEES.md`.
- **Delivery 1 (platform and beta) is built** (25 Nov 2026, owner: « passer du stade de maquette au stade de beta »;
  `docs/DELIVERY-1.md`, `docs/SOCLE.md`): platform from Vector (itself Clavis `main`), PostgreSQL only, schema `modulus`
  (`src/server/db/schema/catalogue.ts`, `commerce.ts`; every column constrained); triggers of `drizzle/0001` keep a published
  machine version, a published price list, a **sent offer** and a **sold configuration** frozen and the journals append-only;
  pure rules in `src/domain/` (`configurator.ts`, `bom.ts`, `pricing.ts`, `offer.ts`, `review.ts`, `knowhow.ts`, `quotes.ts`,
  `working-days.ts`, `deals.ts`, `settings.ts`, `rights.ts`); everything computed on read by `src/server/commerce/world.ts`
  (`loadModulus`; pages through `src/server/dal/world.ts`), shared writes `src/server/commerce/core.ts` (send an offer, order,
  amendment — also used by the demo seed); Server Functions `src/features/commerce/actions.ts`, side-panel forms `forms.tsx`;
  every screen of the mockup in `src/app/(app)/`; reference queries of the publications `src/server/publications/definitions.ts`
  (no `pub_` view in a migration); demo data set `MODULUS_SEED=demo` (`src/server/db/seed/demo.ts`, fictitious only).
  The mockup `maquette/index.html` stays as the validated reference, no longer served; the app shows a discreet « Bêta » mark.
- **CRM and fictitious data (owner, 30 Nov 2026; `docs/DELIVERY-1.md` § 6)**: D-16 « Modulus doit être notre CRM » — the
  customer register (`docs/spec/07-crm.md`: customers and prospects, sites, professional contacts, account manager, activity log
  append-only; `src/domain/crm.ts`, `src/features/crm/`, screens `/customers`), a prospect becomes a client at its first order;
  the list is given to Keystone through `modulus.pub_clients` (reference query; its first four columns are those of
  `keystone.pub_clients`; drafts M-3 and K-4). DATA-0 to DATA-10: the beta holds fictitious data only
  (`src/server/db/seed/crm-demo.ts`, `docs/DONNEES.md` § « Jeu de démonstration »).
- **Spare parts and Vector (DMO-1 of Vector, done on Modulus's side 30 Nov 2026; `docs/DELIVERY-1.md` § 7)**: a deal sells
  machines or spare parts (`deals.kind`; part lines `deal_parts`, frozen into the offer as `FrozenConfiguration.parts`; the
  order carries the chrono project number — reserved in Keystone before the order's transaction when `MODULUS_KEYSTONE_NUMBERS`
  is simulation | api (`src/server/integrations/keystone/project-numbers.ts`, `MODULUS_KEYSTONE_URL`, `MODULUS_KEYSTONE_KEY`;
  Keystone's DK-3, `docs/DELIVERY-1.md` § 8), typed when `off` (default) — and never a Keystone project; no amendment); reference
  query `modulus.pub_commandes_pieces` (one row per ordered part, **no price**; draft M-4 to Matrix); the order queues the
  creation of Vector's shipment request in the `outbox` (`src/domain/spare-parts.ts`, `src/server/integrations/vector/outbox.ts`,
  job `vector-outbox`, `MODULUS_VECTOR` off | simulation | api, `VECTOR_API_URL`, `VECTOR_API_TOKEN`, `VECTOR_API_SECRET`);
  Vector's endpoint does not exist yet (draft DV-1). Defaults DMO-1-a to DMO-1-e in `docs/DECISIONS.md` § 4 quater.
- **Top-up of an existing demo database** (1 Dec 2026, like Arche's): `npm run db:demo-topup` (`scripts/db-demo-topup.ts`,
  `src/server/db/seed/demo-topup.ts`) adds, in one transaction, only what later lots added to the demo data set and is missing —
  today the spare-parts deal AF-2026-0052 built by `seedSparePartsDeal` (`src/server/db/seed/spare-parts-demo.ts`, the same code as
  `seedDemo`), and the short codes `code3` of the demo customers (`src/server/db/seed/demo-code3.ts`, DMO-1-e decided 1 Dec 2026:
  a spare-parts order without one is refused; a code already given or an unknown customer is never touched); a part whose reference is taken is left as it is, counters are never lowered, a second run adds nothing, refused on a
  `production` seed. A later lot that adds demo data puts it in a shared function and adds its part to the top-up.
- **Tasks published to the suite** (contract taches-v1 of Norma 2.4, 3 Dec 2026; `docs/DELIVERY-1.md` § 8): projection
  `published_tasks` rewritten at the end of every `tx()` and by the job `tasks-projection` (`src/server/tasks/projection.ts`, types
  in `src/domain/tasks.ts`, recipients by role from `clavis.pub_acces`), reference query `pub_taches` (draft M-5); titles never carry
  a price, cost, margin or discount; a new task type comes from a rule Modulus already applies.
- **Common block, My tasks, My approvals** (Norma 2.4, 15 Dec 2026; `docs/DELIVERY-1.md` § 10): `BaseNav` under the ⌘K search
  (Home, My tasks, My approvals, My deals `/my/deals`, Catalogue), badges `baseCounts`; `matrix.pub_taches` read for the signed-in
  person by `src/server/integrations/matrix/tasks.ts` (`MODULUS_SUITE_TASKS` off | simulation | views), merged with Modulus's own
  `published_tasks` (`src/server/dal/tasks.ts`); pages `/my/tasks`, `/my/approvals`; « To handle » on the home. A source string may
  carry a final context (`'Open#fem'`) when Modulus's French differs from the charter's (`src/i18n/translate.ts`).
- **One-level sidebar, Norma 3.4** (16 Dec 2026, `norma/charte/COQUE.md` § 2 quater): fixed bar; common block, then `RailSections` —
  Commerce (`RailSection`), Know-how (one page: a `NavEntry`), Administration; « Standard machines » left the bar (the common
  block's « Catalogue », same page); the footer is the person alone, the beta mark is in the person's menu; `railProblem` is
  tested for every role in `src/components/app/shell/nav-model.test.ts` (9 rows).
- **Deployment** (`deploy/README.md`): one Coolify « Dockerfile » container behind Coolify's basic auth, `deploy/start.sh` with
  `MODULUS_SINGLE_CONTAINER=on` (migration, worker, server on 3800), `HEALTHCHECK` on `/api/health`; shared server of the Atrium suite:
  schema `modulus`, role `modulus_app` (still NOLOGIN until its password is set); the database and the host are never
  hard-coded (`DATABASE_URL`; `deploy/compose.shared.yaml` builds it from `ATRIUM_PG_HOST` / `ATRIUM_PG_DB`, defaults = the
  server's current names until Matrix renames it to `atrium-postgres` / `atrium`, `deploy/README.md`) — also for the direct install.
- Roles (`src/config/roles.ts`, U-1 + D-4 + D-15): sales, estimator, engineering, sales_director, general_management,
  portfolio_management, reader, admin — Clavis keys `Modulus.SalesDirector`… (request C-1). Budget and margin: `canSeeCosts`
  (D-15); a deal's sheet and prices: its team and the directions (`dealAccess`, U-2).
- Tests never drop a database (`src/test/db.ts` leaves its uniquely named database); never run `DROP DATABASE`.
- **Owner's answers** (Norma 3.0, `norma/REGLES.md` § 3): Modulus's questions live in Norma's `decisions/modulus.json`, shown
  on the single page « Suivi Atrium » https://claude.ai/artifact/Rs7kooJdowShdYUqNS8jQf; read the answers there (its database,
  collection `answers`, one document per question id) before each delivery and apply them to `docs/DECISIONS.md`. A new
  question for the owner is added to `decisions/modulus.json` in Norma. The former page "Décisions Modulus"
  (https://claude.ai/artifact/DW6ZKnFFgCdUBvD5G5946t) and `scripts/questionnaire/` are retired; its answers are taken over.
- The machine catalogue and machine standards now live in Keystone (`machine_catalogue_entries`, `machine_types` and
  related tables, view `keystone.pub_catalogue_machines`, contract K-01; answers to CAPEX machine needs `need_answers`,
  contract K-02). They move to Modulus (owner, 24 Nov 2026) through the transition of `docs/spec/05-echanges.md` § 4.

## Rules specific to Modulus

- Next.js 16 (read `node_modules/next/dist/docs/` before writing code), Drizzle, PostgreSQL only, Vitest. Checks:
  `npx next typegen && npm run typecheck && npm run lint && npm test && npm run norma:check`, `npm run build`, `npm run test:smoke`.
- **Two prices, never mixed.** The cost budget (internal) and the sale price are separate columns, separate rights and
  separate publications: Arche and any subsidiary-facing view never read a cost or a margin.
- **What was sold is frozen.** An offer version, once sent, and a configuration sold, once ordered, are immutable (database
  trigger); a change is a new version (amendment), traced.
- **Computed, never copied.** The BOM of a configuration, its prices and the know-how levels are computed from the
  catalogue, the BOM templates, the price lists and the project feedback; they are frozen only into an offer or a sale.
- Platform: copied from Clavis / Crucible as adapted (record the origin commit in `docs/SOCLE.md`); charte from
  `norma/charte` (import `@norma/charte/...`), never a local copy.
- **Logo, Norma 2.3.0** (owner, 25 Nov 2026; `norma/charte/COQUE.md` § 8 bis): the brand of the sidebar and of the top bar is the
  charter's `ToolLogo code="modulus"` (`@norma/charte/ds/ToolLogo`, 26 px, 20 px in the top bar), also on the pages outside the shell
  (sign-in…); the favicon is `src/app/icon.svg`, a copy of `norma/charte/logos/modulus.svg` (checked by `src/app/icon.test.ts`).
- **Atrium suite, Norma 3.1.0** (owner, 27 Nov 2026): the suite is called Atrium and no file names the former suite or the
  company (« the group », « the company »); the display cookie is `atrium-theme`, read by `getTheme` through `themeFromCookies`
  (the former name read as a fallback until Norma 4.0, only the new one written by the charter's toggle).
- Ports on the owner's Mac: **3800** (Modulus) and **3810** (tests).
- Commit messages in English.
