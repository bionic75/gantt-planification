import { describe, expect, it } from 'vitest';
import type { Deploiement } from './deploiements';
import { ressourcesAPourvoir, trierAPourvoir } from './ressources-a-pourvoir';

const dep = (champs: Partial<Deploiement>): Deploiement => ({
    id: 1,
    samu_name: 'SAMU 56',
    date_debut: null,
    date_mise_en_service: null,
    date_mise_en_production: null,
    periods: {},
    ...champs
});
const AUJ = '2026-12-02';

describe('ressources à pourvoir', () => {
    it('aucune ressource affectée : tout le besoin manque', () => {
        const l = ressourcesAPourvoir(
            [dep({ periods: { formation_utilisateurs: [{ start: '2027-01-11', end: '2027-01-15', needed: 4 }] } })],
            AUJ
        );
        expect(l).toHaveLength(1);
        expect(l[0]).toMatchObject({
            samu: 'SAMU 56',
            cle: 'formation_utilisateurs',
            affectees: 0,
            cible: 4,
            manque: 4
        });
    });

    it('3/4 : une ressource manque ; 4/4 : étape complète, écartée', () => {
        const periods = { vft: [{ start: '2027-01-11', end: '2027-01-15', needed: 4 }] };
        expect(ressourcesAPourvoir([dep({ periods, assignments: { vft: [1, 2, 3] } })], AUJ)[0]?.manque).toBe(1);
        expect(ressourcesAPourvoir([dep({ periods, assignments: { vft: [1, 2, 3, 4] } })], AUJ)).toEqual([]);
    });

    it('seules les cinq activités sont retenues', () => {
        const p = { start: '2027-01-11', end: '2027-01-15', needed: 2 };
        const l = ressourcesAPourvoir(
            [
                dep({
                    periods: {
                        cadrage: [p],
                        deploiement: [p],
                        visite_metier: [p],
                        test_prerequis: [p],
                        accompagnement: [p]
                    }
                })
            ],
            AUJ
        );
        expect(l.map(x => x.cle).sort()).toEqual(['accompagnement', 'test_prerequis', 'visite_metier']);
    });

    it('fenêtre : aujourd’hui à +3 mois, bornes comprises, période en cours comprise', () => {
        const mk = (start: string, end: string) =>
            ressourcesAPourvoir([dep({ periods: { vft: [{ start, end, needed: 1 }] } })], AUJ).length;
        expect(mk('2026-12-01', '2026-12-02')).toBe(1);
        expect(mk('2026-12-01', '2026-12-01')).toBe(0);
        expect(mk('2027-03-02', '2027-03-05')).toBe(1);
        expect(mk('2027-03-03', '2027-03-05')).toBe(0);
    });

    it('besoin nul ou absent : ignoré ; tri par date de début puis SAMU', () => {
        const l = ressourcesAPourvoir(
            [
                dep({
                    id: 1,
                    samu_name: 'SAMU 90',
                    periods: { vft: [{ start: '2027-01-20', end: '2027-01-21', needed: 1 }] }
                }),
                dep({
                    id: 2,
                    samu_name: 'SAMU 10',
                    periods: { vft: [{ start: '2027-01-05', end: '2027-01-06', needed: 1 }] }
                }),
                dep({ id: 3, periods: { vft: [{ start: '2027-01-05', end: '2027-01-06', needed: 0 }] } }),
                dep({ id: 4, periods: { vft: [{ start: '2027-01-05', end: '2027-01-06' }] } })
            ],
            AUJ
        );
        expect(l.map(x => x.id)).toEqual([2, 1]);
    });
});

describe('tri des ressources à pourvoir', () => {
    const periodes = { vft: [{ start: '2027-01-11', end: '2027-01-15', needed: 2 }] };
    const lignes = ressourcesAPourvoir(
        [
            dep({ id: 1, samu_name: 'SAMU 56', chef_projet_nom: 'Zoé Martin', periods: periodes }),
            dep({ id: 2, samu_name: 'SAMU 22', chef_projet_nom: 'Alice Durand', periods: periodes }),
            dep({ id: 3, samu_name: 'SAMU 08', chef_projet_nom: null, periods: periodes })
        ],
        AUJ
    );
    it('par nom de SAMU', () => {
        expect(trierAPourvoir(lignes, 'samu').map((l) => l.samu)).toEqual(['SAMU 08', 'SAMU 22', 'SAMU 56']);
    });
    it('par chef de projet, sans chef en dernier', () => {
        expect(trierAPourvoir(lignes, 'chef').map((l) => l.chef)).toEqual(['Alice Durand', 'Zoé Martin', '']);
    });
    it('par date : ordre de base conservé', () => {
        expect(trierAPourvoir(lignes, 'date')).toEqual(lignes);
    });
});
