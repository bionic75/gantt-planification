# Envois de courriels : même déroulé et mêmes messages dans toute l'application — conception

## Intention

Les écrans qui envoient des courriels (calendrier, demandes et invitations, sondage, sollicitation d'événement, astreintes HO,
CRA, automatisations, utilisateurs, test SMTP) avaient chacun leur vocabulaire (« email », « e-mail », « mail »), leurs
icônes, leurs confirmations (ou pas) et leur traitement des échecs. Le but : un seul déroulé.

## Règle choisie par l'utilisateur

**Toujours confirmer** avant un envoi.

## Déroulé commun (`frontend/src/outils/courriels.ts`)

- **Avant** : « Un courriel [« objet »] sera envoyé à N destinataire(s) : noms. » (cinq noms au plus, puis « et N autres » ;
  « aux destinataires configurés » quand le serveur les détermine). Boutons Envoyer / Annuler.
- **Après** : « ✅ Courriel envoyé à N destinataire(s) [: noms]. » ; partiel « ⚠️ … à X destinataires sur N. Échec pour : … » ;
  rien « ❌ Aucun courriel envoyé. [cause] » (point final ajouté à la cause).
- Vocabulaire : « courriel ».

## Hors périmètre

Codes de connexion (double authentification, mot de passe oublié) : envoyés à la demande de la personne qui se connecte, hors
écrans de l'application. Libellés des boutons existants (« Renvoyer l'email »…) inchangés.

## Écrans repris

Planification (calendrier d'un expert) · demande d'affectation · invitations d'affectation · invitation et sondage d'atelier ·
sollicitation à l'ajout et à la modification d'un événement · astreintes HO · CRA (diffusion, renvoi, refus) · automatisations
(rappel de disponibilités, sauvegarde, astreintes HO, workflow CRA) · création et réinitialisation d'un mot de passe · test SMTP.

## Limites

- Un courriel « envoyé » est accepté et remis en file d'envoi par la plateforme ; le serveur ne renvoie pas toujours le détail
  des échecs (seuls les lots suivis, comme les invitations d'affectation, rapportent le nombre d'échecs).
