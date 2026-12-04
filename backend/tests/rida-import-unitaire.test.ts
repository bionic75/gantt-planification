// Import du classeur RIDA : normalisation, dates, journal de commentaires, détection des colonnes
import { describe, expect, it } from 'vitest';
import { decouperCommentaires, mentionsDe } from '../src/modules/rida/import.commentaires.ts';
import { detecterMapping } from '../src/modules/rida/import.classeur.ts';
import { lireDate, lireTag, proposer, separerOrigine } from '../src/modules/rida/import.normalisation.ts';

describe('normalisation', () => {
    it('statuts : variantes de casse, N/A à arbitrer, inconnu en anomalie', () => {
        expect(proposer('statut', 'CLOS')).toEqual({ cible: 'Clos', etat: 'ok' });
        expect(proposer('statut', 'annulé')).toEqual({ cible: 'Annulé', etat: 'ok' });
        expect(proposer('statut', 'à lancer')).toEqual({ cible: 'A lancer', etat: 'ok' });
        expect(proposer('statut', 'N/A')).toEqual({ cible: null, etat: 'arbitrer' });
        expect(proposer('statut', 'bizarre')).toEqual({ cible: null, etat: 'anomalie' });
        expect(proposer('statut', '')).toEqual({ cible: null, etat: 'ok' });
    });

    it('priorités : variantes, N/A vide, « ANS (SAS) » en anomalie', () => {
        expect(proposer('priorite', 'moyen').cible).toBe('Moyenne');
        expect(proposer('priorite', 'Moyenne').cible).toBe('Moyenne');
        expect(proposer('priorite', 'faible').cible).toBe('Faible');
        expect(proposer('priorite', 'N/A')).toEqual({ cible: null, etat: 'ok' });
        expect(proposer('priorite', 'ANS (SAS)').etat).toBe('anomalie');
    });

    it('types : validation = Décision, Evolution/Anomalie/Pilotage à arbitrer', () => {
        expect(proposer('type', 'décision').cible).toBe('Décision');
        expect(proposer('type', 'validation').cible).toBe('Décision');
        expect(proposer('type', 'information').cible).toBe('Information');
        for (const v of ['Evolution', 'Anomalie', 'Anomalie / Evolution', 'Pilotage'])
            expect(proposer('type', v)).toEqual({ cible: null, etat: 'arbitrer' });
    });

    it('anciens onglets : types en lettre, « Non démarrée », « forte »', () => {
        expect(['A', 'I', 'D'].map(v => proposer('type', v).cible)).toEqual(['Action', 'Information', 'Décision']);
        expect(proposer('statut', 'Non démarrée').cible).toBe('A lancer');
        expect(proposer('priorite', 'forte').cible).toBe('Haute');
        expect(proposer('statut', '-').etat).toBe('anomalie');
    });

    it('thématiques : variantes rapprochées, valeur hors liste proposée telle quelle', () => {
        expect(proposer('thematique', 'Repetition et bascule').cible).toBe('Répétition et bascule');
        expect(proposer('thematique', 'Accompagnement au chgt').cible).toBe('Accompagnement au changement');
        expect(proposer('thematique', 'Sécurité', ['Sécurité'])).toEqual({ cible: 'Sécurité', etat: 'ok' });
        expect(proposer('thematique', 'Juridique')).toEqual({ cible: 'Juridique', etat: 'arbitrer' });
    });

    it('tag : x, X, OK, O = à diffuser ; autre valeur = anomalie', () => {
        for (const v of ['x', 'X', 'OK', 'O']) expect(lireTag(v)).toEqual({ diffusable: true, anomalie: false });
        expect(lireTag('')).toEqual({ diffusable: false, anomalie: false });
        expect(lireTag('peut-être').anomalie).toBe(true);
    });

    it("origine : type d'instance et complément", () => {
        expect(separerOrigine('COSUI du 03/10/22')).toEqual({ origine: 'COSUI', detail: '03/10/22' });
        expect(separerOrigine('COSUI 25/07/22')).toEqual({ origine: 'COSUI', detail: '25/07/22' });
        expect(separerOrigine('Réunion de lancement du cadrage')).toEqual({
            origine: 'Réunion de lancement',
            detail: 'cadrage'
        });
        expect(separerOrigine('COTECH')).toEqual({ origine: 'COTECH', detail: '' });
        expect(separerOrigine('Autre')).toEqual({ origine: 'Autre', detail: '' });
    });

    it('dates : série Excel, texte, TBD illisible', () => {
        expect(lireDate(45237)).toEqual({ iso: '2023-11-07', illisible: false });
        expect(lireDate('03/10/2022').iso).toBe('2022-10-03');
        expect(lireDate('2022-10-03').iso).toBe('2022-10-03');
        expect(lireDate('TBD')).toEqual({ iso: null, illisible: true });
        expect(lireDate('31/02/2022').illisible).toBe(true);
        expect(lireDate(null)).toEqual({ iso: null, illisible: false });
    });
});

