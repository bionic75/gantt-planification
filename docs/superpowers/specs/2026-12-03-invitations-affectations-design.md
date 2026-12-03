# Invitations Outlook des affectations : mise à jour et retrait des rendez-vous

## Intention

Les invitations envoyées depuis la Planification (bouton « courrier ») doivent se comporter comme celles des ateliers métier : un vrai rendez-vous Outlook qui se met à jour quand l'affectation change et qui disparaît de l'agenda quand elle est retirée.

## Constat sur l'existant

- `buildAssignmentEmails` (`backend/src/modules/notifications/notifications.emails.ts`) appelle `generateICSUid()` à chaque envoi, y compris pour les annulations : Outlook ne peut jamais relier une annulation à l'invitation d'origine. Les rendez-vous ne sont donc jamais retirés des agendas.
- Une modification envoie une annulation (identifiant inconnu d'Outlook) puis une nouvelle invitation, par demi-journée.
- Les ateliers métier (`ateliers.invitations.ts`) mémorisent l'identifiant, la version (`SEQUENCE`), l'organisateur et les destinataires de chaque rendez-vous envoyé ; une mise à jour reprend l'identifiant, une annulation le vise.
- Le courriel est déjà un message d'agenda (`icalEvent`, `METHOD:REQUEST` / `CANCEL`) avec un gabarit propre.

## Objectifs

- Un rendez-vous par bloc contigu de demi-journées de même activité et même lieu (comme aujourd'hui), mémorisé avec son identifiant.
- Un bloc qui s'allonge, se raccourcit ou change d'activité : mise à jour du même rendez-vous (même identifiant, `SEQUENCE` + 1).
- Un bloc retiré : annulation de ce rendez-vous (même identifiant, `METHOD:CANCEL`).
- Organisateur : la personne qui envoie, mise en copie pour que le rendez-vous apparaisse aussi dans son agenda (comme les ateliers).
- Même déroulé et mêmes messages que le reste de l'application (confirmation puis bilan, `outils/courriels.ts`).

## Hors périmètre

- Les invitations déjà envoyées avant cette version : leur identifiant n'a pas été conservé, elles ne pourront pas être retirées des agendas. Seules les invitations envoyées à partir de cette version le seront.
- Aucun changement de la grille ni de la façon dont la fenêtre des invitations regroupe les affectations en attente.

## Approches étudiées

1. **Un rendez-vous par bloc contigu, mémorisé (retenue).** Table d'invitations ; l'envoi applique les changements en attente aux blocs mémorisés. Un agenda lisible (un rendez-vous par mission), mises à jour fidèles, un peu plus de logique serveur.
2. Un rendez-vous par demi-journée, identifiant déduit de l'expert, la date et la demi-journée. Sans mémorisation, mais un déplacement sur cinq jours produit dix rendez-vous.
3. Garder les identifiants aléatoires et seulement corriger les libellés : ne règle pas le retrait des agendas, écartée.

Choix de l'utilisateur : approche 1 ; une modification met à jour le même rendez-vous (et non « annulation puis nouvelle invitation ») ; organisateur = personne qui envoie, avec copie.

## Conception

### Données

Nouvelle table `assignment_invitations` (migration Prisma, trois fournisseurs) :
`id`, `resource_id`, `attendee_email`, `attendee_name`, `uid` (unique), `sequence`, `status` (`active` | `cancelled`), `activity_code`, `activity`, `location`, `slots` (JSON : `[{date, period}]`), `organizer_id`, `organizer_name`, `organizer_email`, `created_at`, `updated_at`.

### Calcul d'un envoi (par expert)

`planifierInvitations(blocsActifs, changements)`, fonction pure testée :

1. Retirer des blocs actifs les demi-journées supprimées ou modifiées (l'ancienne affectation).
2. Ajouter les demi-journées nouvelles et la nouvelle part des modifiées.
3. Regrouper les demi-journées des blocs touchés et des ajouts par contiguïté, activité et lieu (`groupContiguousAssignments`). Un groupe qui recoupe un bloc touché reprend le plus recoupé : **mise à jour** de ce bloc si son contenu change. Un groupe sans bloc d'origine : **nouveau** rendez-vous. Un bloc touché qui n'a plus de demi-journée : **annulation**.
4. Les blocs non touchés restent inchangés, même s'ils deviennent contigus à un autre.

### Envoi

- Nouveau : identifiant aléatoire, `SEQUENCE:0`, organisateur = personne connectée, copie envoyée à l'organisateur.
- Mise à jour : même identifiant, `SEQUENCE` + 1, `METHOD:REQUEST`.
- Annulation : même identifiant, `SEQUENCE` + 1, `METHOD:CANCEL`, `STATUS:CANCELLED`.
- Une mise à jour ou une annulation faite par une autre personne que l'organisateur d'origine garde l'organisateur d'origine dans le rendez-vous (Outlook ignore les changements d'un autre organisateur) ; le courriel dit qui a fait le changement.
- Les blocs sont enregistrés dans la même transaction que la mise en file d'envoi.
- Calendrier : fuseau `Europe/Paris` explicite (`TZID`), `LAST-MODIFIED`, pour que l'horaire soit correct dans Outlook quelle que soit la machine.

### Interface

Aucun nouvel écran. Le bilan indique mises à jour et annulations (« 2 nouveau(x), 1 mis à jour, 1 annulé »). L'aide est complétée.

## Constraints

- Les trois fournisseurs de base de données (SQLite, PostgreSQL, MySQL) : migration par `npm run db:migration`.
- Droits inchangés : profil RH exclu, destinataires limités aux utilisateurs rattachés à la ressource.
- Une demi-journée appartient à au plus un bloc actif d'un expert.

## Reste au développeur

Nom exact des fichiers du nouveau module, textes précis du bilan et de l'aide, détails du gabarit du courriel de mise à jour.
