// Import du classeur RIDA : lecture des onglets, détection du format et des colonnes, extraction des lignes brutes
import * as XLSX from 'xlsx';
import { cle, nettoyer } from './import.normalisation.ts';

export const CHAMPS = [
    'numero',
    'tag',
    'origine',
    'type',
    'thematique',
    'description',
    'date_ouverture',
    'date_cible',
    'date_cloture',
    'statut',
    'priorite',
    'porteur',
    'commentaires',
    'notes'
] as const;
export type Champ = (typeof CHAMPS)[number];
export type Mapping = Partial<Record<Champ, number>>;

/** Onglets d'avancement, de risques, de charges… : hors périmètre */
const HORS_PERIMETRE =
    /avancement|r[eè]gles d|suivi_risques|suivi_arbitrages|charges type|d[eé]placements|faits marquants|^feuil|^test$|releve temps|interface lrm|informations global|tables de ref|profils intervention|action globales|actions transverses/i;
const TRANSVERSES = [
    'SUPPORT_N2',
    'EXP_METIERS',
    'ARCHI_SECURITE',
    'RIDA_DP',
    'COMCOR Déploiement',
    'COSUI M2 WL-THALES',
    'OTN_IP'
];
const SAMU = /^(\d{2,3}[AB]?)_(.+)$/;

/** En-têtes reconnus (comparés sans accent ni casse, début de libellé) */
const SYNONYMES: Array<[Champ, string[]]> = [
    ['numero', ['id']],
    ['tag', ['tag', 'diffusion']],
    ['origine', ['origine', 'source']],
    ['type', ['rida']],
    ['thematique', ['thematique']],
    ['description', ['description']],
    ['date_ouverture', ["date d'ouverture", "date d'enregistrement", 'date ouverture']],
    ['date_cible', ['date cible']],
    ['date_cloture', ['date de cloture', 'date cloture']],
    ['statut', ['statut', 'etat']],
    ['priorite', ['priorite']],
    ['porteur', ['porteur']],
    ['commentaires', ['commentaire']],
    ['notes', ['prise de notes']]
];

export interface FeuilleLue {
    nom: string;
    cache: boolean;
    /** Lignes réellement renseignées (hors plage fantôme) */
    nbLignes: number;
    format: 'standard' | 'herite' | 'hors';
    /** Colonnes détectées (index à partir de 0) ; entetes : libellés de la ligne d'en-tête */
    mapping: Mapping;
    entetes: string[];
    type: 'samu' | 'transverse' | 'modele';
    statut: 'actif' | 'transverse' | 'historique';
    /** Début du tableau (colonne) quand l'onglet en contient plusieurs côte à côte */
    colonneDebut: number;
}

export interface LigneBrute {
    ligneExcel: number;
    numero: unknown;
    tag: unknown;
    origine: unknown;
    type: unknown;
    thematique: unknown;
    description: unknown;
    date_ouverture: unknown;
    date_cible: unknown;
    date_cloture: unknown;
    statut: unknown;
    priorite: unknown;
    porteur: unknown;
    commentaires: unknown;
    notes: unknown;
}

export function ouvrir(contenu: Buffer): XLSX.WorkBook {
    return XLSX.read(contenu, { type: 'buffer', cellDates: false, cellStyles: false, dense: false });
}

/** Dernière ligne réellement renseignée (les plages « fantômes » vont jusqu'à 1 048 576) ; ligne 1 = 1 */
function derniereLigne(ws: XLSX.WorkSheet): number {
    let derniere = 0;
    for (const adresse of Object.keys(ws)) {
        if (adresse[0] === '!') continue;
        const cellule = ws[adresse] as XLSX.CellObject;
        if (cellule.v === undefined || cellule.v === null || String(cellule.v).trim() === '') continue;
        const { r } = XLSX.utils.decode_cell(adresse);
        if (r + 1 > derniere) derniere = r + 1;
    }
    return derniere;
}

const valeur = (ws: XLSX.WorkSheet, r: number, c: number): unknown => {
    const cellule = ws[XLSX.utils.encode_cell({ r, c })] as XLSX.CellObject | undefined;
    return cellule?.v ?? null;
};

/** Colonnes d'après la ligne d'en-tête ; « Priorité » en double : celle qui contient des statuts est le statut */
export function detecterMapping(entetes: string[], debut = 0, valeursColonne?: (c: number) => string[]): Mapping {
    const mapping: Mapping = {};
    const prises = new Set<number>();
    for (const [champ, debutsLibelle] of SYNONYMES) {
        const trouvees = entetes
            .map((e, c) => ({ c, k: cle(e) }))
            .filter(({ c, k }) => c >= debut && k && debutsLibelle.some(d => k.startsWith(cle(d))) && !prises.has(c));
        if (!trouvees.length) continue;
        mapping[champ] = trouvees[0].c;
        prises.add(trouvees[0].c);
    }
    // Deux colonnes « Priorité » : la première porte les statuts (onglet 65_Tarbes)
    const doubles = entetes.map((e, c) => ({ e: cle(e), c })).filter(x => x.e.startsWith('priorite') && x.c >= debut);
    if (doubles.length >= 2 && valeursColonne) {
        const premiere = valeursColonne(doubles[0].c).map(v => cle(v));
        if (premiere.some(v => ['clos', 'en cours', 'en attente', 'a lancer', 'annule'].includes(v))) {
            mapping.statut = doubles[0].c;
            mapping.priorite = doubles[1].c;
        }
    }
    return mapping;
}

