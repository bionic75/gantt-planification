// Automatisations : configuration, journaux, rappels (n°1) et sauvegarde des plannings (n°2)
import { Router } from 'express';
import { requireSuperAdmin } from '../../middlewares/auth.ts';
import { asyncHandler as h } from '../../middlewares/error-handler.ts';
import * as ctrl from './automations.controller.ts';

const router = Router();

// Configuration et journaux
router.get('/automation/config/:id', requireSuperAdmin, h(ctrl.getConfig));
router.post('/automation/config/:id', requireSuperAdmin, h(ctrl.saveConfig));
router.get('/automation/logs/:id', requireSuperAdmin, h(ctrl.listLogs));
router.delete('/automation/logs/:id', requireSuperAdmin, h(ctrl.deleteLogs));
router.get('/automation/download/2/:logId', requireSuperAdmin, h(ctrl.downloadBackup));

// N°1 : rappel de saisie des disponibilités
router.get('/automation/test/1', requireSuperAdmin, h(ctrl.testReminder));
router.post('/automation/send-reminder', requireSuperAdmin, h(ctrl.sendReminder));

// N°2 : sauvegarde du planning
router.get('/automation/available-months', requireSuperAdmin, h(ctrl.availableMonths));
router.post('/automation/preview/2', requireSuperAdmin, h(ctrl.previewBackup));
router.post('/automation/send/2', requireSuperAdmin, h(ctrl.sendBackup));

// Diagnostic et nettoyage des clés de planification
router.get('/automation/diagnose-months', requireSuperAdmin, h(ctrl.diagnoseMonths));
router.post('/automation/cleanup-dates-preview', requireSuperAdmin, h(ctrl.cleanupPreview));
router.post('/automation/cleanup-dates-execute', requireSuperAdmin, h(ctrl.cleanupExecute));

export default router;
