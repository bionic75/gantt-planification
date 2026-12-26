// Aide à l'affectation › Planning des déploiements : événements d'un déploiement relevés par son chef de projet
// (créer un événement manquant, ou raccrocher un événement existant du SAMU à une activité)
import type { CandidatsActivite, Deploiement } from '@/api/affectation';
import { ACTIVITES_EVENEMENTS } from '../administration/administration';

/** Dates d'une activité du déploiement (jalon, date de mise en service / production ou périodes) ; null si non datée */
export function datesActiviteDeploiement(d: Deploiement, cle: string): { start: string; end: string } | null {
    if (cle === 'mise_en_service' || cle === 'mise_en_production') {
        const jour = cle === 'mise_en_service' ? d.date_mise_en_service : d.date_mise_en_production;
        if (jour) return { start: jour, end: jour };
    }
    const periodes = (d.periods?.[cle] ?? []).filter(p => p.start);
    if (!periodes.length) return null;
    const debuts = periodes.map(p => p.start).sort();
    const fins = periodes.map(p => p.end || p.start).sort();
    return { start: debuts[0]!, end: fins[fins.length - 1]! };
}

/** Activités du déploiement proposées dans la fenêtre : celles qui ont des dates ou déjà un événement */
export const activitesEvenements = (d: Deploiement): string[] =>
    ACTIVITES_EVENEMENTS.filter(k => datesActiviteDeploiement(d, k) !== null);

/** Une activité est sans événement quand aucun événement n'y est relié */
export const sansEvenement = (c: CandidatsActivite | null | undefined) =>
    !!c && c.linked == null && (c.linkedIds?.length ?? 0) === 0;
