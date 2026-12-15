// Administration : configuration email, version, paramètres, accès aux onglets, thèmes, aide
import { Router } from 'express';
import { requireAuth, requireSuperAdmin } from '../../middlewares/auth.ts';
import { asyncHandler as h } from '../../middlewares/error-handler.ts';
import * as ctrl from './admin.controller.ts';

const router = Router();

// Configuration email
router.get('/email-config', requireSuperAdmin, h(ctrl.getEmailConfig));
router.post('/email-config', requireSuperAdmin, h(ctrl.saveEmailConfig));
router.post('/email-config/test', requireSuperAdmin, h(ctrl.testEmailConfig));

// Version (publiques en lecture)
router.post('/system/version', requireSuperAdmin, h(ctrl.setSystemVersion));
router.get('/system/version', h(ctrl.getSystemVersion));
router.get('/version', h(ctrl.getAppVersion));

// Paramètres (POST : alias utilisé par l'interface)
router.get('/settings', requireAuth, h(ctrl.listSettings));
router.put('/settings', requireAuth, requireSuperAdmin, h(ctrl.saveSetting));
router.post('/settings', requireAuth, requireSuperAdmin, h(ctrl.saveSetting));

// Accès aux onglets par profil
router.get('/tab-access', requireAuth, h(ctrl.getTabAccess));
router.put('/tab-access', requireSuperAdmin, h(ctrl.saveTabAccess));

// Thème d'affichage (public en lecture)
router.get('/theme', h(ctrl.getTheme));
router.put('/theme', requireSuperAdmin, h(ctrl.saveTheme));

// Aide personnalisée
router.post('/help/upload', requireSuperAdmin, h(ctrl.uploadHelp));
router.delete('/help/upload', requireSuperAdmin, h(ctrl.deleteHelp));
router.get('/help/info', requireSuperAdmin, h(ctrl.helpInfo));

export default router;
