import { describe, expect, it } from 'vitest';
import { fenetreVisible, HAUTEUR_LIGNE, scrollPourLigne } from './fenetre';

describe('fenetreVisible', () => {
    it('début du tableau : tampon seulement en aval', () => {
        const f = fenetreVisible(0, 520, 5000);
        expect(f.debut).toBe(0);
        expect(f.fin).toBe(10 + 12);
    });
    it("milieu : tampon de part et d'autre", () => {
        const f = fenetreVisible(HAUTEUR_LIGNE * 1000, 520, 5000);
        expect(f).toEqual({ debut: 988, fin: 1022 });
    });
    it('fin du tableau : borné au total', () => {
        expect(fenetreVisible(HAUTEUR_LIGNE * 4990, 520, 5000).fin).toBe(5000);
    });
    it('tableau vide ou défilement négatif', () => {
        expect(fenetreVisible(0, 500, 0)).toEqual({ debut: 0, fin: 0 });
        expect(fenetreVisible(-50, 500, 10).debut).toBe(0);
    });
    it('le nombre de lignes rendues reste petit quel que soit le total', () => {
        const f = fenetreVisible(HAUTEUR_LIGNE * 2500, 800, 100000);
        expect(f.fin - f.debut).toBeLessThan(60);
    });
});

describe('scrollPourLigne', () => {
    it('centre la ligne, jamais négatif', () => {
        expect(scrollPourLigne(0, 520)).toBe(0);
        expect(scrollPourLigne(100, 520)).toBe(100 * HAUTEUR_LIGNE - (520 - HAUTEUR_LIGNE) / 2);
    });
});
