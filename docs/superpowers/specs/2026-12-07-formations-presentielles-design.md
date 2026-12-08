# Planification des formations présentielles — note de conception

Onglet de l'application « Aide à l'affectation opérationnelle ». Les mentions **(choix proposé)** sont des décisions
que j'ai prises et qui n'ont pas été demandées : à corriger si besoin.

## 1. Intention

Les experts métier conçoivent avec chaque SAMU son plan de formation en présentiel. Aujourd'hui, ce plan est un
tableau Excel construit à la main. L'onglet doit : dimensionner, proposer des plannings, les ajuster, les exporter,
puis recueillir auprès du SAMU les noms des apprenants et produire les feuilles d'émargement.

**Réussite :** un expert obtient en quelques minutes un planning présentable au SAMU, sans recalcul à la main.

**Hors périmètre (choix proposé) :** convocations par mail, suivi des présences après signature, e-learning,
réservation de salles, affectation automatique des experts dans le planning des ressources.

**Échec même si « ça marche » :** une régénération qui efface des inscriptions ou des ajustements sans prévenir ; une
séquence de semaine 1 sans formateur ANS ; un lien public qui donne accès à autre chose qu'au plan du SAMU concerné.

## 2. Approche retenue

- **Retenue :** chaque séquence est enregistrée individuellement (nouvelles tables). Édition, inscriptions,
  historique et émargement s'y rattachent.
- **Écartée :** tout le plan dans un seul bloc, comme les ateliers métier. Plus rapide au départ, mais les saisies
  simultanées via le lien SAMU peuvent s'écraser et l'historique devient fragile.

## 3. Écran

Titre de l'onglet précédé d'une icône (personne devant un tableau de formation). Trois rubriques dépliables, plus une
rubrique « Paramétrage ».

**Paramétrage :** les couleurs des cases, une par type de séquence (formation des relais, ANS + relais en AMU,
ANS + relais en Autres, relais seuls en AMU, relais seuls en Autres). Réglage commun à tous les SAMU, modifiable par
tout compte ayant accès à l'application **(choix proposé)**.
Un plan de formation par SAMU **(choix proposé)**. Tout compte ayant accès à l'application peut créer et modifier un
plan **(choix proposé : les experts métier ne sont pas forcément administrateurs)**.

## 4. Étape 1 — Dimensionnement

### Saisie

| Donnée                                                                | Défaut                                           |
| --------------------------------------------------------------------- | ------------------------------------------------ |
| SAMU (liste des déploiements)                                         | —                                                |
| Lundi de la première semaine **(choix proposé)**                      | —                                                |
| Nombre d'ARM, MRU, MRL, OSNP, Divers                                  | 0                                                |
| Durée d'une séquence AMU (ARM, MRU)                                   | 3 h                                              |
| Durée d'une séquence Autres (MRL, OSNP, Divers)                       | 1 h 30                                           |
| Apprenants maximum par formateur                                      | 6                                                |
| Formateurs relais AMU                                                 | (ARM + MRU) / 50, arrondi au supérieur           |
| Formateurs relais Autres                                              | (MRL + OSNP + Divers) / 50, arrondi au supérieur |
| Salles (1 ou plus), avec le nombre de positions apprenants de chacune | 1 salle                                          |
| Experts métier ANS : 1 ou 2 par salle, choisis dans une liste         | à identifier                                     |

### Résultats

- Apprenants par séquence : le plus petit de « 2 formateurs × 6 » et du nombre de positions de la salle.
- Nombre de séquences AMU et Autres nécessaires pour former tout le monde. Si les salles ont des capacités
  différentes, le compte dépend des salles utilisées : il est celui de la proposition « Au plus court ».
- Nombre de semaines, formateurs ANS et relais nécessaires.
- Alertes : formateurs relais saisis insuffisants (1 par salle en semaine 1, 2 par salle ensuite), experts ANS
  inférieurs au nombre de salles, salle sans position.

