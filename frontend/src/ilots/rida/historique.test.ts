import { describe, expect, it } from 'vitest';
import { horodatageFr, valeurHistorique } from './historique';

describe('valeurHistorique', () => {
    it('vide, Oui/Non, dates, texte long', () => {
        expect(valeurHistorique('porteur', '')).toBe('(vide)');
        expect(valeurHistorique('porteur', null)).toBe('(vide)');
        expect(valeurHistorique('diffusable', 1)).toBe('Oui');
        expect(valeurHistorique('diffusable', 0)).toBe('Non');
        expect(valeurHistorique('date_cible', '2026-12-04')).toBe('04/12/2026');
        expect(valeurHistorique('statut', 'Clos')).toBe('Clos');
        const long = valeurHistorique('description', 'a'.repeat(200));
        expect(long).toHaveLength(91);
        expect(long.endsWith('…')).toBe(true);
    });
});

describe('horodatageFr', () => {
    it('date et heure', () => {
        expect(horodatageFr('2026-12-04 09:12:00')).toBe('04/12/2026 09:12');
        expect(horodatageFr('2026-12-04T09:12:00')).toBe('04/12/2026 09:12');
        expect(horodatageFr(null)).toBe('');
    });
});
