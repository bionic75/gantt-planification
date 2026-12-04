// RIDA › tri d'un tableau d'administration par clic sur l'entête (affichage seulement, les données ne bougent pas)

export type SensTri = 'asc' | 'desc';
export interface EtatTri {
    cle: string;
    sens: SensTri;
}

/** Clic sur une entête : même colonne → inverse puis retire le tri ; autre colonne → tri croissant */
export function basculerTriSimple(actuel: EtatTri | null, cle: string): EtatTri | null {
    if (!actuel || actuel.cle !== cle) return { cle, sens: 'asc' };
    return actuel.sens === 'asc' ? { cle, sens: 'desc' } : null;
}

type Valeur = string | number | boolean | null | undefined;

/** Copie triée (ordre naturel français, nombres comparés comme des nombres, vides en dernier) ; sans tri, copie telle quelle */
export function trierPar<T>(items: readonly T[], tri: EtatTri | null, valeur: (item: T, cle: string) => Valeur): T[] {
    if (!tri) return [...items];
    const facteur = tri.sens === 'asc' ? 1 : -1;
    const vide = (v: Valeur) => v === null || v === undefined || v === '';
    return items
        .map((item, rang) => ({ item, rang, v: valeur(item, tri.cle) }))
        .sort((a, b) => {
            if (vide(a.v) || vide(b.v)) return vide(a.v) === vide(b.v) ? a.rang - b.rang : vide(a.v) ? 1 : -1;
            const c =
                typeof a.v === 'number' && typeof b.v === 'number'
                    ? a.v - b.v
                    : String(a.v).localeCompare(String(b.v), 'fr', { numeric: true, sensitivity: 'base' });
            return c * facteur || a.rang - b.rang;
        })
        .map(x => x.item);
}
