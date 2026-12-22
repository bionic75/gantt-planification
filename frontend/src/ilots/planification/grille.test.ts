import { describe, expect, it } from 'vitest';
import type { AstreintePlanning } from '@/api/planification';
import type { Ressource } from '@/api/ressources';
import {
    affichageLocalisation,
    anneesProposees,
    astreintesDeLaCellule,
    couleurAffectation,
    dateAccessible,
    estDispoAns,
    filtrerTypes,
    typesEvenements,
    joursAttendus,
    joursDisponibles,
    joursDuMois,
    joursMadVolanteConsommes,
    periodeVolante,
    moisVoisin,
    pastilleAstreinte,
    ressourcesAffichees,
    ressourcesDispoAns,
    evenementLieDe,
    semainesDuMois
} from './grille';

const ressource = (champs: Partial<Ressource>) =>
    ({
        id: 1,
        nom: 'Martin',
        prenom: 'Léa',
        trigramme: 'LMA',
        taux: 100,
        actif: 1,
        fonction: null,
        date_debut: '2026-01-01',
        date_fin: null,
        ...champs
    }) as Ressource;

const astreinte = (champs: Partial<AstreintePlanning>): AstreintePlanning => ({
    id: 1,
    resource_id: 1,
    type: 'astreinte',
    date_debut: '2027-02-01',
    date_fin: '2027-02-01',
    heure_debut: '18:00',
    heure_fin: '23:00',
    samu: 'SAMU 75',
    tous_samu: 0,
    objet: 'Objet',
    ...champs
});

describe('mois et années', () => {
    it('années : de 2025 à deux ans après l’année courante, année affichée comprise', () => {
        expect(anneesProposees(2026, 2026)).toEqual([2025, 2026, 2027, 2028]);
        expect(anneesProposees(2026, 2029)).toEqual([2025, 2026, 2027, 2028, 2029]);
        expect(anneesProposees(2030, 2030).at(-1)).toBe(2032);
        expect(moisVoisin(2028, 11, 1)).toEqual({ annee: 2029, mois: 0 });
    });

    it('jours (data-date sans zéros) et semaines ISO du mois', () => {
        const jours = joursDuMois(2027, 1, new Date(2027, 1, 3));
        expect(jours).toHaveLength(28);
        expect(jours[0]).toMatchObject({ date: '2027-02-01', dateCourte: '2027-2-1', nom: 'Lun', weekend: false });
        expect(jours[2]!.aujourdhui).toBe(true);
        expect(jours[5]!.weekend).toBe(true);
        expect(semainesDuMois(2027, 1)).toEqual([
            { numero: 5, jours: 7 },
            { numero: 6, jours: 7 },
            { numero: 7, jours: 7 },
            { numero: 8, jours: 7 }
        ]);
    });
});

