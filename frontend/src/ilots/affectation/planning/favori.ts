// Planning des déploiements : affichage favori (échelle, tri, période, SAMU retirés, rubriques masquées, largeur de la
// colonne SAMU, légende repliée), mémorisé par utilisateur dans le navigateur et rechargé à chaque connexion
import { bornesValides, type BornesGrille, type CleTri, type TriGrille } from './grille';
import type { Echelle } from './outils';

export interface AffichagePlanning {
    zoom: Echelle;
    tri: TriGrille;
    bornes: BornesGrille | null;
    retirees: number[];
    masquees: string[];
    largeurSamu: number;
    legendeRepliee: boolean;
}

/** Affichage de base : échelle jour, tri par SAMU, toute la période, rien de retiré ni de masqué, légende dépliée */
export const AFFICHAGE_DE_BASE: AffichagePlanning = {
    zoom: 'day',
    tri: { key: 'samu', dir: 1 },
    bornes: null,
    retirees: [],
    masquees: [],
    largeurSamu: 280,
    legendeRepliee: false
};

const ECHELLES: Echelle[] = ['day', 'week', 'month', 'quarter', 'year'];
const TRIS: CleTri[] = ['samu', 'chef', 'mes', 'mep'];

export const cleFavori = (userId: number | string | null | undefined) => `affFavori:${userId ?? 'anonyme'}`;

/** Favori relu du stockage : toute valeur aberrante est remplacée par celle de l'affichage de base */
export function lireFavori(brut: string | null): AffichagePlanning | null {
    if (!brut) return null;
    let v: Partial<AffichagePlanning>;
    try {
        v = JSON.parse(brut);
    } catch {
        return null;
    }
    if (!v || typeof v !== 'object') return null;
    const b = AFFICHAGE_DE_BASE;
    const largeur = Number(v.largeurSamu);
    return {
        zoom: ECHELLES.includes(v.zoom as Echelle) ? (v.zoom as Echelle) : b.zoom,
        tri:
            v.tri && TRIS.includes(v.tri.key) && (v.tri.dir === 1 || v.tri.dir === -1)
                ? { key: v.tri.key, dir: v.tri.dir }
                : { ...b.tri },
        bornes: bornesValides(v.bornes ?? null),
        retirees: Array.isArray(v.retirees) ? v.retirees.filter(x => Number.isInteger(x)) : [],
        masquees: Array.isArray(v.masquees) ? v.masquees.filter(x => typeof x === 'string') : [],
        largeurSamu: Number.isFinite(largeur) && largeur > 0 ? largeur : b.largeurSamu,
        legendeRepliee: v.legendeRepliee === true
    };
}
