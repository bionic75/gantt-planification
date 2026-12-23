# Affectation : statuts « En attente » / « Confirmé » Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Dans la fenêtre « Affecter des ressources » d'un déploiement SAMU, chaque case d'un expert passe par trois états : libre (état d'origine) → « En attente » (sablier, planification inchangée) → « Confirmé » (planification en « 2 - 9 » avec maillon, verrouillée). On libère depuis la même fenêtre, ce qui remet la case en « 2 - 2 ».

**Architecture:** colonne `statut` sur `AffectationAssignmentDay` : `attente`, `confirme`, `herite`. L'état d'origine (Disponible / Activité ANS ce jour-là / Déjà sur ce SAMU) reste calculé à chaque ouverture par `affComputeAvailability`. `attente` : rien n'est écrit, la case de planification garde son état d'origine et reçoit un sablier. `confirme` : la planification reçoit available `2` + activity `9` (code « Événement » de la PR #298), liée à l'événement de l'étape, verrouillée comme les autres cellules 9. `herite` : journées enregistrées avant cette fonction, déjà en « 2 - 3 » ; elles ne changent pas.

**Tech Stack:** Express + Prisma (schémas sqlite/mysql/postgresql + migrations), Vue 3, Vitest, Cucumber/Playwright.

**Spec:** demandes utilisateur du 2026-12-23 (conversation) ; décisions : 3 statuts libre / en attente / confirmé ; « en attente » = sablier seulement ; « confirmé » = 2-9 + maillon ; libération par l'outil d'affectation → 2-2.

## Global Constraints

- Interface en français ; commits normaux terminés par `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>` ; PR terminée par `🤖 Generated with [Claude Code](https://claude.com/claude-code)`.
- Jamais de push direct sur `main` : branche `feat/affectation-statuts` (worktree `/Users/nicolasbillaude/Developer/gantt-wt-statuts`). **Dépend de la PR #298** (code 9, `ACTIVITE_EVENEMENT`, verrou serveur `MESSAGE_CELLULE_EVENEMENT`, lien événement) : la branche part de `feat/evenement-planification` ; la PR de cette fonction cible `main` après la fusion de #298 (ou cible la branche de #298 en attendant). Pas de fusion/version sans demande explicite.
- Droits : administrateur et chef de projet **du déploiement** seulement (`requireAffectationAccess`, `affectation.routes.ts:53`, déjà en place) ; vérifier que la fenêtre s'ouvre aussi pour le chef de projet.
- Règles inchangées : au plus `needed` ressources par jour (tous statuts comptent), cases bloquées (Indisponible, Congés, Autre SAMU, ANS pour non-administrateur), week-ends compris.
- Node : `source ~/.nvm/nvm.sh; nvm use 22.23`. Pas de `npm run db:schemas`. Après `npm ci --ignore-scripts` : `npm rebuild` puis `npm run db:generate`. Le cwd Bash se réinitialise : toujours `cd` d'abord. `sed -i` macOS : utiliser Python. Libellés d'étapes Cucumber sans parenthèses.

## Review Focus

- `confirme` → libre : la cellule revient à « 2 - 2 » (jamais « 2 - 3 »), maillon retiré ; une cellule d'un autre SAMU ou ANS n'est jamais écrasée.
- `attente` n'écrit rien : planification identique avant/après ; sablier visible ; sablier absent dès que la journée est confirmée ou libérée.
- Journée `confirme` : modification manuelle de la cellule refusée (409 existant), alerte au clic, infobulle = événement de l'étape.
- Étape sans événement lié (création de l'événement à la confirmation, ou refus clair) : pas de cellule 9 orpheline.
- Appel API sans `statuses` (anciens appels, e2e existants) : journées `herite`, comportement actuel inchangé.
- Plafond par jour : `attente` et `confirme` occupent une place.
- Journées `herite` : affichées comme confirmées « 2 - 3 » ; leur retrait les remet en « 2 - 2 » comme aujourd'hui.

---

### Task 1: Colonne `statut` + migrations

**Files:**

- Modify: `backend/prisma/schema.base.prisma` (model `AffectationAssignmentDay`, ~l.37) et `backend/prisma/{sqlite,mysql,postgresql}/schema.prisma`
- Create: migration `20261223100000_affectation_statut_journee` dans chacun des 3 dossiers `migrations/` (copier le format de `20261222120000_chef_de_projet`) ; `schema.snapshot.prisma` mis à jour si présent

**Interfaces:**

- Produces: `statut String @default("herite")` ; `export const STATUTS_JOURNEE = ['attente', 'confirme', 'herite'] as const; export type StatutJournee = (typeof STATUTS_JOURNEE)[number]` dans `affectation.service.ts`.

- [ ] **Step 1:** ajouter la colonne aux 4 schémas, écrire les 3 migrations (lignes existantes = `herite`).
- [ ] **Step 2:** `cd backend && npm run db:generate && npm run typecheck:back` ; Expected: sans erreur.
- [ ] **Step 3:** commit `feat(affectation): colonne statut sur les journées d'affectation`.

### Task 2: Service — statuts, écriture en 2-9, libération en 2-2

**Files:**

- Modify: `backend/src/modules/affectation/affectation.service.ts` (`affLoadAssignmentDays` l.245, `affJoursEtape` l.929, `affInscrirePlanification` l.948, `setAssignmentDays` l.1044, `affRowToJson` l.489/508, `writeStagePlanning` l.1820, `affResetPlanning` l.1578) ; événement de l'étape : `affStageEvents` l.1304 / `affSyncStageFromEvents` l.1365
- Test: `backend/src/modules/affectation/__tests__/affectation-statuts.test.ts` (nouveau, calqué sur les tests d'affectation existants)

**Interfaces:**

- Consumes: Task 1 ; `ACTIVITE_EVENEMENT` (`schedule.service.ts:18`).
- Produces:
    - `setAssignmentDays(projectId, stage, rawDays, auteur, statuses?: Record<string, Record<string, 'attente' | 'confirme'>>)` — `statuses[date][String(resourceId)]` ; absent ⇒ `herite` ; autre valeur ⇒ `HttpError(400, 'Statut invalide')` ; retourne aussi `statuses: Record<string, Record<number, StatutJournee>>`.
    - `affLoadAssignmentStatuts(): Promise<Record<number, Record<string, Record<string, Record<number, StatutJournee>>>>>` (projet → étape → date → ressource → statut).
    - JSON projet : `assignment_status` à côté de `assignment_days`.
    - `affJoursEtape(projectId, stageKey, per, statuts?: StatutJournee[])` : filtre optionnel par statut.

- [ ] **Step 1 (RED):** tests : (a) `attente` ⇒ aucune cellule `schedule_data` modifiée ; (b) `confirme` ⇒ available `2` + activity `9` + localisation du SAMU, l'expert listé dans les participants de l'événement de l'étape (lien dérivé de `config.participantIds`, comme #298) ; (c) `attente`→`confirme` ⇒ cellule en 2-9 ; (d) `confirme`→libre ⇒ activity `2` (2-2), localisation effacée, participant retiré de l'événement, cellule d'un autre SAMU intacte ; (e) sans `statuses` ⇒ `herite`, écriture « 2 - 3 » comme avant ; (f) statut inconnu ⇒ 400 ; (g) plafond compté avec `attente`.
- [ ] **Step 2:** `cd backend && npx vitest run --config vitest.config.ts src/modules/affectation/__tests__/affectation-statuts.test.ts` ; Expected: FAIL.
- [ ] **Step 3:** persister `statut` ; pour `confirme` écrire activity `9` (au lieu de la valeur de `AFF_STAGE_ACTIVITY`) en passant par le même chemin d'écriture que les cellules d'événement de #298 (contourne le verrou 409, réservé aux écritures venant de la planification manuelle) ; ajouter l'expert aux participants de l'événement de l'étape (créer l'événement via `createActivityEvent` s'il n'existe pas) ; à la libération d'une journée `confirme` (ou passage `confirme`→`attente`) remettre la cellule en 2-2 via `affResetPlanning` adapté au code 9, et retirer le participant de l'événement si plus aucune journée confirmée. `attente` : aucun accès à `schedule_data`. `herite` : comportement actuel.
- [ ] **Step 4:** `affRowToJson` + `affLoadAssignmentStatuts` + `assignment_status`.
- [ ] **Step 5:** test PASS, puis `cd backend && npx vitest run --config vitest.config.ts` (suite complète) ; Expected: vert.
- [ ] **Step 6:** commit `feat(affectation): statuts en attente / confirmé, confirmation en 2-9 et libération en 2-2`.

### Task 3: Contrôleur et API

**Files:**

- Modify: `backend/src/modules/affectation/affectation.controller.ts` (`setAssignmentDays`), `frontend/src/api/affectation.ts` (`enregistrerJournees` l.326 ; type `Deploiement`)
- Test: ajouts dans `affectation-statuts.test.ts` via `PUT /api/affectation/projects/:id/assignment-days/:stage`

**Interfaces:**

- Produces: corps `{ days, statuses? }` ; réponse `{ resource_ids, assignment_days, assignment_status }` ; front `enregistrerJournees(id, etape, days, statuses?)`, `Deploiement.assignment_status?: Record<string, Record<string, Record<number, 'attente' | 'confirme' | 'herite'>>>`.

- [ ] **Step 1 (RED):** chef de projet du déploiement → 200 avec `statuses` ; utilisateur sans droit → 403 ; corps sans `statuses` → 200.
- [ ] **Step 2:** transmettre `req.body.statuses`, renvoyer `assignment_status` ; typer l'API.
- [ ] **Step 3:** tests backend + `npm run typecheck` (frontend) ; commit `feat(affectation): API des statuts de journées`.

### Task 4: Fenêtre « Affecter des ressources » — cycle à trois états

**Files:**

- Modify: `frontend/src/ilots/affectation/planning/FenetreAffectation.vue` (`jours`, `caseJour`, `basculerJour`, `toutLaLigne`, `enregistrer`, template, CSS), `OngletPlanningAffectation.vue` si l'ouverture exclut le chef de projet
- Create: `frontend/src/ilots/affectation/planning/statutsJournee.ts` + `statutsJournee.test.ts`

**Interfaces:**

- Consumes: `Deploiement.assignment_status`, `enregistrerJournees(..., statuses)`.
- Produces dans `statutsJournee.ts` : `type StatutCase = 'attente' | 'confirme'` ; `suivant(actuel: StatutCase | null): StatutCase | null` (`null → 'attente' → 'confirme' → null`) ; `libelleStatut(s: StatutCase | null): string` (« En attente confirmation », « Confirmé », sinon `''`).

- [ ] **Step 1 (RED):** `statutsJournee.test.ts` : `suivant(null)==='attente'`, `suivant('attente')==='confirme'`, `suivant('confirme')===null`.
- [ ] **Step 2:** implémenter ; PASS.
- [ ] **Step 3:** remplacer `jours: Record<date, Set<id>>` par `Record<date, Map<id, StatutCase | 'herite'>>` ; clic = `suivant()` ; passage hors `null` refusé si plafond atteint ou `bloque()` ; retour à libre toujours permis ; `herite` affiché comme confirmé, renvoyé `herite` tant que la case n'est pas touchée, cycle depuis `herite` → libre. « tout » / « aucun » de ligne : `attente` / libre. Case `attente` : fond conservé de l'état d'origine + sablier vert ; `confirme` : fond vert + maillon ; l'infobulle indique toujours l'état d'origine (« Disponible », « Activité ANS ce jour-là », « Déjà sur ce SAMU dans la planification ») et le statut. Texte d'aide mis à jour (cycle ; « Confirmé » pose « 2 - 9 » avec maillon dans la planification, « Libérer » = revenir à 2-2).
- [ ] **Step 4:** `enregistrer` envoie `statuses` ; mettre à jour le magasin avec `assignment_status`.
- [ ] **Step 5:** vérifier l'accès du chef de projet à la fenêtre.
- [ ] **Step 6:** `cd frontend && npx vitest run` + `npm run typecheck` ; commit `feat(affectation): cycle en attente / confirmé dans la fenêtre d'affectation`.

### Task 5: Sablier dans la planification (+ légende)

**Files:**

- Modify: chargement des données de la grille (`frontend/src/ilots/planification/` + module backend `schedule`) pour fournir `enAttente` par cellule ; `GrillePlanification.vue` (sablier en haut à droite, `title="En attente de confirmation"`, sans gêner pastille d'astreinte ni maillon) ; `OngletPlanification.vue` (légende : « Sablier : en attente de confirmation »)
- Test: backend + `grille.ts`

**Interfaces:**

- Consumes: statuts (Task 2). Produces: `enAttente: boolean` par cellule (resource, date, demi-journées de la journée) = journée `attente` d'une étape de déploiement pour cette ressource ; faux dès que la journée est `confirme`/`herite` ou libérée.

- [ ] **Step 1 (RED):** backend : journée `attente` ⇒ listée ; `confirme`, libre ⇒ non listée. Front : cellule `enAttente` ⇒ icône présente.
- [ ] **Step 2:** implémenter la dérivation côté serveur et l'affichage ; légende.
- [ ] **Step 3:** suites backend + frontend, `typecheck:back`, `typecheck`, prettier/eslint ; commit `feat(planification): sablier sur les journées en attente de confirmation`.

### Task 6: e2e, vérification visuelle, PR

- [ ] **Step 1:** scénario e2e (`e2e/features/`) : le chef de projet met une case en attente (planification inchangée, sablier), confirme (2 - 9 + maillon, cellule non modifiable), libère (retour 2 - 2).
- [ ] **Step 2:** vérification visuelle sur instance de démo (3 états dans la fenêtre ; sablier et maillon dans l'onglet Planification ; chef de projet et administrateur).
- [ ] **Step 3:** pousser, ouvrir la PR, lire le CI ; ne pas fusionner.

## Rulings (à valider)

- Journées déjà enregistrées → `herite` : restent en « 2 - 3 », sans sablier ni maillon.
- « Confirmé » rattache l'expert à l'événement de l'étape (créé s'il manque) : c'est ce qui fournit le lien et l'infobulle du maillon ; la libération le retire.
- Les règles de blocage (ANS réservé à l'administrateur, etc.) s'appliquent dès « En attente ».
- Reste à trancher à l'exécution : que devient l'envoi actuel « report vers l'événement » (`emit('report')`) pour les journées en attente ; proposition : ne reporter que les journées confirmées.
