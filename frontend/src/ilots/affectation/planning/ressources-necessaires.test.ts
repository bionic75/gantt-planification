import { describe, expect, it } from 'vitest';
import type { Deploiement } from '@/api/affectation';
import {
    ACTIVITES_RESSOURCES,
    changements,
    lignesRessources,
    nombreValide,
    reductions
} from './ressources-necessaires';

const deploiement = {
    id: 1,
    samu_name: 'SAMU 31',
    periods: {
        vft: [{ start: '2027-03-01', end: '2027-03-03', needed: 2 }],
        accompagnement: [{ start: '2027-04-05', end: '2027-04-09', needed: 3 }],
        cadrage: [{ start: '2027-01-04', end: '2027-01-29' }]
    }
} as unknown as Deploiement;

describe('ressources nécessaires par activité', () => {
    it('cinq activités, dans l’ordre demandé', () => {
        expect(ACTIVITES_RESSOURCES).toEqual([
            'vft',
            'test_prerequis',
            'formation_utilisateurs',
            'accompagnement',
            'visite_metier'
        ]);
        const l = lignesRessources(deploiement);
        expect(l.map(x => [x.cle, x.avecPeriode, x.saisie])).toEqual([
            ['vft', true, '2'],
            ['test_prerequis', false, ''],
            ['formation_utilisateurs', false, ''],
            ['accompagnement', true, '3'],
            ['visite_metier', false, '']
        ]);
    });

    it('nombre valide : entier de 1 à 10', () => {
        expect(['1', '10', '4'].every(nombreValide)).toBe(true);
        expect(['', '0', '11', '2.5', 'x', ' '].some(nombreValide)).toBe(false);
    });

    it('seules les activités modifiées sont envoyées ; saisie invalide : null', () => {
        const l = lignesRessources(deploiement);
        expect(changements(l)).toEqual({});
        l[0]!.saisie = '5';
        expect(changements(l)).toEqual({ vft: 5 });
        l[3]!.saisie = '0';
        expect(changements(l)).toBeNull();
    });

    it('sans période, le nombre se saisit quand même (facultatif) et se relit', () => {
        const l = lignesRessources(deploiement);
        expect(changements(l)).toEqual({});
        l[1]!.saisie = '9';
        expect(changements(l)).toEqual({ test_prerequis: 9 });
        l[1]!.saisie = 'x';
        expect(changements(l)).toBeNull();
        const avecBesoin = lignesRessources({
            ...deploiement,
            besoins_sans_dates: { visite_metier: 2 }
        } as Deploiement);
        expect(avecBesoin[4]).toMatchObject({ avecPeriode: false, actuel: 2, saisie: '2' });
        expect(changements(avecBesoin)).toEqual({});
    });

    it('une baisse est signalée (experts en surnombre retirés)', () => {
        const l = lignesRessources(deploiement);
        l[0]!.saisie = '1';
        l[3]!.saisie = '4';
        expect(reductions(l)).toEqual(['vft']);
    });

    it('saisie convertie en nombre par le champ numérique (v-model type=number) : prise en compte', () => {
        const l = lignesRessources(deploiement);
        // Vue renvoie un nombre, pas un texte, pour un champ type="number"
        (l[0] as unknown as { saisie: number }).saisie = 4;
        expect(nombreValide(4 as unknown as string)).toBe(true);
        expect(changements(l)).toEqual({ vft: 4 });
        expect(reductions(l)).toEqual([]);
    });
});
