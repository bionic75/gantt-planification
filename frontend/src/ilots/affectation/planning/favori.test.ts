import { describe, expect, it } from 'vitest';
import { AFFICHAGE_DE_BASE, cleFavori, lireFavori, type AffichagePlanning } from './favori';

describe('affichage favori du planning', () => {
    it('clé propre à chaque utilisateur', () => {
        expect(cleFavori(7)).toBe('affFavori:7');
        expect(cleFavori(null)).toBe('affFavori:anonyme');
    });
    it('relit ce qui a été enregistré', () => {
        const f: AffichagePlanning = {
            zoom: 'month',
            tri: { key: 'chef', dir: -1 },
            bornes: { from: '2027-01-01', to: '2027-06-30' },
            retirees: [3, 5],
            masquees: ['vft', '_conges'],
            largeurSamu: 320,
            legendeRepliee: true
        };
        expect(lireFavori(JSON.stringify(f))).toEqual(f);
    });
    it("rien d'enregistré ou texte illisible : aucun favori", () => {
        expect(lireFavori(null)).toBeNull();
        expect(lireFavori('pas du json')).toBeNull();
        expect(lireFavori('42')).toBeNull();
    });
    it("valeurs aberrantes : retour à celles de l'affichage de base", () => {
        const f = lireFavori(
            JSON.stringify({ zoom: 'siecle', tri: { key: 'x', dir: 9 }, retirees: 'a', largeurSamu: -1 })
        );
        expect(f).toEqual(AFFICHAGE_DE_BASE);
    });
});
