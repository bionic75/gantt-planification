# Référence de l’API

> Fichier généré par `npm run routes` à partir des routeurs de l’application : ne pas le modifier à la main.

Conventions :

- requêtes et réponses en JSON ; une erreur répond `{ "error": "message" }` avec le statut HTTP correspondant
  (400 requête invalide, 401 non connecté, 403 non autorisé, 404 introuvable, 429 trop de tentatives) ;
- authentification par le cookie de session `gantt.sid`, ouvert par `POST /api/login` ;
- les modifications (POST, PUT, DELETE) envoyées par un navigateur doivent venir de l’application elle-même
  (protection CSRF, voir [securite.md](securite.md)) ;
- API publique : clé dans l’en-tête `X-Api-Key`.

Protections :

| Protection | Accès |
| --- | --- |
| `public` | Publique |
| `auth` | Utilisateur connecté |
| `admin` | Administrateur |
| `superAdmin` | Super administrateur |
| `adminOrRh` | Administrateur ou RH |
| `reporting` | Administrateur, ou profil autorisé à l’onglet Reporting (configuration de l’accès aux onglets) |
| `affectation` | Administrateur ou accès à « Aide à l’affectation » |
| `deploiements` | Accès à « Aide à l’affectation », ou profil Expert métier / Utilisateur / Chef de projet (lecture des déploiements) |
| `chefProjet` | Accès à « Aide à l’affectation » : administrateur, ou chef de projet du déploiement (profil Chef de projet) |
| `deplacements` | Accès à « Suivi des déplacements » |
| `mfaPending` | Connexion en attente de double authentification |
| `apiKey` | Clé d’API (en-tête X-Api-Key) |

451 routes, par module (`backend/src/modules/<module>`) :

## admin

| Méthode | Chemin | Protection |
| --- | --- | --- |
| GET | `/aide.html` | public |
| GET | `/api/email-config` | superAdmin |
| POST | `/api/email-config` | superAdmin |
| POST | `/api/email-config/test` | superAdmin |
| GET | `/api/help/info` | superAdmin |
| POST | `/api/help/upload` | superAdmin |
| DELETE | `/api/help/upload` | superAdmin |
| GET | `/api/settings` | auth |
| POST | `/api/settings` | superAdmin |
| PUT | `/api/settings` | superAdmin |
| GET | `/api/system/version` | public |
| POST | `/api/system/version` | superAdmin |
| GET | `/api/tab-access` | auth |
| PUT | `/api/tab-access` | superAdmin |
| GET | `/api/theme` | public |
| PUT | `/api/theme` | superAdmin |
| GET | `/api/version` | public |
| GET | `/inscriptions/:token` | public |
| GET | `/sondage/:token` | public |

## affectation

