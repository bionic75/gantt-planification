// Tri du tableau « SAMU suivis » du paramétrage des déploiements
export interface TriSamu {
    colonne: 'samu' | 'statut' | 'date';
    sens: 1 | -1;
}

/** Lignes triées (copie) ; statut ou date absents en fin de tableau, à valeur égale par nom */
export function trierSamu<T extends { samu_name: string }>(
    lignes: T[],
    tri: TriSamu,
    statut: (l: T) => string,
    date: (l: T) => string
): T[] {
    const comparer = (a: string, b: string) => a.localeCompare(b, 'fr', { numeric: true });
    const valeur = tri.colonne === 'samu' ? (l: T) => l.samu_name : tri.colonne === 'statut' ? statut : date;
    return [...lignes].sort((a, b) => {
        const va = valeur(a);
        const vb = valeur(b);
        if (!va !== !vb) return va ? -1 : 1;
        return comparer(va, vb) * tri.sens || comparer(a.samu_name, b.samu_name);
    });
}
