# Accueil, export par année, sollicitation, carte CPx — plan

**Spec :** `docs/superpowers/specs/2026-12-02-accueil-tri-ressources-design.md`
**Exécution :** en session, TDD, relecture finale. Pas de commit avant livraison.

- [ ] T1 `accueil/deploiements.ts` : tri de la frise (`trierLignes`) + test ; `FriseDeploiements.vue` flèches.
- [ ] T2 `accueil/ressources-a-pourvoir.ts` (`ressourcesAPourvoir(deploiements, aujourdhui)`) + test ; composant ;
      `OngletAccueil.vue`.
- [ ] T3 rubriques repliables (composant `RubriqueAccueil.vue`, mémoire localStorage) + test.
- [ ] T4 impression : tri SAMU, année, une page par année + tests.
- [ ] T5 `events.notifications.ts` / `update` : sollicitation à la modification + test HTTP ; formulaire envoie les champs.
- [ ] T6 carte CPx : schémas Prisma (3 fournisseurs) + migration, service, API, fiche + tests.
- [ ] T7 aide, version, typecheck, lint, format, suites.
