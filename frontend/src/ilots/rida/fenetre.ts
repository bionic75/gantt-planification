// RIDA › affichage fenêtré du tableau : au-delà d'un seuil, seules les lignes visibles (et un tampon) sont dans le DOM.
// Hauteur de ligne fixe : le défilement se calcule sans mesurer.
export const HAUTEUR_LIGNE = 52;
export const SEUIL_FENETRE = 150;
const TAMPON = 12;

export interface Fenetre {
    debut: number;
    fin: number;
}

/** Plage de lignes à rendre pour un défilement et une hauteur de zone donnés */
export function fenetreVisible(scrollTop: number, hauteurZone: number, total: number): Fenetre {
    if (total <= 0) return { debut: 0, fin: 0 };
    const premiere = Math.floor(Math.max(0, scrollTop) / HAUTEUR_LIGNE);
    const nb = Math.ceil(Math.max(hauteurZone, HAUTEUR_LIGNE) / HAUTEUR_LIGNE);
    return { debut: Math.max(0, premiere - TAMPON), fin: Math.min(total, premiere + nb + TAMPON) };
}

/** Défilement qui place la ligne `rang` au milieu de la zone */
export const scrollPourLigne = (rang: number, hauteurZone: number) =>
    Math.max(0, rang * HAUTEUR_LIGNE - Math.max(0, hauteurZone - HAUTEUR_LIGNE) / 2);
