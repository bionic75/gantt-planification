# Ateliers métier : annuler et replanifier une invitation envoyée

## Intention

Une invitation envoyée correspond à un rendez-vous dans l'agenda des destinataires. L'application doit le refléter :
ses données ne se modifient plus librement, et tout changement passe par une annulation ou une replanification qui
prévient les destinataires.

## Objectifs

- Jalon avec « Invitation envoyée » : date et heure en lecture seule dans le tableau ; fenêtre en lecture seule, sans
  bouton « Envoyer l'invitation ».
- Annuler le rendez-vous : courriel d'annulation (comme dans Outlook), vignette retirée, date de nouveau modifiable.
- Replanifier : jour, heure de début et de fin, destinataires, message (et organisateur, lien Teams, objet)
  modifiables ; l'agenda des destinataires est mis à jour.

## Hors périmètre

- Suivi des réponses (accepté, refusé).
- Réglage à l'écran pour choisir la façon de replanifier.

## Approches (replanification)

- **A. Annulation puis nouvelle invitation** (nouvel identifiant) : deux courriels par destinataire, comportement
  identique partout.
- **B. Mise à jour du même rendez-vous** (même identifiant, `SEQUENCE` augmentée) : un seul courriel, l'événement se
  déplace ; dépend davantage de la messagerie.

**Choix : B**, à l'essai, avec retour possible à A. A avait été recommandée pour sa simplicité.

### Retour à A

La façon de replanifier est décidée à un seul endroit du serveur (une constante, `MODE_REPLANIFICATION`). Les deux
modes sont écrits et testés dès maintenant. Passer à A : changer la constante, puis livrer une version. Ni donnée à
reprendre ni changement d'écran. Une invitation déjà replanifiée avec B reste annulable ou replanifiable avec A.

## Comportement

### Données conservées

Pour chaque jalon invité, le serveur conserve l'envoi en cours : identifiant d'agenda, numéro de séquence,
organisateur, destinataires, lien Teams, jour, début, fin, objet, message, date d'envoi. Il est rangé dans les données
du rétroplanning (champ JSON `lignes`) : aucune migration de la base.

### Fenêtre d'un jalon invité

Lecture seule, avec la date d'envoi. Boutons : « Fermer », « Annuler le rendez-vous », « Replanifier ».

- « Annuler le rendez-vous » : confirmation, message facultatif.
- « Replanifier » : les champs deviennent modifiables ; bouton « Envoyer la mise à jour ».
- Utilisateur non administrateur : vignette inactive, comme aujourd'hui.

### Replanification (mode B)

- Destinataires conservés et ajoutés : invitation mise à jour.
- Destinataires retirés : annulation, à eux seuls.
- La date et l'heure du tableau suivent.

### Annulation

Courriel d'annulation à tous les destinataires de l'envoi en cours. La date planifiée est conservée et redevient
modifiable. Une nouvelle invitation reçoit un nouvel identifiant d'agenda.

### Échec d'envoi

Si le courriel principal ne part pas, rien ne change. Si seule l'annulation aux destinataires retirés échoue, la mise
à jour est enregistrée et l'écran nomme les adresses à prévenir.

### Verrous (serveur)

- L'enregistrement du rétroplanning ne modifie ni la date, ni l'heure, ni l'état d'invitation d'un jalon invité.
- Sondage d'un jalon invité : consultable ; clôture et réouverture refusées.
- Suppression d'un rétroplanning, ou réduction du nombre d'ateliers : refusée si une invitation en cours serait
  perdue.
- Envoyer une invitation sur un jalon déjà invité : refusé.

Annulation et replanification sont réservées aux administrateurs et inscrites au journal.

### Invitations envoyées avant cette version

Le détail n'a pas été conservé. L'identifiant d'agenda se reconstitue (`atelier-<id>-<jalon>@planning-ans`,
séquence 0). La fenêtre propose le jour et l'heure du tableau et les destinataires enregistrés pour le SAMU, et
signale qu'ils sont à vérifier. Si la date a été modifiée après l'envoi, la mise à jour ou l'annulation porte quand
même sur le bon rendez-vous.

## Vérification

- Tests serveur : contenu des deux modes, annulation, verrous, invitation ancienne.
- Tests écran : lecture seule, boutons, colonne verrouillée.
- Essai réel avant la production, vers ses propres adresses (Outlook, et Gmail si possible) : envoi, replanification,
  retrait d'un destinataire, annulation. C'est cet essai qui décide entre B et A.

## Laissé au réalisateur

Noms des routes, découpage des composants, libellés secondaires.
