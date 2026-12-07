// Formations présentielles : formulaire et mise en grille
import { describe, expect, it } from 'vitest';
import type { SequenceFormation } from '@/api/formations';
import {
    formulaireVide,
    grille,
    lundiDe,
    pret,
    semaineProposee,
    etatPlan,
    anomalies,
    deposer,
    grille as miseEnGrille
} from './formations';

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
        expect(etatPlan({ debut: null, fin: null }, '2030-01-06')).toBe('À planifier');
        expect(etatPlan(p, '2030-01-07')).toBe('En cours');
        expect(etatPlan(p, '2030-01-18')).toBe('En cours');
        expect(etatPlan(p, '2030-01-19')).toBe('Terminé');
    });
});

const seq = (x: object) => ({
    date: '2030-01-09',
    debut: '09:00',
    fin: '12:00',
    salle: 0,
    population: 'AMU' as const,
    type: 'ans_amu' as const,
    formateurs: ['Alice', 'Relais 1'],
    capacite: 12,
    ...x
});

describe('modification du planning', () => {
    it('déposer : durée conservée, calée à la demi-heure, dans la plage affichée', () => {
        expect(deposer(seq({}), '2030-01-10', 1, 13 * 60 + 10)).toMatchObject({
            date: '2030-01-10',
            salle: 1,
            debut: '13:00',
            fin: '16:00'
        });
        expect(deposer(seq({}), '2030-01-10', 0, 23 * 60)).toMatchObject({ debut: '16:00', fin: '19:00' });
        expect(deposer(seq({}), '2030-01-10', 0, 0)).toMatchObject({ debut: '08:00' });
    });

    it('anomalies signalées', () => {
        expect(anomalies([seq({})])).toEqual([]);
        const texte = anomalies([
            seq({}),
            seq({ salle: 1 }),
            seq({ date: '2030-01-10', debut: '08:00', formateurs: ['Relais 1', 'Relais 2'] }),
            seq({ date: '2030-01-11', population: 'RELAIS' })
        ]).join(' | ');
        expect(texte).toMatch(/Alice.*deux salles/);
        expect(texte).toMatch(/9h-18h/);
        expect(texte).toMatch(/sans expert ANS/);
        expect(texte).toMatch(/2 experts ANS/);
        expect(anomalies([seq({ date: '' }), seq({ date: '' })])).toEqual([]);
        expect(anomalies([seq({ formateurs: ['Léa'] })], ['Léa']).join()).toMatch(/sans expert ANS/);
    });

    it('grille en modification : toutes les salles, semaine ajoutée à la demande ; mises de côté absentes', () => {
        const g = miseEnGrille([seq({}), seq({ date: '' })], { salles: [0, 1], lundi: '2030-01-07' });
        expect(g.map(s => s.lundi)).toEqual(['2030-01-07']);
        const plus = miseEnGrille([seq({})], { salles: [0], lundi: '2030-01-07', jusqua: '2030-01-14' });
        expect(plus.map(s => s.lundi)).toEqual(['2030-01-07', '2030-01-14']);
        expect(g[0]!.jours[0]!.colonnes.map(c => c.salle)).toEqual([0, 1]);
        expect(miseEnGrille([seq({ date: '' })])).toEqual([]);
    });
});
