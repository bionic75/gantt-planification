import { describe, expect, it } from 'vitest';
import type { Rida } from '@/api/rida';
import { consoliderParChef, etatAsana, SANS_CHEF } from './consolidation';

const rida = (o: Partial<Rida>): Rida =>
    ({
        id: 1,
        nom: 'R',
        statut: 'actif',
        chef_projet_nom: 'Alice',
        nb_ouvertes: 0,
        nb_en_retard: 0,
        nb_a_diffuser: 0,
        derniere_maj: null,
        asana_project_url: null,
        asana_project_gid: null,
        asana_derniere_synchro: null,
        asana_erreurs: 0,
        asana_a_envoyer: 0,
        ...o
    }) as Rida;

describe('consoliderParChef', () => {
    it('additionne par chef de projet, exclut les historiques, trie par retards', () => {
        const l = consoliderParChef([
            rida({ nb_ouvertes: 2, nb_en_retard: 1, nb_a_diffuser: 1, derniere_maj: '2026-01-02 10:00:00' }),
            rida({ nb_ouvertes: 3, derniere_maj: '2026-03-01 08:00:00' }),
            rida({ chef_projet_nom: 'Bob', nb_en_retard: 4, asana_erreurs: 1, asana_a_envoyer: 5 }),
            rida({ chef_projet_nom: null, nb_ouvertes: 1 }),
            rida({ statut: 'historique', nb_ouvertes: 99 })
        ]);
        expect(l.map(x => x.chef)).toEqual(['Bob', 'Alice', SANS_CHEF]);
        expect(l[1]).toMatchObject({
            nbRida: 2,
            ouvertes: 5,
            enRetard: 1,
            aDiffuser: 1,
            derniereMaj: '2026-03-01 08:00:00'
        });
        expect(l[0]).toMatchObject({ asanaErreurs: 1, asanaAEnvoyer: 5 });
    });
});

describe('etatAsana', () => {
    it('sans projet, jamais, erreurs, à envoyer, à jour', () => {
        expect(etatAsana(rida({}))).toBe('sans-projet');
        expect(etatAsana(rida({ asana_project_url: 'u' }))).toBe('jamais');
        const base = { asana_project_gid: '1', asana_derniere_synchro: '2026-01-01 00:00:00' };
        expect(etatAsana(rida({ ...base, asana_erreurs: 2, asana_a_envoyer: 3 }))).toBe('erreurs');
        expect(etatAsana(rida({ ...base, asana_a_envoyer: 3 }))).toBe('a-envoyer');
        expect(etatAsana(rida(base))).toBe('a-jour');
    });
});
