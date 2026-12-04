import { describe, expect, it } from 'vitest';
import { bordureCss, lireThemeJson, styleColonneTheme, THEME_ORIGINE, themeVersCss } from './themes';

describe('themeVersCss', () => {
    it("reprend le thème d'origine : Calibri 9, en-tête #0084B9 blanc gras, bordures pointillées", () => {
        const css = themeVersCss(THEME_ORIGINE);
        expect(css['--rida-police']).toBe('Calibri, Arial, sans-serif');
        expect(css['--rida-taille-corps']).toBe('9pt');
        expect(css['--rida-entete-fond']).toBe('#0084B9');
        expect(css['--rida-entete-poids']).toBe('700');
        expect(css['--rida-bord-colonnes']).toBe('1px dotted #808080');
    });
    it('densité, hauteur de ligne et bordures désactivées', () => {
        const t = {
            ...THEME_ORIGINE,
            densite: 'confort' as const,
            hauteurLigne: 20,
            bordures: { ...THEME_ORIGINE.bordures, lignes: false }
        };
        const css = themeVersCss(t);
        expect(css['--rida-marge']).toBe('6px 8px');
        expect(css['--rida-hauteur']).toBe('20pt');
        expect(css['--rida-bord-lignes']).toBe('none');
        expect(bordureCss({ ...t, bordures: { ...t.bordures, style: 'aucune' } }, true)).toBe('none');
    });
});

describe('styleColonneTheme', () => {
    it('fond, texte et alignement propres à une colonne', () => {
        const t = { ...THEME_ORIGINE, colonnes: { statut: { fond: '#EEEEEE', alignement: 'center' as const } } };
        expect(styleColonneTheme(t, 'statut')).toEqual({ background: '#EEEEEE', textAlign: 'center' });
        expect(styleColonneTheme(t, 'type')).toEqual({});
    });
});

describe('lireThemeJson', () => {
    it('fichier { nom, usage, config } ou configuration seule', () => {
        expect(lireThemeJson('{"nom":"A","usage":"mail","config":{"police":"Arial"}}')).toEqual({
            nom: 'A',
            usage: 'mail',
            config: { police: 'Arial' }
        });
        expect(lireThemeJson('{"police":"Arial"}')).toEqual({ nom: '', usage: 'tous', config: { police: 'Arial' } });
    });
    it("refuse ce qui n'est pas un objet JSON", () => {
        expect(() => lireThemeJson('pas du json')).toThrow('illisible');
        expect(() => lireThemeJson('[1]')).toThrow('invalide');
        expect(() => lireThemeJson('3')).toThrow('invalide');
    });
});
