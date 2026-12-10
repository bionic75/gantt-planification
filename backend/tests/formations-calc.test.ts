// Formations présentielles : dimensionnement et génération des plannings (calcul pur)
import { describe, expect, it } from 'vitest';
import {
    aFormer,
    calculer,
    genererPlanning,
    joursFeries,
    reporterExperts,
    validerParametres
} from '../src/modules/affectation/formations.calc.ts';
import type { Parametres, Sequence } from '../src/modules/affectation/formations.calc.ts';

const base: Parametres = {
    lundi: '2030-01-07',
    effectifs: { arm: 100, mru: 32, mrl: 0, osnp: 74, divers: 0 },
    dureeAmu: 180,
    dureeAutres: 90,
    ratio: 6,
    relaisAmu: null,
    relaisAutres: null,
    salles: [{ nom: 'Salle 1', positions: 19 }],
    experts: []
};
const util = (s: Sequence[]) => s.filter(x => x.population !== 'RELAIS');

describe('plannings de formation', () => {
    it('132 AMU et 74 Autres, moins 3 et 2 relais : 11 et 6 séquences, 6 AMU en semaine 1', () => {
        const p = genererPlanning(base, 'court');
        expect([p.nbAmu, p.nbAutres, p.semaines]).toEqual([11, 6, 2]);
        expect(util(p.sequences).filter(s => s.population === 'AMU' && s.date <= '2030-01-11')).toHaveLength(6);
    });

    it('journée type et formation des relais', () => {
        const p = genererPlanning(base, 'court');
        const jour = (d: string) =>
            p.sequences.filter(s => s.date === d).map(s => `${s.debut}-${s.fin} ${s.population}`);
        expect(jour('2030-01-07')).toEqual(['14:00-18:00 RELAIS']);
        expect(jour('2030-01-08')).toEqual(['09:00-12:00 RELAIS', '13:00-18:00 RELAIS']);
        expect(jour('2030-01-09')).toEqual(['09:00-12:00 AMU', '13:00-16:00 AMU', '16:30-18:00 AUTRES']);
    });

    it('ANS + relais en semaine 1 sauf le vendredi après-midi ; deux relais ensuite ; 2 salles', () => {
        const p = genererPlanning({ ...base, salles: [base.salles[0]!, { nom: 'Salle 2', positions: 19 }] }, 'court');
        for (const s of util(p.sequences))
            expect(s.formateurs).toEqual(
                s.date <= '2030-01-11' && !(s.date === '2030-01-11' && s.debut >= '12:00')
                    ? [`ANS ${s.salle + 1}`, `Relais ${s.salle + 1}`]
                    : [`Relais ${2 * s.salle + 1}`, `Relais ${2 * s.salle + 2}`]
            );
    });

    it('formateurs relais retirés des populations à former (AMU et Autres)', () => {
        // Relais par défaut : 3 AMU (132 / 50) et 2 Autres (74 / 50)
        expect(aFormer(base)).toEqual({ AMU: 129, AUTRES: 72 });
        expect(aFormer({ ...base, relaisAmu: 10, relaisAutres: 0 })).toEqual({ AMU: 122, AUTRES: 74 });
        expect(aFormer({ ...base, relaisAmu: 500 }).AMU).toBe(0);
        // 19 AMU de moins (un relais par séquence de 19 places évitée) : une séquence AMU en moins
        const sans = genererPlanning({ ...base, effectifs: { ...base.effectifs, arm: 119 } }, 'court');
        const avec = genererPlanning({ ...base, effectifs: { ...base.effectifs, arm: 119 }, relaisAmu: 18 }, 'court');
        expect(avec.nbAmu).toBe(sans.nbAmu - 1);
    });

    it('effectif nul : aucune séquence de cette population', () => {
        const p = genererPlanning({ ...base, effectifs: { arm: 0, mru: 0, mrl: 0, osnp: 12, divers: 0 } }, 'court');
        expect([p.nbAmu, p.nbAutres]).toEqual([0, 1]);
    });

    it('paramètres impossibles refusés', () => {
        expect(validerParametres(base)).toBeNull();
        expect(validerParametres({ ...base, dureeAmu: 600 })).toMatch(/Durée/);
        expect(validerParametres({ ...base, lundi: '2030-01-08' })).toMatch(/lundi/);
        expect(validerParametres({ ...base, salles: [{ nom: 'Vide', positions: 0 }] })).toMatch(/salle/i);
    });

    it('jours fériés sautés', () => {
        expect(joursFeries(2030).has('2030-04-22')).toBe(true); // lundi de Pâques
        const p = genererPlanning({ ...base, lundi: '2030-05-06' }, 'court');
        expect(util(p.sequences).some(s => s.date === '2030-05-08')).toBe(false);
    });

    it('salle sans position ignorée avec alerte', () => {
        const r = calculer({ ...base, salles: [base.salles[0]!, { nom: 'Vide', positions: 0 }] });
        expect(r.plannings[0]!.sequences.every(s => s.salle === 0)).toBe(true);
        expect(r.alertes.join(' ')).toMatch(/Vide/);
    });

    it('variante ANS : pas d’Autres en semaine 1 tant qu’il reste de l’AMU', () => {
        const p = genererPlanning(base, 'ans');
        expect(p.sequences.filter(s => s.population === 'AUTRES' && s.date <= '2030-01-11')).toHaveLength(0);
    });

    it('variante équilibrée : pas plus de semaines que la plus courte, journées moins chargées', () => {
        const petit = { ...base, effectifs: { arm: 48, mru: 0, mrl: 0, osnp: 0, divers: 0 } };
        const court = genererPlanning(petit, 'court');
        const eq = genererPlanning(petit, 'equilibree');
        expect(eq.semaines).toBe(court.semaines);
        const max = (s: Sequence[]) =>
            Math.max(...util(s).map(x => util(s).filter(y => y.date === x.date && y.salle === x.salle).length));
        expect(max(court.sequences)).toBe(2);
        expect(max(eq.sequences)).toBe(2);
    });

    it('2 experts pour une salle : un seul à la fois avec le relais, en alternance', () => {
        const p = genererPlanning({ ...base, experts: ['Alice'], experts2: ['Bruno'] }, 'court');
        const semaine1 = util(p.sequences).filter(s => s.date <= '2030-01-11');
        expect(semaine1.slice(0, 4).map(s => s.formateurs)).toEqual([
            ['Alice', 'Relais 1'],
            ['Bruno', 'Relais 1'],
            ['Alice', 'Relais 1'],
            ['Bruno', 'Relais 1']
        ]);
        expect(p.sequences.slice(0, 3).map(s => s.formateurs)).toEqual(Array(3).fill(['Alice', 'Bruno']));
        const double = calculer({ ...base, experts: ['Alice'], experts2: ['Alice'] });
        expect(double.alertes.join(' ')).toMatch(/Alice/);
    });

    it('formation des relais : toujours 2 experts ANS, alerte s’il en manque un', () => {
        const seul = { ...base, experts: ['Alice'] };
        expect(genererPlanning(seul, 'court').sequences[0]!.formateurs).toEqual(['Alice', 'ANS 2']);
        expect(calculer(seul).alertes.join(' ')).toMatch(/2 experts métier ANS/);
        const deuxSalles = { ...base, salles: [...base.salles, ...base.salles], experts: ['Alice', 'Bruno'] };
        expect(genererPlanning(deuxSalles, 'court').sequences[0]!.formateurs).toEqual(['Alice', 'Bruno']);
        expect(calculer(deuxSalles).alertes.join(' ')).not.toMatch(/2 experts métier ANS/);
    });

    it('experts nommés après coup : reportés sur le planning, saisies manuelles conservées', () => {
        const avant = { ...base };
        const sequences = genererPlanning(avant, 'court').sequences;
        sequences[4]!.formateurs = ['Zoé', 'Relais 1'];
        const apres = { ...base, experts: ['Alice'], experts2: ['Bruno'] };
        const r = reporterExperts(sequences, avant, apres);
        expect(r[0]!.formateurs).toEqual(['Alice', 'Bruno']);
        expect(r[3]!.formateurs).toEqual(['Alice', 'Relais 1']);
        expect(r[4]!.formateurs).toEqual(['Zoé', 'Relais 1']);
        expect(r[5]!.formateurs).toEqual(['Alice', 'Relais 1']);
        const change = reporterExperts(r, apres, { ...base, experts: ['Chloé'] });
        expect(change[0]!.formateurs).toEqual(['Chloé', 'ANS 2']);
        expect(change[5]!.formateurs).toEqual(['Chloé', 'Relais 1']);
        expect(change[4]!.formateurs).toEqual(['Zoé', 'Relais 1']);
    });

    it('experts ANS en semaine 1 : au moins 2, sinon tous ceux choisis', () => {
        expect(calculer(base).experts).toBe(2);
        expect(calculer({ ...base, experts: ['Alice'], experts2: ['Bruno'] }).experts).toBe(2);
        const salles = [...base.salles, ...base.salles];
        expect(calculer({ ...base, salles, experts: ['A', 'B'], experts2: ['C', 'D'] }).experts).toBe(4);
    });

    it('noms des relais personnalisés : générés et reportés', () => {
        const nomme = { ...base, nomsRelais: ['Léa', ''] };
        const sequences = genererPlanning(nomme, 'court').sequences;
        expect(sequences[3]!.formateurs).toEqual(['ANS 1', 'Léa']);
        expect(sequences.at(-1)!.formateurs).toEqual(['Léa', 'Relais 2']);
        const avant = genererPlanning(base, 'court').sequences;
        expect(reporterExperts(avant, base, nomme)[3]!.formateurs).toEqual(['ANS 1', 'Léa']);
        const renomme = reporterExperts(sequences, nomme, { ...base, nomsRelais: ['Max', 'Noa'] });
        expect(renomme.at(-1)!.formateurs).toEqual(['Max', 'Noa']);
    });

    it('trois salles au maximum', () => {
        const salle = base.salles[0]!;
        expect(validerParametres({ ...base, salles: [salle, salle, salle] })).toBeNull();
        expect(validerParametres({ ...base, salles: [salle, salle, salle, salle] })).toMatch(/1 à 3/);
    });

    it('jamais le même formateur dans deux salles au même moment, experts répartis', () => {
        const salle = base.salles[0]!;
        const doublons = (p: Parametres) => {
            const s = genererPlanning(p, 'court').sequences;
            return s.flatMap((a, i) =>
                s
                    .slice(i + 1)
                    .filter(b => a.date === b.date && a.debut < b.fin && b.debut < a.fin)
                    .flatMap(b => a.formateurs.filter(f => b.formateurs.includes(f)))
            );
        };
        const trois = { ...base, salles: [salle, salle, salle] };
        expect(doublons({ ...trois, experts: ['A', 'A', 'A'], experts2: ['B', 'B', 'B'] })).toEqual([]);
        expect(doublons({ ...trois, nomsRelais: ['Léa', 'Léa', 'Léa', 'Léa', 'Léa', 'Léa'] })).toEqual([]);
        const unSeulDuo = { ...trois, experts: ['A'], experts2: ['B'] };
        expect(doublons(unSeulDuo)).toEqual([]);
        const premier = genererPlanning(unSeulDuo, 'court').sequences.filter(s => s.date === '2030-01-09');
        expect(premier.filter(s => s.debut === '09:00').map(s => s.formateurs[0])).toEqual(['A', 'B', 'ANS 3']);
    });

    it('relais : valeur par défaut et alerte si insuffisants', () => {
        expect(calculer(base).relais).toEqual({ amu: 3, autres: 2, necessaires: 2 });
        expect(calculer({ ...base, relaisAmu: 1, relaisAutres: 0 }).alertes.join(' ')).toMatch(/relais/);
    });
});
