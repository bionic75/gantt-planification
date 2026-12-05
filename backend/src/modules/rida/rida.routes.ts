// RIDA : ouvert à tous les comptes tant que l'application est activée (Administration globale) ; référentiels,
// suppression d'un RIDA et activation réservés à l'administrateur
import { Router } from 'express';
import { requireAdmin, requireRidaAccess } from '../../middlewares/auth.ts';
import { asyncHandler as h } from '../../middlewares/error-handler.ts';
import * as ctrl from './rida.controller.ts';

const router = Router();
const acces = requireRidaAccess;

router.get('/rida/referentiels', acces, h(ctrl.referentiels));
router.post('/rida/referentiels', acces, requireAdmin, h(ctrl.addReferentiel));
router.put('/rida/referentiels/:id', acces, requireAdmin, h(ctrl.updateReferentiel));

// Import du classeur Excel : administrateur (avant /rida/:id)
router.post('/rida/import/analyse', acces, requireAdmin, h(ctrl.importAnalyser));
router.post('/rida/import/apercu', acces, requireAdmin, h(ctrl.importApercu));
router.post('/rida/import/executer', acces, requireAdmin, h(ctrl.importExecuter));
router.get('/rida/import/journal', acces, requireAdmin, h(ctrl.importJournal));
router.get('/rida/import/journal/:id', acces, requireAdmin, h(ctrl.importRapport));

// Règles de mise en forme (écriture : administrateur), vues enregistrées, page « par porteur » (avant /rida/:id)
router.get('/rida/regles', acces, h(ctrl.regles));
router.post('/rida/regles', acces, requireAdmin, h(ctrl.addRegle));
router.put('/rida/regles/:id', acces, requireAdmin, h(ctrl.updateRegle));
router.delete('/rida/regles/:id', acces, requireAdmin, h(ctrl.removeRegle));
router.get('/rida/vues', acces, h(ctrl.vues));
router.post('/rida/vues', acces, h(ctrl.addVue));
router.put('/rida/vues/:id', acces, h(ctrl.updateVue));
router.delete('/rida/vues/:id', acces, h(ctrl.removeVue));
router.get('/rida/par-porteur', acces, h(ctrl.parPorteur));
router.put('/rida/mentions/:mentionId', acces, h(ctrl.traiterMention));

// Thèmes, modèles de mail (écriture : administrateur) et exports (avant /rida/:id)
router.get('/rida/themes', acces, h(ctrl.listThemes));
router.post('/rida/themes', acces, requireAdmin, h(ctrl.addTheme));
router.put('/rida/themes/defaut', acces, requireAdmin, h(ctrl.themeDefaut));
router.put('/rida/themes/:id', acces, requireAdmin, h(ctrl.updateTheme));
router.delete('/rida/themes/:id', acces, requireAdmin, h(ctrl.removeTheme));
router.get('/rida/modeles-mail', acces, h(ctrl.modelesMail));
router.post('/rida/modeles-mail', acces, requireAdmin, h(ctrl.addModele));
router.put('/rida/modeles-mail/:id', acces, requireAdmin, h(ctrl.updateModele));
router.delete('/rida/modeles-mail/:id', acces, requireAdmin, h(ctrl.removeModele));
router.get('/rida/format-fichier', acces, h(ctrl.formatFichier));
router.put('/rida/format-fichier', acces, requireAdmin, h(ctrl.saveFormatFichier));
router.post('/rida/format-fichier/apercu', acces, requireAdmin, h(ctrl.apercuFormatFichier));
router.post('/rida/export/xlsx', acces, h(ctrl.exportExcel));
router.post('/rida/export/mail', acces, h(ctrl.exportMail));
router.get('/rida/destinataires', acces, h(ctrl.destinatairesMail));
router.post('/rida/export/mail/envoyer', acces, h(ctrl.exportMailEnvoyer));
router.post('/rida/export/mail/zip', acces, h(ctrl.exportMailZip));
router.post('/rida/relance', acces, h(ctrl.exportRelance));

// Synchronisation ASANA : correspondances (administrateur), aperçu, envoi et journal par RIDA
router.get('/rida/asana/correspondances', acces, h(ctrl.asanaCorrespondances));
router.put('/rida/asana/correspondances', acces, requireAdmin, h(ctrl.asanaSaveCorrespondance));
router.delete('/rida/asana/correspondances/:id', acces, requireAdmin, h(ctrl.asanaDeleteCorrespondance));
router.get('/rida/asana/champs', acces, h(ctrl.asanaChamps));
router.put('/rida/asana/champs', acces, requireAdmin, h(ctrl.asanaSaveChamps));
router.get('/rida/asana/projets', acces, h(ctrl.asanaProjets));
router.get('/rida/asana/utilisateurs', acces, requireAdmin, h(ctrl.asanaUtilisateurs));

router.get('/rida/utilisateurs', acces, h(ctrl.utilisateurs));

router.get('/rida', acces, h(ctrl.list));
router.post('/rida', acces, requireAdmin, h(ctrl.create));
router.get('/rida/:id', acces, h(ctrl.detail));
router.put('/rida/:id', acces, h(ctrl.update));
router.delete('/rida/:id', acces, requireAdmin, h(ctrl.remove));

router.post('/rida/:id/asana/apercu', acces, h(ctrl.asanaApercu));
router.post('/rida/:id/asana/envoyer', acces, h(ctrl.asanaEnvoyer));
router.get('/rida/:id/asana/progression', acces, h(ctrl.asanaProgression));
router.get('/rida/:id/asana/journal', acces, h(ctrl.asanaJournal));
router.delete('/rida/:id/asana/journal', acces, requireAdmin, h(ctrl.asanaJournalSupprimer));
router.delete('/rida/:id/asana/journal/:journalId', acces, requireAdmin, h(ctrl.asanaJournalSupprimer));
router.get('/rida/:id/asana/journal/:journalId', acces, h(ctrl.asanaJournalDetail));

router.get('/rida/:id/lignes', acces, h(ctrl.lignes));
router.post('/rida/:id/lignes', acces, h(ctrl.createLigne));
router.put('/rida/:id/lignes/:ligneId', acces, h(ctrl.updateLigne));
router.delete('/rida/:id/lignes/:ligneId', acces, h(ctrl.removeLigne));
router.post('/rida/:id/lignes/:ligneId/dupliquer', acces, h(ctrl.dupliquerLigne));
router.put('/rida/:id/ordre', acces, h(ctrl.ordonnerLignes));
router.get('/rida/:id/lignes/:ligneId/historique', acces, h(ctrl.historiqueLigne));
router.post('/rida/:id/lignes/:ligneId/historique/:histId/annuler', acces, h(ctrl.annulerModification));
router.get('/rida/:id/lignes/:ligneId/commentaires', acces, h(ctrl.commentaires));
router.post('/rida/:id/lignes/:ligneId/commentaires', acces, h(ctrl.addCommentaire));
router.put('/rida/:id/lignes/:ligneId/commentaires/:commentaireId', acces, h(ctrl.updateCommentaire));
router.delete('/rida/:id/lignes/:ligneId/commentaires/:commentaireId', acces, h(ctrl.removeCommentaire));

export default router;
