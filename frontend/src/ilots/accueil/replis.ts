// Accueil : rubriques repliées, mémorisées par navigateur
const CLE = 'gp_accueil_rubriques_repliees';

export function lireReplis(): Set<string> {
    try {
        const v = JSON.parse(localStorage.getItem(CLE) ?? '[]');
        return new Set(Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
    } catch {
        return new Set();
    }
}

export function memoriserRepli(id: string, replie: boolean) {
    const s = lireReplis();
    if (replie) s.add(id);
    else s.delete(id);
    try {
        localStorage.setItem(CLE, JSON.stringify([...s]));
    } catch {
        /* stockage indisponible : le choix n'est pas mémorisé */
    }
}
