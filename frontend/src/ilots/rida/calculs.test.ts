import { describe, expect, it } from 'vitest';
import { classeLigne, dateFr, dateHeureFr, enRetard } from './calculs';

describe('RIDA : calculs', () => {
    it('dates au format jj/mm/aaaa', () => {
        expect(dateFr('2027-02-03')).toBe('03/02/2027');
        expect(dateFr(null)).toBe('');
        expect(dateFr('3/2/27')).toBe('');
        expect(dateHeureFr('2026-12-04 09:12:00')).toBe('04/12/2026');
    });

    it('en retard : date cible passée et ligne non fermée', () => {
        expect(enRetard({ date_cible: '2026-01-01', statut: 'En cours' }, '2026-12-04')).toBe(true);
        expect(enRetard({ date_cible: '2026-01-01', statut: 'Clos' }, '2026-12-04')).toBe(false);
        expect(enRetard({ date_cible: '2026-01-01', statut: 'Annulé' }, '2026-12-04')).toBe(false);
        expect(enRetard({ date_cible: '2026-12-04', statut: 'En cours' }, '2026-12-04')).toBe(false);
        expect(enRetard({ date_cible: null, statut: 'En cours' }, '2026-12-04')).toBe(false);
    });

    it('classe de la ligne', () => {
        expect(classeLigne({ type: 'Décision', statut: 'Clos' })).toBe('rida-ligne--decision');
        expect(classeLigne({ type: 'Information', statut: 'En cours' })).toBe('rida-ligne--information');
        expect(classeLigne({ type: 'Décision', statut: 'Annulé' })).toBe('rida-ligne--annule');
        expect(classeLigne({ type: 'Action', statut: 'En cours' })).toBe('');
    });
});
