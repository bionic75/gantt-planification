# Invitations Outlook des affectations : mise à jour et retrait des rendez-vous, plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Chaque invitation d'affectation envoyée depuis la Planification est un rendez-vous Outlook identifié de façon stable, mis à jour quand le bloc change et annulé quand il disparaît.

**Architecture:** Une table `assignment_invitations` mémorise les blocs de demi-journées invités (identifiant, version, organisateur). Une fonction pure `planifierInvitations` compare les blocs mémorisés aux changements en attente et produit des actions (nouveau, mise à jour, annulation, annulation d'une invitation ancienne). Le contrôleur d'envoi transforme les actions en courriels (`METHOD:REQUEST` / `CANCEL`, même `UID`, `SEQUENCE` + 1) mis en file, puis enregistre les blocs.

**Tech Stack:** Express + Prisma (3 fournisseurs), Vitest (tests serveur avec puits SMTP), Vue 3.

**Spec:** `docs/superpowers/specs/2026-12-03-invitations-affectations-design.md`

## Global Constraints

- Migration Prisma par `npm run db:migration -- <nom>` pour sqlite, postgresql, mysql ; relire les trois `migration.sql`.
- Profil RH exclu de l'envoi ; destinataires limités aux utilisateurs rattachés à la ressource (`isEmailOfResource`) : inchangé.
- Une demi-journée appartient à au plus un bloc actif d'un expert.
- Les invitations antérieures à cette version n'ont pas de bloc mémorisé : une suppression ou modification d'une demi-journée sans bloc garde le comportement actuel (courriel d'annulation à identifiant aléatoire, informatif), une modification envoie en plus une nouvelle invitation mémorisée.
- Textes en français, vocabulaire « courriel ».

## Review Focus

- Suppression d'une demi-journée au milieu d'un bloc de trois : le bloc d'origine garde la part la plus grande (mise à jour), l'autre part devient un nouveau rendez-vous. Test dans la tâche 2.
- Changement d'activité d'une seule demi-journée d'un bloc : le bloc d'origine est raccourci, la demi-journée change de rendez-vous. Test dans la tâche 2.
- Demi-journée ajoutée déjà invitée avec la même activité (double clic) : aucune action. Test dans la tâche 2.
- Envoi par une autre personne que l'organisateur d'origine : l'organisateur d'origine reste dans le fichier ICS. Test dans la tâche 4.
- Serveur dont le fuseau n'est pas Paris : les heures du rendez-vous restent celles de Paris. Test dans la tâche 1 (`TZ=UTC`).

---

### Task 1: Horaires indépendants du fuseau du serveur

**Files:**

- Modify: `backend/src/lib/ics.ts` (`formatDateICS`, `buildICS`)
- Test: `backend/tests/ics.test.ts`

**Interfaces:**

- Produces: `formatDateICS(dateStr: string, hours: number, minutes: number): string` : heure de Paris convertie en UTC (`YYYYMMDDTHHmm00Z`) quel que soit `process.env.TZ` ; `buildICS` ajoute `LAST-MODIFIED:<now>` après `DTSTAMP`.

- [ ] **Step 1: Write the failing tests** dans `ics.test.ts` : `formatDateICS('2027-06-01', 8, 0)` vaut `'20270601T060000Z'` (été), `formatDateICS('2027-01-15', 8, 0)` vaut `'20270115T070000Z'` (hiver), `formatDateICS('2027-03-28', 14, 0)` vaut `'20270328T120000Z'` (jour du changement d'heure, après 2 h) ; `buildICS(...)` contient une ligne `LAST-MODIFIED:`.
- [ ] **Step 2: Run** `cd backend && TZ=UTC npx vitest run tests/ics.test.ts` : Expected: FAIL (été et hiver décalés).
- [ ] **Step 3: Implement** `formatDateICS` : décalage de Paris à l'instant visé calculé avec `Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Paris', hourCycle: 'h23', … })` (deux itérations pour le changement d'heure), sans dépendre du fuseau du processus ; `buildICS` insère `LAST-MODIFIED:${now}`.
- [ ] **Step 4: Run** `TZ=UTC npx vitest run tests/ics.test.ts` puis sans `TZ` : Expected: PASS.
- [ ] **Step 5: Commit** « ICS : horaires de Paris indépendants du fuseau du serveur ».

### Task 2: Planificateur pur des invitations

**Files:**

- Create: `backend/src/modules/notifications/invitations-planification.ts`
- Test: `backend/tests/invitations-planification.test.ts`

**Interfaces:**

- Consumes: `groupContiguousAssignments` (`backend/src/lib/ics.ts`).
- Produces:

```ts
export interface Creneau {
    date: string;
    period: string;
}
export interface BlocMemorise {
    id: number;
    slots: Creneau[];
    activityCode: string;
    activity: string;
    location: string;
}
export interface Changement extends Creneau {
    actionType?: 'new' | 'modified' | 'deleted';
    activityCode: string;
    activity: string;
    location: string;
    oldActivityCode?: string | null;
    oldActivity?: string | null;
    oldLocation?: string | null;
}
export interface Groupe {
    activity: string;
    activityCode: string;
    location: string;
    slots: Creneau[];
}
export type ActionInvitation =
    | { type: 'nouveau'; groupe: Groupe }
    | { type: 'mise_a_jour'; blocId: number; groupe: Groupe }
    | { type: 'annulation'; blocId: number }
    | { type: 'annulation_ancienne'; creneau: Changement };
export function planifierInvitations(blocs: BlocMemorise[], changements: Changement[]): ActionInvitation[];
```

- [ ] **Step 1: Write the failing tests** (une demi-journée = `{date, period}` ; blocs et changements en littéraux) :
    1. aucun bloc, trois demi-journées contiguës nouvelles : une action `nouveau` à trois créneaux ;
    2. bloc de deux demi-journées, une nouvelle demi-journée contiguë de même activité : `mise_a_jour` du même `blocId` à trois créneaux ;
    3. suppression de la dernière demi-journée d'un bloc de deux : `mise_a_jour` à un créneau ;
    4. suppression de l'unique demi-journée d'un bloc : `annulation` du bloc ;
    5. suppression de la demi-journée du milieu d'un bloc de trois : `mise_a_jour` du bloc (part la plus grande) et un `nouveau` pour l'autre part ;
    6. modification d'activité d'une demi-journée d'un bloc de deux : `mise_a_jour` du bloc réduit à un créneau et `nouveau` pour la demi-journée à la nouvelle activité ;
    7. suppression d'une demi-journée sans bloc : `annulation_ancienne` ;
    8. modification d'une demi-journée sans bloc : `annulation_ancienne` et `nouveau` ;
    9. ajout d'une demi-journée déjà dans un bloc avec la même activité et le même lieu : aucune action ;
    10. un bloc non touché n'apparaît jamais dans les actions.
- [ ] **Step 2: Run** `cd backend && npx vitest run tests/invitations-planification.test.ts` : Expected: FAIL (module absent).
- [ ] **Step 3: Implement** `planifierInvitations` : retirer des blocs les demi-journées `deleted` et `modified` (par date et demi-journée) ; ajouter celles `new` et `modified` (nouvelle activité) ; regrouper par `groupContiguousAssignments` les demi-journées restantes des blocs touchés et les ajouts ; apparier chaque groupe à un bloc touché non encore utilisé (même `activityCode` d'abord, puis plus grand recoupement avec les demi-journées d'origine du bloc) : `mise_a_jour` si le contenu diffère, rien sinon ; groupe sans bloc : `nouveau` ; bloc touché non apparié : `annulation` ; demi-journée `deleted`/`modified` sans bloc : `annulation_ancienne`.
- [ ] **Step 4: Run** le même fichier : Expected: PASS (10 tests).
- [ ] **Step 5: Commit** « Invitations d'affectation : planificateur des blocs de rendez-vous ».

### Task 3: Table des invitations mémorisées

**Files:**

- Modify: `backend/prisma/schema.base.prisma`
- Create: migrations des trois fournisseurs (générées)

**Interfaces:**

- Produces: modèle Prisma `AssignmentInvitation` (`prisma.assignmentInvitation`), table `assignment_invitations` : `id Int @id @default(autoincrement())`, `resource_id Int`, `attendee_email String`, `attendee_name String`, `uid String @unique`, `sequence Int @default(0)`, `status String @default("active")` (`active` | `cancelled`), `activity_code String`, `activity String`, `location String`, `slots String` (JSON `[{date, period}]`), `organizer_id Int?`, `organizer_name String`, `organizer_email String`, `created_at`, `updated_at` (même syntaxe d'horodatage que les autres modèles), `@@index([resource_id, status])`, `@@map("assignment_invitations")`.

- [ ] **Step 1: Add the model** au schéma de base, sur le modèle de `AtelierRetroplanning`.
- [ ] **Step 2: Generate** `npm run db:migration -- ajout_invitations_affectations`, relire les trois `migration.sql`, puis `npm run db:generate`.
- [ ] **Step 3: Run** `cd backend && npx vitest run tests/notifications.test.ts` : Expected: PASS (démarrage du serveur : migrations appliquées).
- [ ] **Step 4: Commit** « Table des invitations d'affectation mémorisées ».

### Task 4: Envoi : rendez-vous stables, mise à jour, annulation

**Files:**

- Modify: `backend/src/modules/notifications/notifications.emails.ts` (remplace `buildAssignmentEmails`), `backend/src/modules/notifications/notifications.controller.ts` (`sendAssignmentEmails`)
- Create: `backend/src/modules/notifications/invitations-affectations.ts`
- Test: `backend/tests/notifications.test.ts`

**Interfaces:**

- Consumes: `planifierInvitations`, `BlocMemorise`, `Changement` (tâche 2) ; `prisma.assignmentInvitation` (tâche 3) ; `buildICS`, `buildInvitationHTML`, `enqueueEmail`.
- Produces:

```ts
export interface Organisateur {
    id: number | null;
    name: string;
    email: string;
}
export interface BilanInvitations {
    nouveaux: number;
    misesAJour: number;
    annulations: number;
    enfiles: number;
}
export async function envoyerInvitations(
    experts: any[],
    organisateur: Organisateur,
    batchId: string
): Promise<BilanInvitations>;
```

La réponse de `POST /api/send-assignment-emails` ajoute `nouveaux`, `misesAJour`, `annulations`.

- [ ] **Step 1: Write the failing tests** dans `notifications.test.ts` (puits SMTP, `createExpert`) :
    1. envoi de deux demi-journées contiguës : courriel `METHOD:REQUEST` avec `SEQUENCE:0` ; l'`UID` est lu dans le courriel ;
    2. second envoi ajoutant la demi-journée suivante : `METHOD:REQUEST`, **même `UID`**, `SEQUENCE:1`, réponse `{ misesAJour: 1 }` ;
    3. envoi supprimant les trois demi-journées : `METHOD:CANCEL`, **même `UID`**, `SEQUENCE:2`, `STATUS:CANCELLED`, réponse `{ annulations: 1 }` ;
    4. un nouveau bloc est envoyé avec l'organisateur en copie (en-tête `Cc:` contenant l'adresse de l'organisateur) ;
    5. un bloc créé par l'administrateur puis modifié par un autre compte garde l'adresse de l'organisateur d'origine dans `ORGANIZER` ;
    6. le test existant « invitations d'affectation mises en file » reste vert (une suppression sans bloc : annulation ancienne, `enqueued: 2`).
- [ ] **Step 2: Run** `cd backend && npx vitest run tests/notifications.test.ts -t "invitation"` : Expected: FAIL (identifiants aléatoires).
- [ ] **Step 3: Implement** `envoyerInvitations` : pour chaque expert autorisé, charger les blocs actifs (`resource_id`, `attendee_email`), appeler `planifierInvitations`, transformer chaque action en courriel (`nouveau` : `UID` aléatoire, `SEQUENCE:0`, organisateur connecté ; `mise_a_jour` : `UID` du bloc, `SEQUENCE` + 1, organisateur mémorisé ; `annulation` : `UID` du bloc, `SEQUENCE` + 1, `METHOD:CANCEL` ; `annulation_ancienne` : comportement actuel), mettre en file avec l'organisateur du bloc en copie (`ccEmails`) lorsqu'il diffère du destinataire, puis enregistrer ou mettre à jour le bloc (`slots`, `sequence`, `status`) **seulement si la mise en file a réussi**. Les corps HTML réutilisent `buildInvitationHTML` (`new`, `modified`, `cancelled`). `sendAssignmentEmails` appelle cette fonction et renvoie les compteurs ; `buildAssignmentEmails` est supprimée avec ses usages.
- [ ] **Step 4: Run** `npx vitest run tests/notifications.test.ts tests/ics.test.ts tests/invitations-planification.test.ts` puis la suite serveur complète : Expected: PASS.
- [ ] **Step 5: Commit** « Invitations d'affectation : rendez-vous stables mis à jour et annulés ».

### Task 5: Bilan à l'écran et aide

**Files:**

- Modify: `frontend/src/api/notifications.ts` (`ResultatInvitations`), `frontend/src/ilots/saisie/FenetreInvitations.vue`, `frontend/src/ilots/saisie/invitations.ts` (+ `.test.ts`), `frontend/pages/aide.html`

**Interfaces:**

- Consumes: champs `nouveaux`, `misesAJour`, `annulations` de la réponse (tâche 4).
- Produces: `detailEnvoi(r: { nouveaux?: number; misesAJour?: number; annulations?: number }): string` dans `invitations.ts` : « 2 nouveau(x), 1 mis à jour, 1 annulé » (parties à zéro omises, chaîne vide si tout est à zéro).

- [ ] **Step 1: Write the failing test** `detailEnvoi({ nouveaux: 2, misesAJour: 1, annulations: 1 })` renvoie `'2 nouveau(x), 1 mis à jour, 1 annulé'` ; `detailEnvoi({})` renvoie `''`.
- [ ] **Step 2: Run** `cd frontend && npx vitest run src/ilots/saisie/invitations.test.ts` : Expected: FAIL.
- [ ] **Step 3: Implement** `detailEnvoi`, l'ajouter au type `ResultatInvitations`, l'afficher dans le message de fin d'envoi de `FenetreInvitations.vue`, et compléter l'aide (paragraphe sur le retrait des rendez-vous, limite des invitations antérieures).
- [ ] **Step 4: Run** `npx vitest run`, `npx vue-tsc --noEmit -p tsconfig.json`, `npx prettier --check` : Expected: PASS.
- [ ] **Step 5: Commit** « Invitations d'affectation : bilan des mises à jour et annulations, aide ».
