# Application RIDA

RIDA (Relevé d'Informations, Décisions, Actions) suit, pour chaque projet de déploiement (SAMU) ou sujet transverse, les informations, décisions et actions du projet. Un RIDA correspond à un projet ; ses lignes sont éditées en ligne, façon tableur.

Code : `backend/src/modules/rida/` et `frontend/src/ilots/rida/`. Routes : [api.md](api.md) (préfixe `/api/rida`).

## Utilisation

### Accès

- L'application est proposée dans le menu **Applications** aux comptes autorisés par l'administrateur (Administration › Configuration des accès aux applications › RIDA, comme les autres applications). Sans accès attribué, toutes ses routes répondent 403.
- Tous les comptes autorisés peuvent consulter et modifier tous les RIDA, exporter, préparer des mails et mettre à jour ASANA. Seul l'administrateur gère les référentiels, thèmes, modèles de mail, correspondances ASANA, l'import et la création/suppression d'un RIDA.

### Liste des RIDA

- **Vue consolidée** en tête : par chef de projet, nombre de RIDA, lignes ouvertes, en retard, à diffuser, dernière mise à jour, état ASANA (RIDA historiques exclus).
- Tableau : chef de projet et thème modifiables en place, adresse du projet ASANA, état ASANA (pas de projet, jamais synchronisé, erreurs, lignes à envoyer, à jour). Filtres par statut du RIDA et par chef de projet.
- Actions par RIDA : ouvrir, exporter (Excel), mail, mettre à jour ASANA. Les cases à cocher permettent d'exporter plusieurs RIDA à la fois. L'icône œil masque un RIDA de la liste (propre au navigateur, rien n'est supprimé) ; « Afficher les RIDA masqués » les réaffiche tous. La poubelle (administrateur) supprime définitivement le RIDA après confirmation.

### Tableau d'un RIDA

- Édition en ligne, enregistrée à chaque modification. `Alt + flèches` ou `Entrée` passent d'une cellule à l'autre, y compris au-delà des lignes affichées.
- Recherche plein texte, filtres (statut, type, thématique, priorité, origine, porteur, retard, « à diffuser », masquer Clos/Annulé), tri multi-colonnes (Maj + clic), colonnes masquables, réordonnables et redimensionnables.
- **Vues** enregistrées (privées ou partagées) : filtres, tri, colonnes et thème.
- Bandeau de synthèse (compteurs par statut, retards, répartition par porteur et thématique, prochaines échéances) ; un clic filtre le tableau.
- Panneau de détail d'une ligne : description, journal de commentaires (mentions `@ES`), notes internes ANS (privées).
- Glisser-déposer pour ordonner (sans filtre ni tri). Duplication de ligne.
- **Grands RIDA** : au-delà de 150 lignes affichées, seules les lignes visibles sont rendues (hauteur de ligne fixe). 5 000 lignes s'ouvrent en moins d'une seconde.

### Historique et retour en arrière

Le panneau d'une ligne (icône 💬) contient « Historique des modifications » : date, auteur et valeurs avant/après de chaque champ modifié (création, modifications, mise à jour par un nouvel import, annulations). Les 200 entrées les plus récentes sont conservées par ligne ; la suppression d'une ligne efface son historique.

**Annuler** : les 5 dernières modifications d'une ligne peuvent être défaites, de la plus récente à la plus ancienne. L'annulation rétablit les valeurs précédentes, demande confirmation et est elle-même tracée (elle n'est pas annulable). Les commentaires, l'ordre des lignes et la synchronisation ASANA ne font pas partie de l'historique.

### Par porteur

Actions ouvertes et mentions non traitées, groupées par porteur (`ANS/ES` compte pour deux porteurs). Le bouton **Relancer** prépare un mail unique avec les actions ouvertes (ou en retard) du porteur dans tous les RIDA non historiques.

### Exports

- **Excel** : un onglet par RIDA, thème, règles conditionnelles, filtres automatiques, volets figés. Choix des colonnes ; lignes affichées ou tout le RIDA.
- **Mail** : fenêtre « Envoyer par mail » (bouton ✉ de la liste ou « Envoyer par mail… » du tableau). Un mail par chef de projet, modèle éditable (`{samu} {chef_projet} {date} {nb_actions}`), colonnes à afficher dans le mail, aperçu. **Destinataire(s)** : plusieurs adresses, proposées parmi les comptes actifs dès les premières lettres du nom ou de l'adresse (`GET /rida/destinataires?q=`), adresses extérieures acceptées (20 au plus) ; vide : chaque mail part au chef de projet du RIDA. Le bouton « Mails au(x) chef(s) de projet » demande confirmation, met les mails dans la file d'envoi de l'application (`POST /rida/export/mail/envoyer`, expéditeur = compte connecté, contenu toujours recalculé par le serveur, notes internes exclues sauf case cochée) puis un message en bas de page suit l'envoi (en cours, résultat). Brouillons `.eml` et « Copier le tableau + ouvrir le mail » restent disponibles depuis l'aperçu. Présélection : lignes « à diffuser » non closes.
- Les **notes internes ANS** ne sont jamais exportées ni envoyées sauf case explicite (avec avertissement).

### Format du nom de fichier

Paramétrage › **Format de fichier** (administrateur) : le nom des classeurs Excel exportés (téléchargement et pièce jointe ASANA) est une suite de blocs ordonnés : texte libre (ex. « SI-SAMU », « RIDA »), nom du SAMU ou du RIDA, date (JJMMAAAA), horodatage (HHMM, heure de Paris), trigramme du chef de projet, type de RIDA. Séparateur au choix ; un bloc sans valeur est omis. Plusieurs RIDA exportés ensemble : noms agrégés (jusqu'à 4, séparés par « - »), sinon « GLOBAL » (ou toujours « GLOBAL » selon l'option). Défaut : `SI-SAMU_RIDA_<nom>_JJMMAAAA_HHMM_<trigramme>.xlsx`. Pour ASANA, les versions précédentes du classeur (même format, autre date ou heure) sont remplacées. API : `GET/PUT /rida/format-fichier`, `POST /rida/format-fichier/apercu`.

### Synchronisation ASANA

Bouton **Mettre à jour ASANA** : sens unique (application → ASANA), manuel.

1. Renseigner l'adresse du projet ASANA du RIDA dans la liste, ou le choisir dans la liste déroulante « Projet ASANA » de l'assistant d'import (projets de l'espace de travail configuré en Administration).
2. Choisir la portée (lignes nouvelles/modifiées, tout le RIDA, lignes affichées), lancer l'**aperçu** : créations, mises à jour, ignorées, tâches orphelines, avertissements. Rien n'est écrit.
3. **Envoyer** : section « RIDA » créée si besoin, une tâche par ligne (titre `[Type] description`, notes, échéance, assigné, champs personnalisés, terminée si Clos/Annulé), commentaires poussés une seule fois.

Chaque envoi pose (ou met à jour) dans la description du projet la ligne « Lien RIDA : … » vers l'application ; ASANA ne permet pas de créer un onglet de projet par l'API, la section « RIDA » en tient lieu. Pour voir les lignes dans un onglet « RIDA » d'ASANA, créer une fois par projet, à la main : **+** › Liste, renommer l'onglet en RIDA, filtrer sur la section « RIDA » (ou replier les autres), afficher les colonnes des champs personnalisés ; la marche à suivre est rappelée dans la fenêtre « Mettre à jour ASANA ». Champs personnalisés remplis quand le projet les porte (noms modifiables en Paramétrage) : Type, Statut, Priorité, Thématique, N° RIDA, Origine, Porteur, Ouverture et Clôture (champs de type date), À diffuser. Le menu **Contenu à publier** propose : le tableau seul (défaut, aucune tâche créée), le tableau et les tâches, ou les tâches seules. Le tableau part dans le brief (onglet Aperçu) et/ou en pièce jointe : le classeur Excel du RIDA, nommé « RIDA <nom>.xlsx », est joint au projet (onglet Connaissances) et remplace la version précédente. Pendant l'envoi, un panneau animé (barre d'avancement, étape en cours, dernière ligne écrite) suit l'avancement lu sur `GET /rida/:id/asana/progression` ; en mode tableau seul, l'aperçu n'est pas requis. Avec la case **Écrire le tableau dans le brief du projet**, un tableau (N°, type, origine, thématique, description, dates, statut, priorité, porteur) est écrit dans le brief (onglet Aperçu) sous le titre « Tableau RIDA » : ce bloc est réécrit à chaque envoi, le reste du brief est conservé ; si ASANA refuse la table, le même contenu est écrit en liste. Un second envoi ne recrée rien (identifiant de tâche + empreinte du contenu). Une ligne supprimée dans l'application n'est pas supprimée dans ASANA : elle est signalée orpheline. Le journal des envois est consultable dans la fenêtre.

## Administration

- **Accès** : Administration › Configuration des accès aux applications › RIDA (un compte à la fois, administrateurs compris).
- **Paramétrage** (onglet réservé à l'administrateur) :
    - référentiels (origines, types, thématiques, statuts, priorités) : une valeur retirée reste affichée sur les lignes qui l'utilisent mais n'est plus proposée ;
    - règles de mise en forme conditionnelle (reprise des règles du classeur) ;
    - **thèmes** (police, couleurs, bordures, densité, volets figés, réglages par colonne), thème par défaut, import/export JSON. Ordre de résolution : choix de l'export ou de la vue, puis thème du RIDA, puis thème par défaut, puis thème d'origine (Calibri 9, en-tête `#0084B9`, bordures pointillées) ;
    - **modèles de mail** ;
    - **noms des champs personnalisés ASANA** (Type, Statut, Priorité, Thématique, N° RIDA par défaut) : le champ du projet ASANA portant ce nom est rempli ; un nom vide désactive le champ. Option « renommer aussi dans ASANA » : le champ est renommé dans ASANA (pour tous les projets qui l’utilisent) avant l’enregistrement ; sinon garder les deux noms identiques ;
    - **correspondances porteur ↔ utilisateur ASANA** (saisie manuelle, comparaison sans tenir compte de la casse) ;
    - **import du classeur Excel** (un onglet = un RIDA, normalisation validée avant import, rapport sans perte de ligne).
- **Configuration ASANA** : celle de l'application de planification (jeton, espace de travail, équipe), le jeton reste côté serveur et chiffré. Le client ASANA est partagé ; les écritures RIDA rejouent un 429 après le délai demandé par ASANA.

## Choix techniques

- Classeur `.xlsx` construit à la main (JSZip) : la version libre de SheetJS n'écrit pas les styles. `.eml` avec `nodemailer/lib/mail-composer` et l'en-tête `X-Unsent: 1` (ouvert comme brouillon).
- Thèmes validés côté serveur (couleurs `#RRGGBB`, polices autorisées, valeurs bornées) ; HTML et XML échappés partout.
- Requêtes `IN (…)` par lots de 500 (`backend/src/lib/lots.ts`) : la base limite le nombre de paramètres d'une requête.
- Tests : `backend/tests/rida-*.test.ts` (import, tableau, exports, ASANA contre un faux serveur, finitions et volume de 5 000 lignes) et `frontend/src/ilots/rida/*.test.ts`.

## Limites connues

- Pas de synchronisation ASANA → application ; pas d'envoi automatique de courriels.
- Un commentaire modifié après son envoi à ASANA n'est pas renvoyé.
- La configuration de travail du tableau (filtres, colonnes) est mémorisée par navigateur ; les vues enregistrées sont, elles, côté serveur.
- Hauteur de ligne fixe au-delà de 150 lignes : le texte long d'une description défile dans sa cellule.
