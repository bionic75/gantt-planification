// Accueil : ordre des accès rapides, réagencé par glisser-déposer et mémorisé par navigateur
const CLE = 'gp_accueil_raccourcis_ordre';

export function lireOrdre(): string[] {
    try {
        const v = JSON.parse(localStorage.getItem(CLE) ?? '[]');
        return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
    } catch {
        return [];
    }
}

export function memoriserOrdre(ordre: string[]) {
    try {
        localStorage.setItem(CLE, JSON.stringify(ordre));
    } catch {
        /* stockage indisponible : l'ordre n'est pas mémorisé */
    }
}

/** Éléments rangés selon l'ordre mémorisé ; les nouveaux (ou inconnus) suivent dans leur ordre d'origine */
export function ordonner<T extends { id: string }>(elements: T[], ordre: string[]): T[] {
    const rang = (id: string) => {
        const i = ordre.indexOf(id);
        return i < 0 ? Infinity : i;
    };
    return elements
        .map((e, i) => ({ e, i }))
        .sort((a, b) => rang(a.e.id) - rang(b.e.id) || a.i - b.i)
        .map(x => x.e);
}

/** Identifiants après avoir placé `source` à la place de `cible` (avant elle si on remonte, après si on descend) */
export function deplacer(ids: string[], source: string, cible: string): string[] {
    const de = ids.indexOf(source);
    const vers = ids.indexOf(cible);
    if (de < 0 || vers < 0 || de === vers) return ids;
    const sortie = ids.filter(id => id !== source);
    sortie.splice(vers, 0, source);
    return sortie;
}