describe('journal de commentaires', () => {
    it("découpe par préfixe de date, plus récent d'abord, année déduite de l'ouverture", () => {
        const cellule = "06/05 : Validation de l'intégration\n20/03 : Relance ES\n25/09 : planification";
        // ouverture septembre 2023 : 25/09/2023 puis 20/03/2024 puis 06/05/2024
        const e = decouperCommentaires(cellule.split('\n').reverse().join('\n'), '2023-09-01');
        expect(e.map(x => x.date)).toEqual(['2024-05-06', '2024-03-20', '2023-09-25']);
        expect(e[0].texte).toBe("Validation de l'intégration");
        expect(e.every(x => !x.aRevoir)).toBe(true);
    });

    it('formats jj.mm et jj/mm/aa', () => {
        const e = decouperCommentaires('12.02.24 : B\n10/01/24 : A', '2023-12-01');
        expect(e.map(x => x.date)).toEqual(['2024-02-12', '2024-01-10']);
    });

    it('texte sans préfixe de date, ou avec texte avant : une seule entrée à revoir', () => {
        const a = decouperCommentaires('deuxième quinzaine de mars', '2024-01-01');
        expect(a).toHaveLength(1);
        expect(a[0]).toMatchObject({ aRevoir: true, date: null, texte: 'deuxième quinzaine de mars' });
        const b = decouperCommentaires('intro\n10/01 : A', '2024-01-01');
        expect(b).toHaveLength(1);
        expect(b[0].aRevoir).toBe(true);
    });

    it("sans date d'ouverture : à revoir ; date antérieure à l'ouverture : à revoir ; vide : rien", () => {
        expect(decouperCommentaires('10/01 : A', null)[0].aRevoir).toBe(true);
        expect(decouperCommentaires('10/01/2020 : A', '2024-01-01')[0].aRevoir).toBe(true);
        expect(decouperCommentaires('', '2024-01-01')).toEqual([]);
        expect(decouperCommentaires(null, '2024-01-01')).toEqual([]);
    });

    it('mentions extraites', () => {
        expect(mentionsDe('à voir @ES et @DSI CHU puis @Philippe.')).toEqual(['ES', 'DSI CHU', 'Philippe']);
        expect(decouperCommentaires('10/01 : voir @ES', '2024-01-01')[0].mentions).toEqual(['ES']);
    });
});

describe('colonnes', () => {
    it('format standard et deuxième tableau à droite', () => {
        const std = [
            'ID',
            'Tag.',
            'Origine',
            'RIDA',
            'Thématique',
            "Description de l'action",
            "Date d'ouverture",
            'Date cible',
            'Date de clôture',
            'Statut',
            'Priorité',
            'Porteur',
            'Commentaires'
        ];
        expect(detecterMapping(std)).toMatchObject({
            numero: 0,
            tag: 1,
            type: 3,
            description: 5,
            statut: 9,
            priorite: 10,
            commentaires: 12
        });
        const double = [
            'ID',
            'Description',
            'Porteur',
            'Statut',
            'ID',
            'RIDA',
            'Thématique',
            "Description de l'action",
            'Date cible',
            'Etat',
            'Porteur'
        ];
        expect(detecterMapping(double, 4)).toMatchObject({
            numero: 4,
            type: 5,
            description: 7,
            statut: 9,
            porteur: 10
        });
    });

    it('« Priorité » en double : la première, qui porte des statuts, est le statut', () => {
        const e = ['ID', 'Description', 'Priorité', 'Priorité', 'Porteur'];
        const m = detecterMapping(e, 0, c => (c === 2 ? ['Clos', 'En cours'] : ['Faible']));
        expect(m).toMatchObject({ statut: 2, priorite: 3 });
    });
});
