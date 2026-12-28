import { describe, expect, it } from 'vitest';
import type { EvenementCarte } from '@/api/carte';
import { datesDEvenements, evenementsA, plageEvenements } from './chronologie-evenements';

const evt = (id: number, start_date: string) => ({ id, start_date }) as EvenementCarte;
const EVTS = [evt(1, '2031-09-20'), evt(2, '2031-09-02T00:00:00'), evt(3, '2031-09-20')];

describe('défilé temporel des événements', () => {
    it('période : du premier au dernier début ; rien sans événement', () => {
        expect(plageEvenements(EVTS)).toEqual({ debut: '2031-09-02', fin: '2031-09-20', jours: 18 });
        expect(plageEvenements([])).toBeNull();
    });

    it('événements commencés à la date lue', () => {
        expect(evenementsA(EVTS, '2031-09-02').map(e => e.id)).toEqual([2]);
        expect(evenementsA(EVTS, '2031-09-20').map(e => e.id)).toEqual([1, 2, 3]);
    });

    it('dates distinctes triées (défilé sans les périodes creuses)', () => {
        expect(datesDEvenements(EVTS)).toEqual(['2031-09-02', '2031-09-20']);
    });
});
