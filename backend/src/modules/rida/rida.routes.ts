// RIDA : ouvert à tous les comptes tant que l'application est activée (Administration globale) ; référentiels,
// suppression d'un RIDA et activation réservés à l'administrateur
import { Router } from 'express';
import { requireAdmin, requireAuth, requireRidaAccess } from '../../middlewares/auth.ts';
import { asyncHandler as h } from '../../middlewares/error-handler.ts';
import * as ctrl from './rida.controller.ts';

const router = Router();
const acces = requireRidaAccess;

router.get('/rida/parametres', requireAuth, h(ctrl.parametres));
router.put('/rida/parametres', requireAuth, requireAdmin, h(ctrl.modifierParametres));

router.get('/rida/referentiels', acces, h(ctrl.referentiels));
router.post('/rida/referentiels', acces, requireAdmin, h(ctrl.addReferentiel));
router.put('/rida/referentiels/:id', acces, requireAdmin, h(ctrl.updateReferentiel));

// Import du classeur Excel : administrateur (avant /rida/:id)
router.post('/rida/import/analyse', acces, requireAdmin, h(ctrl.importAnalyser));
router.post('/rida/import/apercu', acces, requireAdmin, h(ctrl.importApercu));
router.post('/rida/import/executer', acces, requireAdmin, h(ctrl.importExecuter));
router.get('/rida/import/journal', acces, requireAdmin, h(ctrl.importJournal));
router.get('/rida/import/journal/:id', acces, requireAdmin, h(ctrl.importRapport));

router.get('/rida/utilisateurs', acces, h(ctrl.utilisateurs));

router.get('/rida', acces, h(ctrl.list));
router.post('/rida', acces, requireAdmin, h(ctrl.create));
router.get('/rida/:id', acces, h(ctrl.detail));
router.put('/rida/:id', acces, h(ctrl.update));
router.delete('/rida/:id', acces, requireAdmin, h(ctrl.remove));

router.get('/rida/:id/lignes', acces, h(ctrl.lignes));
router.post('/rida/:id/lignes', acces, h(ctrl.createLigne));
router.put('/rida/:id/lignes/:ligneId', acces, h(ctrl.updateLigne));
router.delete('/rida/:id/lignes/:ligneId', acces, h(ctrl.removeLigne));

export default router;
