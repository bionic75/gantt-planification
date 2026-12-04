import { describe, expect, it } from 'vitest';
import { classeLigne, dateFr, dateHeureFr, enRetard, horodatageFr } from './calculs';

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

import { cleValeur, lots, rapportTexte } from './calculs';

describe('RIDA : import', () => {
    it('clé de comparaison sans accent ni casse', () => {
        expect(cleValeur('  Répétition   ET Bascule ')).toBe('repetition et bascule');
        expect(cleValeur('N/A')).toBe('n/a');
    });

    it('lots', () => {
        expect(lots([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
        expect(lots([], 3)).toEqual([]);
    });

    it('rapport en texte', () => {
        const t = rapportTexte('a.xlsx', [
            {
                feuille: 'O1',
                rida: 'R1',
                lues: 2,
                importees: 1,
                dejaPresentes: 1,
                misesAJour: 0,
                renumerotees: 0,
                commentaires: 3,
                anomalies: [{ ligne: 7, message: 'x' }]
            }
        ]);
        expect(t).toContain('O1 → R1 : 2 lue(s), 1 importée(s)');
        expect(t).toContain('ligne 7 : x');
    });
});

describe('horodatageFr', () => {
    it("affiche l'heure précise, l'instant SQL étant en UTC", () => {
        const attendu = new Date('2026-12-04T22:59:15Z');
        expect(horodatageFr('2026-12-04 22:59:15')).toBe(
            `${attendu.toLocaleDateString('fr-FR')} ${attendu.toLocaleTimeString('fr-FR')}`
        );
        expect(horodatageFr('2026-12-04 22:59:15')).toMatch(/\d{2}:\d{2}:\d{2}$/);
        expect(horodatageFr(null)).toBe('');
    });
});
