// RIDA › thèmes : traduction d'un thème en variables CSS pour l'écran (le serveur l'applique aux exports et aux mails)
import type { ThemeConfig } from '@/api/rida';

/** Thème d'origine (classeur Excel : Calibri 9, en-tête #0084B9 blanc gras, bordures pointillées) */
export const THEME_ORIGINE: ThemeConfig = {
    police: 'Calibri',
    tailleEntete: 9,
    tailleCorps: 9,
    entete: { fond: '#0084B9', texte: '#FFFFFF', gras: true, italique: false, alignement: 'left' },
    corps: {
        texte: '#000000',
        gras: false,
        italique: false,
        fondPair: '#FFFFFF',
        fondImpair: '#FFFFFF',
        alignement: 'left',
        retourLigne: true
    },
    bordures: { style: 'pointillee', couleur: '#808080', lignes: true, colonnes: true },
    hauteurLigne: 0,
    densite: 'compact',
    colonnes: {},
    figerEntete: true,
    colonnesFigees: 1
};

export const POLICES = [
    'Calibri',
    'Arial',
    'Verdana',
    'Tahoma',
    'Trebuchet MS',
    'Segoe UI',
    'Georgia',
    'Times New Roman',
    'Courier New'
];

export const BORDURES: Array<{ cle: ThemeConfig['bordures']['style']; titre: string }> = [
    { cle: 'aucune', titre: 'Aucune' },
    { cle: 'fine', titre: 'Fine' },
    { cle: 'moyenne', titre: 'Moyenne' },
    { cle: 'epaisse', titre: 'Épaisse' },
    { cle: 'pointillee', titre: 'Pointillée' },
    { cle: 'tiretee', titre: 'Tiretée' }
];

const TRAIT: Record<string, string> = {
    fine: '1px solid',
    moyenne: '2px solid',
    epaisse: '3px solid',
    pointillee: '1px dotted',
    tiretee: '1px dashed'
};

/** Bordure CSS d'un côté (« none » si le thème n'en veut pas) */
export const bordureCss = (t: ThemeConfig, actif: boolean) =>
    actif && TRAIT[t.bordures.style] ? `${TRAIT[t.bordures.style]} ${t.bordures.couleur}` : 'none';

/** Variables CSS du tableau à l'écran */
export function themeVersCss(t: ThemeConfig): Record<string, string> {
    return {
        '--rida-police': `${t.police}, Arial, sans-serif`,
        '--rida-taille-entete': `${t.tailleEntete}pt`,
        '--rida-taille-corps': `${t.tailleCorps}pt`,
        '--rida-entete-fond': t.entete.fond,
        '--rida-entete-texte': t.entete.texte,
        '--rida-entete-poids': t.entete.gras ? '700' : '400',
        '--rida-entete-style': t.entete.italique ? 'italic' : 'normal',
        '--rida-entete-align': t.entete.alignement,
        '--rida-corps-texte': t.corps.texte,
        '--rida-corps-poids': t.corps.gras ? '700' : '400',
        '--rida-corps-style': t.corps.italique ? 'italic' : 'normal',
        '--rida-corps-align': t.corps.alignement,
        '--rida-fond-pair': t.corps.fondPair,
        '--rida-fond-impair': t.corps.fondImpair,
        '--rida-bord-colonnes': bordureCss(t, t.bordures.colonnes),
        '--rida-bord-lignes': bordureCss(t, t.bordures.lignes),
        '--rida-marge': t.densite === 'compact' ? '2px 4px' : '6px 8px',
        '--rida-hauteur': t.hauteurLigne ? `${t.hauteurLigne}pt` : 'auto'
    };
}

/** Style d'une colonne à l'écran selon le thème (fond, texte, alignement) */
export function styleColonneTheme(t: ThemeConfig, cle: string) {
    const c = t.colonnes[cle as keyof ThemeConfig['colonnes']];
    return {
        ...(c?.fond ? { background: c.fond } : {}),
        ...(c?.texte ? { color: c.texte } : {}),
        ...(c?.alignement ? { textAlign: c.alignement } : {})
    };
}

/** Thème lu depuis un fichier JSON : { nom, usage, config } ou la seule configuration */
export function lireThemeJson(texte: string): { nom: string; usage: string; config: unknown } {
    let brut: unknown;
    try {
        brut = JSON.parse(texte);
    } catch {
        throw new Error('Fichier de thème illisible (JSON attendu)');
    }
    if (!brut || typeof brut !== 'object' || Array.isArray(brut)) throw new Error('Fichier de thème invalide');
    const o = brut as { nom?: unknown; usage?: unknown; config?: unknown };
    const config = o.config && typeof o.config === 'object' ? o.config : brut;
    return {
        nom: typeof o.nom === 'string' ? o.nom : '',
        usage: typeof o.usage === 'string' ? o.usage : 'tous',
        config
    };
}
