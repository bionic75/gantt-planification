# Ateliers métier : annulation et replanification — plan de mise en œuvre

**Goal:** une invitation envoyée est verrouillée ; elle s'annule ou se replanifie, et les destinataires sont prévenus.

**Architecture:** le détail de l'envoi en cours est conservé par jalon dans `lignes.envois` (JSON existant, pas de
migration). La logique d'envoi, d'annulation et de verrou vit dans un nouveau module serveur
`ateliers.invitations.ts` ; `ateliers.service.ts` garde le rétroplanning. La fenêtre d'invitation a deux états :
saisie, et lecture seule d'une invitation envoyée.

**Tech Stack:** Express, Prisma, Vue 3, Vitest (serveur : serveur réel + puits SMTP ; écran : Vue Test Utils).

**Spec:** `docs/superpowers/specs/2026-11-30-invitations-ateliers-design.md`

**Exécution:** dans la session (executing-plans), relecture indépendante à la fin. Pas de commit sans demande.

## Global Constraints

- Mode de replanification : constante `MODE_REPLANIFICATION = 'mise_a_jour'` ; l'autre valeur est `'annulation'`.
- Les deux modes : invitation envoyée d'abord, annulation ensuite. Échec de la première : rien ne change. Échec de la
  seconde : mise à jour enregistrée, adresses renvoyées dans `nonPrevenus`.
- Invitation ancienne : UID `atelier-<id>-<jalon>@planning-ans`, séquence 0.
- Nouvelle invitation après annulation : UID jamais réutilisé.
- Annulation et replanification : `requireAdmin`, journalisées.
- Interface en français.

## Review Focus

- Enregistrer le rétroplanning avec un formulaire périmé (date différente) : la date d'un jalon invité reste.
- Annuler puis réinviter : nouvel UID.
- Destinataire identique à la casse près : conservé, pas « retiré ».
- Invitation ancienne sans destinataire enregistré : annulation refusée avec un message qui dit quoi faire.
- Réunion passée : ne bloque pas la suppression du rétroplanning.

### Task 1: Calendrier et décision de replanification

**Files:** Create `backend/src/modules/affectation/ateliers.invitations.ts` ; Modify `ateliers.service.ts` (`inviteIcs`) ;
Test `backend/tests/ateliers-replanification.test.ts`.

**Produces:**

- `inviteIcs(e)` accepte `method?: 'REQUEST' | 'CANCEL'` et `sequence?: number`.
- `MODE_REPLANIFICATION: ModeReplanification`
- `planReplanification(mode, ancien: {uid, sequence, to}, nouveaux: string[], nouvelUid: string)
: {uid, sequence, annules: string[]}`

- [ ] Tests : mode `mise_a_jour` → même uid, séquence + 1, `annules` = retirés (casse ignorée) ; mode `annulation` →
      `nouvelUid`, séquence 0, `annules` = tous les anciens ; `inviteIcs` CANCEL → `METHOD:CANCEL`, `STATUS:CANCELLED`,
      `SEQUENCE:2`. Les voir échouer, écrire le code, les voir passer.

### Task 2: Envoi, annulation, replanification, verrous (serveur)

**Files:** Modify `ateliers.invitations.ts`, `ateliers.service.ts`, `ateliers.controller.ts`,
`affectation.routes.ts`, `sondages.service.ts` ; Test `backend/tests/ateliers-invitations.test.ts`.

**Produces:**

- `Envoi = {uid, sequence, organisateur_id, organisateur, userIds, emails, to, teams, jour, heure, heure_fin, subject,
message, sent_at}` dans `lignes.envois[jalon]` ; `lignes.invites[jalon]` conservé (date d'envoi).
- `POST /affectation/ateliers/:id/invitation/:ligne` : refus si déjà invité.
- `PUT  /affectation/ateliers/:id/invitation/:ligne` : corps `CorpsInvitation` + `jour`, `heure` →
  `{sent, annules, nonPrevenus}`.
- `POST /affectation/ateliers/:id/invitation/:ligne/annulation` : corps `{message}` → `{sent}`.

- [ ] Tests HTTP : cycle envoi → second envoi refusé → enregistrement avec autre date ignoré → clôture et réouverture
      de sondage refusées → suppression et réduction refusées → replanification (courriel REQUEST même UID `SEQUENCE:1`,
      CANCEL au retiré, tableau suivi) → annulation (`METHOD:CANCEL`, état effacé, date conservée) → nouvel envoi, autre
      UID ; invitation ancienne (état écrit en base sans `envois`) annulée avec l'UID reconstitué ; échec SMTP → état
      inchangé ; utilisateur non administrateur → 403.
- [ ] Code ; tests verts ; `npm run routes` ; `npm run typecheck:back` ; suite serveur complète.

### Task 3: Écran

**Files:** Modify `frontend/src/api/ateliers.ts`, `FenetreInvitation.vue`, `OngletAteliers.vue`, `ateliers.ts`,
`ateliers.css`, `frontend/pages/aide.html` si une rubrique décrit l'invitation ; Test
`frontend/src/ilots/affectation/ateliers/FenetreInvitation.test.ts`.

**Produces:** `apiAteliers.replanifier(id, ligne, corps)`, `apiAteliers.annulerInvitation(id, ligne, message)`,
prop `envoye?: Envoi & {ancien?: boolean}` de `FenetreInvitation`.

- [ ] Tests : invitation envoyée → champs désactivés, pas de « Envoyer l’invitation », boutons « Fermer », « Annuler
      le rendez-vous », « Replanifier » ; « Replanifier » → champs actifs dont jour et début, « Envoyer la mise à jour »
      appelle `replanifier` ; annulation confirmée appelle `annulerInvitation` ; invitation ancienne → avertissement ;
      tableau : date et heure désactivées pour un jalon invité.
- [ ] Code ; tests écran ; `npm run typecheck:front` ; `npm run lint` ; `npm run format:check`.

### Task 4: Vérification dans le navigateur et relecture

- [ ] Application lancée sur une base d'essai neuve avec un puits SMTP local (jamais la copie de production) :
      parcours complet à l'écran.
- [ ] Relecture indépendante du diff, correction des points importants.
