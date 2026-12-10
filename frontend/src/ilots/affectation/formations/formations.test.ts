// Formations présentielles : formulaire et mise en grille
import { describe, expect, it } from 'vitest';
import type { ParametresFormation, SequenceFormation } from '@/api/formations';
import {
    aFormer,
    dimensionnementDe,
    parcoursPlan,
    nombreRelais,
    formulaireVide,
    grille,
    lundiDe,
    pret,
    semaineProposee,
    etatPlan,
    anomalies,
    deposer,
    grille as miseEnGrille,
    placer,
    compter,
    libellePopulation,
    blocsInscriptions,
    inscritsEnDouble,
    copierPlanning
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

describe('pauses entre séquences', () => {
    const matin = seq({ id: 1 });
    const autre = seq({ id: 2, date: '2030-01-10', debut: '13:00', fin: '14:30' });

    it('placer : horaire conforme le plus proche de celui visé', () => {
        expect(placer([matin], autre, '2030-01-09', 0, 12 * 60)).toMatchObject({ debut: '13:00', fin: '14:30' });
        const apresMidi = seq({ id: 3, debut: '13:00', fin: '16:00' });
        expect(placer([matin, apresMidi], autre, '2030-01-09', 0, 16 * 60)).toMatchObject({ debut: '16:30' });
        expect(placer([matin, apresMidi], matin, '2030-01-09', 0, 9 * 60)).toMatchObject({ debut: '09:00' });
        const plein = seq({ id: 4, debut: '08:00', fin: '19:00' });
        expect(placer([plein], autre, '2030-01-09', 0, 12 * 60)).toBeNull();
    });

    it('écarts signalés', () => {
        const texte = anomalies([matin, seq({ id: 5, debut: '12:00', fin: '13:30' })]).join(' | ');
        expect(texte).toMatch(/30 minutes/);
        const sansPause = anomalies([matin, seq({ id: 5, debut: '12:30', fin: '14:00' })]).join(' | ');
        expect(sansPause).toMatch(/pause méridienne/);
    });
});

describe('compteurs d’agents formés', () => {
    it('par jour et en cumul, sans dépasser les effectifs', () => {
        const effectifs = { arm: 15, mru: 5, mrl: 0, osnp: 5, divers: 0 };
        const r = compter(
            [
                seq({ date: '2030-01-09' }),
                seq({ date: '2030-01-10' }),
                seq({ date: '2030-01-10', debut: '13:00', population: 'AUTRES' }),
                seq({ date: '2030-01-08', population: 'RELAIS' }),
                seq({ date: '' })
            ],
            { effectifs, relaisAmu: 0, relaisAutres: 0 }
        );
        expect(r.jours).toEqual({ '2030-01-09': { jour: 12, cumul: 12 }, '2030-01-10': { jour: 13, cumul: 25 } });
        expect(r).toMatchObject({ formes: 25, total: 25 });
    });

    it('grille en modification : un jour de formation des relais n’affiche que sa salle', () => {
        const g = miseEnGrille([seq({ date: '2030-01-07', population: 'RELAIS' })], {
            salles: [0, 1, 2],
            lundi: '2030-01-07'
        });
        expect(g[0]!.jours[0]!.colonnes.map(c => c.salle)).toEqual([0]);
        expect(g[0]!.jours[2]!.colonnes.map(c => c.salle)).toEqual([0, 1, 2]);
    });
});

describe('formateurs entre salles', () => {
    it('le dépôt évite un créneau où un formateur est déjà dans une autre salle', () => {
        const ailleurs = seq({ id: 1, salle: 1 });
        const aPlacer = seq({ id: 2, date: '2030-01-10', debut: '09:00', fin: '10:30' });
        expect(placer([ailleurs], aPlacer, '2030-01-09', 0, 9 * 60)).toMatchObject({ debut: '12:00' });
    });
});

describe('semaine retirée', () => {
    const edition = { salles: [0], lundi: '2030-01-07', jusqua: '2030-01-21', retirees: ['2030-01-14'] };
    const lundis = (sequences: SequenceFormation[]) => miseEnGrille(sequences, edition).map(s => s.lundi);

    it('masquée tant qu’elle est vide', () => {
        expect(lundis([seq({ date: '2030-01-07' }) as SequenceFormation])).toEqual(['2030-01-07', '2030-01-21']);
    });
    it('réaffichée dès qu’une séquence y revient', () => {
        expect(lundis([seq({ date: '2030-01-15' }) as SequenceFormation])).toContain('2030-01-14');
    });
});

describe('séquence au nom personnalisé', () => {
    it('s’affiche sous son nom et ne compte pas dans les agents formés', () => {
        expect(libellePopulation('Atelier DSI')).toBe('Atelier DSI');
        expect(libellePopulation('AMU')).toBe('Filière AMU');
        const seance = {
            date: '2030-01-09',
            debut: '09:00',
            fin: '10:30',
            salle: 0,
            population: 'Atelier DSI',
            type: 'ans_autres' as const,
            formateurs: [],
            capacite: 12
        };
        const effectifs = { arm: 10, mru: 0, mrl: 10, osnp: 0, divers: 0 };
        expect(compter([seance], { effectifs, relaisAmu: null, relaisAutres: null }).formes).toBe(0);
    });

    it('les formateurs relais sont retirés des agents à former', () => {
        const effectifs = { arm: 15, mru: 5, mrl: 0, osnp: 5, divers: 0 };
        // Relais par défaut : 1 AMU et 1 Autres
        expect(aFormer({ effectifs, relaisAmu: null, relaisAutres: null })).toEqual({ AMU: 19, AUTRES: 4 });
        expect(aFormer({ effectifs, relaisAmu: 30, relaisAutres: 2 })).toEqual({ AMU: 0, AUTRES: 3 });
        const r = compter([seq({ date: '2030-01-09' }), seq({ date: '2030-01-10' })], {
            effectifs,
            relaisAmu: null,
            relaisAutres: null
        });
        expect(r).toMatchObject({ formes: 19, total: 23 });
    });
});

describe('duplication d\u2019un plan', () => {
    const source = {
        ...formulaireVide(),
        lundi: '2027-03-08',
        effectifs: { arm: 100, mru: 20, mrl: 5, osnp: 10, divers: 3 },
        dureeAmu: 120,
        ratio: 8,
        relaisAmu: 4,
        salles: [
            { nom: 'Grande salle', positions: 20 },
            { nom: 'Petite salle', positions: 10 }
        ],
        experts: ['Alice', 'Bruno'],
        experts2: ['', 'Carole'],
        nomsRelais: ['Relais A']
    };

    it('reprend effectifs, durées, salles et experts, sans la première semaine ni les noms de relais', () => {
        const copie = dimensionnementDe(source);
        expect(copie).toMatchObject({
            lundi: '',
            effectifs: source.effectifs,
            dureeAmu: 120,
            ratio: 8,
            relaisAmu: 4,
            salles: source.salles,
            experts: ['Alice', 'Bruno'],
            experts2: ['', 'Carole']
        });
        expect(copie.nomsRelais).toBeUndefined();
    });

    it('la copie est indépendante de la source', () => {
        const copie = dimensionnementDe(source);
        copie.salles[0]!.nom = 'Autre';
        copie.effectifs.arm = 1;
        copie.experts[0] = 'Zoé';
        expect([source.salles[0]!.nom, source.effectifs.arm, source.experts[0]]).toEqual([
            'Grande salle',
            100,
            'Alice'
        ]);
    });

    it('un plan sans second expert garde une liste par salle', () => {
        const ancien: ParametresFormation = { ...source, experts2: undefined };
        expect(dimensionnementDe(ancien).experts2).toEqual(['', '']);
    });

    it('nombre de champs de relais : prévus, au moins deux par salle', () => {
        expect(nombreRelais(source)).toBe(4 + 1);
        expect(nombreRelais({ ...source, relaisAmu: 0, relaisAutres: 0 })).toBe(4);
        expect(nombreRelais(formulaireVide())).toBe(2);
    });
});

describe('fil d\u2019un nouveau plan', () => {
    const etats = (o: Parameters<typeof parcoursPlan>[0]) => parcoursPlan(o).map(e => e.etat);

    it('au départ : dimensionnement à compléter, le reste à faire', () => {
        expect(etats({ samu: false, pret: false, etape: 1, enregistre: false })).toEqual([
            'en-cours',
            'a-faire',
            'a-faire'
        ]);
    });

    it('SAMU et semaine choisis : on peut construire le planning', () => {
        expect(etats({ samu: true, pret: true, etape: 1, enregistre: false })).toEqual([
            'en-cours',
            'en-cours',
            'a-faire'
        ]);
    });

    it('SAMU choisi sans première semaine : construction pas encore possible', () => {
        expect(etats({ samu: true, pret: false, etape: 1, enregistre: false })).toEqual([
            'en-cours',
            'a-faire',
            'a-faire'
        ]);
    });

    it('planning construit : reste à l\u2019enregistrer', () => {
        expect(etats({ samu: true, pret: true, etape: 2, enregistre: false })).toEqual(['fait', 'fait', 'en-cours']);
    });

    it('planning enregistré : tout est fait, et le fil dit où retrouver le plan', () => {
        const e = parcoursPlan({ samu: true, pret: true, etape: 2, enregistre: true });
        expect(e.map(x => x.etat)).toEqual(['fait', 'fait', 'fait']);
        expect(e[2]!.detail).toContain('Plans de formation enregistrés');
    });
});

describe('inscriptions : formation des relais regroupée', () => {
    const seance = (
        reference: string,
        population: string,
        inscrits: Array<{ id: number; nom: string; prenom: string }>
    ) => ({
        reference,
        population,
        date: '2030-01-07',
        debut: '9h00',
        fin: '12h00',
        salle: 'Salle 1',
        formateurs: [],
        capacite: 4,
        inscrits
    });
    const r = { id: 1, nom: 'Durand', prenom: 'Alice' };
    const sequences = [
        seance('F-1', 'RELAIS', [r]),
        seance('F-2', 'RELAIS', [r]),
        seance('F-3', 'AMU', [{ id: 2, nom: 'Martin', prenom: 'Paul' }]),
        seance('F-4', 'RELAIS', [r])
    ];

    it('un seul bloc pour les séances relais, à la place de la première', () => {
        const blocs = blocsInscriptions(sequences);
        expect(blocs.map(b => b.seances.map(s => s.reference))).toEqual([['F-1', 'F-2', 'F-4'], ['F-3']]);
        expect(blocs[0]!.inscrits).toEqual([r]);
    });

    it('un relais présent sur chaque séance n’est pas un doublon', () => {
        expect(inscritsEnDouble(sequences)).toEqual([]);
        const autre = seance('F-5', 'AMU', [{ id: 9, nom: 'Durand', prenom: 'Alice' }]);
        expect(inscritsEnDouble([...sequences, autre])).toEqual(['alice durand']);
    });
});

describe('copie du planning dans le presse-papiers', () => {
    const image = Promise.resolve(new Blob(['png'], { type: 'image/png' }));

    it('image PNG dans le presse-papiers', async () => {
        const ecrits: Array<Record<string, Promise<Blob>>> = [];
        class Element {
            constructor(public types: Record<string, Promise<Blob>>) {}
        }
        const presse = { write: async (e: Element[]) => void ecrits.push(e[0]!.types) };
        await copierPlanning(image, presse as never, Element as never);
        expect(Object.keys(ecrits[0]!)).toEqual(['image/png']);
        expect((await ecrits[0]!['image/png']!).type).toBe('image/png');
    });

    it('navigateur sans copie d’image : message clair', async () => {
        await expect(copierPlanning(image, {}, undefined)).rejects.toThrow('ne sait pas copier une image');
    });
});