describe('ressources et cellules', () => {
    it('ressources actives, filtres des ressources (« » : toutes) et des fonctions', () => {
        const rs = [ressource({ id: 1, fonction: 'IDE' }), ressource({ id: 2 }), ressource({ id: 3, actif: 0 })];
        expect(ressourcesAffichees(rs, [], []).map(r => r.id)).toEqual([1, 2]);
        expect(ressourcesAffichees(rs, ['', '2'], []).map(r => r.id)).toEqual([1, 2]);
        expect(ressourcesAffichees(rs, ['2'], []).map(r => r.id)).toEqual([2]);
        expect(ressourcesAffichees(rs, [], ['IDE']).map(r => r.id)).toEqual([1]);
    });

    it('localisation affichée', () => {
        const v = (dispo: string, affectation: string, localisation: string) => ({
            dispo,
            affectation,
            localisation,
            auteur: ''
        });
        expect(affichageLocalisation(v('3', '1', '🏖️')).conges).toBe(true);
        expect(affichageLocalisation(v('1', '1', 'PSC')).texte).toBe('-');
        expect(affichageLocalisation(v('2', '1', '🗼 PSC')).texte).toBe('-');
        expect(affichageLocalisation(v('2', '2', '🗼 PSC'))).toMatchObject({ icone: 'tower', texte: 'PSC' });
        expect(affichageLocalisation(v('2', '3', '🚨 SAMU 75'))).toMatchObject({ icone: 'siren', texte: '75' });
        expect(affichageLocalisation(v('2', '3', '🚨 CAPTV 49'))).toMatchObject({ icone: 'siren', texte: 'C49' });
        expect(affichageLocalisation(v('2', '5', 'Lieu inconnu')).texte).toBe('Lieu inc...');
        expect(couleurAffectation('3', '5')).toBe('#00bcd4');
        expect(couleurAffectation('2', '5')).toBe('#3498db');
    });

    it('période d’accès : jour près, dernier jour de la MAD compris', () => {
        const r = ressource({ date_debut: '2027-01-01', date_fin: '2027-02-28' });
        expect(dateAccessible(r, '2027-02-28', undefined)).toBe(true);
        expect(dateAccessible(r, '2027-03-01', undefined)).toBe(false);
        const historique = [{ id: 1, date_debut: '2027-01-01', date_fin: '2027-02-28', taux: 100 }];
        expect(dateAccessible(ressource({}), '2027-02-01', historique)).toBe(true);
        expect(dateAccessible(ressource({}), '2027-03-01', historique)).toBe(false);
    });
});

describe('compteurs', () => {
    it('jours attendus : historique au jour près (MAD commençant le lundi 1er février 2027)', () => {
        const historique = [{ id: 1, date_debut: '2027-02-01', date_fin: null, taux: 100 }];
        expect(joursAttendus(ressource({}), 2027, 1, historique, [])).toBe('20.0');
        const demi = [{ id: 1, date_debut: '2027-02-15', date_fin: null, taux: 50 }];
        expect(joursAttendus(ressource({}), 2027, 1, demi, [])).toBe('5.0');
        const particularite = [{ date_debut: '2027-02-01', date_fin: '2027-02-05', taux: 0 }];
        expect(joursAttendus(ressource({}), 2027, 1, historique, particularite)).toBe('15.0');
    });

    it('jours attendus sans historique : période de la ressource à son taux', () => {
        expect(joursAttendus(ressource({ taux: 50 }), 2027, 1, undefined, undefined)).toBe('10.0');
        expect(joursAttendus(ressource({ date_debut: '2028-01-01' }), 2027, 1, [], undefined)).toBe('0');
    });

    it('période de MAD volante : celle de la date, sinon la prochaine, sinon la dernière ; repli sur la ressource', () => {
        const h = [
            { id: 1, date_debut: '2027-01-01', date_fin: '2027-01-31', taux: 0, volante: 1, jours_max: 5 },
            { id: 2, date_debut: '2027-02-01', date_fin: '2027-02-28', taux: 60, volante: 0, jours_max: null },
            { id: 3, date_debut: '2027-03-01', date_fin: '2027-03-31', taux: 0, volante: 1, jours_max: 8 }
        ];
        const res = ressource({});
        expect(periodeVolante(res, h, '2027-01-10')).toEqual({ debut: '2027-01-01', fin: '2027-01-31', joursMax: 5 });
        expect(periodeVolante(res, h, '2027-02-10', false)).toBeNull();
        expect(periodeVolante(res, h, '2027-02-10')?.joursMax).toBe(8);
        expect(periodeVolante(res, h, '2027-06-01')?.joursMax).toBe(8);
        const legacy = ressource({
            is_mad_volante: 1,
            date_debut: '2027-01-01',
            date_fin_mad: '2027-06-30',
            jours_max_mad: 12
        });
        expect(periodeVolante(legacy, undefined, '2027-02-01')).toEqual({
            debut: '2027-01-01',
            fin: '2027-06-30',
            joursMax: 12
        });
        expect(periodeVolante(ressource({}), undefined, '2027-02-01')).toBeNull();
    });

    it('disponibles et MAD volante consommée', () => {
        const planning = {
            '1_available_2027-02-01_AM': '2',
            '1_available_2027-02-01_PM': '2',
            '1_activity_2027-02-01_AM': '3',
            '1_activity_2027-02-01_PM': '2',
            '1_available_2027-03-01_AM': '2',
            '1_activity_2027-03-01_AM': '5'
        };
        expect(joursDisponibles(planning, 1, 2027, 1)).toBe(1);
        // Demi-journées disponibles (« 2 »), affectées ou non
        expect(joursMadVolanteConsommes(planning, 1, '2027-01-01', null)).toBe(1.5);
        expect(joursMadVolanteConsommes(planning, 1, '2027-01-01', '2027-02-28')).toBe(1);
    });
});

