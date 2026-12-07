# Formations présentielles — Livraison 1 : dimensionnement et planning

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Onglet « Planification des formations présentielles » : dimensionner, comparer 3 plannings, en retenir un, l'afficher en grille.

**Architecture:** Calcul pur côté serveur (`formations.calc.ts`), séquences enregistrées une à une (2 tables), onglet Vue dans l'application d'affectation.

**Tech Stack:** Express, Prisma (sqlite, postgresql, mysql), Vue 3, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-07-formations-presentielles-design.md`

## Global Constraints

- Interface en français ; branche `feat/formations-lot1` + Pull Request ; pas de tag sans sauvegarde confirmée.
- Toutes les routes : `requireAffectationAccess`.
- Défauts : AMU 180 min, Autres 90 min, 6 apprenants par formateur, relais = effectif / 50 arrondi au supérieur.
- Journée 9 h-18 h, 30 min entre séquences, pause d'au moins 60 min.
- Semaine 1 : ANS + relais dans chaque salle ; ensuite 2 relais. AMU = ARM + MRU ; Autres = MRL + OSNP + Divers.
- Après modification de routes : `npm run routes` à la racine.

## Review Focus

1. Effectif nul d'une population : aucune séquence, pas d'erreur.
2. Durée saisie trop longue pour entrer dans une journée : refus 400 explicite, pas de boucle infinie.
3. Jour férié un mercredi, jeudi ou vendredi de semaine 1 : jour sauté.
4. Salles de capacités différentes, dont une à 0 position : la salle à 0 est ignorée avec une alerte.
5. Enregistrer à nouveau un plan existant : séquences remplacées, jamais doublées.

Chacun a son test en Task 1 (1 à 4) ou Task 2 (5).

---

### Task 1: Calcul du dimensionnement et des plannings

**Files:**

- Create: `backend/src/modules/affectation/formations.calc.ts`
- Test: `backend/tests/formations-calc.test.ts`

**Interfaces (Produces):**

```ts
export type Effectifs = { arm: number; mru: number; mrl: number; osnp: number; divers: number };
export type Salle = { nom: string; positions: number };
export type Parametres = {
    lundi: string;
    effectifs: Effectifs;
    dureeAmu: number;
    dureeAutres: number;
    ratio: number;
    relaisAmu: number | null;
    relaisAutres: number | null;
    salles: Salle[];
    experts: string[];
};
export type Sequence = {
    date: string;
    debut: string;
    fin: string;
    salle: number; // index dans salles
    population: 'RELAIS' | 'AMU' | 'AUTRES';
    type: 'relais' | 'ans_amu' | 'ans_autres' | 'seuls_amu' | 'seuls_autres';
    formateurs: string[];
    capacite: number;
};
export type Variante = 'court' | 'equilibree' | 'ans';
export type Planning = { variante: Variante; sequences: Sequence[]; semaines: number; nbAmu: number; nbAutres: number };
export function validerParametres(p: unknown): string | null;
export function relaisParDefaut(effectif: number): number; // Math.ceil(effectif / 50)
export function joursFeries(annee: number): Set<string>; // France métropolitaine, 11 jours
export function genererPlanning(p: Parametres, variante: Variante): Planning;
export function calculer(p: Parametres): {
    plannings: Planning[];
    identiques: Variante[];
    alertes: string[];
    relais: { amu: number; autres: number; necessaires: number };
    experts: number;
};
```

**Règles de placement :**

- Formation des relais, salle index 0 : lundi 14:00-18:00, mardi 09:00-12:00 et 13:00-18:00.
- Utilisateurs à partir du mercredi de semaine 1, lundi à vendredi, hors fériés.
- Par salle et par jour : matinée de 09:00 à 12:30 au plus tard ; après-midi à partir de max(13:00, fin de matinée + 60) jusqu'à 18:00 ; 30 min entre séquences. AMU placées avant Autres ; si l'AMU ne tient plus dans le créneau, tenter Autres.
- Capacité d'une séquence : `Math.min(2 * ratio, salle.positions)` ; on place jusqu'à couvrir l'effectif.
- `court` : tout rempli. `equilibree` : plus petit nombre de séquences par salle et par jour (1 à 3) qui ne dépasse pas le nombre de semaines de `court`. `ans` : en semaine 1, aucune séquence Autres tant qu'il reste de l'AMU.
- Formateurs, salle de rang r (à partir de 1) : semaine 1 `[experts[r-1] ?? 'ANS r', 'Relais r']` ; ensuite `['Relais 2r-1', 'Relais 2r']`.

- [ ] **Step 1: Write the failing test**

```ts
const base: Parametres = {
    lundi: '2030-01-07',
    effectifs: { arm: 100, mru: 32, mrl: 0, osnp: 74, divers: 0 },
    dureeAmu: 180,
    dureeAutres: 90,
    ratio: 6,
    relaisAmu: null,
    relaisAutres: null,
    salles: [{ nom: 'Salle 1', positions: 19 }],
    experts: []
};
const util = (s: Sequence[]) => s.filter(x => x.population !== 'RELAIS');

