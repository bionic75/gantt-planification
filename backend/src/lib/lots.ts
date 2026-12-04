// Requêtes `IN (…)` sur de longues listes d'identifiants : par lots, la base limite le nombre de paramètres d'une requête.
const TAILLE_LOT = 500;

/** Exécute `requete` sur des tranches de `ids` et concatène les résultats */
export async function enLots<T, R>(ids: T[], requete: (lot: T[]) => Promise<R[]>, taille = TAILLE_LOT): Promise<R[]> {
    const resultat: R[] = [];
    for (let i = 0; i < ids.length; i += taille) resultat.push(...(await requete(ids.slice(i, i + taille))));
    return resultat;
}

/** Même chose pour une opération sans résultat (suppression par lots) */
export async function parLots<T>(ids: T[], operation: (lot: T[]) => Promise<unknown>, taille = TAILLE_LOT) {
    for (let i = 0; i < ids.length; i += taille) await operation(ids.slice(i, i + taille));
}
