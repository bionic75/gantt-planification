// Invitations Outlook des affectations en attente : regroupement par expert, résumé, corps de l'envoi
import { messageEnvoi } from '@/outils/courriels';

import type { InvitationsExpert } from '@/api/notifications';
import type { AffectationEnAttente, ExpertEnAttente } from '@/evenements';

export type TypeChangement = 'new' | 'modified' | 'deleted';

/** Type d'une affectation en attente (sans type : nouvelle) */
export const typeDe = (a: AffectationEnAttente): TypeChangement => a.actionType || 'new';

export interface Compteurs {
    nouvelles: number;
    modifications: number;
    suppressions: number;
}

export function compter(affectations: AffectationEnAttente[]): Compteurs {
    const c: Compteurs = { nouvelles: 0, modifications: 0, suppressions: 0 };
    for (const a of affectations) {
        const t = typeDe(a);
        if (t === 'deleted') c.suppressions++;
        else if (t === 'modified') c.modifications++;
        else c.nouvelles++;
    }
    return c;
}

/** « 1 expert(s) - 2 nouvelle(s), 1 suppression(s) » */
export function resume(experts: ExpertEnAttente[]): string {
    const total = compter(experts.flatMap(e => e.assignments));
    const parties: string[] = [];
    if (total.nouvelles > 0) parties.push(`${total.nouvelles} nouvelle(s)`);
    if (total.modifications > 0) parties.push(`${total.modifications} modification(s)`);
    if (total.suppressions > 0) parties.push(`${total.suppressions} suppression(s)`);
    return `${experts.length} expert(s) - ${parties.join(', ')}`;
}

/** Affectations d'un expert par date, le matin avant l'après-midi */
export const parDate = (affectations: AffectationEnAttente[]) =>
    [...affectations].sort((a, b) => (a.date !== b.date ? a.date.localeCompare(b.date) : a.period === 'AM' ? -1 : 1));

/** Jour affiché : « lun. 04/01 » */
export const jourCourt = (date: string) =>
    new Date(`${date}T12:00:00`).toLocaleDateString('fr-FR', { weekday: 'short', day: '2-digit', month: '2-digit' });

export const ICONES_TYPE: Record<TypeChangement, { icone: string; titre: string }> = {
    new: { icone: '📅', titre: 'Nouvelle' },
    modified: { icone: '🔄', titre: 'Modification' },
    deleted: { icone: '❌', titre: 'Suppression' }
};

/** Corps de l'envoi pour les experts choisis (identifiants de ressource) */
export function invitationsDe(experts: Record<string, ExpertEnAttente>, choisis: string[]): InvitationsExpert[] {
    return choisis
        .filter(id => experts[id])
        .map(id => {
            const e = experts[id]!;
            return {
                resourceId: parseInt(id),
                email: e.expertEmail,
                expertNom: e.expertNom || e.resourceNom,
                expertPrenom: e.expertPrenom || e.resourcePrenom,
                assignments: e.assignments.map(a => ({
                    date: a.date,
                    period: a.period,
                    activity: a.activity,
                    activityCode: a.activityCode,
                    location: a.location,
                    actionType: typeDe(a),
                    oldActivity: a.oldActivity || null,
                    oldActivityCode: a.oldActivityCode || null,
                    oldLocation: a.oldLocation || null
                }))
            };
        });
}

/** Rendez-vous créés, mis à jour et annulés par un envoi : « 2 nouveau(x), 1 mis à jour, 1 annulé » */
export function detailEnvoi(r: { nouveaux?: number; misesAJour?: number; annulations?: number }): string {
    const parties: string[] = [];
    if (r.nouveaux) parties.push(`${r.nouveaux} nouveau(x)`);
    if (r.misesAJour) parties.push(`${r.misesAJour} mis à jour`);
    if (r.annulations) parties.push(`${r.annulations} annulé${r.annulations > 1 ? 's' : ''}`);
    return parties.join(', ');
}

/** Message de fin d'envoi d'un lot : message commun des courriels (outils/courriels), nombre d'échecs en plus */
export function messageFinEnvoi(envoyes: number, echecs: number, total: number, noms: string[], detail = '') {
    const { type, texte } = messageEnvoi({ envoyes, total, destinataires: echecs === 0 ? noms : undefined });
    return { succes: type === 'success', texte: detail ? `${texte} (${detail})` : texte, echecs };
}
