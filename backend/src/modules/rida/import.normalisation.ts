// Import du classeur RIDA : normalisation des valeurs (statut, priorité, type, thématique, tag, origine), dates Excel
export type NatureImport = 'statut' | 'priorite' | 'type' | 'thematique' | 'origine';

/** Proposition de normalisation d'une valeur source */
export interface Proposition {
    /** Valeur cible ; null : à arbitrer (ou anomalie) */
    cible: string | null;
    etat: 'ok' | 'arbitrer' | 'anomalie';
}

const sansAccent = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
/** Forme de comparaison : sans accent ni casse, espaces compactés */
export const cle = (s: unknown) =>
    sansAccent(String(s ?? ''))
        .toLowerCase()
        .replace(/\s+/g, ' ')
        .trim();
export const nettoyer = (s: unknown) =>
    String(s ?? '')
        .replace(/\s+/g, ' ')
        .trim();

const STATUTS: Record<string, string> = {
    clos: 'Clos',
    cloture: 'Clos',
    termine: 'Clos',
    annule: 'Annulé',
    'en cours': 'En cours',
    'en attente': 'En attente',
    'a lancer': 'A lancer',
    'non demarree': 'A lancer',
    'non demarre': 'A lancer'
};
const PRIORITES: Record<string, string> = {
    moyenne: 'Moyenne',
    moyen: 'Moyenne',
    faible: 'Faible',
    haute: 'Haute',
    haut: 'Haute',
    forte: 'Haute'
};
const TYPES: Record<string, string> = {
    action: 'Action',
    information: 'Information',
    decision: 'Décision',
    validation: 'Décision',
    // Anciens onglets : lettre seule
    a: 'Action',
    i: 'Information',
    d: 'Décision'
};
const THEMATIQUES: Record<string, string> = {
    'repetition et bascule': 'Répétition et bascule',
    'accompagnement au chgt': 'Accompagnement au changement',
    'accompagnement au changement': 'Accompagnement au changement'
};

const NA = new Set(['n/a', 'na', 'n.a.', '#n/a']);

/** Proposition de normalisation d'une valeur lue dans le classeur */
export function proposer(nature: NatureImport, brut: unknown, valeursReferentiel: string[] = []): Proposition {
    const v = nettoyer(brut);
    if (!v) return { cible: null, etat: 'ok' };
    const k = cle(v);
    const connue = valeursReferentiel.find(r => cle(r) === k);
    if (nature === 'statut') {
        if (NA.has(k)) return { cible: null, etat: 'arbitrer' };
        const c = STATUTS[k] ?? connue;
        return c ? { cible: c, etat: 'ok' } : { cible: null, etat: 'anomalie' };
    }
    if (nature === 'priorite') {
        if (NA.has(k)) return { cible: null, etat: 'ok' };
        const c = PRIORITES[k] ?? connue;
        return c ? { cible: c, etat: 'ok' } : { cible: null, etat: 'anomalie' };
    }
    if (nature === 'type') {
        const c = TYPES[k] ?? connue;
        // Evolution, Anomalie, Pilotage… : à arbitrer (ajout au référentiel ou reclassement)
        return c ? { cible: c, etat: 'ok' } : { cible: null, etat: 'arbitrer' };
    }
    if (nature === 'thematique') {
        const c = THEMATIQUES[k] ?? connue;
        // Valeur hors liste : proposée telle quelle, ajoutée au référentiel après validation
        return { cible: c ?? v, etat: c ? 'ok' : 'arbitrer' };
    }
    return { cible: connue ?? v, etat: connue ? 'ok' : 'arbitrer' };
}

/** « À diffuser » : x, X, OK, O ; vide : non ; autre valeur : anomalie */
export function lireTag(brut: unknown): { diffusable: boolean; anomalie: boolean } {
    const v = nettoyer(brut);
    if (!v) return { diffusable: false, anomalie: false };
    if (['x', 'ok', 'o'].includes(v.toLowerCase())) return { diffusable: true, anomalie: false };
    return { diffusable: false, anomalie: true };
}

const TYPES_INSTANCE = ['COSUI', 'COTECH', 'COPIL', 'Atelier', 'Visite de site', 'Réunion de lancement'];

/** Origine : type d'instance (référentiel) et complément (« COSUI du 03/10/22 » → COSUI + « 03/10/22 ») */
export function separerOrigine(brut: unknown): { origine: string; detail: string } {
    const v = nettoyer(brut);
    if (!v) return { origine: '', detail: '' };
    for (const t of TYPES_INSTANCE) {
        if (cle(v).startsWith(cle(t))) {
            const reste = v.slice(t.length).replace(/^[\s:\-–]*(du|le)?\s*/i, '');
            return { origine: t, detail: reste.trim() };
        }
    }
    return { origine: v, detail: '' };
}

const pad = (n: number) => String(n).padStart(2, '0');

/** Date d'un classeur Excel (numéro de série, texte jj/mm/aaaa ou AAAA-MM-JJ) → AAAA-MM-JJ ; null si absente ou illisible */
export function lireDate(brut: unknown): { iso: string | null; illisible: boolean } {
    if (brut === null || brut === undefined || brut === '') return { iso: null, illisible: false };
    if (brut instanceof Date) return { iso: brut.toISOString().slice(0, 10), illisible: false };
    if (typeof brut === 'number') {
        if (brut < 20000 || brut > 80000) return { iso: null, illisible: true };
        const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(brut) * 86400000);
        return { iso: d.toISOString().slice(0, 10), illisible: false };
    }
    const s = nettoyer(brut);
    let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
    if (m) return { iso: `${m[1]}-${m[2]}-${m[3]}`, illisible: false };
    m = /^(\d{1,2})[/.](\d{1,2})[/.](\d{2,4})$/.exec(s);
    if (m) {
        const annee = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
        const iso = `${annee}-${pad(Number(m[2]))}-${pad(Number(m[1]))}`;
        const d = new Date(`${iso}T00:00:00Z`);
        return d.toISOString().slice(0, 10) === iso ? { iso, illisible: false } : { iso: null, illisible: true };
    }
    return { iso: null, illisible: true };
}