describe('astreintes / HNO', () => {
    it('demi-journées couvertes selon les heures', () => {
        expect(astreintesDeLaCellule([astreinte({})], 1, '2027-02-01', 'AM')).toEqual([]);
        expect(astreintesDeLaCellule([astreinte({})], 1, '2027-02-01', 'PM')).toHaveLength(1);
        const longue = astreinte({ date_fin: '2027-02-03', heure_debut: '08:00', heure_fin: '11:00' });
        expect(astreintesDeLaCellule([longue], 1, '2027-02-02', 'AM')).toHaveLength(1);
        expect(astreintesDeLaCellule([longue], 1, '2027-02-03', 'PM')).toEqual([]);
        expect(astreintesDeLaCellule([astreinte({ resource_id: 2 })], 1, '2027-02-01', 'PM')).toEqual([]);
    });

    it("fin à midi pile : le matin seulement ; après midi, l'après-midi aussi", () => {
        const midi = astreinte({ date_fin: '2027-02-02', heure_debut: '08:00', heure_fin: '12:00' });
        expect(astreintesDeLaCellule([midi], 1, '2027-02-02', 'AM')).toHaveLength(1);
        expect(astreintesDeLaCellule([midi], 1, '2027-02-02', 'PM')).toEqual([]);
        const apres = astreinte({ date_fin: '2027-02-02', heure_debut: '08:00', heure_fin: '12:30' });
        expect(astreintesDeLaCellule([apres], 1, '2027-02-02', 'PM')).toHaveLength(1);
    });

    it('pastille ASTR, HNO ou les deux ; aucune pour une activité courante', () => {
        const a = astreintesDeLaCellule([astreinte({})], 1, '2027-02-01', 'PM');
        expect(pastilleAstreinte(a)).toEqual({
            libelle: 'ASTR',
            infobulle: '🔔 Astreinte 18:00–23:00: Objet | SAMU 75'
        });
        const deux = astreintesDeLaCellule([astreinte({}), astreinte({ id: 2, type: 'hno' })], 1, '2027-02-01', 'PM');
        expect(pastilleAstreinte(deux)!.libelle).toBe('ASTR\nHNO');
        expect(
            pastilleAstreinte(astreintesDeLaCellule([astreinte({ type: 'activite_courante' })], 1, '2027-02-01', 'PM'))
        ).toBeNull();
    });
});

describe('types d’événements', () => {
    const evenement = (date: string, config: Record<string, unknown>) => ({ date, config });
    const dates = [
        evenement('2031-03-03', { eventId: 1, typeId: 4, typeLong: 'Visite OB' }),
        evenement('2031-04-03', { eventId: 2, typeId: 2, typeLong: 'Formation' }),
        evenement('2031-05-03', { eventId: 3, typeId: 4, typeLong: 'Visite OB' }),
        evenement('2031-05-04', { eventId: 4, label: 'Libre' }),
        // Date d'un fichier importé (jour férié) : ni événement ni type
        evenement('2031-05-08', { label: 'Férié' })
    ];

    it('un choix par type présent, par libellé, puis « Autres événements »', () => {
        expect(typesEvenements(dates)).toEqual([
            { cle: '2', libelle: 'Formation' },
            { cle: '4', libelle: 'Visite OB' },
            { cle: 'autres', libelle: 'Autres événements' }
        ]);
        expect(typesEvenements([dates[4]!])).toEqual([]);
    });

    it('types décochés retirés ; fichiers importés toujours gardés ; type non mémorisé affiché', () => {
        const jours = (masques: string[]) => filtrerTypes(dates, new Set(masques)).map(d => d.date);
        expect(jours(['4'])).toEqual(['2031-04-03', '2031-05-04', '2031-05-08']);
        expect(jours(['2', '4', 'autres'])).toEqual(['2031-05-08']);
        expect(jours(['99'])).toHaveLength(5);
    });
});

