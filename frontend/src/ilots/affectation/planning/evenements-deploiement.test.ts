import { describe, expect, it } from 'vitest';
import type { CandidatsActivite, Deploiement } from '@/api/affectation';
import { activitesEvenements, datesActiviteDeploiement, sansEvenement } from './evenements-deploiement';

const d = {
    id: 1,
    samu_name: 'SAMU 31',
    date_mise_en_service: '2027-04-01',
    date_mise_en_production: null,
    periods: {
        vft: [
            { start: '2027-03-10', end: '2027-03-12' },
            { start: '2027-03-01', end: '2027-03-03' }
        ],
        visite_ob: [{ start: '2027-03-20' }],
        cadrage: [{ start: '2027-01-04', end: '2027-01-29' }]
    }
} as unknown as Deploiement;

describe('événements d’un déploiement', () => {
    it('dates d’une activité : jalon, mise en service, étendue des périodes', () => {
        expect(datesActiviteDeploiement(d, 'mise_en_service')).toEqual({ start: '2027-04-01', end: '2027-04-01' });
        expect(datesActiviteDeploiement(d, 'mise_en_production')).toBeNull();
        expect(datesActiviteDeploiement(d, 'vft')).toEqual({ start: '2027-03-01', end: '2027-03-12' });
        expect(datesActiviteDeploiement(d, 'visite_ob')).toEqual({ start: '2027-03-20', end: '2027-03-20' });
        expect(datesActiviteDeploiement(d, 'accompagnement')).toBeNull();
    });

    it('activités proposées : celles qui ont des dates, hors phases du projet', () => {
        expect(activitesEvenements(d)).toEqual(['mise_en_service', 'visite_ob', 'vft']);
    });

    it('sans événement : aucun lien (simple ou multiple)', () => {
        const base = { multi: false, typeId: null, typeLong: null, matching: [], others: [] };
        expect(sansEvenement({ ...base, linked: null, linkedIds: [] } as CandidatsActivite)).toBe(true);
        expect(sansEvenement({ ...base, linked: 5, linkedIds: [] } as CandidatsActivite)).toBe(false);
        expect(sansEvenement({ ...base, multi: true, linked: null, linkedIds: [7] } as CandidatsActivite)).toBe(false);
        expect(sansEvenement(undefined)).toBe(false);
    });
});