it('132 AMU et 74 Autres : 11 et 7 séquences, 6 AMU en semaine 1', () => {
    const p = genererPlanning(base, 'court');
    expect([p.nbAmu, p.nbAutres, p.semaines]).toEqual([11, 7, 2]);
    expect(util(p.sequences).filter(s => s.population === 'AMU' && s.date <= '2030-01-11')).toHaveLength(6);
});
it('journée type et formation des relais', () => {
    const p = genererPlanning(base, 'court');
    const jour = (d: string) => p.sequences.filter(s => s.date === d).map(s => `${s.debut}-${s.fin} ${s.population}`);
    expect(jour('2030-01-07')).toEqual(['14:00-18:00 RELAIS']);
    expect(jour('2030-01-08')).toEqual(['09:00-12:00 RELAIS', '13:00-18:00 RELAIS']);
    expect(jour('2030-01-09')).toEqual(['09:00-12:00 AMU', '13:00-16:00 AMU', '16:30-18:00 AUTRES']);
});
it('jamais deux relais seuls en semaine 1 ; deux relais ensuite ; 2 salles', () => {
    const p = genererPlanning({ ...base, salles: [base.salles[0]!, { nom: 'Salle 2', positions: 19 }] }, 'court');
    for (const s of util(p.sequences))
        expect(s.formateurs).toEqual(
            s.date <= '2030-01-11'
                ? [`ANS ${s.salle + 1}`, `Relais ${s.salle + 1}`]
                : [`Relais ${2 * s.salle + 1}`, `Relais ${2 * s.salle + 2}`]
        );
});
it('effectif nul : aucune séquence de cette population', () => {
    const p = genererPlanning({ ...base, effectifs: { arm: 0, mru: 0, mrl: 0, osnp: 12, divers: 0 } }, 'court');
    expect([p.nbAmu, p.nbAutres]).toEqual([0, 1]);
});
it('durée impossible refusée', () => {
    expect(validerParametres({ ...base, dureeAmu: 600 })).toMatch(/Durée/);
});
it('jour férié sauté', () => {
    const p = genererPlanning({ ...base, lundi: '2030-05-06' }, 'court');
    expect(util(p.sequences).some(s => s.date === '2030-05-08')).toBe(false);
});
it('salle sans position ignorée avec alerte', () => {
    const r = calculer({ ...base, salles: [base.salles[0]!, { nom: 'Vide', positions: 0 }] });
    expect(r.plannings[0]!.sequences.every(s => s.salle === 0)).toBe(true);
    expect(r.alertes.join(' ')).toMatch(/Vide/);
});
it('variante ANS : pas d’Autres en semaine 1 tant qu’il reste de l’AMU', () => {
    const p = genererPlanning(base, 'ans');
    expect(p.sequences.filter(s => s.population === 'AUTRES' && s.date <= '2030-01-11')).toHaveLength(0);
});
```

- [ ] **Step 2:** `cd backend && npx vitest run tests/formations-calc` — Expected: FAIL (module absent).
- [ ] **Step 3:** Implémenter les signatures ci-dessus (Pâques : algorithme de Meeus). Boucle bornée à 104 semaines.
- [ ] **Step 4:** Même commande — Expected: PASS.
- [ ] **Step 5:** `git commit -m "Formations : calcul du dimensionnement et des plannings"`

### Task 2: Base, service et routes

**Files:**

- Modify: `backend/prisma/schema.base.prisma`, `backend/src/modules/affectation/affectation.routes.ts`
- Create: `formations.service.ts`, `formations.controller.ts` (même dossier), `backend/tests/formations.test.ts`

**Interfaces (Produces):**

- Modèles `FormationPlan { id, samu_name @unique, parametres String, variante String, created_at, updated_at }` (`@@map("formation_plans")`) et `FormationSequence { id, plan_id, date, debut, fin, salle Int, population, type, formateurs String, capacite Int, couleur String? }` (`@@map("formation_sequences")`, index sur `plan_id`).
- `GET /affectation/formations/meta` → `{ samus: string[], couleurs: Record<type, string>, defauts }`
- `POST /affectation/formations/calculer` (corps `Parametres`) → résultat de `calculer`
- `PUT /affectation/formations` `{ samu_name, parametres, variante }` → `{ id }` (régénère côté serveur)
- `GET /affectation/formations/:samu` → `{ plan: null | { id, parametres, variante, sequences } }`
- `PUT /affectation/formations/couleurs` `{ couleurs }` → mêmes couleurs ; réglage `formation_couleurs` (comme `rida_format_fichier`)
- Couleurs par défaut : `relais #f8cbad`, `ans_amu #b1a0c7`, `ans_autres #d9d2e9`, `seuls_amu #b7dee8`, `seuls_autres #daeef3`.