| Méthode | Chemin | Protection |
| --- | --- | --- |
| POST | `/api/affectation/asana/apply` | admin |
| GET | `/api/affectation/asana/config` | admin |
| PUT | `/api/affectation/asana/config` | admin |
| PUT | `/api/affectation/asana/links` | admin |
| POST | `/api/affectation/asana/preview` | admin |
| GET | `/api/affectation/asana/projects` | admin |
| POST | `/api/affectation/asana/refresh-all` | admin |
| GET | `/api/affectation/asana/teams` | admin |
| PUT | `/api/affectation/asana/template` | admin |
| GET | `/api/affectation/asana/template-projects` | admin |
| POST | `/api/affectation/asana/test` | admin |
| DELETE | `/api/affectation/asana/token` | admin |
| GET | `/api/affectation/ateliers` | affectation |
| PUT | `/api/affectation/ateliers` | admin |
| GET | `/api/affectation/ateliers-sondages` | affectation |
| DELETE | `/api/affectation/ateliers/:id` | admin |
| POST | `/api/affectation/ateliers/:id/invitation/:ligne` | admin |
| PUT | `/api/affectation/ateliers/:id/invitation/:ligne` | admin |
| POST | `/api/affectation/ateliers/:id/invitation/:ligne/annulation` | admin |
| POST | `/api/affectation/ateliers/:id/send` | admin |
| GET | `/api/affectation/ateliers/:id/sondages/:ligne` | affectation |
| PUT | `/api/affectation/ateliers/:id/sondages/:ligne` | admin |
| DELETE | `/api/affectation/ateliers/:id/sondages/:ligne` | admin |
| POST | `/api/affectation/ateliers/:id/sondages/:ligne/close` | admin |
| POST | `/api/affectation/ateliers/:id/sondages/:ligne/reopen` | admin |
| POST | `/api/affectation/ateliers/:id/sondages/:ligne/send` | admin |
| GET | `/api/affectation/ateliers/meta` | affectation |
| POST | `/api/affectation/ateliers/simulate` | affectation |
| PUT | `/api/affectation/colors` | admin |
| GET | `/api/affectation/config` | deploiements |
| POST | `/api/affectation/deployment-import-mes` | admin |
| GET | `/api/affectation/deployment-map` | auth |
| PUT | `/api/affectation/deployment-samus/:locationId` | admin |
| DELETE | `/api/affectation/deployment-samus/:locationId` | admin |
| GET | `/api/affectation/deployment-statuses` | auth |
| POST | `/api/affectation/deployment-statuses` | admin |
| PUT | `/api/affectation/deployment-statuses-order` | admin |
| PUT | `/api/affectation/deployment-statuses/:id` | admin |
| DELETE | `/api/affectation/deployment-statuses/:id` | admin |
| GET | `/api/affectation/doublons` | admin |
| GET | `/api/affectation/events` | affectation |
| GET | `/api/affectation/export-config` | affectation |
| PUT | `/api/affectation/export-config` | admin |
| POST | `/api/affectation/export/pdf` | affectation |
| POST | `/api/affectation/export/pptx` | affectation |
| GET | `/api/affectation/formations` | affectation |
| PUT | `/api/affectation/formations` | affectation |
| DELETE | `/api/affectation/formations/apprenants/:id` | admin |
| POST | `/api/affectation/formations/calculer` | affectation |
| GET | `/api/affectation/formations/calendrier` | affectation |
| GET | `/api/affectation/formations/copie` | affectation |
| PUT | `/api/affectation/formations/couleurs` | affectation |
| GET | `/api/affectation/formations/destinataires` | affectation |
| GET | `/api/affectation/formations/emargement` | affectation |
| POST | `/api/affectation/formations/envoyer` | affectation |
| GET | `/api/affectation/formations/export` | affectation |
| GET | `/api/affectation/formations/inscriptions` | affectation |
| POST | `/api/affectation/formations/inscriptions` | affectation |
| DELETE | `/api/affectation/formations/inscriptions` | admin |
| PUT | `/api/affectation/formations/inscriptions/:id` | affectation |
| DELETE | `/api/affectation/formations/inscriptions/:id` | affectation |
| POST | `/api/affectation/formations/lien` | affectation |
| DELETE | `/api/affectation/formations/lien` | affectation |
| GET | `/api/affectation/formations/meta` | affectation |
| GET | `/api/affectation/formations/modele` | affectation |
| PUT | `/api/affectation/formations/modele` | admin |
| DELETE | `/api/affectation/formations/modele` | admin |
| GET | `/api/affectation/formations/plan` | affectation |
| DELETE | `/api/affectation/formations/plan` | admin |
| POST | `/api/affectation/formations/sequences` | affectation |
| PUT | `/api/affectation/formations/sequences/:id` | affectation |
| DELETE | `/api/affectation/formations/sequences/:id` | affectation |
| POST | `/api/affectation/formations/versions` | affectation |
| GET | `/api/affectation/formations/versions/:id` | affectation |
| PUT | `/api/affectation/formations/versions/:id` | affectation |
| DELETE | `/api/affectation/formations/versions/:id` | admin |
| PUT | `/api/affectation/formations/versions/:id/contenu` | affectation |
| POST | `/api/affectation/formations/versions/:id/ouvrir` | affectation |
| POST | `/api/affectation/import/asana-csv` | admin |
| POST | `/api/affectation/import/asana-csv/apply` | admin |
| GET | `/api/affectation/pending-days` | auth |
| GET | `/api/affectation/projects` | deploiements |
| POST | `/api/affectation/projects` | admin |
| PUT | `/api/affectation/projects/:id` | admin |
| DELETE | `/api/affectation/projects/:id` | admin |
| POST | `/api/affectation/projects/:id/asana-conflicts` | chefProjet |
| PUT | `/api/affectation/projects/:id/asana-overrides` | admin |
| POST | `/api/affectation/projects/:id/asana-refresh` | chefProjet |
| GET | `/api/affectation/projects/:id/asana-tasks` | admin |
| PUT | `/api/affectation/projects/:id/assignment-days/:stage` | affectation |
| PUT | `/api/affectation/projects/:id/assignments/:stage` | affectation |
| POST | `/api/affectation/projects/:id/assignments/:stage/release` | affectation |
| GET | `/api/affectation/projects/:id/availability/:stage` | affectation |
| POST | `/api/affectation/projects/:id/event-create` | chefProjet |
| PUT | `/api/affectation/projects/:id/event-link` | chefProjet |
| GET | `/api/affectation/projects/:id/events-candidates` | chefProjet |
| GET | `/api/affectation/projects/:id/history` | admin |
| PUT | `/api/affectation/projects/:id/needed` | chefProjet |
| GET | `/api/affectation/projects/:id/sync/:stage` | affectation |
| POST | `/api/affectation/projects/:id/sync/:stage` | affectation |
| GET | `/api/affectation/resources` | affectation |
| GET | `/api/affectation/roadmaps` | affectation |
| POST | `/api/affectation/roadmaps` | affectation |
| DELETE | `/api/affectation/roadmaps/:id` | admin |
| GET | `/api/affectation/roadmaps/:id/:type` | affectation |
| GET | `/api/affectation/stage-event-types` | admin |
| PUT | `/api/affectation/stage-event-types` | admin |
| POST | `/api/affectation/sync-from-events` | affectation |
| GET | `/api/affectation/template` | affectation |
| PUT | `/api/affectation/template` | admin |
| DELETE | `/api/affectation/template` | admin |
| GET | `/api/affectation/template/preview` | affectation |
| GET | `/api/affectation/users` | admin |
| GET | `/api/inscriptions-publiques/:token` | public |
| POST | `/api/inscriptions-publiques/:token/apprenants` | public |
| PUT | `/api/inscriptions-publiques/:token/apprenants/:id` | public |
| DELETE | `/api/inscriptions-publiques/:token/apprenants/:id` | public |
| GET | `/api/sondages-publics/:token` | public |
| POST | `/api/sondages-publics/:token/reponses` | public |

