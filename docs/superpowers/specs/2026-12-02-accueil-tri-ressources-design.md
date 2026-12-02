# Accueil (tri, ressources à pourvoir, rubriques repliables), export par année, sollicitation à la modification, carte CPx — conception

## Intention

Cinq demandes d'usage indépendantes, livrées ensemble. Aucune modification automatique de données existantes ; une
seule migration (carte CPx, deux colonnes facultatives).

## 1. Frise « Déploiements en cours » : tri

- Flèches ▲▼ sur l'en-tête « SAMU » (ordre alphabétique naturel, 41 avant 100).
- Bouton « Mise en service » avec ses flèches ; projet sans date de mise en service toujours en dernier.
- Ordre par défaut inchangé (première date, puis nom).

## 2. Rubrique « Ressources à pourvoir » (accueil)

- Placée entre « Accès rapides » et « Aujourd'hui / Semaine en cours » ; mêmes profils que la frise.
- Étapes : visite métier, VFT, formation utilisateurs, test des prérequis, accompagnement.
- Retenues si leur période touche [aujourd'hui, aujourd'hui + 3 mois] et si `affectées < cible` (`cible` = `needed` > 0).
  Même compteur que le planning : nombre de ressources affectées à l'étape sur la cible. Manque = cible − affectées.
- Ligne : SAMU, activité, dates, badge « 1/4 », « N manquante(s) » ; tri par date de début ; clic = ouvre le déploiement.
- Vide : « Aucune ressource manquante d'ici 3 mois ».

## 3. Rubriques de l'accueil

- En-têtes en bandeau coloré avec chevron ; clic = replier/déplier ; choix mémorisé par navigateur (localStorage).

## 4. Export / impression du planning

- Tri des SAMU : mise en service, chef de projet, nom du SAMU.
- Choix de l'année (2026 à 2030) ; option « une page par année ».

## 5. Sollicitation à la modification d'un événement

- Modifier un événement avec « Besoin de ressources » et des personnes sélectionnées envoie la demande de mobilisation
  (même courriel + invitation que la création), comme l'ajout. La création est couverte par un test.

## 6. Carte CPx d'une ressource

- Fiche ressource (ajout et modification) : numéro de carte CPx et date de validité, facultatifs, modifiables.

## Approches

- Rubrique « ressources à pourvoir » : compteur d'experts affectés (retenu, identique au planning) plutôt que
  couverture jour par jour (plus fidèle mais différent de ce que l'utilisateur voit sur la frise).

## Non-objectifs

Pas de notification automatique des manques ; pas de contrôle du format de la carte CPx au-delà d'une longueur.