## 5. Étape 2 — Planning

### Règles

- Formation des formateurs relais : lundi 14 h à mardi 18 h de la semaine 1 (lundi 14 h-18 h, mardi 9 h-12 h et
  13 h-18 h **(choix proposé)**), dans la salle 1.
- Utilisateurs : à partir du mercredi de la semaine 1, 9 h à 18 h, 30 min entre deux séquences, pause méridienne
  d'au moins 1 h. Avec les durées par défaut : 9 h-12 h AMU, 13 h-16 h AMU, 16 h 30-18 h Autres.
- Quand il ne reste que des séquences « Autres », elles occupent aussi les créneaux libérés.
- Aucun formateur (ANS ou relais) dans deux salles au même moment ; les experts choisis sont répartis entre les salles.
- 1 à 3 salles ; compteur d'agents formés par journée et global.
- Formation des relais : **2 experts métier ANS**, place fixe (ni déplacée, ni mise de côté, ni supprimée).
- Les noms des formateurs relais sont personnalisables (à défaut « Relais n »).
- Semaine 1 : dans chaque salle, **1 expert ANS + 1 relais**. Jamais deux relais seuls. Si deux experts sont choisis
  pour la salle, ils alternent d'une séquence à l'autre.
- Vendredi après-midi de la semaine 1 : pas d'expert ANS, **2 relais** par salle.
- Semaine 2 et suivantes : **2 relais** par salle.
- « Enregistrer le planning » ajoute une ligne horodatée, figée, à la liste des plans ; « Ouvrir » la reprend comme
  plan en cours. Une seule ligne validée par SAMU. La liste compte les séquences placées.
- Du lundi au vendredi ; les jours fériés sont sautés **(choix proposé)**.
- Le planning affiche les jours fériés du département du SAMU (jamais utilisés par la génération) et les vacances
  scolaires de sa zone (affichées à titre indicatif).
- Chaque séquence a une référence unique et stable (F-XXXXXXXX), à laquelle se rattacheront les inscriptions.
- ARM et MRU sont mélangés dans les séquences AMU (principe du modèle fourni).

### Trois propositions

1. **Au plus court** : toutes les salles et tous les créneaux remplis dès le mercredi.
2. **Équilibrée** : même nombre de semaines, séquences réparties pour limiter les journées pleines.
3. **Maximum avec l'ANS** : les séquences AMU occupent la semaine 1 en priorité ; les « Autres » passent ensuite.

Si deux propositions sont identiques (petit effectif), l'écran le dit au lieu d'afficher un doublon.
Les propositions ne sont enregistrées que lorsque l'expert en retient une.

### Affichage et modification

Grille par semaine, au format du modèle : une colonne par jour, divisée en autant de colonnes que de salles
utilisées ce jour-là, heures en lignes, légende des couleurs, bloc « Principes » (texte modifiable) et éléments de
dimensionnement.

Un clic sur une case ouvre : date, heure de début, heure de fin, population formée (**AMU** = ARM + MRU, ou
**Autres** = MRL + OSNP + Divers), formateurs, salle, couleur. La couleur est préremplie depuis le Paramétrage selon le
type de séquence, et reste modifiable case par case. Valeurs de départ : orange (formation des relais), violet (ANS +
relais), bleu (relais seuls).
On peut aussi ajouter et supprimer une séquence, la déplacer par glisser-déposer et la mettre de côté pour la replacer.
Le projet peut être enregistré dès l'étape 1, avant le choix d'un planning.

Une modification qui enfreint une règle (chevauchement dans une salle, formateur à deux endroits, semaine 1 sans
expert ANS, hors 9 h-18 h) est **signalée** ; sont **refusés** : le chevauchement dans une salle, moins de 30 minutes entre deux séquences et une pause
méridienne de moins d'une heure.

Régénérer remplace le planning après confirmation. C'est impossible tant que des apprenants sont inscrits.

### Exports

