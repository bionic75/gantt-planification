// Journaux : connexions, actions, sessions actives, purge
import { Router } from 'express';
import { requireAdmin, requireAuth, requireSuperAdmin } from '../../middlewares/auth.ts';
import { asyncHandler as h } from '../../middlewares/error-handler.ts';
import * as ctrl from './logs.controller.ts';

const router = Router();

router.get('/active-sessions', requireAuth, h(ctrl.activeSessions));
router.get('/reporting/connections', requireAdmin, h(ctrl.connectionsReport));
router.get('/logs/actions', requireSuperAdmin, h(ctrl.userActions));
router.get('/logs/user-export', requireSuperAdmin, h(ctrl.userExport));
router.post('/logs/add-modification', requireAuth, h(ctrl.addModification));
router.get('/logs/planning-debug', requireSuperAdmin, h(ctrl.planningDebug));
router.delete('/logs/raz', requireSuperAdmin, h(ctrl.resetUserLogs));
router.delete('/logs/purge-all', requireSuperAdmin, h(ctrl.purgeAll));

export default router;
