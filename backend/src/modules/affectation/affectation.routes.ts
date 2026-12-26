// Aide à l'affectation opérationnelle (déploiements des SAMU) : /api/affectation
import { Router } from 'express';
import {
    requireAdmin,
    requireAdminOrChefDeProjetDuDeploiement,
    requireAffectationAccess,
    requireAuth,
    requireDeploiementsLecture
} from '../../middlewares/auth.ts';
import { inscriptionPubliqueLimiters, sondagePublicLimiters } from '../../middlewares/rate-limit.ts';
import { asyncHandler as h } from '../../middlewares/error-handler.ts';
import * as ctrl from './affectation.controller.ts';
import * as asana from './asana.controller.ts';
import * as ateliers from './ateliers.controller.ts';
import * as formations from './formations.controller.ts';
import * as sondages from './sondages.controller.ts';
import * as statuts from './statuts.controller.ts';
import * as exp from './export.controller.ts';
import * as roadmaps from './roadmaps.controller.ts';

const router = Router();

// Configuration, référentiels
router.get('/affectation/config', requireDeploiementsLecture, h(ctrl.config));
router.put('/affectation/colors', requireAdmin, h(ctrl.saveColors));
router.get('/affectation/users', requireAdmin, h(ctrl.users));
router.get('/affectation/doublons', requireAdmin, h(ctrl.doublons));
router.get('/affectation/resources', requireAffectationAccess, h(ctrl.resources));

// Statuts de déploiement (couleur, ordre) et carte des déploiements
router.get('/affectation/deployment-statuses', requireAuth, h(statuts.list));
router.get('/affectation/deployment-map', requireAuth, h(statuts.map));
router.post('/affectation/deployment-statuses', requireAdmin, h(statuts.create));
router.put('/affectation/deployment-statuses-order', requireAdmin, h(statuts.reorder));
router.put('/affectation/deployment-statuses/:id', requireAdmin, h(statuts.update));
router.delete('/affectation/deployment-statuses/:id', requireAdmin, h(statuts.remove));
router.put('/affectation/deployment-samus/:locationId', requireAdmin, h(statuts.setSamuStatus));
router.delete('/affectation/deployment-samus/:locationId', requireAdmin, h(statuts.removeSamu));
router.post('/affectation/deployment-import-mes', requireAdmin, h(statuts.importMes));

// Déploiements
router.get('/affectation/projects', requireDeploiementsLecture, h(ctrl.listProjects));
router.post('/affectation/projects', requireAdmin, h(ctrl.createProject));
router.put('/affectation/projects/:id', requireAdmin, h(ctrl.updateProject));
router.delete('/affectation/projects/:id', requireAdmin, h(ctrl.deleteProject));
// Ressources nécessaires par activité : administrateur, ou chef de projet de ce déploiement
router.put('/affectation/projects/:id/needed', requireAdminOrChefDeProjetDuDeploiement, h(ctrl.setNeeded));
// Historique et correspondance : onglet Administration de l'application (administrateur)
router.get('/affectation/projects/:id/history', requireAffectationAccess, requireAdmin, h(ctrl.history));

// Ressources affectées et disponibilités
router.put('/affectation/projects/:id/assignments/:stage', requireAffectationAccess, h(ctrl.setAssignments));
router.put('/affectation/projects/:id/assignment-days/:stage', requireAffectationAccess, h(ctrl.setAssignmentDays));
router.post('/affectation/projects/:id/assignments/:stage/release', requireAffectationAccess, h(ctrl.release));
router.get('/affectation/projects/:id/availability/:stage', requireAffectationAccess, h(ctrl.availability));

// Activités et événements
router.get('/affectation/stage-event-types', requireAffectationAccess, requireAdmin, h(ctrl.stageEventTypes));
router.put('/affectation/stage-event-types', requireAdmin, h(ctrl.saveStageEventTypes));
router.get('/affectation/pending-days', requireAuth, h(ctrl.pendingDays));
router.get('/affectation/events', requireAffectationAccess, h(ctrl.events));
router.get(
    '/affectation/projects/:id/events-candidates',
    requireAdminOrChefDeProjetDuDeploiement,
    h(ctrl.eventCandidates)
);
router.put('/affectation/projects/:id/event-link', requireAdminOrChefDeProjetDuDeploiement, h(ctrl.setEventLink));
router.post('/affectation/projects/:id/event-create', requireAdminOrChefDeProjetDuDeploiement, h(ctrl.createEvent));
router.post('/affectation/sync-from-events', requireAffectationAccess, h(ctrl.syncFromEvents));
router.get('/affectation/projects/:id/sync/:stage', requireAffectationAccess, h(ctrl.syncPreview));
router.post('/affectation/projects/:id/sync/:stage', requireAffectationAccess, h(ctrl.syncApply));

