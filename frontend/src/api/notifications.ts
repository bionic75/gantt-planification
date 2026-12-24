// Notifications et e-mails des affectations (backend/src/modules/notifications) : demande d'affectation, invitations
// Outlook, nouvelles affectations de l'expert
import { api } from '@/api/client';

/** Nouvelle affectation notifiée à l'expert (non lue) */
export interface NotificationExpert {
    id: number;
    date: string;
    /** « Matin » ou « Après-midi » */
    period: string;
    activity_name: string | null;
    requester_name: string | null;
    /** « Nouvelle affectation », « Nouvel événement » ou « Affectation temporaire » */
    action_type?: string;
    localisation?: string | null;
}

export interface CorpsDemandeAffectation {
    fromName: string;
    fromEmail: string;
    expertIds: number[];
    subject: string;
    startDate: string;
    startPeriod: string;
    endDate: string;
    endPeriod: string;
    message: string;
}

/** Affectation envoyée en invitation Outlook */
export interface AffectationInvitation {
    date: string;
    period: 'AM' | 'PM';
    activity: string;
    activityCode: string;
    location: string;
    actionType: 'new' | 'modified' | 'deleted';
    oldActivity: string | null;
    oldActivityCode: string | null;
    oldLocation: string | null;
}

export interface InvitationsExpert {
    resourceId: number;
    email: string | null;
    expertNom: string;
    expertPrenom: string;
    assignments: AffectationInvitation[];
}

/** POST /send-assignment-emails : lot d'e-mails mis en file d'envoi */
export interface ResultatInvitations {
    success: boolean;
    batchId?: string;
    enqueued?: number;
    /** Rendez-vous créés, mis à jour et annulés par l'envoi */
    nouveaux?: number;
    misesAJour?: number;
    annulations?: number;
    error?: string;
}

/** GET /email-queue/status/:batchId */
export interface StatutEnvoi {
    isComplete: boolean;
    sent?: number;
    failed?: number;
    total?: number;
}

export const apiNotifications = {
    nouvellesAffectations: () => api.get<{ notifications: NotificationExpert[] }>('/notifications/list'),
    /** Nombre de nouvelles affectations non lues (pastille de l'en-tête) */
    nombreNouvellesAffectations: () => api.get<{ count: number }>('/notifications/count'),
    /** Efface une notification (poubelle de sa ligne) */
    effacer: (id: number) => api.delete<{ success: boolean }>(`/notifications/${id}`),
    /** Efface toutes les notifications de l'expert */
    toutEffacer: () => api.post<{ success: boolean; deleted: number }>('/notifications/delete-mine'),
    marquerLues: () => api.post<{ success: boolean }>('/notifications/mark-read'),
    demanderAffectation: (corps: CorpsDemandeAffectation) =>
        api.post<{ success: boolean; emails: string[]; error?: string }>('/request-assignment', corps),
    envoyerInvitations: (corps: {
        assignments: InvitationsExpert[];
        senderName: string;
        senderEmail: string | null;
        sessionId: string | null;
    }) => api.post<ResultatInvitations>('/send-assignment-emails', corps),
    statutEnvoi: (batchId: string) => api.get<StatutEnvoi>(`/email-queue/status/${encodeURIComponent(batchId)}`)
};
