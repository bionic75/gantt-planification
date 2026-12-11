import { describe, expect, it } from 'vitest';
import { deplacer, ordonner } from './raccourcis';

const el = (...ids: string[]) => ids.map(id => ({ id }));

describe('accès rapides de l’Accueil', () => {
    it('ordre mémorisé appliqué, les nouveaux accès suivent dans leur ordre', () => {
        expect(ordonner(el('a', 'b', 'c', 'd'), ['c', 'a']).map(x => x.id)).toEqual(['c', 'a', 'b', 'd']);
        expect(ordonner(el('a', 'b'), ['x', 'b']).map(x => x.id)).toEqual(['b', 'a']);
        expect(ordonner(el('a', 'b'), []).map(x => x.id)).toEqual(['a', 'b']);
    });

    it('déplacement : prend la place de la cible', () => {
        expect(deplacer(['a', 'b', 'c', 'd'], 'a', 'c')).toEqual(['b', 'c', 'a', 'd']);
        expect(deplacer(['a', 'b', 'c', 'd'], 'd', 'b')).toEqual(['a', 'd', 'b', 'c']);
        expect(deplacer(['a', 'b'], 'a', 'a')).toEqual(['a', 'b']);
        expect(deplacer(['a', 'b'], 'a', 'z')).toEqual(['a', 'b']);
    });
});