// À chaque création, modification ou suppression d'événement, les affectations des déploiements suivent
router.use(['/my-custom-events', '/custom-events'], ctrl.eventsHook);

// Planification des ateliers métier : rétroplanning automatisé par SAMU
router.get('/affectation/ateliers/meta', requireAffectationAccess, h(ateliers.meta));
router.post('/affectation/ateliers/simulate', requireAffectationAccess, h(ateliers.simulate));
router.get('/affectation/ateliers', requireAffectationAccess, h(ateliers.list));
router.put('/affectation/ateliers', requireAdmin, h(ateliers.save));
router.delete('/affectation/ateliers/:id', requireAdmin, h(ateliers.remove));
router.post('/affectation/ateliers/:id/send', requireAdmin, h(ateliers.send));
router.post('/affectation/ateliers/:id/invitation/:ligne', requireAdmin, h(ateliers.invite));
router.put('/affectation/ateliers/:id/invitation/:ligne', requireAdmin, h(ateliers.reschedule));
router.post('/affectation/ateliers/:id/invitation/:ligne/annulation', requireAdmin, h(ateliers.cancel));
// Sondages de date des jalons (conception par les administrateurs ; accès public par jeton)
router.get('/affectation/ateliers-sondages', requireAffectationAccess, h(sondages.list));
router.get('/affectation/ateliers/:id/sondages/:ligne', requireAffectationAccess, h(sondages.get));
router.put('/affectation/ateliers/:id/sondages/:ligne', requireAdmin, h(sondages.save));
router.post('/affectation/ateliers/:id/sondages/:ligne/send', requireAdmin, h(sondages.send));
router.post('/affectation/ateliers/:id/sondages/:ligne/close', requireAdmin, h(sondages.close));
router.post('/affectation/ateliers/:id/sondages/:ligne/reopen', requireAdmin, h(sondages.reopen));
router.delete('/affectation/ateliers/:id/sondages/:ligne', requireAdmin, h(sondages.remove));
router.get('/sondages-publics/:token', sondagePublicLimiters.read, h(sondages.publicGet));
router.post('/sondages-publics/:token/reponses', sondagePublicLimiters.answer, h(sondages.publicRespond));

// Planification des formations présentielles (experts métier : tout compte ayant accès à l'application)
router.get('/affectation/formations/meta', requireAffectationAccess, h(formations.meta));
router.get('/affectation/formations/calendrier', requireAffectationAccess, h(formations.calendrier));
router.post('/affectation/formations/calculer', requireAffectationAccess, h(formations.calculer));
router.get('/affectation/formations/plan', requireAffectationAccess, h(formations.plan));
router.get('/affectation/formations', requireAffectationAccess, h(formations.liste));
router.get('/affectation/formations/export', requireAffectationAccess, h(formations.exporter));
router.get('/affectation/formations/copie', requireAffectationAccess, h(formations.copie));
router.get('/affectation/formations/modele', requireAffectationAccess, h(formations.modele));
router.put('/affectation/formations/modele', requireAdmin, h(formations.importerModele));
router.delete('/affectation/formations/modele', requireAdmin, h(formations.supprimerModele));
router.get('/affectation/formations/destinataires', requireAffectationAccess, h(formations.destinataires));
router.post('/affectation/formations/envoyer', requireAffectationAccess, h(formations.envoyer));
// Inscriptions : gestion par les comptes, page du SAMU sans compte (jeton), effacement réservé aux administrateurs
router.get('/affectation/formations/inscriptions', requireAffectationAccess, h(formations.gestionInscriptions));
router.post('/affectation/formations/inscriptions', requireAffectationAccess, h(formations.inscrire));
router.put('/affectation/formations/inscriptions/:id', requireAffectationAccess, h(formations.modifierInscription));
router.delete('/affectation/formations/inscriptions/:id', requireAffectationAccess, h(formations.retirerInscription));
router.delete('/affectation/formations/inscriptions', requireAdmin, h(formations.effacerInscriptions));
router.delete('/affectation/formations/apprenants/:id', requireAdmin, h(formations.effacerInscriptions));
router.post('/affectation/formations/lien', requireAffectationAccess, h(formations.creerLien));
router.delete('/affectation/formations/lien', requireAffectationAccess, h(formations.revoquerLien));
router.get('/affectation/formations/emargement', requireAffectationAccess, h(formations.emargement));
router.get('/inscriptions-publiques/:token', inscriptionPubliqueLimiters.read, h(formations.pageSamu));
router.post('/inscriptions-publiques/:token/apprenants', inscriptionPubliqueLimiters.write, h(formations.pageInscrire));
router.put(
    '/inscriptions-publiques/:token/apprenants/:id',
    inscriptionPubliqueLimiters.write,
    h(formations.pageModifier)
);
router.delete(
    '/inscriptions-publiques/:token/apprenants/:id',
    inscriptionPubliqueLimiters.write,
    h(formations.pageRetirer)
);
router.delete('/affectation/formations/plan', requireAdmin, h(formations.supprimerPlan));
router.put('/affectation/formations', requireAffectationAccess, h(formations.enregistrer));
router.post('/affectation/formations/versions', requireAffectationAccess, h(formations.enregistrerVersion));
router.get('/affectation/formations/versions/:id', requireAffectationAccess, h(formations.lireVersion));
router.put('/affectation/formations/versions/:id', requireAffectationAccess, h(formations.validerVersion));
router.put('/affectation/formations/versions/:id/contenu', requireAffectationAccess, h(formations.remplacerVersion));
router.post('/affectation/formations/versions/:id/ouvrir', requireAffectationAccess, h(formations.ouvrirVersion));
router.delete('/affectation/formations/versions/:id', requireAdmin, h(formations.supprimerVersion));
router.post('/affectation/formations/sequences', requireAffectationAccess, h(formations.ajouterSequence));
router.put('/affectation/formations/sequences/:id', requireAffectationAccess, h(formations.modifierSequence));
router.delete('/affectation/formations/sequences/:id', requireAffectationAccess, h(formations.supprimerSequence));
router.put('/affectation/formations/couleurs', requireAffectationAccess, h(formations.couleurs));

