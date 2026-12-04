import { describe, expect, it } from 'vitest';
import { basculerTriSimple, trierPar } from './tri';

const val = (o: { n: string | number | null }) => o.n;

describe('basculerTriSimple', () => {
    it('croissant, décroissant, puis plus de tri ; autre colonne : croissant', () => {
        const a = basculerTriSimple(null, 'nom');
        expect(a).toEqual({ cle: 'nom', sens: 'asc' });
        const b = basculerTriSimple(a, 'nom');
        expect(b).toEqual({ cle: 'nom', sens: 'desc' });
        expect(basculerTriSimple(b, 'nom')).toBeNull();
        expect(basculerTriSimple(b, 'champ')).toEqual({ cle: 'champ', sens: 'asc' });
    });
});

describe('trierPar', () => {
    const items = [{ n: 'b' }, { n: null }, { n: 'a' }, { n: '' }, { n: 'é' }];
    it('sans tri : même ordre, copie', () => {
        const r = trierPar(items, null, val);
        expect(r).toEqual(items);
        expect(r).not.toBe(items);
    });
    it('texte français, vides toujours en dernier (asc comme desc)', () => {
        expect(trierPar(items, { cle: 'n', sens: 'asc' }, val).map(x => x.n)).toEqual(['a', 'b', 'é', null, '']);
        expect(trierPar(items, { cle: 'n', sens: 'desc' }, val).map(x => x.n)).toEqual(['é', 'b', 'a', null, '']);
    });
    it('nombres comparés comme des nombres, égalités stables', () => {
        const r = trierPar([{ n: 10 }, { n: 9 }, { n: 10, i: 1 }], { cle: 'n', sens: 'asc' }, val);
        expect(r).toEqual([{ n: 9 }, { n: 10 }, { n: 10, i: 1 }]);
    });
    it('numéros dans un texte : ordre naturel', () => {
        expect(trierPar([{ n: 'R10' }, { n: 'R9' }], { cle: 'n', sens: 'asc' }, val).map(x => x.n)).toEqual([
            'R9',
            'R10'
        ]);
    });
});