Excel, PowerPoint et PDF en paysage, une feuille, diapositive ou page par semaine, mêmes colonnes, couleurs et
légende que l'écran. Envoi par mail à une liste de contacts (20 au plus), PDF joint. Les exports reprennent le planning
affiché dans la fenêtre.

## 6. Étape 3 — Inscriptions par le SAMU

- Bouton « Générer le lien SAMU » : adresse unique à jeton aléatoire, sans compte. Révocable, renouvelable, expire
  par défaut 30 jours après la dernière séquence **(choix proposé)**. Limitation des requêtes, comme les sondages.
- La page montre uniquement le planning de ce SAMU. Pour chaque séquence : ajouter, modifier, retirer un apprenant
  (nom, prénom, profil ; adresse mail facultative) **(choix proposé)**.
- Capacité de la séquence non dépassable. Alerte si une même personne est inscrite deux fois.
- Chaque saisie est enregistrée individuellement ; deux personnes ne s'écrasent pas.
- Historique : date, action, ancienne et nouvelle valeur, nom indiqué par la personne qui saisit (demandé à
  l'ouverture de la page). Consultable par l'expert.
- Supprimer ou déplacer une séquence qui a des inscrits demande confirmation et le signale sur la page SAMU.
- **Feuilles d'émargement** (PDF), par séquence ou toutes : SAMU, date, horaires, salle, formateurs, liste des
  inscrits avec colonne signature, lignes vides pour les ajouts le jour même, signatures des formateurs.

Les noms d'apprenants sont des données personnelles : visibles par toute personne détenant le lien, d'où la
révocation et l'expiration. **Seul un administrateur de la plateforme** peut effacer les apprenants d'un plan (une
personne ou toutes). Cet effacement retire aussi leurs noms de l'historique **(choix proposé)**. Le SAMU peut toujours
corriger ou retirer une inscription depuis son lien ; ce retrait reste dans l'historique.

## 6 bis. Parcours révisé (08/12/2026)

La liste des plans est le point d'entrée. « Créer un nouveau plan de formation » affiche l'étape 1 vierge ; « Construire
le planning » fait apparaître l'étape 2. Le paramétrage s'ouvre par une icône en haut à droite. Livraisons suivantes :
**B** fenêtre « Ouvrir » (modifier, annuler, « Enregistrer » ou « Enregistrer comme nouvelle version ») ; **C** exports
paysage PowerPoint, PDF, Excel et envoi par mail à une liste de contacts ; **D** inscriptions (lien SAMU et saisie dans
la fenêtre, émargement).

Réalisation (08/12/2026) : le lien et les inscriptions portent sur la **ligne validée** du SAMU (jamais un brouillon).
Un inscrit dont la séquence a bougé ou disparu est signalé. Aucun planning ne peut être régénéré tant qu'il y a des
inscrits.

## 7. Livraisons

Chacune est testable seule et fait l'objet de sa propre Pull Request.

1. Onglet, dimensionnement, génération des 3 propositions, enregistrement et affichage de la grille.
2. Modification des séquences, exports Excel et PowerPoint.
3. Lien SAMU, inscriptions, historique, feuilles d'émargement.

## 8. Laissé à la réalisation

Noms des tables et des routes, découpage des fichiers, dessin exact de l'icône, mise en page fine des exports,
tests (calculs de dimensionnement et de génération en priorité).

## Compléments (08/12/2026)

- **Modèle d'export** : modèle PowerPoint propre aux formations (réglage `formation_ppt_template`), import réservé à
  l'administrateur. Il habille les exports PowerPoint et PDF ; sans LibreOffice, le PDF garde la mise en page standard.
- **Semaines** : une semaine peut être supprimée ; ses séquences sont mises de côté, annulables en une fois.
- **Nom personnalisé** : le champ `population` d'une séquence ajoutée accepte un nom libre (60 caractères). Elle ne
  compte pas dans les agents formés.