## astreintes

| Méthode | Chemin | Protection |
| --- | --- | --- |
| GET | `/api/all-astreintes-planning` | auth |
| GET | `/api/astreinte/dispos/:expertId/:mois` | admin |
| POST | `/api/astreinte/dispos/:expertId/:mois` | admin |
| POST | `/api/astreinte/generate` | admin |
| POST | `/api/astreinte/indispo` | admin |
| DELETE | `/api/astreinte/indispo/:id` | admin |
| GET | `/api/astreinte/indispos` | admin |
| GET | `/api/astreinte/planning/:mois` | admin |
| PUT | `/api/astreinte/slot/:id` | admin |
| POST | `/api/astreinte/volontaire/:id` | admin |
| GET | `/api/astreinte/volontaires` | admin |
| GET | `/api/astreintes` | auth |
| POST | `/api/astreintes` | auth |
| DELETE | `/api/astreintes-hno/:id` | auth |
| GET | `/api/astreintes-hno/direct` | auth |
| POST | `/api/astreintes-hno/direct` | auth |
| GET | `/api/astreintes-hno/lock-check` | auth |
| PUT | `/api/astreintes/:id` | auth |
| DELETE | `/api/astreintes/:id` | auth |
| GET | `/api/experts-list` | auth |
| GET | `/api/mes-astreintes` | auth |

## astreintes-ho

| Méthode | Chemin | Protection |
| --- | --- | --- |
| GET | `/api/astreintes-ho` | auth |
| POST | `/api/astreintes-ho/automation/:n/send` | admin |
| GET | `/api/astreintes-ho/info` | admin |
| POST | `/api/astreintes-ho/save` | auth |

## auth

| Méthode | Chemin | Protection |
| --- | --- | --- |
| GET | `/api/check-session` | public |
| POST | `/api/forgot-password` | public |
| POST | `/api/login` | public |
| POST | `/api/logout` | public |
| GET | `/api/mfa/config` | superAdmin |
| POST | `/api/mfa/config` | superAdmin |
| POST | `/api/mfa/reset-all` | superAdmin |
| POST | `/api/mfa/reset-totp/:userId` | superAdmin |
| POST | `/api/mfa/send-code` | mfaPending |
| POST | `/api/mfa/totp-confirm` | mfaPending |
| POST | `/api/mfa/totp-setup` | mfaPending |
| GET | `/api/mfa/totp-status/:userId` | mfaPending |
| POST | `/api/mfa/totp-unlock` | mfaPending |
| POST | `/api/mfa/verify` | mfaPending |
| POST | `/api/mobile-login` | public |
| POST | `/api/reset-password` | public |
| POST | `/api/reset-password/check` | public |
| POST | `/api/switch-profile` | auth |

