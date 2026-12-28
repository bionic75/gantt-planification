// Textes ajoutés sur les pages de l'export (Roadmap) : position et largeur en fraction de la page ou de la diapositive,
// pour rester les mêmes à l'aperçu, dans le PDF et dans le PowerPoint
import { esc } from './outils';

export interface TexteAjoute {
    id: number;
    /** Rang de la page (0 : première feuille de l'aperçu), null : toutes */
    page: number | null;
    x: number;
    y: number;
    w: number;
    texte: string;
    police: string;
    /** En points */
    taille: number;
    couleur: string;
    fond: string | null;
    gras: boolean;
    italique: boolean;
    alignement: 'left' | 'center' | 'right';
}

/** Polices présentes aussi sur le serveur qui produit les fichiers */
export const POLICES = ['Arial', 'Times New Roman', 'Courier New', 'DejaVu Sans'];

export const nouveauTexte = (id: number, page: number | null): TexteAjoute => ({
    id,
    page,
    x: 0.1,
    y: 0.6,
    w: 0.35,
    texte: 'Votre texte',
    police: 'Arial',
    taille: 14,
    couleur: '#1f2a44',
    fond: null,
    gras: false,
    italique: false,
    alignement: 'left'
});

export const textesDeLaPage = (textes: TexteAjoute[], rang: number) =>
    textes.filter(t => t.page === null || t.page === rang);

export function htmlTexte(t: TexteAjoute, largeur: number, hauteur: number) {
    return `<div data-texte="${t.id}" style="position:absolute;z-index:5;left:${(t.x * largeur).toFixed(1)}px;top:${(t.y * hauteur).toFixed(1)}px;width:${(t.w * largeur).toFixed(1)}px;box-sizing:border-box;padding:4px 8px;font-family:'${t.police}',sans-serif;font-size:${((t.taille * 96) / 72).toFixed(1)}px;line-height:1.2;font-weight:${t.gras ? 700 : 400};font-style:${t.italique ? 'italic' : 'normal'};color:${t.couleur};background:${t.fond ?? 'transparent'};text-align:${t.alignement};white-space:pre-wrap;overflow-wrap:break-word;">${esc(t.texte)}</div>`;
}

/** Page sans modèle (bloc « pg ») complétée par ses textes */
export function avecTextes(page: string, textes: TexteAjoute[], rang: number, largeur: number, hauteur: number) {
    const liste = textesDeLaPage(textes, rang);
    if (!liste.length) return page;
    const ouverte = page.replace('style="', 'style="position:relative;');
    return `${ouverte.slice(0, -'</div>'.length)}${liste.map(t => htmlTexte(t, largeur, hauteur)).join('')}</div>`;
}
