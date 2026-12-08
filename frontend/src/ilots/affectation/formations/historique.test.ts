import { describe, expect, it } from 'vitest';
import { creerHistorique } from './historique';

const seq = (id: number, debut = '09:00') => ({
    id,
    date: '2030-01-09',
    debut,
    fin: '12:00',
    salle: 0,
    population: 'AMU' as const,
    type: 'ans_amu' as const,
    formateurs: [],
    capacite: 12
});

describe('annulation des modifications du planning', () => {
    it('annule dans l’ordre inverse et suit le nouvel identifiant d’une séquence recréée', async () => {
        const appels: unknown[] = [];
        const h = creerHistorique({
            modifierSequence: async s => void appels.push(['modifier', s.id, s.debut]),
            ajouterSequence: async () => (appels.push(['ajouter']), { id: 50 }),
            supprimerSequence: async id => void appels.push(['supprimer', id])
        });
        h.noter({ type: 'modifiee', avant: seq(7, '10:00') });
        h.noter({ type: 'supprimee', avant: seq(7) });
        h.noter({ type: 'ajoutee', id: 8 });
        expect(h.taille.value).toBe(3);
        await h.annuler('SAMU 25');
        await h.annuler('SAMU 25');
        await h.annuler('SAMU 25');
        expect(appels).toEqual([['supprimer', 8], ['ajouter'], ['modifier', 50, '10:00']]);
        expect(await h.annuler('SAMU 25')).toBe(false);
    });

    it('annule d’un seul coup des modifications groupées (semaine supprimée)', async () => {
        const remises: unknown[] = [];
        const h = creerHistorique({
            modifierSequence: async s => void remises.push([s.id, s.date]),
            ajouterSequence: async () => ({ id: 50 }),
            supprimerSequence: async () => undefined
        });
        h.noter({
            type: 'groupe',
            operations: [
                { type: 'modifiee', avant: seq(1) },
                { type: 'modifiee', avant: seq(2) }
            ]
        });
        expect(h.taille.value).toBe(1);
        await h.annuler('SAMU 25');
        expect(remises).toEqual([
            [2, '2030-01-09'],
            [1, '2030-01-09']
        ]);
        expect(h.taille.value).toBe(0);
    });
});