## automations

| Méthode | Chemin | Protection |
| --- | --- | --- |
| GET | `/api/automation/available-months` | superAdmin |
| POST | `/api/automation/cleanup-dates-execute` | superAdmin |
| POST | `/api/automation/cleanup-dates-preview` | superAdmin |
| GET | `/api/automation/config/:id` | superAdmin |
| POST | `/api/automation/config/:id` | superAdmin |
| GET | `/api/automation/diagnose-months` | superAdmin |
| GET | `/api/automation/download/2/:logId` | superAdmin |
| GET | `/api/automation/logs/:id` | superAdmin |
| DELETE | `/api/automation/logs/:id` | superAdmin |
| POST | `/api/automation/preview/2` | superAdmin |
| POST | `/api/automation/send-reminder` | superAdmin |
| POST | `/api/automation/send/2` | superAdmin |
| GET | `/api/automation/test/1` | superAdmin |

## calendar

| Méthode | Chemin | Protection |
| --- | --- | --- |
| GET | `/api/ics-files/school-holidays` | admin |
| POST | `/api/ics-files/school-holidays` | admin |
| DELETE | `/api/ics-files/school-holidays/:id` | admin |
| GET | `/api/ics-files/school-holidays/all-periods` | auth |
| GET | `/api/ics-files/special-dates` | admin |
| POST | `/api/ics-files/special-dates` | admin |
| DELETE | `/api/ics-files/special-dates/:id` | admin |
| PUT | `/api/ics-files/special-dates/:id/config` | admin |
| GET | `/api/ics-files/special-dates/all` | auth |
| GET | `/api/school-holidays` | auth |
| POST | `/api/school-holidays` | admin |

## cra

| Méthode | Chemin | Protection |
| --- | --- | --- |
| POST | `/api/automation/cra/trigger` | admin |
| GET | `/api/cra/:id` | auth |
| POST | `/api/cra/:id/admin-correction` | admin |
| POST | `/api/cra/:id/archive` | admin |
| POST | `/api/cra/:id/astreintes` | auth |
| GET | `/api/cra/:id/collect` | auth |
| POST | `/api/cra/:id/diffuser` | admin |
| GET | `/api/cra/:id/diffusion-log` | auth |
| GET | `/api/cra/:id/diffusion-recipients` | admin |
| POST | `/api/cra/:id/diffusion-resend-all` | admin |
| POST | `/api/cra/:id/diffusion-resend/:logId` | admin |
| GET | `/api/cra/:id/pdf` | auth |
| POST | `/api/cra/:id/prepare-pdf` | adminOrRh |
| POST | `/api/cra/:id/propagate` | auth |
| DELETE | `/api/cra/:id/purge` | admin |
| POST | `/api/cra/:id/recall` | auth |
| POST | `/api/cra/:id/refuser/:niveau` | admin |
| POST | `/api/cra/:id/restore-deleted` | admin |
| POST | `/api/cra/:id/return-to-expert` | admin |
| POST | `/api/cra/:id/rien-a-declarer` | auth |
| POST | `/api/cra/:id/soft-delete` | admin |
| POST | `/api/cra/:id/submit` | auth |
| POST | `/api/cra/:id/unarchive` | admin |
| POST | `/api/cra/:id/visa/:niveau` | admin |
| GET | `/api/cra/admin/archives` | adminOrRh |
| GET | `/api/cra/admin/deleted` | admin |
| GET | `/api/cra/admin/list` | adminOrRh |
| GET | `/api/cra/all-experts` | adminOrRh |
| GET | `/api/cra/all-experts-full` | admin |
| GET | `/api/cra/experts-astreinte` | admin |
| GET | `/api/cra/find-or-create` | auth |
| POST | `/api/cra/launch` | admin |
| GET | `/api/cra/my-list` | auth |
| GET | `/api/cra/pdf-saved/:filename` | auth |
| POST | `/api/cra/rh-recipients` | admin |

## deplacements

