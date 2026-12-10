# Formations : formateurs relais retirés des populations à former

## Intention

Les formateurs relais sont issus des métiers (ARM, MRU, MRL, OSNP, Divers). Formés lors de la « Formation des relais »,
ils ne doivent plus compter parmi les agents à former des filières AMU et Autres.

## Règle

- Agents à former AMU = ARM + MRU − relais AMU ; Autres = MRL + OSNP + Divers − relais Autres (jamais négatif).
- Relais par filière : nombre saisi, sinon 1 pour 50 agents de la filière (calculé sur l'effectif brut, inchangé).

## Portée

- Calcul des séquences (`formations.calc.ts`, `aFormer`), résumé des plans enregistrés (`formations.versions.ts`).
- Écran : total « agents à former », séquences « (n apprenants) », compteur « Agents formés » (`formations.ts`, `aFormer`, `compter`).
- Hors portée : émargement des relais, rendu des exports, copie dans le presse-papiers (sujets suivants).

## Approches

Retrait dans le calcul (retenu) plutôt que saisie d'effectifs déjà diminués par l'utilisateur : la règle est appliquée
partout de la même façon et le nombre de relais reste la seule donnée à saisir.