// Import depuis Asana
router.post('/affectation/import/asana-csv', requireAdmin, h(asana.csvPreview));
router.post('/affectation/import/asana-csv/apply', requireAdmin, h(asana.csvApply));
router.get('/affectation/asana/teams', requireAdmin, h(asana.teams));
router.get('/affectation/asana/config', requireAdmin, h(asana.getConfig));
router.put('/affectation/asana/config', requireAdmin, h(asana.saveConfig));
router.delete('/affectation/asana/token', requireAdmin, h(asana.deleteToken));
router.post('/affectation/asana/test', requireAdmin, h(asana.test));
router.get('/affectation/asana/template-projects', requireAdmin, h(asana.templateProjects));
router.put('/affectation/asana/template', requireAdmin, h(asana.saveTemplate));
router.get('/affectation/asana/projects', requireAdmin, h(asana.projects));
router.put('/affectation/asana/links', requireAdmin, h(asana.setLink));
router.post('/affectation/asana/preview', requireAdmin, h(asana.preview));
router.post('/affectation/asana/apply', requireAdmin, h(asana.apply));
router.post('/affectation/asana/refresh-all', requireAdmin, h(asana.refreshAll));
// Rafraîchissement d'un déploiement : administrateur, ou chef de projet de ce déploiement
router.post('/affectation/projects/:id/asana-refresh', requireAdminOrChefDeProjetDuDeploiement, h(asana.refreshOne));
router.post(
    '/affectation/projects/:id/asana-conflicts',
    requireAdminOrChefDeProjetDuDeploiement,
    h(asana.resolveConflicts)
);
router.get('/affectation/projects/:id/asana-tasks', requireAdmin, h(asana.tasks));
router.put('/affectation/projects/:id/asana-overrides', requireAdmin, h(asana.saveOverrides));

// Exports et modèle PowerPoint
router.get('/affectation/template', requireAffectationAccess, h(exp.getTemplate));
router.get('/affectation/template/preview', requireAffectationAccess, h(exp.templatePreview));
router.put('/affectation/template', requireAdmin, h(exp.saveTemplate));
router.delete('/affectation/template', requireAdmin, h(exp.deleteTemplate));
router.get('/affectation/export-config', requireAffectationAccess, h(exp.getNameConfig));
router.put('/affectation/export-config', requireAdmin, h(exp.saveNameConfig));
router.post('/affectation/export/pdf', requireAffectationAccess, h(exp.exportPdf));
router.post('/affectation/export/pptx', requireAffectationAccess, h(exp.exportPptx));

// Roadmap sauvegardée (PDF et PowerPoint) : sauvegarde depuis la fenêtre Roadmap, historique dans l'Administration
router.get('/affectation/roadmaps', requireAffectationAccess, h(roadmaps.lister));
router.post('/affectation/roadmaps', requireAffectationAccess, h(roadmaps.sauvegarder));
router.get('/affectation/roadmaps/:id/:type', requireAffectationAccess, h(roadmaps.fichier));
router.delete('/affectation/roadmaps/:id', requireAdmin, h(roadmaps.supprimer));

export default router;