const ENTETE_STANDARD = [
    'id',
    'tag',
    'origine',
    'rida',
    'thematique',
    'description',
    "date d'ouverture",
    'date cible',
    'date de cloture',
    'statut',
    'priorite',
    'porteur',
    'commentaires'
];

const estStandard = (entetes: string[]) =>
    ENTETE_STANDARD.every((attendu, i) => cle(entetes[i] ?? '').startsWith(attendu));

/** Rang du premier « ID » d'un deuxième tableau placé à droite (60_Beauvais_RIDA) */
function debutDernierTableau(entetes: string[]): number {
    const ids = entetes.map((e, c) => ({ k: cle(e), c })).filter(x => x.k === 'id');
    if (ids.length < 2) return 0;
    const derniere = ids[ids.length - 1].c;
    return entetes.slice(derniere).some(e => cle(e).startsWith('description')) ? derniere : 0;
}

export function listerFeuilles(wb: XLSX.WorkBook): FeuilleLue[] {
    const cachees = wb.Workbook?.Sheets ?? [];
    return wb.SheetNames.map((nom, i) => {
        const ws = wb.Sheets[nom];
        const cache = (cachees[i]?.Hidden ?? 0) > 0;
        const modele = /^template/i.test(nom);
        const transverse = TRANSVERSES.includes(nom);
        const type: FeuilleLue['type'] = modele ? 'modele' : transverse || !SAMU.test(nom) ? 'transverse' : 'samu';
        const statut: FeuilleLue['statut'] = transverse ? 'transverse' : cache ? 'historique' : 'actif';
        const vide = {
            nom,
            cache,
            nbLignes: 0,
            format: 'hors' as const,
            mapping: {},
            entetes: [],
            type,
            statut,
            colonneDebut: 0
        };
        if (!ws || !ws['!ref'] || HORS_PERIMETRE.test(nom)) return vide;

        const derniere = derniereLigne(ws);
        const largeur = Math.min(XLSX.utils.decode_range(ws['!ref']).e.c + 1, 60);
        const entetes = Array.from({ length: largeur }, (_, c) => nettoyer(valeur(ws, 0, c)));
        const colonneDebut = debutDernierTableau(entetes);
        const colonne = (c: number) =>
            Array.from({ length: Math.min(derniere, 200) }, (_, r) => String(valeur(ws, r + 1, c) ?? ''));
        const mapping = detecterMapping(entetes, colonneDebut, colonne);
        const exploitable = mapping.description !== undefined && mapping.statut !== undefined;
        const nbLignes = exploitable ? compter(ws, mapping, derniere) : 0;
        return {
            ...vide,
            nbLignes,
            format: !exploitable ? 'hors' : estStandard(entetes) && colonneDebut === 0 ? 'standard' : 'herite',
            mapping: exploitable ? mapping : {},
            entetes,
            colonneDebut
        };
    });
}

function compter(ws: XLSX.WorkSheet, mapping: Mapping, derniere: number): number {
    let n = 0;
    for (let r = 1; r < derniere; r++) if (nettoyer(valeur(ws, r, mapping.description as number))) n++;
    return n;
}

/** Lignes de l'onglet ayant une description ; lignes sans description mais avec d'autres champs renseignés signalées */
export function extraireLignes(
    wb: XLSX.WorkBook,
    nom: string,
    mapping: Mapping
): { lignes: LigneBrute[]; sansDescription: number[] } {
    const ws = wb.Sheets[nom];
    const resultat = { lignes: [] as LigneBrute[], sansDescription: [] as number[] };
    if (!ws || mapping.description === undefined) return resultat;
    const derniere = derniereLigne(ws);
    for (let r = 1; r < derniere; r++) {
        const lire = (champ: Champ) => (mapping[champ] === undefined ? null : valeur(ws, r, mapping[champ] as number));
        const brute = Object.fromEntries(CHAMPS.map(c => [c, lire(c)])) as unknown as LigneBrute;
        brute.ligneExcel = r + 1;
        if (nettoyer(brute.description)) resultat.lignes.push(brute);
        else if (
            ['statut', 'porteur', 'date_cible', 'commentaires', 'thematique'].some(c =>
                nettoyer(brute[c as keyof LigneBrute])
            )
        )
            resultat.sansDescription.push(r + 1);
    }
    return resultat;
}
