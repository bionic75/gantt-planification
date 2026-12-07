// Formations présentielles : formulaire et mise en grille
import { describe, expect, it } from 'vitest';
import type { SequenceFormation } from '@/api/formations';
import { formulaireVide, grille, lundiDe, pret, semaineProposee, etatPlan } from './formations';

const s = (date: string, debut: string, fin: string, salle = 0): SequenceFormation => ({
    date,
    debut,
    fin,
    salle,
    population: 'AMU',
    type: 'ans_amu',
    formateurs: ['ANS 1', 'Relais 1'],
    capacite: 12
});

describe('formulaire', () => {
    it('valeurs par défaut', () => {
        const f = formulaireVide();
        expect([f.dureeAmu, f.dureeAutres, f.ratio, f.salles.length, f.relaisAmu]).toEqual([180, 90, 6, 1, null]);
        expect(pret(f)).toBe(false);
        expect(pret({ ...f, lundi: '2030-01-07', salles: [{ nom: 'S1', positions: 10 }] })).toBe(true);
    });

    it('toute date est ramenée au lundi de sa semaine', () => {
        expect(lundiDe('2030-01-10')).toBe('2030-01-07');
        expect(lundiDe('2030-01-13')).toBe('2030-01-07');
        expect(lundiDe('')).toBe('');
    });
});

describe('première semaine proposée', () => {
    it('un mois avant la mise en service, ramenée au lundi ; sinon semaine du jour', () => {
        expect(semaineProposee('2030-04-18', '2029-01-01')).toBe('2030-03-18');
        expect(semaineProposee('2030-03-31', '2029-01-01')).toBe('2030-02-25');
        expect(semaineProposee('2030-01-15', '2029-01-01')).toBe('2029-12-10');
        expect(semaineProposee(null, '2030-01-10')).toBe('2030-01-07');
    });
});

describe('grille', () => {
    it('position et hauteur sur la plage 8 h - 19 h', () => {
        const bloc = grille([s('2030-01-09', '09:00', '12:00')])[0]!.jours[2]!.colonnes[0]!.blocs[0]!;
        expect(bloc.haut).toBeCloseTo(9.09, 1);
        expect(bloc.hauteur).toBeCloseTo(27.27, 1);
    });

    it('semaines triées de 5 jours ; une colonne par salle occupée', () => {
        const g = grille([
            s('2030-01-16', '09:00', '12:00'),
            s('2030-01-09', '09:00', '12:00', 0),
            s('2030-01-09', '09:00', '12:00', 1),
            s('2030-01-10', '09:00', '12:00', 1)
        ]);
        expect(g.map(w => w.lundi)).toEqual(['2030-01-07', '2030-01-14']);
        expect(g[0]!.jours).toHaveLength(5);
        expect(g[0]!.jours[2]!.colonnes.map(c => c.salle)).toEqual([0, 1]);
        expect(g[0]!.jours[3]!.colonnes.map(c => c.salle)).toEqual([1]);
        expect(g[0]!.jours[0]!.colonnes).toEqual([]);
    });
});

describe('etatPlan', () => {
    it('à venir, en cours, terminé selon la période', () => {
        const p = { debut: '2030-01-07', fin: '2030-01-18' };
        expect(etatPlan(p, '2030-01-06')).toBe('À venir');
        expect(etatPlan(p, '2030-01-07')).toBe('En cours');
        expect(etatPlan(p, '2030-01-18')).toBe('En cours');
        expect(etatPlan(p, '2030-01-19')).toBe('Terminé');
    });
});