| Méthode | Chemin | Protection |
| --- | --- | --- |
| GET | `/api/bons-commande` | deplacements |
| POST | `/api/bons-commande` | superAdmin |
| PUT | `/api/bons-commande/:id` | superAdmin |
| DELETE | `/api/bons-commande/:id` | superAdmin |
| GET | `/api/deplacements` | deplacements |
| POST | `/api/deplacements` | deplacements |
| GET | `/api/deplacements/:id` | deplacements |
| PUT | `/api/deplacements/:id` | deplacements |
| DELETE | `/api/deplacements/:id` | deplacements |
| POST | `/api/deplacements/:id/reaffecter` | deplacements |
| POST | `/api/deplacements/:id/regularisation` | deplacements |
| POST | `/api/deplacements/regularisation-technique` | superAdmin |
| GET | `/api/liste-samu` | deplacements |
| GET | `/api/mes-deplacements` | deplacements |
| GET | `/api/reporting-deplacements` | deplacements |

## dump

| Méthode | Chemin | Protection |
| --- | --- | --- |
| GET | `/api/admin/dump` | admin |
| POST | `/api/admin/dump/inspect` | admin |
| POST | `/api/admin/dump/restore` | admin |
| DELETE | `/api/admin/dump/upload/:token` | admin |

## events

| Méthode | Chemin | Protection |
| --- | --- | --- |
| GET | `/api/custom-events` | admin |
| POST | `/api/custom-events` | admin |
| PUT | `/api/custom-events/:id` | admin |
| DELETE | `/api/custom-events/:id` | admin |
| GET | `/api/custom-events/duplicates` | admin |
| POST | `/api/custom-events/merge` | admin |
| GET | `/api/custom-events/search` | auth |
| GET | `/api/event-types` | auth |
| POST | `/api/event-types` | admin |
| PUT | `/api/event-types/:id` | admin |
| DELETE | `/api/event-types/:id` | admin |
| GET | `/api/event-types/events` | admin |
| PUT | `/api/event-types/events/bulk` | admin |
| GET | `/api/mobile-events` | auth |
| GET | `/api/my-custom-events` | auth |
| POST | `/api/my-custom-events` | auth |
| PUT | `/api/my-custom-events/:id` | auth |
| DELETE | `/api/my-custom-events/:id` | admin |
| POST | `/api/my-custom-events/:id/join` | auth |
| DELETE | `/api/my-custom-events/:id/join` | auth |

## locations

| Méthode | Chemin | Protection |
| --- | --- | --- |
| GET | `/api/locations` | auth |
| POST | `/api/locations` | auth |
| PUT | `/api/locations/:id` | superAdmin |
| DELETE | `/api/locations/:id` | superAdmin |
| GET | `/api/locations/:id/usage` | superAdmin |
| POST | `/api/locations/import` | superAdmin |
| POST | `/api/locations/import/resolve` | superAdmin |

## logs

| Méthode | Chemin | Protection |
| --- | --- | --- |
| GET | `/api/active-sessions` | auth |
| GET | `/api/logs/actions` | superAdmin |
| POST | `/api/logs/add-modification` | auth |
| GET | `/api/logs/planning-debug` | superAdmin |
| DELETE | `/api/logs/purge-all` | superAdmin |
| DELETE | `/api/logs/raz` | superAdmin |
| GET | `/api/logs/user-export` | superAdmin |
| GET | `/api/reporting/connections` | admin |

## notifications

| Méthode | Chemin | Protection |
| --- | --- | --- |
| GET | `/api/email-queue/status/:batchId` | auth |
| DELETE | `/api/notifications/:id` | auth |
| POST | `/api/notifications/clear-all` | superAdmin |
| GET | `/api/notifications/count` | auth |
| POST | `/api/notifications/delete-mine` | auth |
| GET | `/api/notifications/list` | auth |
| POST | `/api/notifications/mark-read` | auth |
| POST | `/api/push-message` | auth |
| POST | `/api/request-assignment` | auth |
| GET | `/api/resource-calendar/:resourceId` | auth |
| POST | `/api/send-assignment-emails` | auth |
| POST | `/api/send-calendar-email` | auth |
| GET | `/api/sse` | auth |
| POST | `/api/teams/test` | superAdmin |

## poi

