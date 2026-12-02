# Cinq ajustements (invitations, ressources, événements, début de projet, légende) — conception

## Intention

Cinq demandes d'usage, indépendantes, livrées ensemble en 3.7.9. Aucune migration de base, aucune modification
automatique des données existantes.

## 1. Organisateur en copie des invitations d'atelier

Besoin : un organisateur absent des destinataires retrouve le rendez-vous dans son Outlook.

- Invitation, mise à jour et annulation : l'adresse de l'organisateur choisi est mise en copie du courriel et ajoutée
  aux participants du calendrier (.ics).
- Déjà destinataire (casse ignorée) ou sans adresse : rien n'est ajouté.
- Les destinataires enregistrés (`envois[jalon].to`) restent ceux saisis ; l'adresse mise en copie est conservée à part
  (`envois[jalon].copie`) pour savoir à qui annuler.
- Invitation d'avant le suivi des envois (organisateur inconnu) : son annulation ne met personne en copie.
- Replanification avec changement d'organisateur : l'ancien, s'il n'est plus ni organisateur ni destinataire, reçoit
  l'annulation.
- La fenêtre d'invitation indique que l'organisateur reçoit une copie.
- Invitations déjà envoyées : rien ne part avant leur prochaine replanification ou annulation.

## 2. Trois ressources par défaut à l'import Asana

- Rubriques `vft`, `formation_utilisateurs`, `accompagnement` : 3 ressources quand l'import crée la période.
- Une valeur déjà enregistrée est conservée, même 1.
- Autres rubriques à ressources (visite métier, test des prérequis) : 1, comme aujourd'hui.
- Saisie manuelle d'un déploiement : inchangée. Textes « 1 par défaut » de la fenêtre d'import mis à jour.

## 3. Filtre des types d'événements dans la Planification

- Options d'affichage : « Types d'événements affichés », une case par type présent, plus « Autres événements » (sans
  type ou type « Autre »). Tout est coché au départ.
- S'applique à la ligne « Congés scolaires, jours fériés, événements », à l'écran et à « Imprimer A4 ».
- Les dates issues des fichiers importés (jours fériés…) et les congés scolaires restent toujours affichés.
- Choix mémorisé par navigateur : on mémorise les types décochés, un nouveau type apparaît donc coché.
- Inchangés : lignes des experts, calendrier « Visualiser les événements », téléchargements.

## 4. Début du projet aligné sur la tâche 2.7

Constat : la règle « Cadrage (début) » vise déjà la tâche 2.7, mais le début du projet est ramené à la date la plus
ancienne. Sur la copie locale, 7 projets sur 23 sont dans ce cas, à cause de la réunion de lancement stratégique, de
la visite OB ou de la visite métier.

- Réunion de lancement stratégique, visite OB et visite métier peuvent précéder le début du projet (serveur, saisie,
  et recalage à l'import). Toutes les autres dates restent postérieures ou égales au début.
- Import Asana : début du projet = date de la règle « Cadrage (début) », sauf autre date soumise à la règle et plus
  ancienne (comportement actuel pour elle).
- Projet repris d'Asana : « Date de début du projet » devient modifiable.
- Quand le début est modifié dans la fenêtre et que le cadrage commençait ce même jour, le début du cadrage suit
  (même s'il est repris d'Asana).
- Réimport : une date modifiée dans l'application n'est pas écrasée sans choix de l'utilisateur.
- Projets existants : corrigés à la main ou en cochant la ligne « Début du projet » (et « Cadrage ») au réimport.
- Grille et impression : la période affichée couvre déjà toutes les dates ; à vérifier pour des jalons antérieurs au
  trait de début.

### Approches

- **A (retenue)** : laisser les jalons et visites précéder le début. Supprime l'écart.
- **B** : déverrouiller seulement la date. Écartée : le début resterait bloqué à la date de la réunion de lancement.

## 5. Légende imprimée : congés scolaires et jours fériés

- Impression, PDF et PowerPoint : la légende ajoute « Congés scolaires » (couleurs des zones A, B, C) et « Jours
  fériés » quand la rubrique correspondante est cochée.

## Non-objectifs

- Pas de filtre sur les affectations des experts.
- Pas de correction automatique des déploiements existants, ni de SAMU-SAS 72 (visite OB du 31/03/2023).

## Vérification

Tests serveur et écran pour chaque point ; parcours à l'écran sur une base d'essai avec puits SMTP local, jamais sur
la copie de production.
