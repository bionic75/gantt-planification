import { describe, expect, it } from 'vitest';
import { avecTextes, htmlTexte, nouveauTexte, textesDeLaPage } from './textes';

describe('textes ajoutés à la Roadmap', () => {
    it('une page donnée ou toutes les pages', () => {
        const a = { ...nouveauTexte(1, 0), texte: 'A' };
        const b = { ...nouveauTexte(2, null), texte: 'B' };
        expect(textesDeLaPage([a, b], 0).map(t => t.texte)).toEqual(['A', 'B']);
        expect(textesDeLaPage([a, b], 1).map(t => t.texte)).toEqual(['B']);
    });

    it('mise en forme reprise, texte échappé', () => {
        const html = htmlTexte(
            { ...nouveauTexte(3, 0), texte: '<b>"x"', couleur: '#ff0000', fond: '#00ff00', taille: 24, gras: true },
            1000,
            500
        );
        expect(html).toContain('&lt;b&gt;');
        expect(html).not.toContain('<b>');
        expect(html).toContain('color:#ff0000');
        expect(html).toContain('background:#00ff00');
        expect(html).toContain('font-size:32.0px');
        expect(html).toContain('font-weight:700');
        expect(html).toContain('left:100.0px');
    });

    it('page sans texte inchangée, sinon texte placé dans la page', () => {
        const page = '<div class="pg" style="width:10px;">corps</div>';
        expect(avecTextes(page, [], 0, 10, 10)).toBe(page);
        const t = { ...nouveauTexte(4, 0), texte: 'Note' };
        const out = avecTextes(page, [t], 0, 10, 10);
        expect(out).toContain('position:relative;');
        expect(out.indexOf('Note')).toBeGreaterThan(out.indexOf('corps'));
        expect(out.endsWith('</div>')).toBe(true);
    });
});
