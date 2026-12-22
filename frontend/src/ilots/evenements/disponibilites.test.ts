import { describe, expect, it } from 'vitest';
import { comptesProposables, demiJournees, enAttenteSurPeriode } from './disponibilites';

const dispo = (res: number, jour: string, h: string, act = '2', av = '2') => ({
    [`${res}_available_${jour}_${h}`]: av,
    [`${res}_activity_${jour}_${h}`]: act
});
const libre = (res: number, jour: string) => ({ ...dispo(res, jour, 'AM'), ...dispo(res, jour, 'PM') });

describe('disponibilités des participants', () => {
    it('demi-journées d’une période : journée entière, matin ou après-midi, sur plusieurs jours', () => {
        expect(demiJournees('2027-05-10', '2027-05-11', 'FULL')).toEqual([
            '2027-05-10_AM',
            '2027-05-10_PM',
            '2027-05-11_AM',
            '2027-05-11_PM'
        ]);
        expect(demiJournees('2027-05-10', '2027-05-11', 'PM')).toEqual(['2027-05-10_PM', '2027-05-11_PM']);
        expect(demiJournees('2027-05-10', '', 'AM')).toEqual(['2027-05-10_AM']);
        expect(demiJournees('', '2027-05-10', 'FULL')).toEqual([]);
        expect(demiJournees('2027-05-12', '2027-05-10', 'FULL')).toEqual([]);
    });

    it('en attente : toutes les demi-journées en 2 - 2 ; une cellule absente ou différente refuse', () => {
        const cles = demiJournees('2027-05-10', '2027-05-10', 'FULL');
        const planning = { ...libre(1, '2027-05-10') };
        expect(enAttenteSurPeriode(planning, 1, cles)).toBe(true);
        expect(enAttenteSurPeriode(planning, 2, cles)).toBe(false);
        expect(enAttenteSurPeriode({ ...planning, ...dispo(1, '2027-05-10', 'PM', '5') }, 1, cles)).toBe(false);
        expect(enAttenteSurPeriode({ ...planning, ...dispo(1, '2027-05-10', 'PM', '2', '1') }, 1, cles)).toBe(false);
    });

    it('la demi-journée déjà liée à l’événement modifié (9) est libre pour ses participants', () => {
        const cles = demiJournees('2027-05-10', '2027-05-10', 'FULL');
        const planning = { ...dispo(1, '2027-05-10', 'AM', '9'), ...dispo(1, '2027-05-10', 'PM', '9') };
        expect(enAttenteSurPeriode(planning, 1, cles)).toBe(false);
        expect(enAttenteSurPeriode(planning, 1, cles, true)).toBe(true);
    });

    it('comptes proposables : experts en 2 - 2 et comptes sans ressource ; sans période, tous', () => {
        const comptes = [
            { id: 1, resource_id: 10 },
            { id: 2, resource_id: 20 },
            { id: 3, resource_id: null },
            { id: 4 }
        ];
        const planning = { ...libre(10, '2027-05-10') };
        const cles = demiJournees('2027-05-10', '2027-05-10', 'FULL');
        expect(comptesProposables(comptes, planning, cles).map(c => c.id)).toEqual([1, 3, 4]);
        expect(comptesProposables(comptes, planning, []).map(c => c.id)).toEqual([1, 2, 3, 4]);
        const lies = { ...dispo(20, '2027-05-10', 'AM', '9'), ...dispo(20, '2027-05-10', 'PM', '9') };
        expect(comptesProposables(comptes, { ...planning, ...lies }, cles, new Set([2])).map(c => c.id)).toEqual([
            1, 2, 3, 4
        ]);
    });
});