| Méthode | Chemin | Protection |
| --- | --- | --- |
| GET | `/api/poi` | auth |
| POST | `/api/poi` | auth |
| GET | `/api/poi/:id` | auth |
| PUT | `/api/poi/:id` | auth |
| DELETE | `/api/poi/:id` | auth |
| POST | `/api/poi/:id/comments` | auth |
| PUT | `/api/poi/:id/rating` | auth |
| DELETE | `/api/poi/:id/rating` | auth |
| GET | `/api/poi/:id/route` | auth |
| GET | `/api/poi/addresses` | auth |
| PUT | `/api/poi/comments/:cid` | auth |
| DELETE | `/api/poi/comments/:cid` | auth |
| GET | `/api/poi/meta` | auth |
| GET | `/api/poi/places` | auth |

## public-api

| Méthode | Chemin | Protection |
| --- | --- | --- |
| GET | `/api/admin/api-keys` | admin |
| POST | `/api/admin/api-keys` | admin |
| DELETE | `/api/admin/api-keys/:id` | admin |
| DELETE | `/api/admin/api-keys/:id/permanent` | admin |
| GET | `/api/public/events` | apiKey |

## reporting

| Méthode | Chemin | Protection |
| --- | --- | --- |
| GET | `/api/export/gantt` | auth |
| GET | `/api/export/resources` | auth |
| POST | `/api/reporting/availability` | reporting |
| GET | `/api/reporting/diagnose/:expertId/:year/:month` | reporting |
| GET | `/api/reporting/events-map` | auth |
| POST | `/api/reporting/hno-astreintes` | reporting |

## resources

| Méthode | Chemin | Protection |
| --- | --- | --- |
| PUT | `/api/me/samu-assignments` | auth |
| GET | `/api/resource-samu-assignments` | auth |
| GET | `/api/resources` | auth |
| POST | `/api/resources` | admin |
| PUT | `/api/resources/:id` | admin |
| DELETE | `/api/resources/:id` | admin |
| POST | `/api/resources/:id/astreinte` | admin |
| GET | `/api/resources/:id/effective-mad-rate` | auth |
| GET | `/api/resources/:id/mad-history` | auth |
| POST | `/api/resources/:id/mad-history` | admin |
| PUT | `/api/resources/:id/mad-history/:historyId` | admin |
| DELETE | `/api/resources/:id/mad-history/:historyId` | admin |
| GET | `/api/resources/:id/mad-history/:historyId/particularites` | auth |
| POST | `/api/resources/:id/mad-history/:historyId/particularites` | admin |
| PUT | `/api/resources/:id/mad-history/:historyId/particularites/:particulariteId` | admin |
| DELETE | `/api/resources/:id/mad-history/:historyId/particularites/:particulariteId` | admin |
| GET | `/api/resources/:id/samu-assignments` | auth |
| PUT | `/api/resources/:id/samu-assignments` | admin |
| POST | `/api/resources/:id/toggle` | admin |
| GET | `/api/resources/experts-map` | auth |
| GET | `/api/resources/export` | adminOrRh |

## rida

