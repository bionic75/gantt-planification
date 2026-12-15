// Localisations (SAMU-SAS et autres lieux)
import { Router } from 'express';
import { requireAuth, requireSuperAdmin } from '../../middlewares/auth.ts';
import { asyncHandler as h } from '../../middlewares/error-handler.ts';
import * as ctrl from './locations.controller.ts';

const router = Router();

router.get('/locations', requireAuth, h(ctrl.list));
router.post('/locations', requireAuth, h(ctrl.create));
router.post('/locations/import', requireSuperAdmin, h(ctrl.importCsv));
router.post('/locations/import/resolve', requireSuperAdmin, h(ctrl.resolveImport));
router.put('/locations/:id', requireSuperAdmin, h(ctrl.update));
router.get('/locations/:id/usage', requireSuperAdmin, h(ctrl.usage));
router.delete('/locations/:id', requireSuperAdmin, h(ctrl.remove));

export default router;