describe('disponibles pour l’ANS (2 / 2)', () => {
    const v = (dispo: string, affectation: string) => ({ dispo, affectation, localisation: '-', auteur: '' });
    it('critère : disponibilité 2 et affectation 2, seulement', () => {
        expect(estDispoAns(v('2', '2'))).toBe(true);
        expect(estDispoAns(v('2', '1'))).toBe(false);
        expect(estDispoAns(v('2', '3'))).toBe(false);
        expect(estDispoAns(v('1', '2'))).toBe(false);
        expect(estDispoAns(v('3', '2'))).toBe(false);
    });

    const a = ressource({ id: 1, date_debut: '2026-01-01' });
    const b = ressource({ id: 2, date_debut: '2026-01-01' });
    const c = ressource({ id: 3, date_debut: '2026-12-20' });
    const jours = ['2026-12-01', '2026-12-02', '2026-12-03'];
    const cellule = (rid: number, date: string, periode: string, dispo: string, activite: string) => ({
        [`${rid}_available_${date}_${periode}`]: dispo,
        [`${rid}_activity_${date}_${periode}`]: activite
    });

    it('garde les ressources ayant au moins une demi-journée 2 / 2 dans les jours donnés', () => {
        const planning = {
            ...cellule(1, '2026-12-02', 'PM', '2', '2'),
            ...cellule(2, '2026-12-02', 'AM', '2', '5'),
            ...cellule(2, '2026-12-03', 'AM', '1', '2')
        };
        expect(ressourcesDispoAns([a, b], planning, jours, {}).map(r => r.id)).toEqual([1]);
    });

    it('jour hors des jours donnés : ignoré', () => {
        const planning = cellule(1, '2026-11-30', 'AM', '2', '2');
        expect(ressourcesDispoAns([a], planning, jours, {})).toEqual([]);
    });

    it('demi-journée hors de la période d’accès de la ressource : ignorée', () => {
        const planning = cellule(3, '2026-12-02', 'AM', '2', '2');
        expect(ressourcesDispoAns([c], planning, jours, {})).toEqual([]);
    });

    it('sans donnée : cellule par défaut (1 / 1), donc aucune ressource', () => {
        expect(ressourcesDispoAns([a, b], {}, jours, {})).toEqual([]);
    });
});

describe('événement lié à une demi-journée « 9 »', () => {
    const date = (extra: Record<string, unknown>) =>
        ({
            date: '2027-05-10',
            endDate: '2027-05-11',
            period: 'FULL',
            summary: 'Congrès',
            config: { eventId: 7, label: 'Congrès SFMU', participantIds: [3, 4] },
            ...extra
        }) as never;
    it('trouve l’événement du participant couvrant la date et la demi-journée', () => {
        expect(evenementLieDe([date({})], 3, '2027-05-11', 'PM')).toEqual({ id: 7, libelle: 'Congrès SFMU' });
        expect(evenementLieDe([date({})], 9, '2027-05-11', 'PM')).toBeNull();
        expect(evenementLieDe([date({})], 3, '2027-05-12', 'AM')).toBeNull();
        expect(evenementLieDe([date({ period: 'AM' })], 3, '2027-05-10', 'PM')).toBeNull();
        expect(evenementLieDe([date({ period: 'AM' })], 3, '2027-05-10', 'AM')?.id).toBe(7);
        expect(evenementLieDe([date({})], undefined, '2027-05-10', 'AM')).toBeNull();
    });
});
