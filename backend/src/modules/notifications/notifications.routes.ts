// Notifications : temps réel (SSE), notifications experts, emails d'affectation et invitations, Teams
import { Router } from 'express';
import { requireAuth, requireSuperAdmin } from '../../middlewares/auth.ts';
import { asyncHandler as h } from '../../middlewares/error-handler.ts';
import * as ctrl from './notifications.controller.ts';

const router = Router();

// Messages instantanés
router.get('/sse', requireAuth, h(ctrl.sse));
router.post('/push-message', requireAuth, h(ctrl.pushMessage));

// Emails
router.get('/resource-calendar/:resourceId', requireAuth, h(ctrl.resourceCalendar));
router.post('/send-calendar-email', requireAuth, h(ctrl.sendCalendarEmail));
router.get('/email-queue/status/:batchId', requireAuth, h(ctrl.emailBatchStatus));
router.post('/send-assignment-emails', requireAuth, h(ctrl.sendAssignmentEmails));
router.post('/request-assignment', requireAuth, h(ctrl.requestAssignment));

// Notifications des experts
router.get('/notifications/count', requireAuth, h(ctrl.unreadCount));
router.get('/notifications/list', requireAuth, h(ctrl.unreadList));
router.post('/notifications/mark-read', requireAuth, h(ctrl.markRead));
router.post('/notifications/clear-all', requireSuperAdmin, h(ctrl.clearAll));
router.post('/notifications/delete-mine', requireAuth, h(ctrl.deleteMine));
router.delete('/notifications/:id', requireAuth, h(ctrl.deleteNotification));

// Teams
router.post('/teams/test', requireSuperAdmin, h(ctrl.teamsTest));

export default router;