| Méthode | Chemin | Protection |
| --- | --- | --- |
| GET | `/api/rida` | rida |
| POST | `/api/rida` | admin |
| GET | `/api/rida/:id` | rida |
| PUT | `/api/rida/:id` | rida |
| DELETE | `/api/rida/:id` | admin |
| POST | `/api/rida/:id/asana/apercu` | rida |
| POST | `/api/rida/:id/asana/envoyer` | rida |
| GET | `/api/rida/:id/asana/journal` | rida |
| DELETE | `/api/rida/:id/asana/journal` | admin |
| GET | `/api/rida/:id/asana/journal/:journalId` | rida |
| DELETE | `/api/rida/:id/asana/journal/:journalId` | admin |
| GET | `/api/rida/:id/asana/progression` | rida |
| GET | `/api/rida/:id/lignes` | rida |
| POST | `/api/rida/:id/lignes` | rida |
| PUT | `/api/rida/:id/lignes/:ligneId` | rida |
| DELETE | `/api/rida/:id/lignes/:ligneId` | rida |
| GET | `/api/rida/:id/lignes/:ligneId/commentaires` | rida |
| POST | `/api/rida/:id/lignes/:ligneId/commentaires` | rida |
| PUT | `/api/rida/:id/lignes/:ligneId/commentaires/:commentaireId` | rida |
| DELETE | `/api/rida/:id/lignes/:ligneId/commentaires/:commentaireId` | rida |
| POST | `/api/rida/:id/lignes/:ligneId/dupliquer` | rida |
| GET | `/api/rida/:id/lignes/:ligneId/historique` | rida |
| POST | `/api/rida/:id/lignes/:ligneId/historique/:histId/annuler` | rida |
| PUT | `/api/rida/:id/ordre` | rida |
| GET | `/api/rida/asana/champs` | rida |
| PUT | `/api/rida/asana/champs` | admin |
| GET | `/api/rida/asana/correspondances` | rida |
| PUT | `/api/rida/asana/correspondances` | admin |
| DELETE | `/api/rida/asana/correspondances/:id` | admin |
| GET | `/api/rida/asana/projets` | rida |
| GET | `/api/rida/asana/utilisateurs` | admin |
| GET | `/api/rida/destinataires` | rida |
| POST | `/api/rida/export/mail` | rida |
| POST | `/api/rida/export/mail/envoyer` | rida |
| POST | `/api/rida/export/mail/zip` | rida |
| POST | `/api/rida/export/xlsx` | rida |
| GET | `/api/rida/format-fichier` | rida |
| PUT | `/api/rida/format-fichier` | admin |
| POST | `/api/rida/format-fichier/apercu` | admin |
| POST | `/api/rida/import/analyse` | admin |
| POST | `/api/rida/import/apercu` | admin |
| POST | `/api/rida/import/executer` | admin |
| GET | `/api/rida/import/journal` | admin |
| GET | `/api/rida/import/journal/:id` | admin |
| PUT | `/api/rida/mentions/:mentionId` | rida |
| GET | `/api/rida/modeles-mail` | rida |
| POST | `/api/rida/modeles-mail` | admin |
| PUT | `/api/rida/modeles-mail/:id` | admin |
| DELETE | `/api/rida/modeles-mail/:id` | admin |
| GET | `/api/rida/par-porteur` | rida |
| GET | `/api/rida/referentiels` | rida |
| POST | `/api/rida/referentiels` | admin |
| PUT | `/api/rida/referentiels/:id` | admin |
| GET | `/api/rida/regles` | rida |
| POST | `/api/rida/regles` | admin |
| PUT | `/api/rida/regles/:id` | admin |
| DELETE | `/api/rida/regles/:id` | admin |
| POST | `/api/rida/relance` | rida |
| GET | `/api/rida/themes` | rida |
| POST | `/api/rida/themes` | admin |
| PUT | `/api/rida/themes/:id` | admin |
| DELETE | `/api/rida/themes/:id` | admin |
| PUT | `/api/rida/themes/defaut` | admin |
| GET | `/api/rida/utilisateurs` | rida |
| GET | `/api/rida/vues` | rida |
| POST | `/api/rida/vues` | rida |
| PUT | `/api/rida/vues/:id` | rida |
| DELETE | `/api/rida/vues/:id` | rida |

## schedule

| Méthode | Chemin | Protection |
| --- | --- | --- |
| GET | `/api/schedule` | auth |
| POST | `/api/schedule` | auth |
| POST | `/api/schedule/cleanup-old-format` | admin |
| POST | `/api/schedule/preview-reset-month` | auth |
| POST | `/api/schedule/reset-month` | auth |
| POST | `/api/schedule/save` | auth |

## users

| Méthode | Chemin | Protection |
| --- | --- | --- |
| GET | `/api/app-access` | superAdmin |
| POST | `/api/app-access/:app/users` | superAdmin |
| DELETE | `/api/app-access/:app/users/:userId` | superAdmin |
| POST | `/api/profile/change-password` | auth |
| GET | `/api/profile/photo` | auth |
| POST | `/api/profile/photo` | auth |
| GET | `/api/user/email-by-resource/:resourceId` | auth |
| GET | `/api/users` | admin |
| POST | `/api/users` | superAdmin |
| PUT | `/api/users/:id` | superAdmin |
| DELETE | `/api/users/:id` | superAdmin |
| POST | `/api/users/:id/amoa-ced` | superAdmin |
| POST | `/api/users/:id/astreinte-access` | superAdmin |
| POST | `/api/users/:id/astreinte-ho-ans` | superAdmin |
| PUT | `/api/users/:id/default-tab` | auth |
| POST | `/api/users/:id/force-logout` | superAdmin |
| POST | `/api/users/:id/reporting-access` | superAdmin |
| POST | `/api/users/:id/reset-password` | superAdmin |
| POST | `/api/users/:id/rh-access` | superAdmin |
| POST | `/api/users/:id/toggle` | superAdmin |
| GET | `/api/users/amoa-ced` | deplacements |
| GET | `/api/users/public` | auth |
| GET | `/api/users/search` | admin |
