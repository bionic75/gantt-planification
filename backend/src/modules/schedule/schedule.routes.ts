// Planning : /api/schedule
import { Router } from 'express';
import { rejectChefDeProjet, requireAdmin, requireAuth } from '../../middlewares/auth.ts';
import { asyncHandler as h } from '../../middlewares/error-handler.ts';
import * as ctrl from './schedule.controller.ts';

const router = Router();

router.get('/schedule', requireAuth, h(ctrl.get));
// Profil « utilisateur » : affectations des experts disponibles seulement (contrôleur), sans remise à zéro
// Profil « chef de projet » : planning en lecture seule
router.post('/schedule', requireAuth, rejectChefDeProjet, h(ctrl.save));
router.post('/schedule/save', requireAuth, rejectChefDeProjet, h(ctrl.saveBatch));
router.post('/schedule/preview-reset-month', requireAuth, h(ctrl.previewResetMonth));
router.post('/schedule/reset-month', requireAuth, ctrl.rejectReadOnlyProfile, h(ctrl.resetMonth));
router.post('/schedule/cleanup-old-format', requireAdmin, h(ctrl.cleanupLegacyFormat));

export default router;
