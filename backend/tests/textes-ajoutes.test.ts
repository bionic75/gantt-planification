import { describe, expect, it } from 'vitest';
import { formesTextes, lireTextes } from '../src/modules/affectation/textes-ajoutes.ts';

const texte = {
    page: 1,
    x: 0.1,
    y: 0.2,
    w: 0.5,
    texte: 'A & <B>\nligne 2',
    police: 'Arial',
    taille: 18,
    couleur: '#ff0000',
    fond: '#00ff00',
    gras: true,
    italique: false,
    alignement: 'center'
};

describe('textes ajoutés : lecture', () => {
    it('valeurs hors limites ramenées, texte vide écarté', () => {
        const [t, ...reste] = lireTextes([
            { ...texte, x: -3, taille: 999, couleur: 'rouge', fond: 'url(x)', police: 'Comic"', alignement: 'x' },
            { ...texte, texte: '   ' }
        ]);
        expect(reste).toEqual([]);
        expect(t).toMatchObject({
            x: 0,
            taille: 96,
            couleur: '#000000',
            fond: null,
            police: 'Arial',
            alignement: 'left'
        });
        expect(lireTextes('n’importe quoi')).toEqual([]);
        expect(lireTextes(Array(80).fill(texte))).toHaveLength(50);
    });
});

describe('textes ajoutés : zones de texte PowerPoint', () => {
    const textes = lireTextes([texte, { ...texte, page: null, texte: 'partout', fond: null }]);

    it('sur la diapositive demandée et sur toutes pour page nulle', () => {
        expect(formesTextes(textes, 0, 1000000, 500000)).not.toContain('ligne 2');
        expect(formesTextes(textes, 0, 1000000, 500000)).toContain('partout');
        expect(formesTextes(textes, 1, 1000000, 500000)).toContain('ligne 2');
    });

    it('position, police, couleurs, taille et échappement', () => {
        const xml = formesTextes(textes, 1, 1000000, 500000);
        expect(xml).toContain('<a:off x="100000" y="100000"/>');
        expect(xml).toContain('cx="500000"');
        expect(xml).toContain('sz="1800" b="1" i="0"');
        expect(xml).toContain('<a:srgbClr val="FF0000"/>');
        expect(xml).toContain('<a:srgbClr val="00FF00"/>');
        expect(xml).toContain('<a:latin typeface="Arial"/>');
        expect(xml).toContain('algn="ctr"');
        expect(xml).toContain('A &amp; &lt;B&gt;');
        expect(xml.match(/<a:p>/g)!.length).toBe(3);
    });
});