- [ ] **Step 1: Write the failing test** (`beforeAll` comme `tests/ateliers.test.ts`, déploiement « SAMU 25 »)

```ts
it('enregistrement puis ré-enregistrement : séquences remplacées', async () => {
    const corps = { samu_name: 'SAMU 25', parametres: base, variante: 'court' };
    expect((await admin.put('/api/affectation/formations', corps)).status).toBe(200);
    const n = (await admin.get('/api/affectation/formations/SAMU%2025')).data.plan.sequences.length;
    await admin.put('/api/affectation/formations', corps);
    expect((await admin.get('/api/affectation/formations/SAMU%2025')).data.plan.sequences).toHaveLength(n);
});
it('SAMU inconnu, paramètres invalides, couleur invalide : 400', async () => {
    /* trois PUT, status 400 */
});
it('compte sans accès à l’application : 403 sur meta', async () => {
    /* createUser + loginAs */
});
```

- [ ] **Step 2:** `npx vitest run tests/formations.test.ts` — Expected: FAIL (404).
- [ ] **Step 3:** Ajouter les modèles, `npm run db:schemas`, `npm run db:migration -- ajout_formations`, `npm run db:generate`, relire les 3 SQL ; service, contrôleur, routes (`couleurs` déclarée avant `:samu`) ; écritures plan + séquences dans une transaction ; `logUserAction` à l'enregistrement.
- [ ] **Step 4:** `npm run routes` puis tests — Expected: PASS.
- [ ] **Step 5:** `git commit -m "Formations : tables, enregistrement et routes"`

### Task 3: Onglet et étape 1

**Files:**

- Create: `frontend/src/api/formations.ts`, `frontend/src/ilots/affectation/formations/{OngletFormations.vue, EtapeDimensionnement.vue, formations.ts, formations.test.ts, formations.css}`
- Modify: `frontend/src/ilots/affectation/ApplicationAffectation.vue`

**Interfaces:**

- Consumes: routes de la Task 2.
- Produces: `formulaireVide(): Parametres` ; `apiFormations.{meta, calculer, enregistrer, lire, couleurs}` ; onglet `'formations'`, bouton `#affectationTabFormations` placé après les ateliers, icône SVG « formateur devant un tableau » (barre d'onglets et titre).

- [ ] **Step 1:** Test : `formulaireVide()` → `dureeAmu 180, dureeAutres 90, ratio 6, salles.length 1, relaisAmu null`.
- [ ] **Step 2:** `cd frontend && npx vitest run src/ilots/affectation/formations` — Expected: FAIL.
- [ ] **Step 3:** Onglet avec 4 `AppSectionAdmin` repliables (« 1. Dimensionnement », « 2. Planning », « 3. Inscriptions » avec la mention « Livraison à venir », « Paramétrage »). Étape 1 : champs du §4 de la spec (relais vides = valeur par défaut affichée en indication), résultats recalculés 400 ms après la saisie, alertes. Le SAMU choisi recharge son plan enregistré.
- [ ] **Step 4:** Tests, `npm run typecheck`, eslint — Expected: propre.
- [ ] **Step 5:** `git commit -m "Formations : onglet et dimensionnement"`

### Task 4: Étape 2, grille et couleurs

**Files:**

- Create: `formations/{GrilleSemaine.vue, EtapePlanning.vue, ParametrageFormations.vue}`
- Modify: `formations/formations.ts`, `formations.test.ts`, `frontend/pages/aide.html`

**Interfaces:**

- Produces: `grille(sequences, salles): Array<{ lundi: string; jours: Array<{ date: string; colonnes: Array<{ salle: number; blocs: Array<{ sequence: Sequence; haut: number; hauteur: number }> }> }> }>` ; `haut`/`hauteur` en pourcentage de la plage 08:00-19:00.

- [ ] **Step 1:** Tests : une séquence 09:00-12:00 donne `haut ≈ 9.09`, `hauteur ≈ 27.27` ; un jour à 2 salles occupées a 2 colonnes, à 1 salle une seule ; les semaines sont triées et ont 5 jours.
- [ ] **Step 2:** Lancer — Expected: FAIL.
- [ ] **Step 3:** 3 propositions en onglets (variantes identiques masquées avec une phrase), grille au format du modèle (en-tête semaine, jour, salle et formateurs, heures à gauche, légende), « Retenir ce planning » (confirmation s'il en remplace un). Paramétrage : un sélecteur de couleur par type. Paragraphe d'aide.
- [ ] **Step 4:** Tests, typecheck, eslint, `npx prettier --check .` — Expected: propre. Vérification visuelle par l'utilisateur sur le serveur local.
- [ ] **Step 5:** `git commit -m "Formations : propositions de planning, grille et couleurs"`, push, Pull Request ; vérifier les scénarios e2e en CI (nouvel onglet).
