// Utilisateurs : /api/users, /api/user, /api/profile, /api/app-access
import { Router } from 'express';
import { requireAdmin, requireAuth, requireDeplacementsAccess, requireSuperAdmin } from '../../middlewares/auth.ts';
import { asyncHandler as h } from '../../middlewares/error-handler.ts';
import * as ctrl from './users.controller.ts';

const router = Router();

router.get('/users', requireAdmin, h(ctrl.list));
router.post('/users', requireSuperAdmin, h(ctrl.create));
router.get('/users/public', requireAuth, h(ctrl.listPublic));
// AMOA CED (comptes autorisés sur le suivi des déplacements) : liste de l'application « Suivi des déplacements »
router.get('/users/amoa-ced', requireDeplacementsAccess, h(ctrl.listAmoaCed));
router.get('/users/search', requireAdmin, h(ctrl.search));
router.put('/users/:id', requireSuperAdmin, h(ctrl.update));
router.delete('/users/:id', requireSuperAdmin, h(ctrl.remove));
router.post('/users/:id/toggle', requireSuperAdmin, h(ctrl.toggle));
router.post('/users/:id/force-logout', requireSuperAdmin, h(ctrl.forceLogout));
router.post('/users/:id/reset-password', requireSuperAdmin, h(ctrl.resetPassword));
router.post('/users/:id/reporting-access', requireSuperAdmin, h(ctrl.setReportingAccess));
router.post('/users/:id/rh-access', requireSuperAdmin, h(ctrl.setRhAccess));
router.post('/users/:id/astreinte-ho-ans', requireSuperAdmin, h(ctrl.setAstreinteHoAns));
router.post('/users/:id/astreinte-access', requireSuperAdmin, h(ctrl.setAstreinteAccess));
router.post('/users/:id/amoa-ced', requireSuperAdmin, h(ctrl.setAmoaCed));
router.put('/users/:id/default-tab', requireAuth, h(ctrl.setDefaultTab));
router.get('/user/email-by-resource/:resourceId', requireAuth, h(ctrl.emailByResource));

// Compte de l'utilisateur connecté
router.get('/profile/photo', requireAuth, h(ctrl.getProfilePhoto));
router.post('/profile/photo', requireAuth, h(ctrl.setProfilePhoto));
router.post('/profile/change-password', requireAuth, h(ctrl.changeProfilePassword));

// Accès aux applications
router.get('/app-access', requireSuperAdmin, h(ctrl.listAppAccess));
router.post('/app-access/:app/users', requireSuperAdmin, h(ctrl.grantAppAccess));
router.delete('/app-access/:app/users/:userId', requireSuperAdmin, h(ctrl.revokeAppAccess));

export default router;
