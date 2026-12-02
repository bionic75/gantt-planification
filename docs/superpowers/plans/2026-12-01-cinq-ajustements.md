# Cinq ajustements — plan de mise en œuvre

**Goal:** livrer les cinq ajustements de la conception, sans migration de base.

**Architecture:** chaque point reste dans son module ; les règles nouvelles sont des fonctions ou constantes testables.

**Tech Stack:** Express, Prisma, Vue 3, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-01-cinq-ajustements-design.md`

**Exécution:** dans la session, relecture indépendante à la fin. Pas de commit avant la livraison.

## Global Constraints

- Dates pouvant précéder le début : `reunion_lancement`, `visite_ob`, `visite_metier`.
- 3 ressources par défaut : `vft`, `formation_utilisateurs`, `accompagnement` ; autres : 1.
- Interface en français.

## Review Focus

- Annulation à un destinataire retiré : l'organisateur toujours concerné n'est pas mis en copie de cette annulation.
- Invitation envoyée avant cette version : pas d'annulation envoyée à un organisateur qui n'avait rien reçu.
- Import d'un projet dont les seules dates sont des jalons : pas d'erreur.
- Début modifié alors que le cadrage commençait un autre jour : le cadrage ne bouge pas.
- Type d'événement apparu après un filtrage : affiché.

### Task 1: Organisateur en copie

**Files:** `ateliers.invitations.ts`, `FenetreInvitation.vue` ; Test `backend/tests/ateliers-invitations.test.ts`.

**Produces:** `Envoi.copie?: string | null` (adresse mise en copie à l'envoi).

- [ ] Tests HTTP : `Cc:` et `ATTENDEE` de l'organisateur à l'invitation ; pas de doublon s'il est destinataire ;
      annulation au retiré sans copie ; changement d'organisateur → ancien annulé ; invitation ancienne → pas
      d'annulation à `moi`.
- [ ] Code, tests verts.

### Task 2: Ressources par défaut et début du projet (serveur)

**Files:** `affectation.service.ts`, `asana.service.ts` ; Test `backend/tests/asana-debut-ressources.test.ts`.

**Produces:** `AFF_AVANT_DEBUT: string[]`.

- [ ] Tests : `sanitizeAffProject` accepte les trois rubriques avant le début, refuse VFT ; import → début = 2.7,
      jalon antérieur conservé, 3/3/3/1 ressources, réimport conserve 1 ; projet réduit à un jalon importé.
- [ ] Code, tests verts.

### Task 3: Fenêtre de déploiement et d'import

**Files:** `administration.ts`, `FenetreDeploiement.vue`, `FenetreImportAsana.vue` ; Test `administration.test.ts`.

**Produces:** `cadrageLie(f): boolean`, `debutProjetModifie(f, date, lie)`.

- [ ] Tests : `controler` ; date de début saisissable sur un projet Asana ; cadrage lié suit, non lié ne bouge pas.
- [ ] Code, tests verts.

### Task 4: Légende imprimée

**Files:** `impression.ts`, `impression.css` ; Test `impression.test.ts`.

- [ ] Tests : légende avec « Congés scolaires » et « Jours fériés » ; rubrique masquée → absente.
- [ ] Code, tests verts.

### Task 5: Filtre des types d'événements

**Files:** `planification/grille.ts`, `magasin.ts`, `OngletPlanification.vue`, `GrillePlanification.vue`,
`evenements.ts` (`typeId`) ; Test `grille.test.ts`.

**Produces:** `typesEvenements(dates): {cle, libelle}[]`, `filtrerTypes(dates, masques: Set<string>)`.

- [ ] Tests : liste des types ; « Autres événements » ; dates de fichiers toujours gardées ; type inconnu affiché.
- [ ] Code, tests verts.

### Task 6: Aide, routes, vérification

- [ ] `aide.html` : rubriques concernées ; suites serveur et écran, typecheck, lint, format.
- [ ] Parcours à l'écran sur base d'essai avec puits SMTP ; relecture indépendante.
